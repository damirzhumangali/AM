import React, { useId, useMemo, useRef } from 'react';
import { formatTime } from '../data/albums';
import type { Album, Track, TurntableSpeed } from '../types/vinyl';

interface VinylDiscProps {
  album: Album;
  tracks: Track[];
  side: 'A' | 'B';
  rpm: TurntableSpeed;
  rotationDeg: number;
  currentTrackIndex?: number;
  interactiveGrooves?: boolean;
  onGrooveClick?: (trackIndex: number, progressInTrack: number) => void;
  className?: string;
}

const OUTER_GROOVE_R = 327;
const INNER_GROOVE_R = 148;
const LABEL_R = 122;

export const VinylDisc: React.FC<VinylDiscProps> = ({
  album,
  tracks,
  side,
  rotationDeg,
  currentTrackIndex,
  interactiveGrooves = false,
  onGrooveClick,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const discRef = useRef<HTMLDivElement>(null);

  const trackBands = useMemo(() => {
    const totalDur = Math.max(1, tracks.reduce((acc, t) => acc + t.duration, 0));
    const span = OUTER_GROOVE_R - INNER_GROOVE_R;
    let cursor = OUTER_GROOVE_R;

    return tracks.map((track, idx) => {
      const bandWidth = (track.duration / totalDur) * span;
      const rOuter = cursor;
      const rInner = cursor - bandWidth;
      cursor = rInner;
      return {
        index: idx,
        track,
        rOuter,
        rInner,
      };
    });
  }, [tracks]);

  // Dense authentic microgrooves with darker quiet lead-in track separators
  const grooveCircles = useMemo(() => {
    const rings: { r: number; stroke: string; width: number }[] = [];
    for (let r = INNER_GROOVE_R + 2; r <= OUTER_GROOVE_R; r += 2.2) {
      const isBandGap = trackBands.some((b, i) => i > 0 && Math.abs(r - b.rOuter) < 1.6);
      if (isBandGap) {
        rings.push({ r, stroke: 'rgba(0,0,0,0.96)', width: 1.9 });
      } else {
        const mod = Math.round(r * 13) % 7;
        const opacity = mod === 0 ? 0.08 : mod === 3 ? 0.045 : 0.018;
        rings.push({
          r,
          stroke: `rgba(255,255,255,${opacity})`,
          width: mod === 0 ? 0.65 : 0.4,
        });
      }
    }
    return rings;
  }, [trackBands]);

  const artistLines = useMemo(() => {
    const upper = album.artist.toUpperCase();
    const parts = upper.split(' ');
    if (parts.length >= 2 && upper.length > 10) {
      const mid = Math.ceil(parts.length / 2);
      return [parts.slice(0, mid).join(' '), parts.slice(mid).join(' ')];
    }
    return [upper];
  }, [album.artist]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactiveGrooves || !onGrooveClick || !discRef.current) return;
    const rect = discRef.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    const normR = (Math.hypot(dx, dy) / (rect.width / 2)) * 340;

    if (normR < INNER_GROOVE_R - 6 || normR > OUTER_GROOVE_R + 10) {
      return;
    }

    const clampedR = Math.max(INNER_GROOVE_R + 0.5, Math.min(OUTER_GROOVE_R - 0.5, normR));
    const band =
      trackBands.find((b) => clampedR <= b.rOuter && clampedR >= b.rInner) ??
      trackBands[trackBands.length - 1];

    if (band) {
      const prog = Math.max(
        0,
        Math.min(0.96, (band.rOuter - clampedR) / Math.max(1, band.rOuter - band.rInner))
      );
      e.stopPropagation();
      onGrooveClick(band.index, prog);
    }
  };

  return (
    <div
      ref={discRef}
      onPointerDown={handlePointerDown}
      className={`relative select-none rounded-full ${
        interactiveGrooves ? 'cursor-pointer' : ''
      } ${className}`}
      style={{
        aspectRatio: '1 / 1',
      }}
    >
      {/* Rotating vinyl body + paper center label */}
      <div
        className="absolute inset-0 rounded-full will-change-transform"
        style={{
          transform: `rotate(${rotationDeg}deg)`,
        }}
      >
        <svg viewBox="0 0 680 680" className="w-full h-full block overflow-visible">
          <defs>
            <radialGradient id={`vinyl-base-${uid}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#090909" />
              <stop offset="38%" stopColor="#121212" />
              <stop offset="76%" stopColor="#0C0C0C" />
              <stop offset="96.5%" stopColor="#1B1B1B" />
              <stop offset="100%" stopColor="#060606" />
            </radialGradient>

            <mask id={`spindle-hole-${uid}`}>
              <rect width="680" height="680" fill="white" />
              <circle cx="340" cy="340" r="11.5" fill="black" />
            </mask>

            <radialGradient id={`label-paper-${uid}`} cx="40%" cy="34%" r="70%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.14" />
              <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.18" />
            </radialGradient>
          </defs>

          <g mask={`url(#spindle-hole-${uid})`}>
            {/* Outer vinyl body */}
            <circle cx="340" cy="340" r="339" fill={`url(#vinyl-base-${uid})`} />
            <circle
              cx="340"
              cy="340"
              r="337.5"
              fill="none"
              stroke="rgba(255,255,255,0.16)"
              strokeWidth="1.2"
            />
            <circle
              cx="340"
              cy="340"
              r="332"
              fill="none"
              stroke="rgba(0,0,0,0.88)"
              strokeWidth="2.5"
            />

            {/* Fine microgrooves */}
            {grooveCircles.map((g, i) => (
              <circle
                key={i}
                cx="340"
                cy="340"
                r={g.r}
                fill="none"
                stroke={g.stroke}
                strokeWidth={g.width}
              />
            ))}

            {/* Run-out deadwax area */}
            <circle cx="340" cy="340" r="142" fill="none" stroke="rgba(255,255,255,0.045)" strokeWidth="0.8" />
            <circle cx="340" cy="340" r="134" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="0.8" />
            <circle cx="340" cy="340" r="126.5" fill="none" stroke="rgba(0,0,0,0.92)" strokeWidth="4" />

            {/* Subtle rotating dust specs so spin feels tactile */}
            <circle cx="535" cy="215" r="0.9" fill="rgba(255,255,255,0.1)" />
            <circle cx="152" cy="452" r="0.8" fill="rgba(255,255,255,0.08)" />

            {/* Center Paper Label */}
            <circle cx="340" cy="340" r={LABEL_R} fill={album.labelColor} />
            <circle cx="340" cy="340" r={LABEL_R} fill={`url(#label-paper-${uid})`} />
            <circle
              cx="340"
              cy="340"
              r={LABEL_R - 1.2}
              fill="none"
              stroke="rgba(0,0,0,0.25)"
              strokeWidth="2"
            />
            {/* Authentic pressed die-cut ridge near spindle */}
            <circle
              cx="340"
              cy="340"
              r="34"
              fill="none"
              stroke={album.labelRingColor || 'rgba(0,0,0,0.2)'}
              strokeWidth="2.4"
            />
            <circle
              cx="340"
              cy="340"
              r="14.5"
              fill="none"
              stroke="rgba(0,0,0,0.32)"
              strokeWidth="1.5"
            />

            {/* Side Letter */}
            <text
              x="340"
              y="268"
              textAnchor="middle"
              fill={album.labelTextColor}
              fontFamily="'Plus Jakarta Sans', sans-serif"
              fontWeight="800"
              fontSize="37"
            >
              {side}
            </text>

            {/* Left Artist */}
            <g
              fill={album.labelTextColor}
              fontFamily="'Inter', sans-serif"
              fontWeight="700"
              fontSize="10.2"
              letterSpacing="0.2"
            >
              {artistLines.map((line, idx) => (
                <text key={idx} x="239" y={313 + idx * 12}>
                  {line}
                </text>
              ))}
            </g>

            {/* Right Album / Side / RPM */}
            <g fill={album.labelTextColor} fontFamily="'Inter', sans-serif" textAnchor="start">
              <text x="392" y="307" fontWeight="700" fontSize="10.5">
                {album.title.length > 14 ? `${album.title.slice(0, 12)}…` : album.title}
              </text>
              <text x="392" y="320" fontWeight="600" fontSize="9.2" opacity="0.9">
                SIDE {side}
              </text>
              <text x="392" y="332" fontWeight="600" fontSize="9.2" opacity="0.9">
                {album.rpmDefault === 45 ? '45 RPM' : '33⅓ RPM'}
              </text>
            </g>

            {/* Tracklist on lower half of label */}
            <g fill={album.labelTextColor} fontFamily="'Inter', sans-serif" fontSize="8.8" fontWeight="600">
              {tracks.slice(0, 6).map((t, idx) => {
                const y = 371 + idx * 11.8;
                const shortTitle = t.title.length > 21 ? `${t.title.slice(0, 19)}…` : t.title;
                return (
                  <g key={t.id} opacity={currentTrackIndex === idx ? 1 : 0.88}>
                    <text x="271" y={y} textAnchor="start">
                      {idx + 1}. {shortTitle}
                    </text>
                    <text x="410" y={y} textAnchor="end" style={{ fontVariantNumeric: 'tabular-nums' }}>
                      {formatTime(t.duration)}
                    </text>
                  </g>
                );
              })}
            </g>
          </g>
        </svg>
      </div>

      {/* Stationary Smooth Anisotropic Studio Sheen (soft conical gradients — NO harsh polygon edges!) */}
      <div
        className="absolute inset-0 rounded-full pointer-events-none"
        style={{
          maskImage: 'radial-gradient(circle, transparent 36%, black 38.5%, black 98%, transparent 100%)',
          WebkitMaskImage:
            'radial-gradient(circle, transparent 36%, black 38.5%, black 98%, transparent 100%)',
          background: `conic-gradient(
            from 0deg at 50% 50%,
            rgba(255,255,255,0) 0deg,
            rgba(255,255,255,0.03) 35deg,
            rgba(255,255,255,0.22) 128deg,
            rgba(255,255,255,0.34) 144deg,
            rgba(255,255,255,0.14) 162deg,
            rgba(255,255,255,0.02) 190deg,
            rgba(255,255,255,0) 235deg,
            rgba(255,255,255,0.03) 280deg,
            rgba(255,255,255,0.26) 318deg,
            rgba(255,255,255,0.38) 334deg,
            rgba(255,255,255,0.14) 350deg,
            rgba(255,255,255,0) 360deg
          )`,
        }}
      />

      {/* Secondary soft studio rim specular */}
      <div
        className="absolute inset-0 rounded-full pointer-events-none"
        style={{
          boxShadow:
            'inset 1.5px 2px 3px rgba(255,255,255,0.18), inset -2px -3px 5px rgba(0,0,0,0.65)',
        }}
      />
    </div>
  );
};
