import React from 'react';
import { ELEMENTS, type ElementId } from '../data/elements';
import { SPECIALS } from '../data/specials';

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
        <stop offset="0%" stopColor="#fff3c4" />
        <stop offset="50%" stopColor="#eab959" />
        <stop offset="100%" stopColor="#9c6a1f" />
      </linearGradient>
      <linearGradient id="crestGem" x1="50" y1="12" x2="50" y2="88" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#b8f7ff" />
        <stop offset="48%" stopColor="#63b3ff" />
        <stop offset="100%" stopColor="#9d5cff" />
      </linearGradient>
    </defs>
    {/* Outer gilded armillary ring */}
    <circle cx="50" cy="50" r="44" stroke="url(#crestGold)" strokeWidth="2.2" strokeDasharray="6 3" />
    <circle cx="50" cy="50" r="36" stroke="url(#crestGold)" strokeWidth="1.2" opacity="0.65" />
    {/* Cardinal altar rune diamonds */}
    <path d="M50 2L54 8L50 14L46 8Z" fill="#ffe699" />
    <path d="M50 86L54 92L50 98L46 92Z" fill="#ffe699" />
    <path d="M2 50L8 54L14 50L8 46Z" fill="#6ae8ff" />
    <path d="M86 50L92 54L98 50L92 46Z" fill="#6ae8ff" />
    {/* Central faceted floating prism crystal */}
    <polygon points="50,15 74,46 50,85 26,46" fill="url(#crestGem)" stroke="#fff4cc" strokeWidth="1.8" />
    <polygon points="50,15 62,46 50,85 38,46" fill="#ffffff" opacity="0.28" />
    <polygon points="50,15 74,46 50,52" fill="#e0faff" opacity="0.45" />
    <polygon points="50,52 26,46 50,85" fill="#2c1959" opacity="0.38" />
    {/* Inner glowing star core */}
    <polygon points="50,36 55,48 50,60 45,48" fill="#fff8d6" />
  </svg>
);

export const GemSvgIcon: React.FC<{
  elem?: ElementId | null;
  specId?: string | null;
  size?: number;
}> = ({ elem, specId, size = 24 }) => {
  const sp = specId ? SPECIALS[specId] : null;
  const el = elem ? ELEMENTS[elem] : null;
  const hex = sp ? sp.hex : el ? el.hex : '#9ec5ff';
  const hi = sp ? sp.hi : el ? el.hi : '#ffffff';
  const dark = sp ? sp.dark : el ? el.dark : '#25324d';
  const ring = sp ? sp.ringCol : null;
  const isGrand = sp && (sp.tier === 'eternal' || sp.tier === 'immortal');

  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      {ring && (
        <circle
          cx="16"
          cy="16"
          r="14"
          stroke={ring}
          strokeWidth={isGrand ? 1.8 : 1.2}
          strokeDasharray={sp?.tier === 'immortal' ? '4 2' : undefined}
          opacity="0.88"
        />
      )}
      {sp?.tier === 'immortal' && (
        <circle cx="16" cy="16" r="11.2" stroke="#ffe899" strokeWidth="1" opacity="0.7" />
      )}
      <polygon points="16,3 26,14 16,29 6,14" fill={hex} stroke={hi} strokeWidth="1.2" />
      <polygon points="16,3 21,14 16,29 11,14" fill={hi} opacity="0.35" />
      <polygon points="16,15 6,14 16,29" fill={dark} opacity="0.42" />
      <polygon points="16,10 19,15 16,20 13,15" fill="#ffffff" opacity="0.82" />
    </svg>
  );
};
