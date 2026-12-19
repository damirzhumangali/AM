import React from 'react';
import type { Track } from '../types/vinyl';
import { KaraokeBar } from './KaraokeBar';

interface HeaderBarProps {
  isFullscreen: boolean;
  artist: string;
  track: Track;
  accentColor: string;
  currentTime: number;
  isPlaying: boolean;
  onSeek: (seconds: number) => void;
  onResetHome: () => void;
  onOpenCollection: () => void;
  onToggleFullscreen: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  isFullscreen,
  artist,
  track,
  accentColor,
  currentTime,
  isPlaying,
  onSeek,
  onResetHome,
  onOpenCollection,
  onToggleFullscreen,
}) => {
  return (
    <header className="relative z-40 px-6 md:px-9 pt-3.5 md:pt-4 pb-1.5 flex flex-wrap md:flex-nowrap items-center justify-between gap-x-4 gap-y-2.5 shrink-0 select-none">
      {/* Groove Brand Logo */}
      <button
        type="button"
        onClick={onResetHome}
        className="flex items-center gap-3 group cursor-pointer focus:outline-none shrink-0"
        aria-label="groove — на главную"
      >
        <svg width="38" height="38" viewBox="0 0 64 64" fill="none" className="shrink-0">
          <circle cx="32" cy="32" r="28" stroke="#171513" strokeWidth="3.1" />
          <circle cx="33.8" cy="32" r="23.6" stroke="#171513" strokeWidth="2.5" />
          <circle cx="35.6" cy="32" r="19.2" stroke="#171513" strokeWidth="2.1" />
          <circle cx="37.4" cy="32" r="14.8" stroke="#171513" strokeWidth="1.8" />
          <circle
            cx="38.2"
            cy="32"
            r="6.2"
            fill="#F05B0E"
            className="transition-transform duration-300 group-hover:scale-110 origin-center"
            style={{ transformBox: 'fill-box' }}
          />
        </svg>
        <span
          className="font-extrabold text-[#171513] tracking-[-0.035em] leading-none"
          style={{ fontSize: 'clamp(22px, 2vw, 29px)' }}
        >
          groove
        </span>
      </button>

      {/* Top Center Live Karaoke Lyrics Bar */}
      <div className="order-last md:order-none w-full md:flex-1 min-w-0 flex justify-center">
        <KaraokeBar
          artist={artist}
          track={track}
          accentColor={accentColor}
          currentTime={currentTime}
          isPlaying={isPlaying}
          onSeek={onSeek}
        />
      </div>

      {/* Right Navigation: Коллекция + Fullscreen */}
      <div className="flex items-center gap-6 md:gap-7 shrink-0">
        <button
          type="button"
          onClick={onOpenCollection}
          className="flex items-center gap-2.5 text-[#171513] hover:text-[#F05B0E] transition-colors cursor-pointer group"
        >
          {/* Stacked vinyl discs icon matching screenshot */}
          <svg
            width="24"
            height="22"
            viewBox="0 0 26 24"
            fill="none"
            className="transition-transform duration-200 group-hover:-translate-y-0.5"
          >
            <ellipse cx="13" cy="6.2" rx="9.5" ry="3.4" stroke="currentColor" strokeWidth="1.7" />
            <path
              d="M3.5 11.8C3.5 13.7 7.75 15.2 13 15.2C18.25 15.2 22.5 13.7 22.5 11.8"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
            <path
              d="M3.5 17.4C3.5 19.3 7.75 20.8 13 20.8C18.25 20.8 22.5 19.3 22.5 17.4"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          </svg>
          <span className="text-[16px] md:text-[17px] font-medium tracking-[-0.01em]">
            Коллекция
          </span>
        </button>

        <button
          type="button"
          onClick={onToggleFullscreen}
          aria-label={isFullscreen ? 'Выйти из полноэкранного режима' : 'Полноэкранный режим'}
          title={isFullscreen ? 'Выйти из полноэкранного режима' : 'На весь экран'}
          className="p-1.5 text-[#171513] hover:text-[#F05B0E] transition-colors cursor-pointer"
        >
          {isFullscreen ? (
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M8 3v3a2 2 0 0 1-2 2H3" />
              <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
              <path d="M3 16h3a2 2 0 0 1 2 2v3" />
              <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
            </svg>
          ) : (
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 9V5.5C4 4.67 4.67 4 5.5 4H9" />
              <path d="M15 4H18.5C19.33 4 20 4.67 20 5.5V9" />
              <path d="M20 15V18.5C20 19.33 19.33 20 18.5 20H15" />
              <path d="M9 20H5.5C4.67 20 4 19.33 4 18.5V15" />
            </svg>
          )}
        </button>
      </div>
    </header>
  );
};
