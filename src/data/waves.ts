export interface BossSpec {
  name: string;
  hp: number;
  armor: number;
  speed: number;
  bounty: number;
  leak: number;
}

export interface WaveSpec {
  num: number;
  kind: 'normal' | 'fast' | 'armor' | 'boss' | 'fly' | 'regen';
  name: string;
  tag: string;
  count: number;
  hp: number;
  armor: number;
  speed: number;
  bounty: number;
  gap: number;
  fly: boolean;
  boss: BossSpec | null;
  dualRegen?: boolean;
  bossCount?: number;
}

export const BASE_WAVES: WaveSpec[] = [
  { num: 1, kind: 'normal', name: '灰岩斥候', tag: '常规', count: 10, hp: 42, armor: 0, speed: 1.9, bounty: 3, gap: 0.72, fly: false, boss: null },
  { num: 2, kind: 'normal', name: '石髓步兵', tag: '常规', count: 12, hp: 68, armor: 1, speed: 1.9, bounty: 3, gap: 0.68, fly: false, boss: null },
  { num: 3, kind: 'fast', name: '迅捷棱锥', tag: '疾行', count: 13, hp: 76, armor: 0, speed: 3.0, bounty: 3, gap: 0.56, fly: false, boss: null },
  { num: 4, kind: 'armor', name: '玄铁重卫', tag: '重甲', count: 12, hp: 140, armor: 9, speed: 1.6, bounty: 4, gap: 0.72, fly: false, boss: null },
  { num: 5, kind: 'boss', name: '黑曜石巨像', tag: 'BOSS', count: 4, hp: 135, armor: 4, speed: 1.8, bounty: 4, gap: 0.8, fly: false, boss: { name: '黑曜石巨像', hp: 1900, armor: 6, speed: 1.18, bounty: 48, leak: 6 } },
  { num: 6, kind: 'fly', name: '银翼滑翔体', tag: '飞行', count: 12, hp: 210, armor: 2, speed: 2.0, bounty: 5, gap: 0.68, fly: true, boss: null },
  { num: 7, kind: 'regen', name: '翡翠自愈傀', tag: '自愈', count: 14, hp: 275, armor: 5, speed: 1.8, bounty: 5, gap: 0.66, fly: false, boss: null },
  { num: 8, kind: 'armor', name: '铸钢方阵', tag: '重甲', count: 15, hp: 480, armor: 18, speed: 1.55, bounty: 6, gap: 0.66, fly: false, boss: null },
  { num: 9, kind: 'fast', name: '裂隙猎犬', tag: '疾行', count: 20, hp: 460, armor: 4, speed: 3.1, bounty: 5, gap: 0.44, fly: false, boss: null },
  { num: 10, kind: 'boss', name: '深渊仲裁者', tag: 'BOSS', count: 6, hp: 490, armor: 7, speed: 1.85, bounty: 6, gap: 0.72, fly: false, boss: { name: '深渊仲裁者', hp: 9200, armor: 12, speed: 1.15, bounty: 95, leak: 8 } },
  { num: 11, kind: 'normal', name: '晶簇潮汐', tag: '群潮', count: 24, hp: 880, armor: 7, speed: 2.0, bounty: 6, gap: 0.42, fly: false, boss: null },
  { num: 12, kind: 'fly', name: '苍穹铁翼', tag: '飞行', count: 16, hp: 820, armor: 5, speed: 2.1, bounty: 7, gap: 0.6, fly: true, boss: null },
  { num: 13, kind: 'regen', name: '灵脉重构体', tag: '自愈', count: 18, hp: 1320, armor: 11, speed: 1.85, bounty: 8, gap: 0.58, fly: false, boss: null },
  { num: 14, kind: 'armor', name: '磐石巨盾', tag: '重甲', count: 16, hp: 1950, armor: 27, speed: 1.5, bounty: 9, gap: 0.62, fly: false, boss: null },
  { num: 15, kind: 'boss', name: '星陨守望者', tag: 'BOSS', count: 8, hp: 1500, armor: 12, speed: 1.9, bounty: 9, gap: 0.66, fly: false, boss: { name: '星陨守望者', hp: 26500, armor: 16, speed: 1.14, bounty: 165, leak: 10 } },
  { num: 16, kind: 'fast', name: '疾风切面', tag: '疾行', count: 26, hp: 1880, armor: 10, speed: 3.22, bounty: 8, gap: 0.36, fly: false, boss: null },
  { num: 17, kind: 'fly', name: '天穹星舰', tag: '飞行', count: 18, hp: 1850, armor: 10, speed: 2.15, bounty: 10, gap: 0.54, fly: true, boss: null },
  { num: 18, kind: 'regen', name: '不灭晶核', tag: '自愈', count: 20, hp: 3050, armor: 17, speed: 1.9, bounty: 11, gap: 0.52, fly: false, boss: null },
  { num: 19, kind: 'armor', name: '黑金堡垒', tag: '重甲', count: 20, hp: 4200, armor: 36, speed: 1.5, bounty: 12, gap: 0.56, fly: false, boss: null },
  { num: 20, kind: 'boss', name: '终焉原初核', tag: '终极BOSS', count: 10, hp: 3400, armor: 20, speed: 1.95, bounty: 14, gap: 0.58, fly: false, boss: { name: '终焉原初核', hp: 68000, armor: 24, speed: 1.08, bounty: 320, leak: 15 } },
];

export function endlessScale(num: number): number {
  let s = 1;
  for (let i = 1; i <= num - 20; i++) {
    s *= i <= 20 ? 1.31 : i <= 50 ? 1.36 : i <= 130 ? 1.42 : 1.38;
  }
  return s;
}

export function getWaveSpec(num: number): WaveSpec {
  if (num <= BASE_WAVES.length) return BASE_WAVES[num - 1];
  const k = num - 20;
  const scale = endlessScale(num);
  const isBoss = num % 5 === 0;
  const isFly = !isBoss && num % 5 === 2;
  const isRegen = !isBoss && num % 5 === 3;
  const isArmor = !isBoss && num % 5 === 4;
  const kind: WaveSpec['kind'] = isBoss ? 'boss' : isFly ? 'fly' : isRegen ? 'regen' : isArmor ? 'armor' : 'fast';
  const isTitan = num === 50 || num === 75 || num === 100 || (num > 100 && num % 25 === 0);
  const twinBoss = isBoss && num >= 40 && num % 10 === 0 && !isTitan;
  const tag = isTitan
    ? '史诗泰坦'
    : twinBoss
      ? '双首领'
      : isBoss
        ? '无尽BOSS'
        : isFly
          ? '无尽飞行'
          : isRegen
            ? '无尽自愈'
            : isArmor
              ? '无尽重甲'
              : '无尽疾行';
  const spdMul = 1 + Math.min(0.65, k * 0.007);
  const bossTitle =
    num === 50
      ? '深渊泰坦·毁灭君王'
      : num === 75
        ? '虚空灾厄·星海吞噬者'
        : num === 100
          ? '终焉神骸·百波混沌主宰'
          : isTitan
            ? `万界古神 MK.${num / 25}`
            : `虚空原初体 MK.${k / 5}`;
  return {
    num,
    kind,
    name: isTitan ? bossTitle : `无尽裂隙 · 第${num}波`,
    tag,
    count: isBoss ? 12 : Math.min(36, 20 + Math.floor(k * 0.6)),
    hp: Math.round(3400 * scale * (isFly ? 0.65 : kind === 'fast' ? 0.72 : 1)),
    armor: Math.round((isArmor ? 42 : 20) + k * 4.5),
    speed: +((kind === 'fast' ? 3.2 : isFly ? 2.15 * (1 - .1 * Math.min(1,Math.max(0,(num-140)/40))) : isArmor ? 1.55 : 1.98) * spdMul).toFixed(2),
    bounty: Math.round(14 * Math.pow(1.11, k)),
    gap: Math.max(0.26, (kind === 'fast' ? 0.36 : 0.5) - Math.min(0.14, k * 0.002)),
    fly: isFly,
    dualRegen: num >= 35 && (isArmor || isBoss),
    bossCount: twinBoss ? 2 : 1,
    boss: isBoss
      ? {
          name: bossTitle,
          hp: Math.round(68000 * scale * (isTitan ? 1.85 : 1)),
          armor: Math.round(24 + k * 4.5 + (isTitan ? 35 : 0)),
          speed: +(1.08 * (1 + Math.min(0.45, k * 0.005))).toFixed(2),
          bounty: Math.round(320 * Math.pow(1.11, k) * (isTitan ? 2.5 : 1)),
          leak: isTitan ? 20 : 15,
        }
      : null,
  };
}
