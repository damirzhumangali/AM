import React from 'react';
import { formatTime } from '../data/albums';
import type { Album, Track } from '../types/vinyl';

interface PlayerFooterProps {
  album: Album;
  track: Track;
  isPlaying: boolean;
  currentTime: number;
  volume: number;
  isMuted: boolean;
  onTogglePlay: () => void;
  onPrevTrack: () => void;
  onNextTrack: () => void;
  onSeek: (seconds: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
}

export const PlayerFooter: React.FC<PlayerFooterProps> = ({
  album,
  track,
  isPlaying,
  currentTime,
  volume,
  isMuted,
  onTogglePlay,
  onPrevTrack,
  onNextTrack,
  onSeek,
  onVolumeChange,
  onToggleMute,
}) => {
  const effectiveDuration = track.audioUrl
    ? track.playableDuration ?? track.duration
    : track.duration;
  const progressRatio =
    effectiveDuration > 0 ? Math.max(0, Math.min(1, currentTime / effectiveDuration)) : 0;
  const displayVolume = isMuted ? 0 : volume;

  const startScrub = (
    e: React.PointerEvent<HTMLDivElement>,
    onChange: (ratio: number) => void
  ) => {
    e.preventDefault();
    const trackEl = e.currentTarget;
    const updateFromClientX = (clientX: number) => {
      const rect = trackEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      onChange(ratio);
    };

    updateFromClientX(e.clientX);

    const onMove = (ev: PointerEvent) => updateFromClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <footer className="relative z-40 px-6 md:px-9 pb-3 pt-1 shrink-0">
      {/* Crisp hairline separator matching screenshot */}
      <div className="w-full h-[1px] bg-[#241E19]/20 mb-2.5" />

      <div className="flex flex-wrap md:flex-nowrap items-center justify-between gap-4 md:gap-7 py-1">
        {/* Track & Artist */}
        <div className="min-w-[155px] md:w-[22%] shrink-0">
          <div className="flex items-center gap-2">
            <div className="text-[16px] md:text-[17px] font-bold text-[#171513] leading-tight truncate">
              {track.title}
            </div>
          </div>
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-[13px] md:text-[14px] font-medium text-[#6C645C] leading-tight truncate">
              {album.artist}
            </span>
            {track.audioUrl && track.isPreview && (
              <span
                title={`Оригинальный трек (${formatTime(track.duration)} на пластинке, фрагмент 0:30)`}
                className="shrink-0 text-[10px] font-semibold px-1.5 py-[1px] rounded bg-[#F05B0E]/12 text-[#C84504]"
              >
                Оригинал
              </span>
            )}
          </div>
        </div>

        {/* Transport Controls: Prev | Play/Pause | Next */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onPrevTrack}
            aria-label="Предыдущий трек"
            className="w-10 h-10 rounded-full border-[1.5px] border-[#262320] flex items-center justify-center text-[#1B1816] hover:bg-[#1B1816] hover:text-[#F5EEE6] transition-colors cursor-pointer"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
              <rect x="2.5" y="3" width="2" height="10" rx="0.6" />
              <path d="M13 3.2L6.2 8L13 12.8V3.2Z" />
            </svg>
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Пауза' : 'Воспроизвести'}
            className="w-[48px] h-[48px] rounded-full bg-[#181715] text-[#FBF7F2] flex items-center justify-center hover:bg-[#2A2825] active:scale-95 transition-all shadow-[0_4px_12px_rgba(0,0,0,0.2)] cursor-pointer"
          >
            {isPlaying ? (
              <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
                <rect x="3.5" y="2.8" width="3.2" height="10.4" rx="1" />
                <rect x="9.3" y="2.8" width="3.2" height="10.4" rx="1" />
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" className="ml-0.5">
                <path d="M4 2.6L13.4 8L4 13.4V2.6Z" />
              </svg>
            )}
          </button>

          <button
            type="button"
            onClick={onNextTrack}
            aria-label="Следующий трек"
            className="w-10 h-10 rounded-full border-[1.5px] border-[#262320] flex items-center justify-center text-[#1B1816] hover:bg-[#1B1816] hover:text-[#F5EEE6] transition-colors cursor-pointer"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
              <path d="M3 3.2L9.8 8L3 12.8V3.2Z" />
              <rect x="11.5" y="3" width="2" height="10" rx="0.6" />
            </svg>
          </button>
        </div>

        {/* Time & Scrubbing Progress Bar */}
        <div className="flex items-center gap-3.5 flex-1 min-w-[200px] max-w-[560px]">
          <span className="text-[13px] font-medium text-[#4A443E] tabular-nums w-9 text-right shrink-0">
            {formatTime(currentTime)}
          </span>

          <div
            onPointerDown={(e) => startScrub(e, (ratio) => onSeek(ratio * effectiveDuration))}
            role="slider"
            tabIndex={0}
            aria-label="Прогресс трека"
            aria-valuemin={0}
            aria-valuemax={Math.round(effectiveDuration)}
            aria-valuenow={Math.round(currentTime)}
            className="relative flex-1 h-6 flex items-center cursor-pointer group"
          >
            <div className="w-full h-[3.5px] rounded-full bg-[#B9B2AA] overflow-hidden">
              <div
                className="h-full bg-[#F05B0E] rounded-full"
                style={{ width: `${progressRatio * 100}%` }}
              />
            </div>
            <div
              className="absolute w-[14px] h-[14px] -ml-[7px] rounded-full bg-[#F05B0E] shadow-[0_1px_4px_rgba(240,91,14,0.45)] transition-transform group-hover:scale-115"
              style={{ left: `${progressRatio * 100}%` }}
            />
          </div>

          <span className="text-[13px] font-medium text-[#4A443E] tabular-nums w-9 shrink-0">
            {formatTime(effectiveDuration)}
          </span>
        </div>

        {/* Vertical divider */}
        <div className="hidden md:block w-[1px] h-6 bg-[#241E19]/20 shrink-0" />

        {/* Speaker Mute & Volume Slider */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Включить звук' : 'Выключить звук'}
            className="p-1 text-[#1D1A17] hover:text-[#F05B0E] transition-colors cursor-pointer"
          >
            {isMuted || displayVolume === 0 ? (
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                <line x1="22" y1="9" x2="16" y2="15" />
                <line x1="16" y1="9" x2="22" y2="15" />
              </svg>
            ) : (
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 5L6 9H2v6h4l5 4V5z" />
                {displayVolume > 0.15 && <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />}
                {displayVolume > 0.55 && <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />}
              </svg>
            )}
          </button>

          <div
            onPointerDown={(e) => startScrub(e, onVolumeChange)}
            role="slider"
            tabIndex={0}
            aria-label="Громкость"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(displayVolume * 100)}
            className="relative w-[108px] md:w-[134px] h-6 flex items-center cursor-pointer group"
          >
            <div className="w-full h-[3.5px] rounded-full bg-[#B9B2AA] overflow-hidden">
              <div
                className="h-full bg-[#F05B0E] rounded-full"
                style={{ width: `${displayVolume * 100}%` }}
              />
            </div>
            <div
              className="absolute w-[14px] h-[14px] -ml-[7px] rounded-full bg-[#F05B0E] shadow-[0_1px_4px_rgba(240,91,14,0.45)] transition-transform group-hover:scale-115"
              style={{ left: `${displayVolume * 100}%` }}
            />
          </div>
        </div>
      </div>
    </footer>
  );
};
