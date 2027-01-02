import type { GameState, GemCell } from './state';
import { ECO, gxOf, gyOf } from '../data/constants';
import { SPECIALS } from '../data/specials';
import type { Sigil } from '../data/relics';
import type { ElementId } from '../data/elements';

export type Gifts = Partial<Record<Sigil, number>>;
export const sovereign = 'immortal_sovereign';
export const milestones = [
  [11, '双目标'],
  [21, '神舰伤害 +60%'],
  [31, '帝域 · 8 格友塔增伤 18%'],
  [41, '主动技 · 帝令'],
  [51, '星冠进化'],
] as const;
export function formation() {
  return {
    providers: new Map<number, number[]>(),
    counts: {} as Partial<Record<ElementId, number>>,
    types: 0,
    global: {} as Gifts,
    lord: null as GemCell | null,
  };
}
export function lifeCap(S: GameState) {
  return ECO.maxLives + Math.round(6 * (S.field.global.tree || 0));
}
export function starPower(star: number) {
  // Continue with a tangent instead of compounding indefinitely.
  return 1.26 ** Math.min(star, 32) * (1 + 0.24 * Math.max(0, star - 32));
}
export function crownPower(g: GemCell) {
  return 1 + 0.22 * Math.sqrt(Math.max(0, (g.level || 1) - 1) / 10);
}
export function consolidate(S: GameState, existing?: GemCell) {
  const towers = S.cells.filter((g): g is GemCell => g?.type === 'GEM' && g.specId === sovereign && !g.cand);
  const main = existing ?? towers.sort((a, b) => b.star - a.star || b.mvp - a.mvp || a.c - b.c)[0];
  if (!main) return;
  main.level ??= 1;
  for (const g of towers) {
    if (g === main) continue;
    main.level += (g.level || 1) + 9;
    main.star = existing ? Math.max(main.star, g.star) : main.star + g.star;
    main.mvp += g.mvp;
    main.dmg += g.dmg;
    main.kills += g.kills;
    main.greedBonus += g.greedBonus || 0;
    main.pow = Math.max(main.pow, g.pow);
    main.locked ||= g.locked;
    main.path ??= g.path;
    S.cells[g.c] = { type: 'WALL', c: g.c };
  }
  return main;
}

const weights = [1, 0.4, 0.15];
export function stack(values: number[]) {
  return values
    .sort((a, b) => b - a)
    .slice(0, 3)
    .reduce((sum, v, i) => sum + v * weights[i], 0);
}
function increment(bag: Gifts, key: Sigil) {
  const prev = bag[key] || 0;
  bag[key] = prev === 0 ? 1 : prev === 1 ? 1.4 : 1.55;
  return bag[key] - prev;
}
export function collect(S: GameState, kept: GemCell[]) {
  const f = formation();
  for (const g of kept) {
    if (g.elem && !g.specId) f.counts[g.elem] = (f.counts[g.elem] || 0) + 1;
    if (g.specId === sovereign) f.lord = g;
    const key = g.specId && SPECIALS[g.specId]?.sigil;
    if (key) increment(f.global, key);
    g.gifts = {};
    g.beneficiaries = 0;
  }
  f.types = Object.keys(f.counts).length;
  S.field = f;
  S.lives = Math.min(lifeCap(S), S.lives);
}
export function nearby(a: GemCell, b: GemCell, r: number) {
  return Math.hypot(gxOf(a.c) - gxOf(b.c), gyOf(a.c) - gyOf(b.c)) <= r + 0.1;
}
export function grant(target: GemCell, source: GemCell, key: Sigil) {
  return increment(target.gifts!, key) > 0 && target !== source;
}
