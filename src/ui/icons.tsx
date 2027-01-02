import React from 'react';
import { ELEMENTS, type ElementId } from '../data/elements';
import { SPECIALS } from '../data/specials';
import { QUAL } from '../data/constants';

export const PrismCrestLogo: React.FC<{ size?: number }> = ({ size = 76 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 100 100"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="crestGold" x1="15" y1="10" x2="85" y2="90" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#fff5cc" />
        <stop offset="50%" stopColor="#eab959" />
        <stop offset="100%" stopColor="#9c6a1f" />
      </linearGradient>
      <linearGradient id="crestGem" x1="50" y1="12" x2="50" y2="88" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#ccf9ff" />
        <stop offset="48%" stopColor="#63b3ff" />
        <stop offset="100%" stopColor="#9d5cff" />
      </linearGradient>
    </defs>
    <circle cx="50" cy="50" r="44" stroke="url(#crestGold)" strokeWidth="2.2" strokeDasharray="6 3" />
    <circle cx="50" cy="50" r="36" stroke="url(#crestGold)" strokeWidth="1.2" opacity="0.65" />
    <path d="M50 2L54 8L50 14L46 8Z" fill="#ffe699" />
    <path d="M50 86L54 92L50 98L46 92Z" fill="#ffe699" />
    <path d="M2 50L8 54L14 50L8 46Z" fill="#6ae8ff" />
    <path d="M86 50L92 54L98 50L92 46Z" fill="#6ae8ff" />
    <polygon points="50,15 74,46 50,85 26,46" fill="url(#crestGem)" stroke="#fff4cc" strokeWidth="1.8" />
    <polygon points="50,15 62,46 50,85 38,46" fill="#ffffff" opacity="0.28" />
    <polygon points="50,15 74,46 50,52" fill="#e0faff" opacity="0.45" />
    <polygon points="50,52 26,46 50,85" fill="#2c1959" opacity="0.38" />
    <polygon points="50,36 55,48 50,60 45,48" fill="#fff8d6" />
  </svg>
);

export const GemSvgIcon: React.FC<{
  elem?: ElementId | null;
  specId?: string | null;
  q?: number;
  size?: number;
}> = ({ elem, specId, q, size = 24 }) => {
  const sp = specId ? SPECIALS[specId] : null;
  const el = elem ? ELEMENTS[elem] : null;
  const hex = sp ? sp.hex : el ? el.hex : '#9ec5ff';
  const hi = sp ? sp.hi : el ? el.hi : '#ffffff';
  const dark = sp ? sp.dark : el ? el.dark : '#25324d';
  const ring = sp ? sp.ringCol : typeof q === 'number' && q >= 1 ? QUAL[q].rim : null;
  const isGrand = sp && (sp.tier === 'eternal' || sp.tier === 'immortal');

  const renderShape = () => {
    if (!sp && elem === 'ruby') {
      // Cushion cut
      return (
        <>
          <polygon points="10,5 22,5 27,10 27,22 22,27 10,27 5,22 5,10" fill={hex} stroke={hi} strokeWidth="1.2" />
          <polygon points="11,9 21,9 23,11 23,21 21,23 11,23 9,21 9,11" fill={hi} opacity="0.32" />
          <polygon points="10,27 22,27 27,22 21,23 11,23" fill={dark} opacity="0.48" />
          <polygon points="13,12 19,12 17,17 13,16" fill="#fff" opacity="0.72" />
        </>
      );
    }
    if (!sp && elem === 'sapphire') {
      // Cathedral hex spire
      return (
        <>
          <polygon points="16,2 23,9 23,22 16,30 9,22 9,9" fill={hex} stroke={hi} strokeWidth="1.2" />
          <polygon points="16,2 20,10 16,28 12,10" fill={hi} opacity="0.38" />
          <polygon points="9,22 16,30 23,22 16,19" fill={dark} opacity="0.44" />
          <polygon points="16,8 18.5,14 16,18 13.5,14" fill="#fff" opacity="0.82" />
        </>
      );
    }
    if (!sp && elem === 'emerald') {
      // Step-cut octagon
      return (
        <>
          <polygon points="11,4 21,4 25,8 25,24 21,28 11,28 7,24 7,8" fill={hex} stroke={hi} strokeWidth="1.2" />
          <rect x="11" y="9" width="10" height="14" rx="1.5" fill={hi} opacity="0.32" stroke={hi} strokeWidth="0.7" />
          <polygon points="7,24 11,28 21,28 25,24 21,23 11,23" fill={dark} opacity="0.46" />
          <polygon points="12,10 18,10 15,15 12,14" fill="#fff" opacity="0.75" />
        </>
      );
    }
    if (!sp && elem === 'topaz') {
      // Tall sunlit obelisk
      return (
        <>
          <polygon points="16,2 24,11 21,28 11,28 8,11" fill={hex} stroke={hi} strokeWidth="1.2" />
          <polygon points="16,2 19,12 16,28 13,12" fill={hi} opacity="0.42" />
          <polygon points="8,11 11,28 16,28 13,12" fill={dark} opacity="0.36" />
          <polygon points="16,9 18,14 16,19 14,14" fill="#fff" opacity="0.85" />
        </>
      );
    }
    if (!sp && elem === 'amethyst') {
      // 3-shard druzy cluster
      return (
        <>
          <polygon points="9,10 13,16 11,27 6,24 5,15" fill={dark} stroke={hi} strokeWidth="0.9" />
          <polygon points="23,11 27,16 25,25 20,27 19,16" fill={hex} stroke={hi} strokeWidth="0.9" />
          <polygon points="16,3 22,12 20,28 12,28 10,12" fill={hex} stroke={hi} strokeWidth="1.2" />
          <polygon points="16,3 19,12 16,26 13,12" fill={hi} opacity="0.44" />
          <polygon points="16,9 18,13 16,17 14,13" fill="#fff" opacity="0.8" />
        </>
      );
    }
    if (!sp && elem === 'diamond') {
      // Round brilliant cut
      return (
        <>
          <polygon points="11,4 21,4 27,11 27,21 21,28 11,28 5,21 5,11" fill={hex} stroke={hi} strokeWidth="1.3" />
          <polygon points="12,8 20,8 23,12 23,20 20,24 12,24 9,20 9,12" fill={hi} opacity="0.42" />
          <polygon points="16,4 27,16 16,28 5,16" fill="none" stroke="#fff" strokeWidth="0.8" opacity="0.7" />
          <polygon points="16,10 19,16 16,22 13,16" fill="#fff" opacity="0.92" />
        </>
      );
    }
    if (!sp && elem === 'opal') {
      // Cabochon dome with iridescent shimmer
      return (
        <>
          <ellipse cx="16" cy="16" rx="10" ry="12" fill={hex} stroke={hi} strokeWidth="1.2" />
          <ellipse cx="16" cy="19" rx="7.5" ry="7.5" fill={dark} opacity="0.34" />
          <path d="M10,13 Q16,7 22,13" stroke="#ffd4ff" strokeWidth="2.2" strokeLinecap="round" opacity="0.75" />
          <ellipse cx="13" cy="11" rx="3" ry="1.8" fill="#fff" opacity="0.88" />
        </>
      );
    }
    if (!sp && elem === 'onyx') {
      // Cleaved obsidian monolith
      return (
        <>
          <polygon points="13,3 23,7 25,25 16,29 7,24 9,7" fill={dark} stroke={hi} strokeWidth="1.2" />
          <polygon points="13,3 20,9 16,29 9,7" fill={hex} opacity="0.85" />
          <polygon points="16,8 19,16 16,23 13,16" fill={hi} opacity="0.58" />
          <line x1="16" y1="8" x2="16" y2="23" stroke="#fff" strokeWidth="1.1" opacity="0.75" />
        </>
      );
    }
    if (!sp && elem === 'pearl') {
      // Lustrous pearl inside crescent cradle
      return (
        <>
          <path d="M6,17 A10,10 0 0,0 26,17" stroke={hi} strokeWidth="1.8" fill="none" opacity="0.8" />
          <circle cx="16" cy="15" r="8.5" fill={hex} stroke={hi} strokeWidth="1.2" />
          <circle cx="18" cy="18" r="5" fill={dark} opacity="0.28" />
          <circle cx="12.5" cy="11.5" r="2.6" fill="#fff" opacity="0.92" />
        </>
      );
    }
    if (!sp && elem === 'amber') {
      // Bipyramidal hex amber crystal
      return (
        <>
          <polygon points="16,3 25,11 25,21 16,29 7,21 7,11" fill={hex} stroke={hi} strokeWidth="1.2" />
          <polygon points="16,3 21,12 16,29 11,12" fill={hi} opacity="0.34" />
          <polygon points="7,21 16,29 25,21 16,18" fill={dark} opacity="0.46" />
          <polygon points="16,11 19,16 16,21 13,16" fill="#fff4c4" opacity="0.86" />
        </>
      );
    }
    // Special tiered crown crystal
    return (
      <>
        <polygon points="16,3 26,14 16,29 6,14" fill={hex} stroke={hi} strokeWidth="1.25" />
        <polygon points="16,3 21,14 16,29 11,14" fill={hi} opacity="0.38" />
        <polygon points="16,15 6,14 16,29" fill={dark} opacity="0.42" />
        <polygon points="16,9.5 19.5,15 16,20.5 12.5,15" fill="#ffffff" opacity="0.86" />
      </>
    );
  };

  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" className="shrink-0">
      {ring && (
        <circle
          cx="16"
          cy="16"
          r="14.2"
          stroke={ring}
          strokeWidth={isGrand ? 1.9 : sp ? 1.35 : 1.15}
          strokeDasharray={sp?.tier === 'immortal' ? '4 2' : sp?.tier === 'mythic' ? '8 2' : undefined}
          opacity={sp ? 0.92 : 0.78}
        />
      )}
      {sp?.tier === 'immortal' && (
        <circle cx="16" cy="16" r="11.4" stroke="#ffe899" strokeWidth="1" opacity="0.78" />
      )}
      {renderShape()}
    </svg>
  );
};
