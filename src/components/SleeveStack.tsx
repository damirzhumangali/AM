import React, { useRef, useState } from 'react';
import type { Album, RecordStage, Track, TurntableSpeed } from '../types/vinyl';
import { AlbumArtwork } from './AlbumArtwork';
import { VinylDisc } from './VinylDisc';

interface SleeveStackProps {
  albums: Album[];
  selectedIndex: number;
  activeTracks: Track[];
  side: 'A' | 'B';
  recordStage: RecordStage;
  rpm: TurntableSpeed;
  onPrevAlbum: () => void;
  onNextAlbum: () => void;
  onPlaceRecord: () => void;
  onPullRecord: () => void;
  onFlipSide: () => void;
  onDragStateChange: (dragging: boolean) => void;
  dropZoneRef: React.RefObject<HTMLDivElement | null>;
}

export const SleeveStack: React.FC<SleeveStackProps> = ({
  albums,
  selectedIndex,
  activeTracks,
  side,
  recordStage,
  rpm,
  onPrevAlbum,
  onNextAlbum,
  onPlaceRecord,
  onPullRecord,
  onFlipSide,
  onDragStateChange,
  dropZoneRef,
}) => {
  const selectedAlbum = albums[selectedIndex];
  const secondAlbum = albums[(selectedIndex + 1) % albums.length];
  const thirdAlbum = albums[(selectedIndex + 2) % albums.length];

  const [dragOffset, setDragOffset] = useState<{ x: number; y: number } | null>(null);
  const recordWrapRef = useRef<HTMLDivElement>(null);

  const handleRecordPointerDown = (e: React.PointerEvent) => {
    if (recordStage !== 'pulled') return;
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;

    const checkOverDropZone = (clientX: number, clientY: number) => {
      const dz = dropZoneRef.current?.getBoundingClientRect();
      if (!dz) return false;
      const cx = dz.left + dz.width / 2;
      const cy = dz.top + dz.height / 2;
      const dist = Math.hypot(clientX - cx, clientY - cy);
      return dist <= dz.width * 0.56;
    };

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (Math.hypot(dx, dy) > 6) {
        moved = true;
        onDragStateChange(true);
      }
      if (moved) {
        setDragOffset({ x: dx, y: dy });
      }
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      onDragStateChange(false);

      if (!moved) {
        setDragOffset(null);
        onPlaceRecord();
        return;
      }

      const dx = ev.clientX - startX;
      if (checkOverDropZone(ev.clientX, ev.clientY) || dx > 90) {
        setDragOffset(null);
        onPlaceRecord();
      } else {
        setDragOffset(null);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div className="relative flex flex-col justify-between h-full w-full select-none">
      {/* Tilted Physical Sleeve Stack + Pulled Vinyl Disc */}
      <div className="relative flex-1 flex items-center justify-start min-h-0">
        <div
          className="relative"
          style={{
            width: 'clamp(220px, 23.5vw, 375px)',
            aspectRatio: '1 / 1',
          }}
        >
          {/* Back-most sleeve */}
          {albums.length > 2 && (
            <div
              className="absolute inset-0 rounded-[2px] overflow-hidden pointer-events-none transition-all duration-500 ease-out"
              style={{
                transform: 'translate(-5%, -8.5%) rotate(-12.5deg)',
                boxShadow:
                  '8px 14px 24px rgba(34, 22, 14, 0.26), 0 0 0 1px rgba(255,248,238,0.16)',
              }}
            >
              <AlbumArtwork album={thirdAlbum} />
            </div>
          )}

          {/* Middle sleeve */}
          {albums.length > 1 && (
            <div
              className="absolute inset-0 rounded-[2px] overflow-hidden pointer-events-none transition-all duration-500 ease-out"
              style={{
                transform: 'translate(-5%, -3.5%) rotate(-10.5deg)',
                boxShadow:
                  '10px 16px 26px rgba(34, 22, 14, 0.3), 0 0 0 1px rgba(255,248,238,0.18)',
              }}
            >
              <AlbumArtwork album={secondAlbum} />
            </div>
          )}

          {/* Front Selected Sleeve */}
          <button
            type="button"
            onClick={() => {
              if (recordStage === 'sleeve') {
                onPullRecord();
              } else if (recordStage === 'pulled') {
                onPlaceRecord();
              }
            }}
            aria-label={
              recordStage === 'pulled'
                ? 'Положить пластинку на проигрыватель'
                : 'Достать пластинку из конверта'
            }
            className="relative w-full h-full rounded-[2px] overflow-hidden text-left transition-transform duration-500 ease-out cursor-pointer group"
            style={{
              transform: 'rotate(-8.5deg)',
              boxShadow:
                '14px 22px 34px rgba(30, 18, 10, 0.36), 2px 5px 10px rgba(30, 18, 10, 0.24)',
            }}
          >
            <AlbumArtwork album={selectedAlbum} />
          </button>

          {/* Pulled-out Vinyl Record resting between sleeve and platter (matches Image 2!) */}
          {recordStage === 'pulled' && (
            <div
              ref={recordWrapRef}
              onPointerDown={handleRecordPointerDown}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onPlaceRecord();
                }
              }}
              aria-label="Перетащите или нажмите, чтобы положить пластинку на проигрыватель"
              className="absolute z-40 cursor-grab active:cursor-grabbing group"
              style={{
                width: '126%',
                height: '126%',
                left: '34%',
                top: '-10%',
                transform: dragOffset
                  ? `translate(${dragOffset.x}px, ${dragOffset.y}px) scale(1.03)`
                  : 'translate(0, 0)',
                transition: dragOffset ? 'none' : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
                filter: dragOffset
                  ? 'drop-shadow(24px 36px 28px rgba(24, 15, 9, 0.45))'
                  : 'drop-shadow(16px 24px 20px rgba(24, 15, 9, 0.38))',
              }}
            >
              <VinylDisc
                album={selectedAlbum}
                tracks={activeTracks}
                side={side}
                rpm={rpm}
                rotationDeg={0}
                className="w-full h-full transition-transform duration-200 group-hover:translate-x-1.5"
              />
            </div>
          )}
        </div>
      </div>

      {/* Selected Album Metadata & Navigation Arrows */}
      <div className="pt-3 flex items-end justify-between gap-4 max-w-[390px]">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 mb-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#4A443E]">
              ВЫБРАН АЛЬБОМ
            </span>
            {selectedAlbum.sideBTracks && selectedAlbum.sideBTracks.length > 0 && (
              <button
                type="button"
                onClick={onFlipSide}
                title="Перевернуть пластинку на сторону A или B"
                className="text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full border border-[#2A2622]/25 bg-white/45 text-[#2C2722] hover:border-[#F05B0E] hover:text-[#F05B0E] transition-colors cursor-pointer"
              >
                Сторона {side} ↻
              </button>
            )}
          </div>
          <h1
            className="font-extrabold text-[#171513] leading-[1.02] tracking-[-0.02em] truncate"
            style={{ fontSize: 'clamp(28px, 2.9vw, 44px)' }}
            title={selectedAlbum.title}
          >
            {selectedAlbum.title}
          </h1>
          <p
            className="mt-1 font-medium text-[#3E3934] truncate"
            style={{ fontSize: 'clamp(13px, 1.1vw, 17px)' }}
          >
            {selectedAlbum.artist} · {selectedAlbum.year}
          </p>
        </div>

        {/* Circular (<) (>) buttons */}
        <div className="flex items-center gap-2.5 shrink-0 pb-1">
          <button
            type="button"
            disabled={albums.length <= 1}
            onClick={onPrevAlbum}
            aria-label="Предыдущий альбом"
            className="w-10 h-10 rounded-full border-[1.5px] border-[#262320] flex items-center justify-center text-[#1B1816] hover:bg-[#1B1816] hover:text-[#F5EEE6] transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-default disabled:hover:bg-transparent disabled:hover:text-[#1B1816]"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path
                d="M10 3.5L5.5 8L10 12.5"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <button
            type="button"
            disabled={albums.length <= 1}
            onClick={onNextAlbum}
            aria-label="Следующий альбом"
            className="w-10 h-10 rounded-full border-[1.5px] border-[#262320] flex items-center justify-center text-[#1B1816] hover:bg-[#1B1816] hover:text-[#F5EEE6] transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-default disabled:hover:bg-transparent disabled:hover:text-[#1B1816]"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <path
                d="M6 3.5L10.5 8L6 12.5"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
};
