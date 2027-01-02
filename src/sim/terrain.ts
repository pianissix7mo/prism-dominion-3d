import { CELLS, N, at, gxOf, gyOf, type Waypoint } from '../data/constants';
import { MAPS, mapWaySet, mapWaypoints, type MapId } from './maps';
import { computeRoute } from './pathfinding';

export type TerrainKind = 'highland' | 'leyline' | 'rift';
export type TerrainMap = (TerrainKind | null)[];

export interface TerrainDef {
  kind: TerrainKind;
  name: string;
  short: string;
  col: string;
  desc: string;
}

export const TERRAIN_DEFS: Record<TerrainKind, TerrainDef> = {
  highland: {
    kind: 'highland',
    name: '星辉高台',
    short: '高台',
    col: '#7ce8ff',
    desc: '在此建塔获得 射程 +1.5、伤害 +22%',
  },
  leyline: {
    kind: 'leyline',
    name: '晶脉聚能区',
    short: '灵脉',
    col: '#5ef2a8',
    desc: '周围 2.4 格内击杀敌军额外掉落 +45% 灵金',
  },
  rift: {
    kind: 'rift',
    name: '虚空裂隙',
    short: '裂隙',
    col: '#b96cff',
    desc: '天然虚空屏障：不可建造，地面敌军必须绕行',
  },
};

export const LEYLINE_RADIUS = 2.4;
export const LEYLINE_GOLD_MULT = 0.45;
export const HIGHLAND_RANGE_ADD = 1.5;
export const HIGHLAND_DMG_MULT = 1.22;

export function emptyTerrain(): TerrainMap {
  return new Array<TerrainKind | null>(CELLS).fill(null);
}

// Keep generated rifts clear of waypoints and standard test/border anchor cells.
function tooCloseToWaypoint(c: number, minDist: number, waypoints: Waypoint[]): boolean {
  const x = gxOf(c);
  const y = gyOf(c);
  for (const w of waypoints) {
    if (Math.abs(x - w.x) + Math.abs(y - w.y) <= minDist) return true;
  }
  return false;
}

/**
 * Deterministic per-run special terrain generator.
 * Adapts landmark counts & waypoint clearance to the active map template while
 * guaranteeing a valid open route and well-spaced tactical landmarks.
 */
export function generateTerrain(rnd: () => number, mapId: MapId = 'citadel'): TerrainMap {
  const map = emptyTerrain();
  const placed: number[] = [];
  const waypoints = mapWaypoints(mapId);
  const waySet = mapWaySet(mapId);
  const counts = MAPS[mapId]?.terrainCounts ?? MAPS.citadel.terrainCounts;

  const farFromPlaced = (c: number, minDist: number): boolean => {
    const x = gxOf(c);
    const y = gyOf(c);
    for (const p of placed) {
      if (Math.hypot(x - gxOf(p), y - gyOf(p)) < minDist) return false;
    }
    return true;
  };

  // Candidate pools split into 4 quadrants so landmarks feel balanced across the 23x23 altar
  const pickFromBox = (
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    minWayDist: number,
    minPeerDist: number,
    checkRoute = false,
  ): number => {
    const cands: number[] = [];
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const c = at(x, y);
        if (waySet.has(c) || map[c] !== null) continue;
        if (tooCloseToWaypoint(c, minWayDist, waypoints)) continue;
        if (!farFromPlaced(c, minPeerDist)) continue;
        cands.push(c);
      }
    }
    // Fisher-Yates style partial pick with deterministic rng
    while (cands.length > 0) {
      const idx = Math.floor(rnd() * cands.length);
      const c = cands.splice(idx, 1)[0];
      if (checkRoute) {
        const r = computeRoute(k => k === c || map[k] === 'rift', waypoints);
        if (!r) continue;
      }
      return c;
    }
    return -1;
  };

  // 1. Astral Highlands (one in each inner quadrant, plus extra center-ring picks for highland-rich maps)
  const highlandBoxes: [number, number, number, number][] = [
    [5, 10, 5, 10],
    [12, 17, 5, 10],
    [5, 10, 12, 17],
    [12, 17, 12, 17],
  ];
  for (let i = 0; i < counts.highlands; i++) {
    const [x0, x1, y0, y1] = highlandBoxes[i] ?? [4, 18, 4, 18];
    let c = pickFromBox(x0, x1, y0, y1, 4, 4.2);
    if (c < 0) c = pickFromBox(x0, x1, y0, y1, 3, 2.8);
    if (c < 0) c = pickFromBox(4, 18, 4, 18, 3, 2.4);
    if (c >= 0) {
      map[c] = 'highland';
      placed.push(c);
    }
  }

  // 2. Leyline Kill Zones (spread across upper, middle, lower lanes)
  const leylineBoxes: [number, number, number, number][] = [
    [6, 16, 4, 8],
    [5, 17, 10, 13],
    [6, 16, 15, 19],
  ];
  for (let i = 0; i < counts.leylines; i++) {
    const [x0, x1, y0, y1] = leylineBoxes[i] ?? [4, 18, 4, 18];
    let c = pickFromBox(x0, x1, y0, y1, 3, 3.4);
    if (c < 0) c = pickFromBox(x0, x1, y0, y1, 2, 2.2);
    if (c < 0) c = pickFromBox(4, 18, 4, 18, 2, 2.0);
    if (c >= 0) {
      map[c] = 'leyline';
      placed.push(c);
    }
  }

  // 3. Void Rifts (impassable natural chasms away from borders & waypoints)
  const riftBoxes: [number, number, number, number][] = [
    [4, 9, 6, 15],
    [10, 13, 5, 17],
    [14, 18, 6, 16],
  ];
  for (let i = 0; i < counts.rifts; i++) {
    const [x0, x1, y0, y1] = riftBoxes[i] ?? [4, 18, 4, 18];
    let c = pickFromBox(x0, x1, y0, y1, 4, 3.4, true);
    if (c < 0) c = pickFromBox(x0, x1, y0, y1, 3, 2.2, true);
    if (c < 0) c = pickFromBox(4, 18, 4, 18, 3, 2.0, true);
    if (c >= 0) {
      map[c] = 'rift';
      placed.push(c);
    }
  }

  return map;
}

export function isNearLeyline(terrain: TerrainMap, x: number, y: number): boolean {
  const minX = Math.max(0, Math.floor(x - LEYLINE_RADIUS));
  const maxX = Math.min(N - 1, Math.ceil(x + LEYLINE_RADIUS));
  const minY = Math.max(0, Math.floor(y - LEYLINE_RADIUS));
  const maxY = Math.min(N - 1, Math.ceil(y + LEYLINE_RADIUS));
  const r2 = LEYLINE_RADIUS * LEYLINE_RADIUS;
  for (let gy = minY; gy <= maxY; gy++) {
    const row = gy * N;
    for (let gx = minX; gx <= maxX; gx++) {
      if (terrain[row + gx] === 'leyline') {
        const dx = gx + 0.5 - x;
        const dy = gy + 0.5 - y;
        if (dx * dx + dy * dy <= r2) return true;
      }
    }
  }
  return false;
}

export function sanitizeTerrain(raw: unknown): TerrainMap {
  if (!Array.isArray(raw) || raw.length !== CELLS) return emptyTerrain();
  return raw.map(v => (v === 'highland' || v === 'leyline' || v === 'rift' ? v : null));
}

export function countTerrain(terrain: TerrainMap, kind: TerrainKind): number {
  let n = 0;
  for (let i = 0; i < terrain.length; i++) {
    if (terrain[i] === kind) n++;
  }
  return n;
}

/**
 * Deterministic mid-run Terrain Surge (every 6 waves): awakens 1 new Leyline
 * near the active route (or an Astral Highland if leylines are already abundant).
 * Never spawns a rift, so existing mazes & paths are never disrupted.
 */
export function triggerTerrainSurge(
  terrain: TerrainMap,
  routeCells: number[],
  occupied: (c: number) => boolean,
  rnd: () => number,
  mapId: MapId = 'citadel',
): { cell: number; kind: 'leyline' | 'highland' } | null {
  const waypoints = mapWaypoints(mapId);
  const waySet = mapWaySet(mapId);
  const leyCount = countTerrain(terrain, 'leyline');
  const highCount = countTerrain(terrain, 'highland');
  const wantKind: 'leyline' | 'highland' = leyCount < 5 ? 'leyline' : highCount < 6 ? 'highland' : 'leyline';
  if (leyCount >= 5 && highCount >= 6) return null;

  const cands: number[] = [];
  if (wantKind === 'leyline' && routeCells.length > 10) {
    // Prefer plain cells on or adjacent to the middle 60% of the active route
    const lo = Math.floor(routeCells.length * 0.2);
    const hi = Math.floor(routeCells.length * 0.8);
    const seen = new Set<number>();
    for (let i = lo; i < hi; i++) {
      const c = routeCells[i];
      if (seen.has(c) || waySet.has(c) || terrain[c] !== null) continue;
      seen.add(c);
      if (tooCloseToWaypoint(c, 3, waypoints)) continue;
      if (isNearLeyline(terrain, gxOf(c) + 0.5, gyOf(c) + 0.5)) continue;
      cands.push(c);
    }
  }
  if (!cands.length) {
    for (let y = 4; y <= N - 5; y++) {
      for (let x = 4; x <= N - 5; x++) {
        const c = at(x, y);
        if (waySet.has(c) || terrain[c] !== null) continue;
        if (tooCloseToWaypoint(c, 3, waypoints)) continue;
        if (wantKind === 'highland' && occupied(c)) continue;
        cands.push(c);
      }
    }
  }
  if (!cands.length) return null;
  const pick = cands[Math.floor(rnd() * cands.length)];
  terrain[pick] = wantKind;
  return { cell: pick, kind: wantKind };
}
