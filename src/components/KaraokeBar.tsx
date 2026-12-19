import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatTime } from '../data/albums';
import { fetchTrackLyrics, type TrackLyrics } from '../services/lyricsService';
import type { Track } from '../types/vinyl';

interface KaraokeBarProps {
  artist: string;
  track: Track;
  accentColor: string;
  currentTime: number;
  isPlaying: boolean;
  onSeek: (seconds: number) => void;
}

function getSpotifyCardGradient(accentColor: string): string {
  const normalized = accentColor.toLowerCase();
  if (normalized === '#f05b0e') {
    return 'linear-gradient(135deg, #D94E09 0%, #B33904 55%, #892802 100%)';
  }
  if (normalized === '#9c3723' || normalized === '#c93821') {
    return 'linear-gradient(135deg, #9F3824 0%, #7C2818 55%, #5A1A0E 100%)';
  }
  return `linear-gradient(135deg, ${accentColor} 0%, #241D18 100%)`;
}

const WordKaraokeLine: React.FC<{
  text: string;
  progress: number; // 0..1 across the singing portion of this line
}> = ({ text, progress }) => {
  const wordTimings = useMemo(() => {
    const words = text.split(/\s+/).filter(Boolean);
    const totalChars = Math.max(1, words.reduce((acc, w) => acc + w.length, 0));
    let cursor = 0;
    return words.map((word, idx) => {
      const startRatio = cursor / totalChars;
      cursor += word.length;
      const endRatio = cursor / totalChars;
      return {
        word,
        startRatio,
        endRatio,
        isLast: idx === words.length - 1,
      };
    });
  }, [text]);

  return (
    <>
      {wordTimings.map(({ word, startRatio, endRatio, isLast }, idx) => {
        const isSung = progress >= endRatio - 0.02;
        const isSingingNow = !isSung && progress >= startRatio;
        const wordFill = isSingingNow
          ? Math.max(0, Math.min(100, ((progress - startRatio) / Math.max(0.05, endRatio - startRatio)) * 100))
          : 0;

        if (isSung) {
          return (
            <span key={idx} className="text-white">
              {word}
              {isLast ? '' : ' '}
            </span>
          );
        }

        if (isSingingNow) {
          return (
            <span key={idx}>
              <span
                style={{
                  backgroundImage: `linear-gradient(90deg, #FFFFFF 0%, #FFFFFF ${wordFill.toFixed(
                    0
                  )}%, rgba(255, 255, 255, 0.52) ${Math.min(100, wordFill + 8).toFixed(
                    0
                  )}%, rgba(255, 255, 255, 0.52) 100%)`,
                  WebkitBackgroundClip: 'text',
                  backgroundClip: 'text',
                  color: 'transparent',
                }}
              >
                {word}
              </span>
              {isLast ? '' : ' '}
            </span>
          );
        }

        return (
          <span key={idx} className="text-white/52">
            {word}
            {isLast ? '' : ' '}
          </span>
        );
      })}
    </>
  );
};

export const KaraokeBar: React.FC<KaraokeBarProps> = ({
  artist,
  track,
  accentColor,
  currentTime,
  isPlaying,
  onSeek,
}) => {
  const trackKey = `${artist}::${track.id}::${track.title}`;
  const [loadedEntry, setLoadedEntry] = useState<{
    key: string;
    data: TrackLyrics | null;
  } | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [syncOffsetByTrack, setSyncOffsetByTrack] = useState<Record<string, number>>({});

  const activeLineRef = useRef<HTMLButtonElement | null>(null);
  const syncOffset = syncOffsetByTrack[trackKey] ?? 0;

  useEffect(() => {
    let cancelled = false;

    void fetchTrackLyrics(artist, track.title, track.duration).then((res) => {
      if (!cancelled) {
        setLoadedEntry({ key: trackKey, data: res });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [artist, track.duration, track.title, trackKey]);

  const isLoading = loadedEntry?.key !== trackKey;
  const lyrics = loadedEntry?.key === trackKey ? loadedEntry.data : null;

  // Add slight 0.3s perceptual lead + user syncOffset so highlight lands right on vocal beat
  const syncedTime = Math.max(0, currentTime + 0.3 + syncOffset);

  const { activeIndex, nextIndex, lineProgress } = useMemo(() => {
    if (!lyrics || lyrics.lines.length === 0) {
      return { activeIndex: -1, nextIndex: -1, lineProgress: 0 };
    }
    const lines = lyrics.lines;
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (syncedTime >= lines[i].time) {
        idx = i;
      } else {
        break;
      }
    }

    if (idx === -1) {
      return { activeIndex: -1, nextIndex: 0, lineProgress: 0 };
    }

    const start = lines[idx].time;
    const rawGap =
      idx + 1 < lines.length
        ? Math.max(1.0, lines[idx + 1].time - start)
        : Math.max(1.5, Math.min(5, track.duration - start));
    // Singers usually finish the phrase ~25-30% before the next timestamp starts
    const wordCount = lines[idx].text.split(/\s+/).filter(Boolean).length;
    const vocalSpan = Math.min(rawGap * 0.74, Math.max(1.15, wordCount * 0.29));
    const prog = Math.max(0, Math.min(1, (syncedTime - start) / vocalSpan));

    return {
      activeIndex: idx,
      nextIndex: idx + 1 < lines.length ? idx + 1 : -1,
      lineProgress: prog,
    };
  }, [lyrics, syncedTime, track.duration]);

  useEffect(() => {
    if (isExpanded && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeIndex, isExpanded]);

  const cardBackground = getSpotifyCardGradient(accentColor);

  const adjustSyncOffset = (delta: number) => {
    setSyncOffsetByTrack((prev) => ({
      ...prev,
      [trackKey]: Math.round(((prev[trackKey] ?? 0) + delta) * 10) / 10,
    }));
  };

  if (isMinimized) {
    return (
      <button
        type="button"
        onClick={() => setIsMinimized(false)}
        style={{ background: cardBackground }}
        className="flex items-center gap-2 px-4 py-1.5 rounded-full text-[13px] font-bold text-white shadow-[0_6px_16px_rgba(38,20,8,0.2)] hover:brightness-110 transition cursor-pointer"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <line x1="12" y1="19" x2="12" y2="22" />
        </svg>
        <span>Текст песни</span>
      </button>
    );
  }

  const lines = lyrics?.lines ?? [];
  const activeLine = activeIndex >= 0 ? lines[activeIndex] : null;
  const nextLine = nextIndex >= 0 ? lines[nextIndex] : null;
  const prevLine = activeIndex > 0 ? lines[activeIndex - 1] : null;

  const isIntro = activeIndex === -1 && lines.length > 0;
  const introRemaining = isIntro ? Math.max(0, Math.ceil(lines[0].time - syncedTime)) : 0;

  return (
    <>
      {/* Spotify-inspired Bold Top Karaoke Card */}
      <div
        className="w-full max-w-[840px] mx-auto rounded-2xl px-5 md:px-6 py-2.5 md:py-3 flex items-center gap-4 text-white shadow-[0_12px_30px_rgba(40,18,6,0.22)] border border-white/15 transition-all"
        style={{ background: cardBackground }}
      >
        <button
          type="button"
          onClick={() => setIsExpanded(true)}
          title="Открыть полный текст как в Spotify"
          className="shrink-0 w-9 h-9 rounded-full bg-black/20 hover:bg-black/35 text-white flex items-center justify-center transition-colors cursor-pointer"
        >
          {isPlaying ? (
            <span className="flex items-end gap-[2.5px] h-3.5" aria-hidden="true">
              <span className="w-[3px] bg-white rounded-full animate-pulse h-2.5" />
              <span className="w-[3px] bg-white rounded-full animate-bounce h-3.5" />
              <span className="w-[3px] bg-white rounded-full animate-pulse h-2" />
            </span>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" y1="19" x2="12" y2="22" />
            </svg>
          )}
        </button>

        {/* Full-width Left-Aligned Per-Word Karaoke Text */}
        <div
          onClick={() => setIsExpanded(true)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setIsExpanded(true);
            }
          }}
          className="flex-1 min-w-0 text-left cursor-pointer select-none"
          title="Нажмите, чтобы открыть полный текст караоке"
        >
          {isLoading ? (
            <div className="text-[16px] md:text-[18px] font-bold text-white/85 py-1">
              Загружаю текст «{track.title}»…
            </div>
          ) : !lyrics || lines.length === 0 ? (
            <div className="text-[16px] md:text-[18px] font-bold text-white/80 py-1">
              Текст для «{track.title}» не найден
            </div>
          ) : isIntro ? (
            <>
              <div className="text-[17px] md:text-[20px] font-extrabold text-white leading-snug">
                {isPlaying
                  ? `♪ Вступление · ${formatTime(introRemaining)}`
                  : `♪ ${track.title} — ${artist}`}
              </div>
              <div className="text-[13.5px] md:text-[14.5px] font-semibold text-white/65 leading-snug mt-0.5">
                {lines[0].text}
              </div>
            </>
          ) : (
            <>
              <div className="text-[17px] md:text-[21px] font-extrabold leading-[1.22] tracking-[-0.015em] whitespace-normal break-words">
                <WordKaraokeLine text={activeLine?.text ?? ''} progress={lineProgress} />
              </div>
              <div className="text-[13px] md:text-[14.5px] font-semibold text-white/65 leading-snug mt-1 whitespace-normal break-words">
                {nextLine ? nextLine.text : prevLine ? prevLine.text : '♪ ♪ ♪'}
              </div>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsExpanded(true)}
            aria-label="Открыть весь текст"
            title="Развернуть на весь экран"
            className="w-8 h-8 rounded-full bg-black/15 hover:bg-black/30 text-white/90 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 3 21 3 21 9" />
              <polyline points="9 21 3 21 3 15" />
              <line x1="21" y1="3" x2="14" y2="10" />
              <line x1="3" y1="21" x2="10" y2="14" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => setIsMinimized(true)}
            aria-label="Свернуть караоке"
            title="Свернуть"
            className="w-7 h-7 rounded-full bg-black/15 hover:bg-black/30 text-white/80 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <svg width="12" height="12" viewBox="0 0 16 16" fill="none">
              <path d="M4 4L12 12M12 4L4 12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>

      {/* Expanded Full Spotify-Style Lyrics Overlay */}
      {isExpanded && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 md:p-8">
          <div
            className="absolute inset-0 bg-[#14100D]/60 backdrop-blur-[6px]"
            onClick={() => setIsExpanded(false)}
          />
          <div
            className="relative z-10 w-full max-w-[780px] max-h-[82vh] rounded-3xl text-white shadow-[0_28px_72px_rgba(12,6,2,0.5)] border border-white/15 flex flex-col overflow-hidden"
            style={{ background: cardBackground }}
          >
            {/* Sheet Header + Sync Adjuster */}
            <div className="px-7 py-5 border-b border-white/15 flex flex-wrap items-center justify-between gap-4 bg-black/15">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                  <span className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/75">
                    ТЕКСТ ПЕСНИ · КАРАОКЕ
                  </span>
                </div>
                <h3 className="text-[22px] md:text-[25px] font-extrabold text-white truncate mt-0.5">
                  {track.title}
                </h3>
                <p className="text-[14px] font-semibold text-white/75 truncate">
                  {artist}
                  {track.isPreview && track.audioUrl ? ' · 30с превью (полный текст ниже)' : ''}
                </p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {/* Sync Offset Fine-Tuner */}
                <div
                  className="flex items-center gap-1 rounded-full bg-black/25 px-2.5 py-1 text-[12px] font-semibold text-white/85"
                  title="Подстройка тайминга текста под MP3"
                >
                  <button
                    type="button"
                    onClick={() => adjustSyncOffset(-0.5)}
                    className="w-6 h-6 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
                  >
                    −
                  </button>
                  <span className="px-1 tabular-nums">
                    {syncOffset >= 0 ? `+${syncOffset.toFixed(1)}с` : `${syncOffset.toFixed(1)}с`}
                  </span>
                  <button
                    type="button"
                    onClick={() => adjustSyncOffset(0.5)}
                    className="w-6 h-6 rounded-full hover:bg-white/15 flex items-center justify-center cursor-pointer"
                  >
                    +
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setIsExpanded(false)}
                  aria-label="Закрыть текст"
                  className="w-10 h-10 rounded-full bg-black/25 hover:bg-black/45 flex items-center justify-center text-white transition-colors cursor-pointer shrink-0"
                >
                  <svg width="17" height="17" viewBox="0 0 16 16" fill="none">
                    <path d="M4 4L12 12M12 4L4 12" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Spotify Scrollable Bold Lyrics */}
            <div className="flex-1 overflow-y-auto px-6 md:px-9 py-7 space-y-3">
              {isLoading ? (
                <div className="text-center py-14 text-[18px] font-bold text-white/80">
                  Загрузка синхронизированного текста…
                </div>
              ) : lines.length === 0 ? (
                <div className="text-center py-14 text-[18px] font-bold text-white/80">
                  Текст для этого трека пока не найден.
                </div>
              ) : (
                lines.map((line, idx) => {
                  const isCurrent = idx === activeIndex;
                  const isPast = idx < activeIndex;
                  const canSeek = !(track.isPreview && track.audioUrl);

                  return (
                    <button
                      key={`${line.time}-${idx}`}
                      ref={isCurrent ? activeLineRef : undefined}
                      type="button"
                      onClick={() => {
                        if (canSeek) {
                          onSeek(Math.max(0, line.time - syncOffset));
                        }
                      }}
                      className={`w-full text-left px-4 py-2.5 rounded-2xl transition-all duration-200 flex items-baseline gap-4 ${
                        canSeek ? 'cursor-pointer hover:bg-white/10' : 'cursor-default'
                      } ${isCurrent ? 'bg-black/20 scale-[1.01]' : ''}`}
                    >
                      <span className="text-[12px] tabular-nums text-white/50 w-10 shrink-0 font-semibold">
                        {formatTime(line.time)}
                      </span>
                      <span
                        className={`text-[22px] md:text-[28px] leading-[1.24] font-extrabold tracking-[-0.015em] transition-all ${
                          isCurrent
                            ? ''
                            : isPast
                            ? 'text-white/40'
                            : 'text-white/62 hover:text-white/90'
                        }`}
                      >
                        {isCurrent ? (
                          <WordKaraokeLine text={line.text} progress={lineProgress} />
                        ) : (
                          line.text
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
