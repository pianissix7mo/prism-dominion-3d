import { N, at, WAY_SET } from './constants';
import { computeRoute, type RouteResult } from '../sim/pathfinding';

export interface BlueprintDef {
  id: string;
  name: string;
  sub: string;
  isDiag: boolean;
  targetSteps: number;
  order: number[];
  cellSet: Set<number>;
  towerOrder: number[];
  towerSet: Set<number>;
  finalRoute: RouteResult | null;
}

function makeBlueprint(
  id: string,
  name: string,
  sub: string,
  isDiag: boolean,
  coords: [number, number][],
  towerCoords: [number, number][],
): BlueprintDef {
  const seen = new Set<number>();
  const order: number[] = [];
  for (const [x, y] of coords) {
    if (x < 0 || y < 0 || x >= N || y >= N) continue;
    const c = at(x, y);
    if (!seen.has(c) && !WAY_SET.has(c)) {
      seen.add(c);
      order.push(c);
    }
  }
  const towerOrder = towerCoords.map(([x, y]) => at(x, y));
  const finalRoute = computeRoute(c => seen.has(c));
  return {
    id,
    name,
    sub,
    isDiag,
    targetSteps: finalRoute ? finalRoute.steps : 74,
    order,
    cellSet: seen,
    towerOrder,
    towerSet: new Set(towerOrder),
    finalRoute,
  };
}

export const BLUEPRINTS: Record<string, BlueprintDef> = (() => {
  const r = (x0: number, x1: number, y0: number, y1: number): [number, number][] => {
    const out: [number, number][] = [];
    const sx = x0 <= x1 ? 1 : -1;
    const sy = y0 <= y1 ? 1 : -1;
    for (let x = x0; sx > 0 ? x <= x1 : x >= x1; x += sx) {
      for (let y = y0; sy > 0 ? y <= y1 : y >= y1; y += sy) out.push([x, y]);
    }
    return out;
  };
  const dSum = (k: number, x0: number, x1: number): [number, number][] => {
    const o: [number, number][] = [];
    for (let x = x0; x <= x1; x++) {
      const y = k - x;
      if (x >= 0 && x < N && y >= 0 && y < N) o.push([x, y]);
    }
    return o;
  };
  const dDiff = (d: number, x0: number, x1: number): [number, number][] => {
    const o: [number, number][] = [];
    for (let x = x0; x <= x1; x++) {
      const y = x + d;
      if (x >= 0 && x < N && y >= 0 && y < N) o.push([x, y]);
    }
    return o;
  };
  const diamond = (cx: number, cy: number, R: number, skips: [number, number][]): [number, number][] => {
    const sk = new Set(skips.map(([x, y]) => at(x, y)));
    const o: [number, number][] = [];
    for (let dx = 0; dx <= R; dx++) {
      const dy = R - dx;
      for (const [sx, sy] of [
        [1, -1],
        [1, 1],
        [-1, 1],
        [-1, -1],
      ]) {
        const x = cx + sx * dx;
        const y = cy + sy * dy;
        if (x >= 0 && x < N && y >= 0 && y < N && !sk.has(at(x, y))) o.push([x, y]);
      }
    }
    return o;
  };
  const zigzag = (bx: number, gapTop: boolean, amp = 3): [number, number][] => {
    const o: [number, number][] = [];
    const p = amp * 2;
    for (let y = gapTop ? 2 : 0; y <= (gapTop ? 22 : 20); y++) {
      const m = y % p;
      o.push([bx + (m <= amp ? m : p - m), y]);
    }
    return o;
  };
  const vWing = (bx: number, gapTop: boolean): [number, number][] => {
    const o: [number, number][] = [];
    for (let y = gapTop ? 2 : 0; y <= (gapTop ? 22 : 20); y++) {
      o.push([bx + Math.min(Math.abs(y - 11), 5), y]);
    }
    return o;
  };

  const bp1 = makeBlueprint(
    'easy_snake', '三肋入门蛇阵', '63格 · 236步 · 新手', false,
    [...r(6, 6, 0, 20), ...r(11, 11, 22, 2), ...r(16, 16, 0, 20)],
    [[11, 11], [11, 15], [11, 7], [16, 15], [6, 7], [11, 19]],
  );

  const bp2 = makeBlueprint(
    'diag_blade', '斜刃龙脊阵', '104格 · 354步 · 纵斜', true,
    [
      ...dDiff(-14, 14, 20), ...dDiff(-10, 12, 22), ...dDiff(-6, 6, 20), ...dDiff(-2, 4, 22),
      ...dDiff(2, 0, 18), ...dDiff(6, 2, 16), ...dDiff(10, 0, 10), ...dDiff(14, 2, 8),
    ],
    [[11, 9], [11, 13], [8, 10], [14, 12], [14, 8], [8, 14]],
  );

  const bp3 = makeBlueprint(
    'diag_horizon', '横云斜梯阵', '96格 · 250步 · 横斜', true,
    [
      ...dSum(7, 0, 5), ...dSum(11, 2, 11), ...dSum(15, 0, 13), ...dSum(19, 2, 19),
      ...dSum(25, 3, 20), ...dSum(29, 9, 22), ...dSum(33, 11, 20), ...dSum(37, 17, 22),
    ],
    [[11, 8], [11, 14], [8, 11], [14, 11], [10, 9], [12, 13]],
  );

  const bp4 = makeBlueprint(
    'diag_diamond', '菱形斜涡阵', '109格 · 250步 · 聚火', true,
    [
      ...diamond(11, 11, 11, [[1, 10], [21, 10], [1, 12], [21, 12]]),
      ...dSum(6, 0, 4), ...dDiff(-16, 18, 22), ...dDiff(16, 0, 4), ...dSum(38, 18, 22),
      [11, 1], [11, 2], [11, 3], [11, 19], [11, 20], [11, 21],
      ...diamond(11, 11, 7, [[10, 5], [12, 17]]),
      [5, 11], [6, 11], [7, 11], [15, 11], [16, 11], [17, 11],
      ...diamond(11, 11, 3, [[12, 9], [10, 13]]), [11, 11],
    ],
    [[11, 11], [11, 4], [11, 18], [4, 11], [18, 11], [11, 8]],
  );

  const bp5 = makeBlueprint(
    'diag_zigzag', '闪电斜锯齿', '84格 · 320步 · 锯齿', true,
    [...zigzag(3, false, 3), ...zigzag(7, true, 3), ...zigzag(11, false, 3), ...zigzag(15, true, 3)],
    [[11, 12], [7, 12], [15, 12], [13, 10], [9, 10], [11, 6]],
  );

  const bp6 = makeBlueprint(
    'diag_chevron', '人字斜翼阵', '84格 · 332步 · V翼', true,
    [...vWing(2, false), ...vWing(6, true), ...vWing(10, false), ...vWing(14, true)],
    [[10, 11], [11, 10], [11, 12], [14, 11], [6, 11], [13, 8]],
  );

  const bp7 = makeBlueprint(
    'aura_cross', '星核光环阵', '100格 · 290步 · 光环', false,
    [
      ...r(4, 4, 0, 19), ...r(18, 18, 22, 3),
      ...r(6, 17, 4, 4), ...r(5, 16, 8, 8), ...r(6, 17, 12, 12), ...r(5, 16, 16, 16), ...r(6, 17, 20, 20),
    ],
    [[11, 12], [11, 8], [11, 16], [8, 12], [14, 12], [11, 4]],
  );

  const bp8 = makeBlueprint(
    'max_serpent', '六肋极限蛇', '124格 · 390步 · 极长', false,
    [
      ...r(4, 4, 0, 20), ...r(7, 7, 22, 2), ...r(10, 10, 0, 20),
      ...r(13, 13, 22, 2), ...r(16, 16, 0, 20), ...r(19, 19, 22, 4),
    ],
    [[10, 11], [13, 11], [10, 7], [13, 15], [16, 11], [7, 11]],
  );

  return {
    easy_snake: bp1,
    diag_blade: bp2,
    diag_horizon: bp3,
    diag_diamond: bp4,
    diag_zigzag: bp5,
    diag_chevron: bp6,
    aura_cross: bp7,
    max_serpent: bp8,
  };
})();

export const BP_LIST = Object.values(BLUEPRINTS);
