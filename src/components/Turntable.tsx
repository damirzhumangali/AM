import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { Album, RecordStage, TonearmStage, Track, TurntableSpeed } from '../types/vinyl';
import { VinylDisc } from './VinylDisc';

interface TurntableProps {
  album: Album;
  tracks: Track[];
  side: 'A' | 'B';
  recordStage: RecordStage;
  tonearmStage: TonearmStage;
  isSpinning: boolean;
  rpm: TurntableSpeed;
  platterAngleDeg: number;
  currentTrackIndex: number;
  sideProgress: number; // 0..1 across all tracks on active side
  volume: number;
  isMuted: boolean;
  isDraggingRecord: boolean;
  onPlaceRecord: () => void;
  onRemoveRecord: () => void;
  onToggleNeedle: () => void;
  onToggleStart: () => void;
  onSpeedChange: (speed: TurntableSpeed) => void;
  onVolumeChange: (volume: number) => void;
  onGrooveClick: (trackIndex: number, progressInTrack: number) => void;
  onArmScrub: (sideProgress: number) => void;
  onParkArm: () => void;
  dropZoneRef: React.RefObject<HTMLDivElement | null>;
}

const PLINTH_W = 1344;
const PLINTH_H = 882;
const PLATTER_CX = 522;
const PLATTER_CY = 376;
const PLATTER_R = 348;
const GIMBAL_X = 1098;
const GIMBAL_Y = 178;

const ARM_PARKED_DEG = 4;
const ARM_CUED_DEG = 35.5;
const ARM_OUTER_GROOVE_DEG = 37.5;
const ARM_INNER_GROOVE_DEG = 62.5;

export const Turntable: React.FC<TurntableProps> = ({
  album,
  tracks,
  side,
  recordStage,
  tonearmStage,
  isSpinning,
  rpm,
  platterAngleDeg,
  currentTrackIndex,
  sideProgress,
  volume,
  isMuted,
  isDraggingRecord,
  onPlaceRecord,
  onRemoveRecord,
  onToggleNeedle,
  onToggleStart,
  onSpeedChange,
  onVolumeChange,
  onGrooveClick,
  onArmScrub,
  onParkArm,
  dropZoneRef,
}) => {
  const deckRef = useRef<HTMLDivElement>(null);
  const [dragArmAngle, setDragArmAngle] = useState<number | null>(null);
  const [isDraggingVol, setIsDraggingVol] = useState(false);
  const volDragStartRef = useRef<{ y: number; startVol: number } | null>(null);

  const effectiveArmAngle = (() => {
    if (dragArmAngle !== null) return dragArmAngle;
    if (tonearmStage === 'parked') return ARM_PARKED_DEG;
    if (tonearmStage === 'cued') return ARM_CUED_DEG;
    return ARM_OUTER_GROOVE_DEG + sideProgress * (ARM_INNER_GROOVE_DEG - ARM_OUTER_GROOVE_DEG);
  })();

  const isArmLifted = tonearmStage !== 'dropped' || dragArmAngle !== null;

  const handleTonearmPointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (!deckRef.current) return;
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;

    const getAngleFromPointer = (clientX: number, clientY: number) => {
      if (!deckRef.current) return effectiveArmAngle;
      const rect = deckRef.current.getBoundingClientRect();
      const px = ((clientX - rect.left) / rect.width) * PLINTH_W;
      const py = ((clientY - rect.top) / rect.height) * PLINTH_H;
      const dx = px - GIMBAL_X;
      const dy = py - GIMBAL_Y;
      const rawDeg = (Math.atan2(-dx, dy) * 180) / Math.PI - 3.2;
      return Math.max(0, Math.min(64, rawDeg));
    };

    const onMove = (ev: PointerEvent) => {
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) > 6) {
        moved = true;
      }
      if (moved) {
        setDragArmAngle(getAngleFromPointer(ev.clientX, ev.clientY));
      }
    };

    const onUp = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (!moved) {
        setDragArmAngle(null);
        if (recordStage === 'platter') {
          onToggleNeedle();
        }
        return;
      }

      const finalDeg = getAngleFromPointer(ev.clientX, ev.clientY);
      setDragArmAngle(null);
      if (recordStage !== 'platter' || finalDeg < 24) {
        onParkArm();
      } else {
        const clampedProgress = Math.max(
          0,
          Math.min(
            0.98,
            (finalDeg - ARM_OUTER_GROOVE_DEG) / (ARM_INNER_GROOVE_DEG - ARM_OUTER_GROOVE_DEG)
          )
        );
        onArmScrub(clampedProgress);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleVolPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const displayVol = isMuted ? 0 : volume;
    volDragStartRef.current = { y: e.clientY, startVol: displayVol };
    setIsDraggingVol(true);
  };

  useEffect(() => {
    if (!isDraggingVol) return;
    const onMove = (e: PointerEvent) => {
      if (!volDragStartRef.current) return;
      const dy = volDragStartRef.current.y - e.clientY;
      const next = Math.max(0, Math.min(1, volDragStartRef.current.startVol + dy / 140));
      onVolumeChange(next);
    };
    const onUp = () => {
      setIsDraggingVol(false);
      volDragStartRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isDraggingVol, onVolumeChange]);

  const handleVolWheel = useCallback(
    (e: React.WheelEvent) => {
      e.preventDefault();
      const delta = -e.deltaY * 0.0015;
      onVolumeChange(Math.max(0, Math.min(1, (isMuted ? 0 : volume) + delta)));
    },
    [isMuted, onVolumeChange, volume]
  );

  const displayVol = isMuted ? 0 : volume;
  const volAngleDeg = -135 + displayVol * 270;

  const showPlaceHint = recordStage !== 'platter';
  const showDropHint = recordStage === 'platter' && tonearmStage === 'cued' && dragArmAngle === null;

  return (
    <div
      ref={deckRef}
      className="relative w-full select-none"
      style={{
        aspectRatio: `${PLINTH_W} / ${PLINTH_H}`,
        containerType: 'inline-size',
      }}
    >
      {/* Rubber Isolation Feet underneath plinth */}
      <div
        className="absolute -bottom-[2.1%] left-[3.6%] w-[7%] h-[3.6%] rounded-b-xl bg-gradient-to-b from-[#2A2623] to-[#0D0C0B]"
        style={{
          boxShadow: '0 10px 18px rgba(32, 20, 12, 0.45)',
        }}
      />
      <div
        className="absolute -bottom-[2.1%] right-[3.6%] w-[7%] h-[3.6%] rounded-b-xl bg-gradient-to-b from-[#2A2623] to-[#0D0C0B]"
        style={{
          boxShadow: '0 10px 18px rgba(32, 20, 12, 0.45)',
        }}
      />

      {/* Ambient studio cast shadow under turntable */}
      <div
        className="absolute inset-0 rounded-[28px] pointer-events-none"
        style={{
          boxShadow:
            '20px 32px 54px rgba(42, 26, 15, 0.36), 6px 12px 22px rgba(42, 26, 15, 0.24)',
        }}
      />

      {/* Rich Natural Walnut Wood Plinth */}
      <div
        className="absolute inset-0 rounded-[28px] overflow-hidden"
        style={{
          background:
            'linear-gradient(158deg, #834B29 0%, #68371B 34%, #4B2510 72%, #331708 100%)',
          boxShadow:
            'inset 0 2px 2px rgba(255, 224, 194, 0.34), inset 0 -6px 10px rgba(14, 6, 2, 0.72), inset 2px 0 4px rgba(255, 214, 180, 0.2)',
        }}
      >
        {/* Realistic warm horizontal walnut grain */}
        <svg className="absolute inset-0 w-full h-full opacity-[0.65] pointer-events-none" aria-hidden="true">
          <defs>
            <filter id="walnut-wood-grain">
              <feTurbulence type="fractalNoise" baseFrequency="0.008 0.14" numOctaves="4" seed="14" />
              <feColorMatrix
                type="matrix"
                values="0.32 0 0 0 0.16
                        0.17 0 0 0 0.06
                        0.08 0 0 0 0.02
                        0    0 0 0.65 0"
              />
            </filter>
          </defs>
          <rect width="100%" height="100%" filter="url(#walnut-wood-grain)" />
        </svg>

        {/* Subtle natural wood figure highlights */}
        <div
          className="absolute inset-0 opacity-25 pointer-events-none"
          style={{
            backgroundImage:
              'repeating-linear-gradient(1.5deg, rgba(255,215,175,0.12) 0px, rgba(255,215,175,0.12) 1px, transparent 1px, transparent 14px, rgba(22,9,3,0.45) 14px, rgba(22,9,3,0.45) 16px, transparent 16px, transparent 29px)',
          }}
        />
      </div>

      {/* Brushed Champagne Aluminum Top Deck */}
      <div
        className="absolute rounded-[18px] overflow-hidden"
        style={{
          left: '3.2%',
          right: '3.2%',
          top: '4.4%',
          bottom: '5.6%',
          background:
            'linear-gradient(164deg, #E2DBD3 0%, #CEC5BA 38%, #BCB1A5 76%, #ADA195 100%)',
          boxShadow:
            '0 0 0 2px rgba(24, 11, 4, 0.58), inset 0 2px 3px rgba(255, 255, 255, 0.55), inset 0 -3px 5px rgba(52, 39, 28, 0.28)',
        }}
      >
        {/* Brushed metal horizontal fine grain */}
        <svg className="absolute inset-0 w-full h-full opacity-[0.22] pointer-events-none" aria-hidden="true">
          <defs>
            <filter id="brushed-metal">
              <feTurbulence type="fractalNoise" baseFrequency="0.014 0.72" numOctaves="2" seed="3" />
              <feColorMatrix type="saturate" values="0" />
            </filter>
          </defs>
          <rect width="100%" height="100%" filter="url(#brushed-metal)" />
        </svg>

        {/* Soft studio overhead reflection across metal */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(ellipse at 26% 22%, rgba(255, 252, 248, 0.28) 0%, transparent 56%), radial-gradient(ellipse at 82% 84%, rgba(45, 34, 24, 0.14) 0%, transparent 58%)',
          }}
        />

        {/* START Button + 33 / 45 RPM Buttons (bottom-left of deck) */}
        <div
          className="absolute flex items-center"
          style={{
            left: '3.5%',
            bottom: '5.2%',
            gap: '1.25cqw',
          }}
        >
          {/* START tactile 3D orange button */}
          <div className="p-[0.28cqw] rounded-[0.75cqw] bg-[#1C1713] shadow-[inset_0_2px_4px_rgba(0,0,0,0.88),0_1px_0_rgba(255,255,255,0.38)]">
            <button
              type="button"
              onClick={onToggleStart}
              aria-label={isSpinning ? 'Остановить вращение' : 'Запустить проигрыватель'}
              className={`relative flex items-center justify-center rounded-[0.52cqw] font-bold tracking-[0.04em] text-[#1D1510] transition-transform duration-100 cursor-pointer ${
                isSpinning ? 'translate-y-[2px]' : 'hover:brightness-105 active:translate-y-[2.5px]'
              }`}
              style={{
                width: '6.8cqw',
                height: '4.35cqw',
                fontSize: 'max(10px, 1.12cqw)',
                background: isSpinning
                  ? 'linear-gradient(180deg, #F66920 0%, #DF510B 100%)'
                  : 'linear-gradient(180deg, #FD722B 0%, #EE5A10 72%, #CF4604 100%)',
                boxShadow: isSpinning
                  ? '0 0.14cqw 0 #8F2F02, inset 0 1px 1px rgba(255,235,215,0.45)'
                  : '0 0.38cqw 0 #9D3402, 0 0.55cqw 0.9cqw rgba(0,0,0,0.38), inset 0 1.5px 1px rgba(255,238,222,0.52)',
              }}
            >
              START
            </button>
          </div>

          {/* Hairline vertical groove */}
          <div className="w-[1px] bg-[#5E544C]/45 self-stretch my-[0.35cqw]" />

          {/* 33 & 45 RPM tactile square buttons */}
          <div className="relative flex items-end" style={{ gap: '0.85cqw' }}>
            <div
              className="absolute left-[0.2cqw] flex items-center gap-[0.3cqw] opacity-75 pointer-events-none"
              style={{ top: '-1.2cqw' }}
              aria-hidden="true"
            >
              <span
                className={`inline-block rounded-full transition-colors ${
                  isSpinning ? 'bg-[#F05B0E] shadow-[0_0_6px_#F05B0E]' : 'bg-[#6F665D]'
                }`}
                style={{ width: '0.45cqw', height: '0.45cqw' }}
              />
              <svg viewBox="0 0 12 12" fill="none" style={{ width: '0.85cqw', height: '0.85cqw' }}>
                <circle cx="6" cy="6" r="4" stroke="#4D453E" strokeWidth="1.2" />
                <path d="M6 2V6L8.5 7.5" stroke="#4D453E" strokeWidth="1.2" strokeLinecap="round" />
              </svg>
            </div>

            {([33, 45] as const).map((speedOption) => {
              const active = rpm === speedOption;
              return (
                <div
                  key={speedOption}
                  className="p-[0.2cqw] rounded-[0.58cqw] bg-[#3A332D]/80 shadow-[inset_0_1px_2px_rgba(0,0,0,0.55),0_1px_0_rgba(255,255,255,0.42)]"
                >
                  <button
                    type="button"
                    onClick={() => onSpeedChange(speedOption)}
                    aria-label={`Скорость ${speedOption} оборотов`}
                    aria-pressed={active}
                    className={`relative flex flex-col items-center justify-center rounded-[0.44cqw] transition-all duration-100 cursor-pointer ${
                      active ? 'translate-y-[1.2px]' : 'hover:brightness-105 active:translate-y-[1.8px]'
                    }`}
                    style={{
                      width: '4.1cqw',
                      height: '3.75cqw',
                      background:
                        'linear-gradient(180deg, #EFE9E1 0%, #D8CFC5 76%, #BDB3A8 100%)',
                      boxShadow: active
                        ? '0 0.12cqw 0 #897F75, inset 0 1px 1px rgba(255,255,255,0.75)'
                        : '0 0.28cqw 0 #897F75, 0 0.35cqw 0.55cqw rgba(0,0,0,0.28), inset 0 1px 1px rgba(255,255,255,0.8)',
                    }}
                  >
                    <span
                      className={`rounded-full mb-[0.22cqw] transition-all ${
                        active
                          ? 'bg-[#F05B0E] shadow-[0_0_5px_rgba(240,91,14,0.85)]'
                          : 'bg-[#5E5852]'
                      }`}
                      style={{ width: '0.44cqw', height: '0.44cqw' }}
                    />
                    <span
                      className="font-bold text-[#1D1916] leading-none"
                      style={{ fontSize: 'max(10px, 1.05cqw)' }}
                    >
                      {speedOption}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Sculpted Machined Rotary Volume Knob (VOL) bottom-right */}
        <div
          className="absolute flex flex-col items-center"
          style={{
            right: '4.8%',
            bottom: '4.4%',
            width: '10.6cqw',
          }}
        >
          <div
            className="relative w-full aspect-square flex items-center justify-center cursor-ns-resize"
            onPointerDown={handleVolPointerDown}
            onWheel={handleVolWheel}
            title="Потяните вверх/вниз или прокрутите колесо для громкости"
          >
            {/* Outer radial ticks matching reference dial */}
            <svg viewBox="0 0 150 150" className="absolute inset-0 w-full h-full pointer-events-none">
              {Array.from({ length: 29 }).map((_, idx) => {
                const deg = -135 + (idx / 28) * 270;
                const rad = ((deg - 90) * Math.PI) / 180;
                const isMajor = idx % 7 === 0;
                const r1 = isMajor ? 58 : 60;
                const r2 = 64.5;
                return (
                  <line
                    key={idx}
                    x1={75 + r1 * Math.cos(rad)}
                    y1={75 + r1 * Math.sin(rad)}
                    x2={75 + r2 * Math.cos(rad)}
                    y2={75 + r2 * Math.sin(rad)}
                    stroke="#2B2520"
                    strokeWidth={isMajor ? 1.6 : 0.95}
                    opacity={isMajor ? 0.88 : 0.65}
                    strokeLinecap="round"
                  />
                );
              })}
              <circle cx="31" cy="119" r="2.2" fill="#231F1C" />
              <circle cx="119" cy="119" r="2.2" fill="#231F1C" />
            </svg>

            {/* 3D Cylindrical Knurled Body + Conical Brushed Cap */}
            <div className="relative w-[64%] h-[64%]">
              {/* Recessed knob shadow well */}
              <div
                className="absolute inset-x-[-2%] top-[4%] bottom-[-16%] rounded-full pointer-events-none"
                style={{
                  background: 'radial-gradient(circle, rgba(20,14,10,0.55) 58%, transparent 74%)',
                  filter: 'blur(2px)',
                }}
              />
              {/* Cylindrical vertical-fluted skirt (NO protruding conic spokes!) */}
              <div
                className="absolute inset-x-0 top-[14%] bottom-[-14%] rounded-full overflow-hidden"
                style={{
                  background:
                    'repeating-linear-gradient(90deg, #524A43 0px, #524A43 1.5px, #CFC6BC 1.5px, #CFC6BC 3px, #7A7067 3px, #7A7067 4.2px)',
                  boxShadow:
                    'inset 0 -4px 8px rgba(0,0,0,0.58), inset 10px 0 12px rgba(25,18,12,0.45), inset -10px 0 12px rgba(25,18,12,0.45), 0 4px 10px rgba(20,13,8,0.45)',
                }}
              />
              {/* Top radial brushed aluminum face */}
              <div
                className="relative w-full h-full rounded-full overflow-hidden"
                style={{
                  background:
                    'conic-gradient(from 25deg, #F6F0E9 0deg, #ABA095 62deg, #EFE9E2 138deg, #8E8378 216deg, #E8E1D9 300deg, #F6F0E9 360deg)',
                  boxShadow:
                    '0 0 0 1px rgba(42,34,28,0.5), inset 0 1.5px 2px rgba(255,255,255,0.9), inset 0 -1.5px 2px rgba(45,38,32,0.42)',
                }}
              >
                <div
                  className="absolute inset-0 transition-transform duration-75"
                  style={{ transform: `rotate(${volAngleDeg}deg)` }}
                >
                  <div className="mx-auto mt-[8%] w-[2.5px] h-[27%] rounded-full bg-[#1C1815]" />
                </div>
              </div>
            </div>
          </div>

          <span
            className="mt-[2%] font-semibold tracking-[0.06em] text-[#221D19]"
            style={{ fontSize: 'max(9px, 0.96cqw)' }}
          >
            VOL
          </span>
        </div>
      </div>

      {/* Heavy Cast Platter & Slipmat */}
      <div
        ref={dropZoneRef}
        onClick={() => {
          if (recordStage !== 'platter') {
            onPlaceRecord();
          }
        }}
        className={`absolute rounded-full ${recordStage !== 'platter' ? 'cursor-pointer' : ''}`}
        style={{
          left: `${((PLATTER_CX - PLATTER_R) / PLINTH_W) * 100}%`,
          top: `${((PLATTER_CY - PLATTER_R) / PLINTH_H) * 100}%`,
          width: `${((PLATTER_R * 2) / PLINTH_W) * 100}%`,
          height: `${((PLATTER_R * 2) / PLINTH_H) * 100}%`,
        }}
      >
        {/* Soft recessed platter well & thick cylindrical skirt shadow */}
        <div
          className="absolute inset-[-0.6%] rounded-full pointer-events-none"
          style={{
            boxShadow:
              '0 10px 0 rgba(70, 62, 55, 0.65), 4px 18px 30px rgba(15, 10, 6, 0.52), inset 0 2px 6px rgba(0,0,0,0.45)',
          }}
        />

        {/* Fine Micro-Knurled Machined Aluminum Rim */}
        <div
          className="absolute inset-0 rounded-full will-change-transform"
          style={{
            transform: `rotate(${platterAngleDeg}deg)`,
            background:
              'repeating-conic-gradient(from 0deg, #DBD4CC 0deg 0.36deg, #988F86 0.36deg 0.72deg, #EFE9E2 0.72deg 1.08deg, #7C746B 1.08deg 1.44deg)',
            boxShadow:
              'inset 0 2px 3px rgba(255,255,255,0.68), inset 0 -3px 5px rgba(25,20,16,0.62)',
          }}
        />

        {/* Matte Black Rubber Slipmat */}
        <div
          className="absolute rounded-full overflow-hidden"
          style={{
            inset: '2.0%',
            background:
              'radial-gradient(circle at 42% 36%, #232221 0%, #161615 58%, #0E0E0D 100%)',
            boxShadow: 'inset 0 2px 8px rgba(0,0,0,0.88), 0 0 0 1px rgba(255,255,255,0.1)',
          }}
        >
          <div className="absolute inset-[13%] rounded-full border border-white/[0.06] pointer-events-none" />
          <div className="absolute inset-[25%] rounded-full border border-white/[0.05] pointer-events-none" />
          <div className="absolute inset-[36%] rounded-full border border-black/85 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] pointer-events-none" />
        </div>

        {/* Placed 12" Vinyl Disc */}
        {recordStage === 'platter' && (
          <div
            className="absolute transition-all duration-300 ease-out"
            style={{
              inset: '2.4%',
            }}
          >
            <VinylDisc
              album={album}
              tracks={tracks}
              side={side}
              rpm={rpm}
              rotationDeg={platterAngleDeg}
              currentTrackIndex={currentTrackIndex}
              interactiveGrooves
              onGrooveClick={onGrooveClick}
              className="w-full h-full"
            />
          </div>
        )}

        {/* Remove record pill when stopped */}
        {recordStage === 'platter' && tonearmStage === 'parked' && !isSpinning && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRemoveRecord();
            }}
            title="Убрать пластинку обратно в конверт"
            className="absolute top-[5%] left-[12%] z-20 rounded-full bg-black/55 hover:bg-black/80 text-[#F4EFE9] text-[11px] font-medium px-2.5 py-1 opacity-0 hover:opacity-100 focus:opacity-100 transition-opacity backdrop-blur-sm cursor-pointer"
          >
            Снять пластинку
          </button>
        )}

        {/* Dashed Drop Zone Ring */}
        {showPlaceHint && (
          <div
            className={`absolute inset-0 flex items-center justify-center pointer-events-none transition-transform duration-200 ${
              isDraggingRecord ? 'scale-110' : 'scale-100'
            }`}
          >
            <div
              className={`rounded-full border-2 border-dashed transition-colors duration-200 ${
                isDraggingRecord
                  ? 'border-[#FF6A1A] bg-[#F05B0E]/15'
                  : 'border-[#F05B0E] bg-[#F05B0E]/[0.04]'
              }`}
              style={{
                width: '19.5%',
                height: '19.5%',
                boxShadow: isDraggingRecord
                  ? '0 0 24px rgba(240, 91, 14, 0.45)'
                  : '0 0 12px rgba(240, 91, 14, 0.18)',
              }}
            />
          </div>
        )}

        {/* Stainless Steel Center Spindle */}
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full pointer-events-none z-10"
          style={{
            width: '3.4%',
            height: '3.4%',
            background:
              'radial-gradient(circle at 34% 32%, #FFFFFF 0%, #D2CBC3 38%, #776E66 78%, #47413B 100%)',
            boxShadow: '2px 4px 6px rgba(0,0,0,0.65), 0 0 0 1px rgba(0,0,0,0.35)',
          }}
        />
      </div>

      {/* Onboarding Tooltip: "Положи пластинку" */}
      {showPlaceHint && (
        <div className="absolute inset-0 pointer-events-none z-20">
          <svg viewBox={`0 0 ${PLINTH_W} ${PLINTH_H}`} className="w-full h-full overflow-visible">
            <defs>
              <marker
                id="orange-arrow-head"
                markerWidth="8"
                markerHeight="8"
                refX="5"
                refY="4"
                orient="auto"
              >
                <path d="M0,0.8 L6.5,4 L0,7.2 Z" fill="#F05B0E" />
              </marker>
            </defs>
            <path
              d="M -60 412 Q 185 312, 460 368"
              fill="none"
              stroke="#F05B0E"
              strokeWidth="3.5"
              strokeDasharray="8 7"
              strokeLinecap="round"
              markerEnd="url(#orange-arrow-head)"
            />
          </svg>

          <button
            type="button"
            onClick={onPlaceRecord}
            className="pointer-events-auto absolute -translate-x-1/2 rounded-full bg-[#1C1B1A]/92 text-[#F7F3EE] font-medium tracking-tight shadow-[0_8px_20px_rgba(0,0,0,0.28)] border border-white/10 hover:bg-[#1C1B1A] transition-transform hover:scale-[1.03] cursor-pointer whitespace-nowrap"
            style={{
              left: `${(PLATTER_CX / PLINTH_W) * 100}%`,
              top: '23.8%',
              fontSize: 'max(11px, 1.12cqw)',
              padding: 'max(5px, 0.45cqw) max(12px, 1.25cqw)',
            }}
          >
            Положи пластинку
          </button>
        </div>
      )}

      {/* Articulated S-Shaped Tonearm Assembly */}
      <svg
        viewBox={`0 0 ${PLINTH_W} ${PLINTH_H}`}
        className="absolute inset-0 w-full h-full pointer-events-none overflow-visible z-30"
      >
        <defs>
          <radialGradient id="gimbal-base" cx="42%" cy="36%" r="62%">
            <stop offset="0%" stopColor="#F2EDE6" />
            <stop offset="52%" stopColor="#BDB4AA" />
            <stop offset="88%" stopColor="#857C73" />
            <stop offset="100%" stopColor="#6B625A" />
          </radialGradient>
          <linearGradient id="gimbal-cap-conic" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#F7F2EC" />
            <stop offset="28%" stopColor="#B8AFA5" />
            <stop offset="54%" stopColor="#F2EDE6" />
            <stop offset="82%" stopColor="#8A8178" />
            <stop offset="100%" stopColor="#DFD8CF" />
          </linearGradient>
          <linearGradient id="chrome-arm" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#68615A" />
            <stop offset="26%" stopColor="#F8F4EE" />
            <stop offset="55%" stopColor="#B5ACA2" />
            <stop offset="84%" stopColor="#F2EDE6" />
            <stop offset="100%" stopColor="#58514B" />
          </linearGradient>
          <linearGradient id="counterweight-grad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#58514B" />
            <stop offset="26%" stopColor="#F3EEE7" />
            <stop offset="60%" stopColor="#9A9188" />
            <stop offset="86%" stopColor="#EAE4DC" />
            <stop offset="100%" stopColor="#4C4640" />
          </linearGradient>
          <filter id="arm-shadow" x="-30%" y="-20%" width="160%" height="160%">
            <feDropShadow
              dx={isArmLifted ? 16 : 6}
              dy={isArmLifted ? 22 : 9}
              stdDeviation={isArmLifted ? 9 : 4.5}
              floodColor="#1B120C"
              floodOpacity={isArmLifted ? 0.36 : 0.44}
            />
          </filter>
          <marker
            id="needle-arrow-head"
            markerWidth="7"
            markerHeight="7"
            refX="4.5"
            refY="3.5"
            orient="auto"
          >
            <path d="M0,0.7 L5.8,3.5 L0,6.3 Z" fill="#F05B0E" />
          </marker>
        </defs>

        {/* Sleek Tonearm Rest Stand aligned directly beneath parked arm shaft */}
        <g transform="translate(1078, 444)">
          <circle cx="2" cy="4" r="14" fill="rgba(16,11,7,0.32)" />
          <circle cx="0" cy="0" r="13" fill="url(#gimbal-base)" stroke="#554E47" strokeWidth="1.2" />
          <rect x="-7" y="-11" width="14" height="22" rx="4" fill="#1D1B1A" stroke="#3D3834" strokeWidth="1" />
          <path d="M -5 -4 L -5 6 L 5 6 L 5 -4" fill="none" stroke="#34302D" strokeWidth="2.5" strokeLinecap="round" />
        </g>

        {/* Fixed Gimbal Mounting Flange + 4 Screws */}
        <g transform={`translate(${GIMBAL_X}, ${GIMBAL_Y})`}>
          <circle cx="4" cy="8" r="95" fill="rgba(16,11,7,0.35)" />
          <circle cx="0" cy="0" r="92" fill="url(#gimbal-base)" stroke="#5C544C" strokeWidth="1.5" />
          <circle cx="0" cy="0" r="89" fill="none" stroke="rgba(255,255,255,0.48)" strokeWidth="1.1" />
          {[
            [-74, 0],
            [74, 0],
            [0, -74],
            [0, 74],
          ].map(([sx, sy], i) => (
            <g key={i} transform={`translate(${sx}, ${sy})`}>
              <circle cx="0" cy="0" r="5.5" fill="#8C837A" stroke="#3B352F" strokeWidth="1" />
              <line x1="-2.8" y1="-2.8" x2="2.8" y2="2.8" stroke="#2B2622" strokeWidth="1.2" />
            </g>
          ))}
          <circle cx="0" cy="0" r="56" fill="#272421" />
          <circle cx="0" cy="0" r="51" fill="url(#gimbal-base)" />

          {/* Cueing Lever */}
          <g
            className="pointer-events-auto cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              if (recordStage === 'platter') onToggleNeedle();
            }}
          >
            <rect
              x="36"
              y="-14"
              width="20"
              height="28"
              rx="6"
              fill="#1E1C1B"
              stroke="#4C4641"
              strokeWidth="1"
            />
            <rect
              x="43"
              y={isArmLifted ? -52 : 6}
              width="9"
              height={isArmLifted ? 46 : 62}
              rx="4.5"
              fill="#181615"
              stroke="#3E3935"
              strokeWidth="1"
            />
          </g>
        </g>

        {/* Rotating S-Shaped Tonearm Group */}
        <g
          transform={`translate(${GIMBAL_X}, ${GIMBAL_Y}) rotate(${effectiveArmAngle})`}
          style={{
            transition: dragArmAngle !== null ? 'none' : 'transform 520ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          filter="url(#arm-shadow)"
          className="pointer-events-auto cursor-grab active:cursor-grabbing"
          onPointerDown={handleTonearmPointerDown}
        >
          {/* Rear Counterweight */}
          <rect x="-12" y="-70" width="24" height="58" rx="4" fill="#24211F" />
          <rect
            x="-32"
            y="-128"
            width="64"
            height="68"
            rx="10"
            fill="url(#counterweight-grad)"
            stroke="#4D4741"
            strokeWidth="1.2"
          />
          <line x1="-32" y1="-82" x2="32" y2="-82" stroke="#2D2926" strokeWidth="2.5" />
          <line x1="-32" y1="-116" x2="32" y2="-116" stroke="rgba(255,255,255,0.45)" strokeWidth="1" />

          {/* Brushed Gimbal Cap */}
          <circle cx="0" cy="0" r="35" fill="url(#gimbal-cap-conic)" stroke="#4C4640" strokeWidth="1.4" />
          <circle cx="0" cy="0" r="33" fill="none" stroke="rgba(255,255,255,0.58)" strokeWidth="1" />

          {/* S-Shaped Chrome Tonearm Tube */}
          <path
            d="M 0 28 C 0 120, 4 210, -2 278 C -8 332, -20 356, -19 384"
            fill="none"
            stroke="url(#chrome-arm)"
            strokeWidth="15"
            strokeLinecap="round"
          />
          <path
            d="M -2 28 C -2 120, 2 210, -4 278 C -10 332, -22 356, -21 384"
            fill="none"
            stroke="rgba(255,255,255,0.58)"
            strokeWidth="3"
            strokeLinecap="round"
          />

          {/* Headshell Collar */}
          <g transform="translate(-19, 384) rotate(5)">
            <rect
              x="-11"
              y="-12"
              width="22"
              height="26"
              rx="3"
              fill="url(#counterweight-grad)"
              stroke="#4A443E"
              strokeWidth="1"
            />
          </g>

          {/* Slotted Black Headshell + Finger Lift + Orange Cartridge */}
          <g transform="translate(-21, 402) rotate(6)">
            <path
              d="M 16 42 L 32 45 C 37 46, 38 52, 32 54 L 15 51 Z"
              fill="#1E1D1C"
              stroke="#4E4A47"
              strokeWidth="1"
            />
            <rect
              x="-18"
              y="0"
              width="36"
              height="68"
              rx="5"
              fill="#1B1A19"
              stroke="#3B3835"
              strokeWidth="1.2"
            />
            <rect x="-11" y="14" width="8" height="14" rx="2" fill="#0B0B0A" />
            <rect x="3" y="14" width="8" height="14" rx="2" fill="#0B0B0A" />
            <rect x="-11" y="33" width="8" height="14" rx="2" fill="#0B0B0A" />
            <rect x="3" y="33" width="8" height="14" rx="2" fill="#0B0B0A" />
            <circle cx="-8" cy="56" r="3.6" fill="#DDD7D0" stroke="#4D4844" strokeWidth="0.9" />
            <circle cx="8" cy="56" r="3.6" fill="#DDD7D0" stroke="#4D4844" strokeWidth="0.9" />

            <path
              d="M -13 68 L 13 68 L 11 91 L 0 96 L -11 91 Z"
              fill="#F05B0E"
              stroke="#A93802"
              strokeWidth="1.2"
            />
            <circle cx="0" cy="79" r="5" fill="none" stroke="#1E140E" strokeWidth="1.1" />
            <path d="M 0 75.5 L 3.2 81.5 L -3.2 81.5 Z" fill="#1E140E" />
            <circle cx="0" cy="95.5" r="2" fill="#EAE4DD" />

            {showDropHint && (
              <g className="pointer-events-none">
                <circle
                  cx="28"
                  cy="50"
                  r="17"
                  fill="none"
                  stroke="#F05B0E"
                  strokeWidth="2.2"
                  opacity="0.9"
                />
                <circle
                  cx="28"
                  cy="50"
                  r="10"
                  fill="rgba(240, 91, 14, 0.2)"
                  stroke="#F05B0E"
                  strokeWidth="2"
                  className="animate-ping origin-center"
                  style={{ transformBox: 'fill-box' }}
                />
                <circle cx="28" cy="50" r="6" fill="#F05B0E" />
                <path
                  d="M -18 98 Q -48 118, -86 110"
                  fill="none"
                  stroke="#F05B0E"
                  strokeWidth="3.5"
                  strokeDasharray="7 6"
                  strokeLinecap="round"
                  markerEnd="url(#needle-arrow-head)"
                />
              </g>
            )}
          </g>
        </g>
      </svg>

      {/* "Опусти иглу" dark pill prompt */}
      {showDropHint && (
        <button
          type="button"
          onClick={onToggleNeedle}
          className="absolute z-40 rounded-full bg-[#1C1B1A]/92 text-[#F7F3EE] font-medium tracking-tight shadow-[0_8px_20px_rgba(0,0,0,0.3)] border border-white/10 hover:bg-[#1C1B1A] transition-transform hover:scale-[1.03] cursor-pointer whitespace-nowrap"
          style={{
            left: '65.8%',
            top: '55.5%',
            fontSize: 'max(11px, 1.12cqw)',
            padding: 'max(5px, 0.45cqw) max(12px, 1.25cqw)',
          }}
        >
          Опусти иглу
        </button>
      )}
    </div>
  );
};
