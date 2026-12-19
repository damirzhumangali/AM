export interface LyricLine {
  time: number; // seconds
  text: string;
}

export interface TrackLyrics {
  lines: LyricLine[];
  isSynced: boolean;
}

interface LrclibRecord {
  id?: number;
  trackName?: string;
  artistName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

const lyricsCache = new Map<string, TrackLyrics | null>();

function cleanTrackTitleForSearch(title: string): string {
  const normalized = title
    .replace(/[\u2018\u2019\u201B\u02BC`]/g, "'")
    .replace(/\((?:acoustic|speed up|sped up|slowed down|remix|live|электропоп[^)]*)\)/gi, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (normalized.toLowerCase() === 'are you mine?' || normalized.toLowerCase() === 'are you mine') {
    return 'R U Mine?';
  }
  return normalized;
}

export function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const rawLines = lrc.split(/\r?\n/);
  const tagRegex = /\[(\d{1,3}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const raw of rawLines) {
    const matches = [...raw.matchAll(tagRegex)];
    if (matches.length === 0) continue;
    const text = raw.replace(tagRegex, '').trim();
    if (!text) continue;

    for (const m of matches) {
      const mins = parseInt(m[1], 10);
      const secs = parseInt(m[2], 10);
      const fracStr = m[3] ?? '0';
      const frac = parseInt(fracStr.padEnd(3, '0').slice(0, 3), 10) / 1000;
      const time = mins * 60 + secs + frac;
      lines.push({ time, text });
    }
  }

  return lines.sort((a, b) => a.time - b.time);
}

function buildFromRecord(record: LrclibRecord, targetDuration: number): TrackLyrics | null {
  if (record.syncedLyrics) {
    let lines = parseLrc(record.syncedLyrics);
    if (lines.length === 0) return null;

    // Rescale timestamps proportionally for sped-up / alternate duration versions
    if (
      record.duration &&
      record.duration > 30 &&
      targetDuration > 30 &&
      Math.abs(record.duration - targetDuration) > 12
    ) {
      const scale = targetDuration / record.duration;
      lines = lines.map((line) => ({
        ...line,
        time: line.time * scale,
      }));
    }

    return { lines, isSynced: true };
  }

  if (record.plainLyrics) {
    const raw = record.plainLyrics
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (raw.length === 0) return null;
    const usableDur = Math.max(30, targetDuration - 12);
    const step = usableDur / raw.length;
    return {
      lines: raw.map((text, idx) => ({
        time: 6 + idx * step,
        text,
      })),
      isSynced: false,
    };
  }

  return null;
}

export async function fetchTrackLyrics(
  artist: string,
  title: string,
  trackDuration: number
): Promise<TrackLyrics | null> {
  const cleanTitle = cleanTrackTitleForSearch(title);
  const cacheKey = `${artist.toLowerCase()}::${cleanTitle.toLowerCase()}::${Math.round(trackDuration)}`;
  if (lyricsCache.has(cacheKey)) {
    return lyricsCache.get(cacheKey) ?? null;
  }

  try {
    // 1. Try exact /api/get first (fast & cached by LRCLIB edge)
    const getUrl = `https://lrclib.net/api/get?artist_name=${encodeURIComponent(
      artist
    )}&track_name=${encodeURIComponent(cleanTitle)}`;
    const getResp = await fetch(getUrl);
    if (getResp.ok) {
      const rec = (await getResp.json()) as LrclibRecord;
      if (rec.syncedLyrics) {
        const parsed = buildFromRecord(rec, trackDuration);
        lyricsCache.set(cacheKey, parsed);
        return parsed;
      }
    }

    // 2. Fallback to /api/search so we pick the closest duration synced match
    const searchUrl = `https://lrclib.net/api/search?artist_name=${encodeURIComponent(
      artist
    )}&track_name=${encodeURIComponent(cleanTitle)}`;
    const resp = await fetch(searchUrl);

    if (resp.ok) {
      const raw = (await resp.json()) as unknown;
      const candidates = Array.isArray(raw) ? (raw as LrclibRecord[]) : [];
      const withLyrics = candidates.filter((c) => Boolean(c.syncedLyrics || c.plainLyrics));
      if (withLyrics.length > 0) {
        withLyrics.sort((a, b) => {
          const aSynced = a.syncedLyrics ? 0 : 1;
          const bSynced = b.syncedLyrics ? 0 : 1;
          if (aSynced !== bSynced) return aSynced - bSynced;
          const aDiff = Math.abs((a.duration ?? trackDuration) - trackDuration);
          const bDiff = Math.abs((b.duration ?? trackDuration) - trackDuration);
          return aDiff - bDiff;
        });

        const parsed = buildFromRecord(withLyrics[0], trackDuration);
        lyricsCache.set(cacheKey, parsed);
        return parsed;
      }
      lyricsCache.set(cacheKey, null);
      return null;
    }
  } catch {
    // Transient error: do not cache null so user can retry when replaying
    return null;
  }

  return null;
}
