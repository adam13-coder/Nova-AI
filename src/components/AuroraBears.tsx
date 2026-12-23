import { useEffect, useState } from 'react';
import type { UILanguage } from '../types/nova';

interface AuroraBearsProps {
  lang: UILanguage;
  active: boolean; // true when user focuses input or starts typing
}

function CuteBear({
  variant,
  pointing,
  waving,
}: {
  variant: 'cream' | 'aurora';
  pointing: 'down-right' | 'down-left';
  waving: boolean;
}) {
  const fur = variant === 'cream' ? '#E9E2D8' : '#D9DCEB';
  const furShade = variant === 'cream' ? '#D4C8B8' : '#BEC3DC';
  const innerEar = variant === 'cream' ? '#F3B8C2' : '#C4B5FD';
  const snout = variant === 'cream' ? '#FAF6F0' : '#F1F2F9';
  const cheek = variant === 'cream' ? '#F7A8B8' : '#A78BFA';
  const scarf = variant === 'cream' ? 'url(#novaScarfA)' : 'url(#novaScarfB)';

  return (
    <svg
      viewBox="0 0 88 72"
      className="w-[62px] h-[51px] sm:w-[70px] sm:h-[58px] drop-shadow-[0_6px_14px_rgba(99,102,241,0.3)] select-none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="novaScarfA" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#818cf8" />
        </linearGradient>
        <linearGradient id="novaScarfB" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#818cf8" />
          <stop offset="100%" stopColor="#c084fc" />
        </linearGradient>
      </defs>

      {/* Ears */}
      <circle cx="24" cy="18" r="10.5" fill={furShade} />
      <circle cx="24" cy="18" r="6" fill={innerEar} opacity="0.82" />
      <circle cx="64" cy="18" r="10.5" fill={furShade} />
      <circle cx="64" cy="18" r="6" fill={innerEar} opacity="0.82" />

      {/* Head */}
      <ellipse cx="44" cy="36" rx="26" ry="22" fill={fur} />

      {/* Soft blush cheeks */}
      <ellipse cx="29" cy="41" rx="4.8" ry="2.8" fill={cheek} opacity="0.45" />
      <ellipse cx="59" cy="41" rx="4.8" ry="2.8" fill={cheek} opacity="0.45" />

      {/* Snout */}
      <ellipse cx="44" cy="42" rx="9.5" ry="7" fill={snout} />
      {/* Nose */}
      <ellipse cx="44" cy="39.5" rx="3.5" ry="2.4" fill="#2A2D3A" />
      {/* Smile */}
      <path
        d="M40.5 43.2 Q44 46.2 47.5 43.2"
        fill="none"
        stroke="#2A2D3A"
        strokeWidth="1.6"
        strokeLinecap="round"
      />

      {/* Sparkly Eyes */}
      <circle cx="34.5" cy="33" r="3" fill="#1E202B" />
      <circle cx="35.6" cy="31.9" r="1.1" fill="#FFFFFF" />
      <circle cx="53.5" cy="33" r="3" fill="#1E202B" />
      <circle cx="54.6" cy="31.9" r="1.1" fill="#FFFFFF" />

      {/* Cute minimal Aurora Scarf peeking at bottom */}
      <rect x="27" y="54.5" width="34" height="6.5" rx="3.2" fill={scarf} opacity="0.92" />

      {/* Waving paw when departing */}
      {waving ? (
        <g className="bear-wave" style={{ transformOrigin: pointing === 'down-right' ? '68px 54px' : '20px 54px' }}>
          <ellipse
            cx={pointing === 'down-right' ? '70' : '18'}
            cy="42"
            rx="7"
            ry="9"
            fill={fur}
            stroke={furShade}
            strokeWidth="1"
          />
          <circle cx={pointing === 'down-right' ? '70' : '18'} cy="43" r="2.8" fill={innerEar} opacity="0.8" />
        </g>
      ) : (
        /* Playful paw peeking & pointing downward at the input bar */
        <g className="bear-pointer">
          {pointing === 'down-right' ? (
            <>
              <ellipse cx="28" cy="59" rx="6.5" ry="5" fill={fur} stroke={furShade} strokeWidth="0.9" />
              <path
                d="M57 54 L63 65"
                stroke={fur}
                strokeWidth="9"
                strokeLinecap="round"
              />
              <path
                d="M57 54 L63 65"
                stroke={furShade}
                strokeWidth="1"
                strokeLinecap="round"
                opacity="0.4"
              />
              <circle cx="63.5" cy="66" r="2.8" fill={innerEar} opacity="0.9" />
            </>
          ) : (
            <>
              <ellipse cx="60" cy="59" rx="6.5" ry="5" fill={fur} stroke={furShade} strokeWidth="0.9" />
              <path
                d="M31 54 L25 65"
                stroke={fur}
                strokeWidth="9"
                strokeLinecap="round"
              />
              <circle cx="24.5" cy="66" r="2.8" fill={innerEar} opacity="0.9" />
            </>
          )}
        </g>
      )}
    </svg>
  );
}

export function AuroraBears({ lang, active }: AuroraBearsProps) {
  const isAr = lang === 'ar';
  // Keep waving animation visible briefly as they slide away
  const [showWave, setShowWave] = useState(false);

  useEffect(() => {
    if (active) {
      setShowWave(true);
    } else {
      const timer = setTimeout(() => setShowWave(false), 180);
      return () => clearTimeout(timer);
    }
  }, [active]);

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none flex items-end justify-between px-3 sm:px-12 -mb-2 h-[54px] sm:h-[60px] overflow-visible relative z-30 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        active ? 'opacity-0 translate-y-6 scale-90' : 'opacity-100 translate-y-0 scale-100'
      }`}
    >
      {/* Left peeking bear */}
      <div
        className={`flex items-end gap-1.5 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          active ? '-translate-x-10' : 'translate-x-0 bear-bob'
        }`}
      >
        <CuteBear variant="cream" pointing="down-right" waving={showWave} />
        {!active && (
          <span className="inline-flex mb-8 px-2 py-0.5 rounded-full text-[10px] font-medium text-sky-200 bg-[#121624]/95 border border-sky-400/25 shadow-lg whitespace-nowrap">
            {isAr ? 'اكتب هنا! ✨' : 'Type here! ✨'}
          </span>
        )}
      </div>

      {/* Right peeking bear */}
      <div
        className={`flex items-end gap-1.5 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          active ? 'translate-x-10' : 'translate-x-0 bear-bob-delayed'
        }`}
      >
        {!active && (
          <span className="hidden sm:inline-flex mb-9 px-2.5 py-1 rounded-full text-[10px] font-medium text-purple-200 bg-[#121624]/95 border border-purple-400/25 shadow-lg whitespace-nowrap">
            {isAr ? 'اسألني أي شيء' : 'Ask me anything'}
          </span>
        )}
        <CuteBear variant="aurora" pointing="down-left" waving={showWave} />
      </div>
    </div>
  );
}
