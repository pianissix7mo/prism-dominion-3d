export const N = 23;
export const CELLS = N * N;

export const at = (x: number, y: number): number => y * N + x;
export const gxOf = (c: number): number => c % N;
export const gyOf = (c: number): number => (c / N) | 0;
export const coordLabel = (c: number): string =>
  `${String.fromCharCode(65 + gxOf(c))}${gyOf(c) + 1}`;

// Convert 23x23 grid coordinates (0..23) to centered 3D world coordinates (-11.5..+11.5)
export const HALF_N = N / 2;
export const gridToWorldX = (u: number): number => u - HALF_N;
export const gridToWorldZ = (v: number): number => v - HALF_N;
export const worldToGrid = (wx: number, wz: number): number => {
  const gx = Math.floor(wx + HALF_N);
  const gy = Math.floor(wz + HALF_N);
  if (gx < 0 || gy < 0 || gx >= N || gy >= N) return -1;
  return at(gx, gy);
};

export interface Waypoint {
  x: number;
  y: number;
  c: number;
  glyph: string;
  col: string;
}

export const WAY: Waypoint[] = [
  { x: 1, y: 2, c: at(1, 2), glyph: '起', col: '#54cca8' },
  { x: 20, y: 2, c: at(20, 2), glyph: '壹', col: '#ebc26c' },
  { x: 2, y: 20, c: at(2, 20), glyph: '贰', col: '#ebc26c' },
  { x: 21, y: 20, c: at(21, 20), glyph: '终', col: '#e35d6a' },
];

export const WAY_SET = new Set<number>(WAY.map(w => w.c));

export const AIR_SEG = (() => {
  const pts = WAY.map(w => [w.x + 0.5, w.y + 0.5] as [number, number]);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  return { pts, cum, len: cum[3] };
})();

export interface QualityTier {
  id: number;
  name: string;
  mult: number;
  rangeAdd: number;
  rateAdd: number;
  scale: number;
  height: number;
  rim: string;
  text: string;
  caustic: number;
  ascendCost: number;
}

export const QUAL: QualityTier[] = [
  { id: 0, name: '碎裂', mult: 1.0, rangeAdd: 0.0, rateAdd: 1.0, scale: 0.58, height: 0.48, rim: '#6c7687', text: '#aab4c4', caustic: 0.0, ascendCost: 45 },
  { id: 1, name: '瑕疵', mult: 2.0, rangeAdd: 0.28, rateAdd: 1.04, scale: 0.72, height: 0.68, rim: '#c48a4f', text: '#e8b680', caustic: 0.14, ascendCost: 110 },
  { id: 2, name: '普通', mult: 3.6, rangeAdd: 0.56, rateAdd: 1.08, scale: 0.86, height: 0.9, rim: '#c8d6e8', text: '#e8f1fc', caustic: 0.24, ascendCost: 240 },
  { id: 3, name: '完美', mult: 6.2, rangeAdd: 0.9, rateAdd: 1.14, scale: 0.98, height: 1.14, rim: '#f2d37c', text: '#fff0bd', caustic: 0.36, ascendCost: 0 },
];

export const ECO = {
  startGold: 45,
  startLives: 25,
  maxLives: 45,
  baseWaveGold: 18,
  minerMax: 150,
  minerEffMax: 100,
  minerCost: (m: number) => Math.round((28 + (m - 1) * 24) * Math.pow(1.095, Math.max(0, m - 3))),
  minerEffCost: (lv: number) => Math.round((85 + lv * 52) * Math.pow(1.155, lv)),
  minerYield: (lv: number) => Math.round(12 * (1 + lv * 0.34) * Math.pow(1.072, lv)),
  interestRate: 0.1,
  interestCap: (lv: number) => Math.round(45 * (1 + lv * 0.42) * Math.pow(1.075, lv)),
  excavateCost: 15,
  rerollCost: (n: number) => 25 + n * 12,
  directForgeCost: (q: number, buys: number) => (q === 3 ? 280 + buys * 75 : 135 + buys * 35),
  starCost: (tier: string, star: number) => {
    const base =
      tier === 'immortal'
        ? 1400
        : tier === 'eternal'
          ? 540
          : tier === 'mythic'
            ? 290
            : tier === 'legendary'
              ? 150
              : 68;
    return Math.round(base * Math.pow(1.72, star));
  },
  techCost: (base: number, lv: number) => Math.round(base * Math.pow(1.52, lv)),
  healCost: (buys: number) => Math.round(180 * Math.pow(1.42, buys)),
  spells: {
    overdrive: { cost: 90, cd: 18, dur: 8 },
    orbital: { cost: 160, cd: 22, rad: 4.2 },
    singularity: { cost: 160, cd: 26, dur: 3.5, rad: 3.4 },
  },
  diff: [
    { name: '休闲', hpMult: 0.72 },
    { name: '标准', hpMult: 1.0 },
    { name: '宗师', hpMult: 1.48 },
  ],
  risks: [
    { name: '稳健', hpMult: 1.0, goldMult: 1.0, bonusClear: 0 },
    { name: '贪婪', hpMult: 1.55, goldMult: 1.35, bonusClear: 18 },
    { name: '赌命', hpMult: 2.45, goldMult: 1.72, bonusClear: 40 },
  ],
  qLevels: [
    { lv: 1, cost: 0, odds: [70, 25, 5, 0] },
    { lv: 2, cost: 45, odds: [50, 35, 13, 2] },
    { lv: 3, cost: 85, odds: [32, 38, 24, 6] },
    { lv: 4, cost: 135, odds: [16, 36, 35, 13] },
    { lv: 5, cost: 200, odds: [6, 26, 44, 24] },
    { lv: 6, cost: 290, odds: [0, 16, 48, 36] },
    { lv: 7, cost: 420, odds: [0, 6, 42, 52] },
    { lv: 8, cost: 950, odds: [0, 0, 25, 75] },
    { lv: 9, cost: 2600, odds: [0, 0, 0, 100] },
  ],
};

export function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return '∞';
  const a = Math.abs(n);
  if (a < 10000) return String(Number(n.toPrecision(4)));
  if (a >= 9.9995e14) {
    const [mantissa, power] = n.toExponential(2).split('e');
    return (
      mantissa +
      '×10' +
      String(Number(power))
        .split('')
        .map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d])
        .join('')
    );
  }
  const i = Math.floor(Math.log10(Number(a.toPrecision(4))) / 3);
  if (i === 1) return Number((n / 1e4).toPrecision(4)) + '万';
  const scaled = Number(n.toPrecision(4)) / 1000 ** i;
  return scaled.toFixed(Math.abs(scaled) >= 100 ? 1 : 2) + ['', 'K', 'M', 'B', 'T'][i];
}
