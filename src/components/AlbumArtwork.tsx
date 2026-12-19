import React, { useId } from 'react';
import type { Album } from '../types/vinyl';

interface AlbumArtworkProps {
  album: Album;
  className?: string;
}

/**
 * Physical 12" LP cardboard jacket overlay:
 * - Matte paper fiber micro-grain
 * - Circular vinyl ring-wear from the record stored inside
 * - Spine fold crease on the left edge
 * - Worn/scuffed kraft-paper edges and corners
 */
const PhysicalSleeveOverlay: React.FC<{ wearIntensity?: number }> = ({
  wearIntensity = 1,
}) => {
  const uid = useId().replace(/:/g, '');
  return (
  <svg
    viewBox="0 0 400 400"
    className="absolute inset-0 w-full h-full pointer-events-none"
    aria-hidden="true"
  >
    <defs>
      <filter id={`paper-grain-${uid}`}>
        <feTurbulence
          type="fractalNoise"
          baseFrequency="0.78"
          numOctaves="3"
          seed="11"
          stitchTiles="stitch"
        />
        <feColorMatrix type="saturate" values="0" />
        <feComponentTransfer>
          <feFuncA type="linear" slope="0.085" />
        </feComponentTransfer>
      </filter>

      <radialGradient id={`ring-wear-${uid}`} cx="50.5%" cy="50%" r="49%">
        <stop offset="84%" stopColor="rgba(255,255,255,0)" />
        <stop offset="89%" stopColor={`rgba(245,236,222,${0.065 * wearIntensity})`} />
        <stop offset="93%" stopColor={`rgba(245,236,222,${0.12 * wearIntensity})`} />
        <stop offset="96%" stopColor={`rgba(20,16,12,${0.18 * wearIntensity})`} />
        <stop offset="100%" stopColor="rgba(255,255,255,0)" />
      </radialGradient>

      <linearGradient id={`spine-fold-${uid}`} x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="rgba(255,245,232,0.2)" />
        <stop offset="1.5%" stopColor="rgba(0,0,0,0.42)" />
        <stop offset="3%" stopColor="rgba(255,245,232,0.1)" />
        <stop offset="5%" stopColor="rgba(0,0,0,0)" />
      </linearGradient>

      <radialGradient id={`corner-vignette-${uid}`} cx="48%" cy="46%" r="72%">
        <stop offset="65%" stopColor="rgba(0,0,0,0)" />
        <stop offset="94%" stopColor="rgba(0,0,0,0.2)" />
        <stop offset="100%" stopColor="rgba(0,0,0,0.34)" />
      </radialGradient>
    </defs>

    {/* Paper fiber surface */}
    <rect width="400" height="400" filter={`url(#paper-grain-${uid})`} opacity="0.72" />

    {/* Top-left studio ambient falloff */}
    <rect width="400" height="400" fill={`url(#corner-vignette-${uid})`} />

    {/* Circular LP pressure ring-wear */}
    <circle cx="202" cy="200" r="192" fill={`url(#ring-wear-${uid})`} />

    {/* Left cardboard spine crease */}
    <rect width="400" height="400" fill={`url(#spine-fold-${uid})`} />
    <path
      d="M 8 24 L 11 26 M 7 76 L 12 75 M 8 158 L 11 160 M 7 254 L 12 252 M 8 338 L 12 340 M 8 378 L 11 376"
      stroke={`rgba(242,230,212,${0.26 * wearIntensity})`}
      strokeWidth="1.2"
      strokeLinecap="round"
    />

    {/* Worn kraft cardboard edge scuffs & corner chips */}
    <g
      fill="none"
      stroke={`rgba(226,210,188,${0.48 * wearIntensity})`}
      strokeLinecap="round"
      opacity="0.85"
    >
      {/* Top edge wear */}
      <path d="M 14 1.8 L 48 1.6 M 92 1.5 L 118 2.1 M 214 1.7 L 266 1.5 M 332 1.8 L 386 1.6" strokeWidth="2.1" />
      {/* Bottom edge wear */}
      <path d="M 10 398.2 L 74 398.4 M 122 398.6 L 210 398.2 M 264 398.4 L 355 398.2" strokeWidth="2.4" />
      {/* Left spine wear */}
      <path d="M 1.8 18 L 1.6 64 M 1.7 132 L 2.1 198 M 1.6 290 L 2 384" strokeWidth="2.3" />
      {/* Right opening lip wear */}
      <path d="M 398.3 36 L 398.1 94 M 398.2 212 L 398.4 282 M 398.2 342 L 398.1 384" strokeWidth="1.8" />
      {/* Corner creases */}
      <path d="M 2 14 L 14 2 M 384 2 L 398 14 M 2 382 L 18 398 M 380 398 L 398 380" strokeWidth="1.6" opacity="0.65" />
      {/* Tiny paper surface hairline cracks near corners */}
      <path d="M 342 386 L 368 370 M 356 392 L 384 374 M 18 382 L 36 392 M 24 12 L 42 5" strokeWidth="0.9" opacity="0.55" />
    </g>

    {/* Crisp cardboard outer bevel */}
    <rect
      x="0.75"
      y="0.75"
      width="398.5"
      height="398.5"
      fill="none"
      stroke="rgba(255,248,238,0.18)"
      strokeWidth="1.2"
    />
  </svg>
  );
};

export const AlbumArtwork: React.FC<AlbumArtworkProps> = ({ album, className = '' }) => {
  if (album.customCoverUrl) {
    return (
      <div className={`relative w-full h-full overflow-hidden bg-[#1a1918] ${className}`}>
        <img
          src={album.customCoverUrl}
          alt={`${album.artist} — ${album.title}`}
          className="w-full h-full object-cover"
          draggable={false}
        />
        <PhysicalSleeveOverlay wearIntensity={0.78} />
      </div>
    );
  }

  switch (album.sleeveTheme) {
    case 'am':
      return (
        <div className={`relative w-full h-full overflow-hidden bg-[#1A1917] ${className}`}>
          {/* Matte warm-charcoal cardboard background */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 42% 38%, #262522 0%, #191816 62%, #11100F 100%)',
            }}
          />
          {/* Authentic official AM two-lobe soundwave image blended cleanly onto matte cardboard */}
          <img
            src="/covers/am.jpg"
            alt="Arctic Monkeys — AM"
            className="absolute inset-0 w-full h-full object-cover mix-blend-screen opacity-[0.92] scale-[1.02]"
            draggable={false}
          />
          {/* Vintage upper-left ARCTIC MONKEYS print matching the reference sleeve */}
          <div
            className="absolute top-[11%] left-[9%] text-[#EBE6DC] font-extrabold leading-[1.02] tracking-[-0.025em] pointer-events-none select-none"
            style={{
              fontFamily: "'Plus Jakarta Sans', sans-serif",
              fontSize: 'clamp(13px, 1.55vw, 22px)',
              textShadow: '0 1px 1px rgba(0,0,0,0.45)',
            }}
          >
            <div>ARCTIC</div>
            <div>MONKEYS</div>
          </div>
          <PhysicalSleeveOverlay wearIntensity={1.1} />
        </div>
      );

    case 'hard-to-imagine':
      return (
        <div className={`relative w-full h-full overflow-hidden bg-[#221E1C] ${className}`}>
          <img
            src="/covers/hard-to-imagine.jpg"
            alt="The Neighbourhood — Hard To Imagine The Neighbourhood Ever Changing"
            className="w-full h-full object-cover"
            draggable={false}
          />
          <PhysicalSleeveOverlay wearIntensity={0.82} />
        </div>
      );

    case 'wiped-out':
      return (
        <div className={`relative w-full h-full overflow-hidden bg-[#1D2228] ${className}`}>
          <svg viewBox="0 0 400 400" className="w-full h-full block" aria-hidden="true">
            <defs>
              <linearGradient id="wo-bg" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#6E7C89" />
                <stop offset="56%" stopColor="#46515C" />
                <stop offset="57%" stopColor="#1A1D21" />
                <stop offset="100%" stopColor="#0E1012" />
              </linearGradient>
            </defs>
            <rect width="400" height="400" fill="url(#wo-bg)" />
            <circle cx="200" cy="186" r="56" fill="#D9DEE3" opacity="0.82" />
            <path d="M 190 228 L 204 128 L 210 228 Z" fill="#14171A" />
            <path
              d="M 205 130 Q 170 116, 152 134 M 205 130 Q 238 112, 260 132 M 205 130 Q 176 138, 156 156 M 205 130 Q 234 136, 250 154 M 205 130 Q 204 102, 222 104"
              stroke="#14171A"
              strokeWidth="4.5"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
          <PhysicalSleeveOverlay wearIntensity={0.9} />
        </div>
      );

    case 'i-love-you':
      return (
        <div className={`relative w-full h-full overflow-hidden bg-[#1D1C1B] ${className}`}>
          <svg viewBox="0 0 400 400" className="w-full h-full block" aria-hidden="true">
            <rect width="400" height="400" fill="#E6E1D8" />
            <rect x="18" y="18" width="364" height="364" fill="#181716" />
            <g transform="translate(200, 212)">
              <polygon points="-76,-28 76,-28 0,56" fill="#E8E3DA" />
              <rect x="-54" y="-96" width="108" height="68" fill="#E8E3DA" />
              <rect x="-14" y="-82" width="28" height="40" fill="#181716" />
              <circle cx="0" cy="-16" r="10" fill="#181716" />
            </g>
          </svg>
          <PhysicalSleeveOverlay wearIntensity={0.9} />
        </div>
      );

    case 'kind-of-blue':
      return (
        <div className={`relative w-full h-full overflow-hidden bg-[#4E6476] ${className}`}>
          <svg viewBox="0 0 400 400" className="w-full h-full block" aria-hidden="true">
            <rect width="400" height="400" fill="#4E6476" />
            <text
              x="34"
              y="62"
              fill="#F2F4F7"
              fontFamily="'Plus Jakarta Sans', sans-serif"
              fontWeight="700"
              fontSize="24"
              letterSpacing="1.5"
            >
              MILES DAVIS
            </text>
          </svg>
          <PhysicalSleeveOverlay wearIntensity={0.9} />
        </div>
      );

    case 'elephant':
      return (
        <div className={`relative w-full h-full overflow-hidden bg-[#9F3822] ${className}`}>
          <svg viewBox="0 0 400 400" className="w-full h-full block" aria-hidden="true">
            <rect width="400" height="400" fill="#9F3822" />
          </svg>
          <PhysicalSleeveOverlay wearIntensity={0.9} />
        </div>
      );

    case 'ram':
      return (
        <div className={`relative w-full h-full overflow-hidden bg-[#18171A] ${className}`}>
          <svg viewBox="0 0 400 400" className="w-full h-full block" aria-hidden="true">
            <rect width="400" height="400" fill="#17171A" />
          </svg>
          <PhysicalSleeveOverlay wearIntensity={0.85} />
        </div>
      );

    case 'currents':
      return (
        <div className={`relative w-full h-full overflow-hidden bg-[#271F31] ${className}`}>
          <svg viewBox="0 0 400 400" className="w-full h-full block" aria-hidden="true">
            <rect width="400" height="400" fill="#271F31" />
          </svg>
          <PhysicalSleeveOverlay wearIntensity={0.85} />
        </div>
      );

    case 'modal-soul':
    default:
      return (
        <div className={`relative w-full h-full overflow-hidden bg-[#CCB08C] ${className}`}>
          <svg viewBox="0 0 400 400" className="w-full h-full block" aria-hidden="true">
            <rect width="400" height="400" fill="#D2B692" />
          </svg>
          <PhysicalSleeveOverlay wearIntensity={0.85} />
        </div>
      );
  }
};
