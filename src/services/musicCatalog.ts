import type { Album, SynthPreset, Track } from '../types/vinyl';

interface ItunesResultItem {
  wrapperType?: string;
  collectionId?: number;
  collectionName?: string;
  artistName?: string;
  artworkUrl100?: string;
  releaseDate?: string;
  primaryGenreName?: string;
  trackId?: number;
  trackName?: string;
  trackTimeMillis?: number;
  previewUrl?: string;
  trackNumber?: number;
}

export interface SearchAlbumCandidate {
  collectionId: number;
  title: string;
  artist: string;
  year: number;
  genre: string;
  coverUrl: string;
  trackCount: number;
}

const DEFAULT_FALLBACK_PRESET: SynthPreset = {
  style: 'lofi-soul',
  bpm: 96,
  rootMidi: 45,
  scale: [0, 3, 5, 7, 10, 12],
  chords: [
    [0, 3, 7, 10],
    [5, 8, 12, 15],
  ],
  bassPattern: [0, -1, 3, 5, 0, -1, 7, 5, 0, -1, 3, 5, 7, 5, 3, 0],
  leadPattern: [0, null, 3, 5, 7, null, 5, 3, 0, null, 7, 10, 7, null, 5, 3],
};

function normalizeTitle(str: string): string {
  return str
    .toLowerCase()
    .replace(/[\u2018\u2019\u201B\u02BC`']/g, '')
    .replace(/\(feat\.?[^)]*\)/gi, '')
    .replace(/\[feat\.?[^\]]*\]/gi, '')
    .replace(/[^a-zа-яё0-9]+/gi, ' ')
    .trim();
}

const hydratedAlbumCache = new Map<number, ItunesResultItem[]>();

export async function lookupItunesAlbumTracks(collectionId: number): Promise<ItunesResultItem[]> {
  const cached = hydratedAlbumCache.get(collectionId);
  if (cached) return cached;

  const url = `https://itunes.apple.com/lookup?id=${collectionId}&entity=song&limit=40`;
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`iTunes lookup failed: ${resp.status}`);
  }
  const data = (await resp.json()) as { results?: ItunesResultItem[] };
  const items = (data.results ?? []).filter(
    (item) => item.wrapperType === 'track' && Boolean(item.previewUrl)
  );
  hydratedAlbumCache.set(collectionId, items);
  return items;
}

function matchItunesTrack(track: Track, items: ItunesResultItem[]): ItunesResultItem | undefined {
  const norm = normalizeTitle(track.title);
  // Exact normalized match
  const exact = items.find((item) => normalizeTitle(item.trackName ?? '') === norm);
  if (exact) return exact;
  // Prefix / contains match (handles "Luv(sic.), Pt. 3" vs "Luv(sic) pt. 3")
  return items.find((item) => {
    const candidate = normalizeTitle(item.trackName ?? '');
    return candidate.includes(norm) || norm.includes(candidate);
  });
}

function applyTracksPreview(tracks: Track[], items: ItunesResultItem[]): Track[] {
  return tracks.map((tr) => {
    if (tr.audioUrl && !tr.isPreview) return tr;
    const match = matchItunesTrack(tr, items);
    if (!match?.previewUrl) return tr;
    return {
      ...tr,
      audioUrl: match.previewUrl,
      isPreview: true,
      playableDuration: 30,
      duration: match.trackTimeMillis ? Math.round(match.trackTimeMillis / 1000) : tr.duration,
    };
  });
}

export async function hydrateAlbumWithRealAudio(album: Album): Promise<Album> {
  if (!album.itunesCollectionId) return album;
  const items = await lookupItunesAlbumTracks(album.itunesCollectionId);
  if (items.length === 0) return album;

  return {
    ...album,
    tracks: applyTracksPreview(album.tracks, items),
    sideBTracks: album.sideBTracks ? applyTracksPreview(album.sideBTracks, items) : undefined,
  };
}

export async function searchRealMusicAlbums(query: string): Promise<SearchAlbumCandidate[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const albumUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(
    trimmed
  )}&media=music&entity=album&limit=10`;
  const resp = await fetch(albumUrl);
  if (!resp.ok) {
    throw new Error(`iTunes search failed: ${resp.status}`);
  }
  const data = (await resp.json()) as { results?: ItunesResultItem[] };
  const albums = (data.results ?? [])
    .filter((x) => Boolean(x.collectionId && x.collectionName))
    .map((x) => ({
      collectionId: x.collectionId!,
      title: x.collectionName!,
      artist: x.artistName ?? 'Unknown Artist',
      year: x.releaseDate ? new Date(x.releaseDate).getFullYear() : new Date().getFullYear(),
      genre: x.primaryGenreName ?? 'Music',
      coverUrl: (x.artworkUrl100 ?? '').replace('100x100bb', '600x600bb'),
      trackCount: 0,
    }));

  // If album search yielded nothing (e.g. user searched a song name), search songs & group by album
  if (albums.length === 0) {
    const songUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(
      trimmed
    )}&media=music&entity=song&limit=10`;
    const songResp = await fetch(songUrl);
    if (songResp.ok) {
      const songData = (await songResp.json()) as { results?: ItunesResultItem[] };
      const seen = new Set<number>();
      for (const x of songData.results ?? []) {
        if (!x.collectionId || seen.has(x.collectionId)) continue;
        seen.add(x.collectionId);
        albums.push({
          collectionId: x.collectionId,
          title: x.collectionName ?? x.trackName ?? trimmed,
          artist: x.artistName ?? 'Unknown Artist',
          year: x.releaseDate ? new Date(x.releaseDate).getFullYear() : new Date().getFullYear(),
          genre: x.primaryGenreName ?? 'Music',
          coverUrl: (x.artworkUrl100 ?? '').replace('100x100bb', '600x600bb'),
          trackCount: 0,
        });
      }
    }
  }

  return albums;
}

const LABEL_PALETTE = [
  { labelColor: '#F05B0E', labelTextColor: '#17120E', sleeveColor: '#1D1B1A' },
  { labelColor: '#2B5B84', labelTextColor: '#F3EFE7', sleeveColor: '#4E6375' },
  { labelColor: '#C93821', labelTextColor: '#FAF5F0', sleeveColor: '#9C3924' },
  { labelColor: '#232226', labelTextColor: '#EBD9B2', sleeveColor: '#201F23' },
  { labelColor: '#5B3A6E', labelTextColor: '#F7EFE6', sleeveColor: '#31233D' },
  { labelColor: '#D67C3E', labelTextColor: '#1E1712', sleeveColor: '#A88965' },
];

export async function buildAlbumFromItunesCandidate(
  candidate: SearchAlbumCandidate
): Promise<Album> {
  const items = await lookupItunesAlbumTracks(candidate.collectionId);
  const palette = LABEL_PALETTE[candidate.collectionId % LABEL_PALETTE.length];

  const mappedTracks: Track[] = items.slice(0, 12).map((item, idx) => ({
    id: `itunes-${candidate.collectionId}-${item.trackId ?? idx}`,
    title: item.trackName ?? `Трек ${idx + 1}`,
    duration: item.trackTimeMillis ? Math.max(30, Math.round(item.trackTimeMillis / 1000)) : 200,
    playableDuration: 30,
    isPreview: true,
    audioUrl: item.previewUrl,
    synthPreset: DEFAULT_FALLBACK_PRESET,
  }));

  const sideA = mappedTracks.slice(0, 6);
  const sideB = mappedTracks.slice(6, 12);

  return {
    id: `itunes-album-${candidate.collectionId}`,
    itunesCollectionId: candidate.collectionId,
    title: candidate.title,
    artist: candidate.artist,
    year: candidate.year,
    genre: candidate.genre,
    sleeveTheme: 'custom',
    sleeveColor: palette.sleeveColor,
    sleeveSecondaryColor: '#F4EFE8',
    customCoverUrl: candidate.coverUrl || undefined,
    labelColor: palette.labelColor,
    labelTextColor: palette.labelTextColor,
    labelRingColor: 'rgba(0,0,0,0.2)',
    rpmDefault: 33,
    tracks: sideA.length > 0 ? sideA : mappedTracks,
    sideBTracks: sideB.length > 0 ? sideB : undefined,
  };
}

export interface SearchAudiusTrackCandidate {
  id: string;
  title: string;
  artist: string;
  duration: number;
  genre: string;
  coverUrl: string;
  streamUrl: string;
}

interface AudiusTrackApiItem {
  id?: string;
  title?: string;
  duration?: number;
  genre?: string;
  artwork?: {
    '480x480'?: string;
    '150x150'?: string;
    '1000x1000'?: string;
  };
  user?: {
    name?: string;
  };
}

export async function searchFullLengthAudiusTracks(
  query: string
): Promise<SearchAudiusTrackCandidate[]> {
  const trimmed = query.trim();
  const endpoint = trimmed
    ? `https://api.audius.co/v1/tracks/search?query=${encodeURIComponent(
        trimmed
      )}&app_name=groove&limit=10`
    : 'https://api.audius.co/v1/tracks/trending?app_name=groove&limit=10';

  const resp = await fetch(endpoint);
  if (!resp.ok) {
    throw new Error(`Audius search failed: ${resp.status}`);
  }
  const data = (await resp.json()) as { data?: AudiusTrackApiItem[] };
  return (data.data ?? [])
    .filter((item) => Boolean(item.id && item.title && (item.duration ?? 0) > 20))
    .map((item) => ({
      id: item.id!,
      title: item.title!,
      artist: item.user?.name ?? 'Independent Artist',
      duration: Math.max(30, Math.round(item.duration ?? 180)),
      genre: item.genre || 'Audius Full Track',
      coverUrl:
        item.artwork?.['480x480'] ||
        item.artwork?.['1000x1000'] ||
        item.artwork?.['150x150'] ||
        '',
      streamUrl: `https://api.audius.co/v1/tracks/${item.id!}/stream?app_name=groove`,
    }));
}

export function buildAlbumFromAudiusCandidate(
  candidate: SearchAudiusTrackCandidate,
  relatedTracks: SearchAudiusTrackCandidate[] = []
): Album {
  const hash = candidate.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const palette = LABEL_PALETTE[hash % LABEL_PALETTE.length];
  const combined = [candidate, ...relatedTracks.filter((t) => t.id !== candidate.id)].slice(0, 5);

  const tracks: Track[] = combined.map((t) => ({
    id: `audius-${t.id}`,
    title: t.title,
    duration: t.duration,
    playableDuration: t.duration,
    isPreview: false,
    audioUrl: t.streamUrl,
    synthPreset: DEFAULT_FALLBACK_PRESET,
  }));

  return {
    id: `audius-album-${candidate.id}`,
    title: candidate.title,
    artist: candidate.artist,
    year: new Date().getFullYear(),
    genre: `${candidate.genre} · Полный трек`,
    sleeveTheme: 'custom',
    sleeveColor: palette.sleeveColor,
    sleeveSecondaryColor: '#F4EFE8',
    customCoverUrl: candidate.coverUrl || undefined,
    labelColor: palette.labelColor,
    labelTextColor: palette.labelTextColor,
    labelRingColor: 'rgba(0,0,0,0.2)',
    rpmDefault: 33,
    tracks,
  };
}
