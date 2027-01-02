import { AIR_SEG, WAY, WAY_SET, at, type Waypoint } from '../data/constants';

export type MapId = 'citadel' | 'hourglass' | 'spiral_sanctum' | 'twin_ridge' | 'prism_cross';
export type MapChoice = 'random' | MapId;

export interface AirSegData {
  pts: [number, number][];
  cum: number[];
  len: number;
}

export interface MapDef {
  id: MapId;
  name: string;
  short: string;
  icon: string;
  col: string;
  brief: string;
  waypoints: Waypoint[];
  waySet: Set<number>;
  airSeg: AirSegData;
  terrainCounts: {
    highlands: number;
    leylines: number;
    rifts: number;
  };
  classicBlueprints: boolean;
}

function buildWaypoints(coords: [[number, number], [number, number], [number, number], [number, number]]): Waypoint[] {
  const meta: [string, string][] = [
    ['起', '#54cca8'],
    ['壹', '#ebc26c'],
    ['贰', '#ebc26c'],
    ['终', '#e35d6a'],
  ];
  return coords.map(([x, y], i) => ({
    x,
    y,
    c: at(x, y),
    glyph: meta[i][0],
    col: meta[i][1],
  }));
}

function buildAirSeg(way: Waypoint[]): AirSegData {
  const pts = way.map(w => [w.x + 0.5, w.y + 0.5] as [number, number]);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  return { pts, cum, len: cum[cum.length - 1] };
}

function makeMap(
  id: MapId,
  name: string,
  short: string,
  icon: string,
  col: string,
  brief: string,
  waypoints: Waypoint[],
  terrainCounts: { highlands: number; leylines: number; rifts: number },
  classicBlueprints = false,
  reuseClassic?: { waySet: Set<number>; airSeg: AirSegData },
): MapDef {
  return {
    id,
    name,
    short,
    icon,
    col,
    brief,
    waypoints,
    waySet: reuseClassic ? reuseClassic.waySet : new Set<number>(waypoints.map(w => w.c)),
    airSeg: reuseClassic ? reuseClassic.airSeg : buildAirSeg(waypoints),
    terrainCounts,
    classicBlueprints,
  };
}

export const MAPS: Record<MapId, MapDef> = {
  citadel: makeMap(
    'citadel',
    '星辉圣城',
    '经典三折',
    '🏛',
    '#7ce8ff',
    '经典 Z 字三折路径，地形均衡，完整适配全部 8 套迷宫蓝图',
    WAY,
    { highlands: 4, leylines: 3, rifts: 3 },
    true,
    { waySet: WAY_SET, airSeg: AIR_SEG },
  ),
  hourglass: makeMap(
    'hourglass',
    '沙漏双峡',
    '中轴收束',
    '⏳',
    '#ffd86b',
    '东西进出、南北折返；高台与裂隙丰富，中轴极易打造重火力漏斗',
    buildWaypoints([[1, 11], [19, 2], [3, 20], [21, 11]]),
    { highlands: 5, leylines: 3, rifts: 4 },
  ),
  spiral_sanctum: makeMap(
    'spiral_sanctum',
    '环星圣坛',
    '中枢要塞',
    '🌀',
    '#5ef2a8',
    '敌军沿外环扫荡后直扑棋盘正中圣坛，晶脉丰富、中心塔可 360° 覆盖',
    buildWaypoints([[1, 1], [21, 1], [1, 21], [11, 11]]),
    { highlands: 4, leylines: 4, rifts: 3 },
  ),
  twin_ridge: makeMap(
    'twin_ridge',
    '双岭回廊',
    '纵谷双岭',
    '⛰',
    '#ff9d6e',
    '南北纵向双岭折返路线，高台与天然裂隙密集，适合纵深长廊筑墙',
    buildWaypoints([[2, 21], [2, 2], [20, 21], [20, 2]]),
    { highlands: 5, leylines: 3, rifts: 4 },
  ),
  prism_cross: makeMap(
    'prism_cross',
    '棱镜十字',
    '对角穿心',
    '✦',
    '#d99eff',
    '对角 X 字穿心往复，敌军两次经过中央交汇区且晶脉充沛',
    buildWaypoints([[21, 2], [2, 20], [2, 2], [21, 20]]),
    { highlands: 4, leylines: 4, rifts: 3 },
  ),
};

export const MAP_IDS: MapId[] = [
  'citadel',
  'hourglass',
  'spiral_sanctum',
  'twin_ridge',
  'prism_cross',
];

export function isMapId(v: unknown): v is MapId {
  return typeof v === 'string' && v in MAPS;
}

export function pickRandomMapId(rnd: () => number): MapId {
  const idx = Math.floor(rnd() * MAP_IDS.length) % MAP_IDS.length;
  return MAP_IDS[Math.max(0, idx)];
}

export function mapWaypoints(id: MapId): Waypoint[] {
  return MAPS[id]?.waypoints ?? WAY;
}

export function mapWaySet(id: MapId): Set<number> {
  return MAPS[id]?.waySet ?? WAY_SET;
}

export function mapAirSeg(id: MapId): AirSegData {
  return MAPS[id]?.airSeg ?? AIR_SEG;
}
