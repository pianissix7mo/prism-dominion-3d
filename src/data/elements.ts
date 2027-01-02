export type ElementId =
  | 'ruby'
  | 'sapphire'
  | 'emerald'
  | 'topaz'
  | 'amethyst'
  | 'diamond'
  | 'opal'
  | 'onyx'
  | 'pearl'
  | 'amber';

export interface ElementDef {
  id: ElementId;
  name: string;
  short: string;
  role: string;
  cut: string;
  rgb: [number, number, number];
  hex: string;
  hi: string;
  dark: string;
  dmg: number;
  rate: number;
  range: number;
  projV: number;
  instant?: boolean;
  splashR?: number[];
  splashK?: number;
  slow?: number[];
  slowT?: number;
  multi?: number[];
  shred?: number[];
  shredT?: number;
  poisonDps?: number[];
  poisonT?: number;
  critC?: number[];
  critX?: number[];
  buffAuraR?: number[];
  buffSpd?: number[];
  buffDmg?: number[];
  buffCrit?: number[];
  crushPct?: number[];
  stunC?: number[];
  stunT?: number[];
  bounces?: number[];
  bounceGrow?: number;
  lunarCrit?: number;
  execScale?: number[];
  midasMult?: number[];
  iridescent?: boolean;
  ior?: number;
  desc: (q: number) => string;
}

export const ELEMENTS: Record<ElementId, ElementDef> = {
  ruby: {
    id: 'ruby',
    name: '红宝石',
    short: '红',
    role: '溅射',
    cut: 'cushion',
    rgb: [218, 64, 78],
    hex: '#da404e',
    hi: '#ffa3ab',
    dark: '#54101a',
    dmg: 25,
    rate: 0.95,
    range: 3.7,
    projV: 14.0,
    splashR: [1.35, 1.55, 1.8, 2.05],
    splashK: 0.68,
    ior: 1.77,
    desc: q => `命中引发 ${[1.35, 1.55, 1.8, 2.05][q]} 格烈焰溅射（周围 68% 伤害）并留焦痕；对空 −20%。`,
  },
  sapphire: {
    id: 'sapphire',
    name: '蓝宝石',
    short: '蓝',
    role: '减速',
    cut: 'spire',
    rgb: [58, 132, 224],
    hex: '#3a84e0',
    hi: '#a8d5ff',
    dark: '#10284d',
    dmg: 20,
    rate: 1.14,
    range: 4.05,
    projV: 15.5,
    splashR: [0.95, 1.1, 1.25, 1.4],
    splashK: 0.45,
    slow: [0.28, 0.35, 0.42, 0.5],
    slowT: 2.6,
    ior: 1.77,
    desc: q => `冰霜波及 ${[0.95, 1.1, 1.25, 1.4][q]} 格范围，减速 ${[28, 35, 42, 50][q]}%（2.6秒，Boss减半）并凝结霜印。`,
  },
  emerald: {
    id: 'emerald',
    name: '绿宝石',
    short: '绿',
    role: '连射',
    cut: 'step',
    rgb: [44, 176, 124],
    hex: '#2cb07c',
    hi: '#a3f7d4',
    dark: '#0b3d29',
    dmg: 11,
    rate: 1.72,
    range: 3.9,
    projV: 18.0,
    multi: [2, 2, 3, 3],
    ior: 1.58,
    desc: q => `极速齐射 ${[2, 2, 3, 3][q]} 目标；对空 +45%，清群与防空利器。`,
  },
  topaz: {
    id: 'topaz',
    name: '黄宝石',
    short: '黄',
    role: '破甲',
    cut: 'obelisk',
    rgb: [226, 166, 44],
    hex: '#e2a62c',
    hi: '#ffe7a3',
    dark: '#593b08',
    dmg: 24,
    rate: 1.04,
    range: 4.2,
    projV: 18.5,
    instant: true,
    shred: [4, 7, 11, 16],
    shredT: 4.5,
    ior: 1.63,
    desc: q => `瞬发金光射线，削减 ${[4, 7, 11, 16][q]} 点护甲（可负甲增伤），持续 4.5 秒。`,
  },
  amethyst: {
    id: 'amethyst',
    name: '紫宝石',
    short: '紫',
    role: '毒伤',
    cut: 'penta',
    rgb: [148, 86, 214],
    hex: '#9456d6',
    hi: '#e0bdff',
    dark: '#30144f',
    dmg: 14,
    rate: 1.05,
    range: 3.9,
    projV: 14.5,
    poisonDps: [9, 19, 39, 80],
    poisonT: 4.2,
    ior: 1.55,
    desc: q => `施加无视护甲剧毒 ${[9, 19, 39, 80][q]}/秒（叠3层），压制自愈 80%。`,
  },
  diamond: {
    id: 'diamond',
    name: '钻石',
    short: '钻',
    role: '暴击',
    cut: 'brilliant',
    rgb: [194, 214, 235],
    hex: '#c2d6eb',
    hi: '#ffffff',
    dark: '#465668',
    dmg: 28,
    rate: 0.92,
    range: 4.7,
    projV: 21.5,
    critC: [0.24, 0.3, 0.36, 0.44],
    critX: [2.4, 2.7, 3.0, 3.4],
    ior: 2.33,
    desc: q => `远距精射，${[24, 30, 36, 44][q]}% 触发 ${[2.4, 2.7, 3.0, 3.4][q]}x 暴击，专克首领。`,
  },
  opal: {
    id: 'opal',
    name: '蛋白石',
    short: '蛋',
    role: '光环',
    cut: 'cabochon',
    rgb: [164, 232, 224],
    hex: '#7de3d8',
    hi: '#f2fffd',
    dark: '#276661',
    dmg: 17,
    rate: 1.45,
    range: 3.85,
    projV: 17.0,
    buffAuraR: [3.1, 3.4, 3.8, 4.2],
    buffSpd: [0.12, 0.18, 0.25, 0.34],
    buffDmg: [0.0, 0.05, 0.1, 0.16],
    buffCrit: [0.0, 0.0, 0.03, 0.06],
    iridescent: true,
    ior: 1.45,
    desc: q =>
      `散发 ${[3.1, 3.4, 3.8, 4.2][q]} 格光环：友塔攻速 +${[12, 18, 25, 34][q]}%${q > 0 ? `、伤害 +${[0, 5, 10, 16][q]}%` : ''}${q >= 2 ? `、暴击 +${[0, 0, 3, 6][q]}%` : ''}。`,
  },
  onyx: {
    id: 'onyx',
    name: '黑曜玛瑙',
    short: '曜',
    role: '眩晕',
    cut: 'monolith',
    rgb: [88, 72, 112],
    hex: '#7d689e',
    hi: '#d6c2f5',
    dark: '#1a1226',
    dmg: 28,
    rate: 0.9,
    range: 4.05,
    projV: 16.0,
    crushPct: [0.018, 0.028, 0.04, 0.055],
    stunC: [0.16, 0.22, 0.28, 0.36],
    stunT: [0.55, 0.65, 0.75, 0.88],
    ior: 1.65,
    desc: q =>
      `碎魂真伤：附带目标当前生命 ${[1.8, 2.8, 4.0, 5.5][q]}% 真伤，${[16, 22, 28, 36][q]}% 眩晕 ${[0.55, 0.65, 0.75, 0.88][q]} 秒。`,
  },
  pearl: {
    id: 'pearl',
    name: '月光珍珠',
    short: '珠',
    role: '弹射',
    cut: 'pearl_orb',
    rgb: [232, 204, 242],
    hex: '#e8c4f2',
    hi: '#ffffff',
    dark: '#6b4d78',
    dmg: 13,
    rate: 1.08,
    range: 4.15,
    projV: 19.5,
    bounces: [2, 2, 3, 4],
    bounceGrow: 0.1,
    lunarCrit: 0.12,
    iridescent: true,
    ior: 1.53,
    desc: q => `月华光球在敌群间弹射 ${[2, 2, 3, 4][q]} 次（每次弹跳增伤 +10%），附加【月蚀】受暴击率 +12%。`,
  },
  amber: {
    id: 'amber',
    name: '烈阳琥珀',
    short: '琥',
    role: '斩杀',
    cut: 'amber_hex',
    rgb: [242, 128, 42],
    hex: '#f2802a',
    hi: '#ffe0a8',
    dark: '#6e2d06',
    dmg: 23,
    rate: 0.98,
    range: 4.1,
    projV: 17.5,
    execScale: [0.85, 1.25, 1.7, 2.25],
    midasMult: [0.12, 0.16, 0.22, 0.28],
    ior: 1.54,
    desc: q => `敌血越低伤越高（最高 +${[85, 125, 170, 225][q]}% 残血斩杀），并附带熔金赏金 +${[12, 16, 22, 28][q]}%。`,
  },
};

export const ELEM_KEYS = Object.keys(ELEMENTS) as ElementId[];
