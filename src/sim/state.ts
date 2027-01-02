import { collect, crownPower, formation, grant, nearby, stack, starPower, type Gifts } from './formation';
import { GUARDIANS, type GuardianId } from './guardians';
import type { Trait } from './invasion';
import { freshRun, freshReport, ruleFor, haste, overflow, type Run, type Report, type Path } from './progression';
import {
  HIGHLAND_DMG_MULT,
  HIGHLAND_RANGE_ADD,
  emptyTerrain,
  type TerrainMap,
} from './terrain';
import { mapAirSeg, mapWaySet, mapWaypoints, type AirSegData, type MapId } from './maps';
import { CELLS, ECO, QUAL, gxOf, gyOf, type Waypoint } from '../data/constants';
import { ELEMENTS, ELEM_KEYS, type ElementId } from '../data/elements';
import { SPECIALS, type RecipeReq } from '../data/specials';
import { getWaveSpec } from '../data/waves';
import { computeRoute, type RouteResult } from './pathfinding';

export type GamePhase = 'PLACE' | 'PICK' | 'READY' | 'COMBAT' | 'VICTORY' | 'DEFEAT';
export type TargetMode = 'first' | 'strong' | 'close';

export interface WallCell {
  type: 'WALL';
  c: number;
  elem?: ElementId;
}

export interface GemCell {
  level?: number;
  gifts?: Gifts;
  beneficiaries?: number;
  path?: Path;
  type: 'GEM';
  id: number;
  c: number;
  elem: ElementId | null;
  q: number;
  specId: string | null;
  star: number;
  mvp: number;
  pow: number;
  greedBonus: number;
  cand: boolean;
  slot: number;
  wasWall: boolean;
  dmg: number;
  waveDmg: number;
  kills: number;
  mode: TargetMode;
  cd: number;
  recoil: number;
  dropAnim: number;
  spin: number;
  shotsFired: number;
  auraSpd: number;
  auraDmg: number;
  auraCrit: number;
  auraCritDmg: number;
  auraSources: number;
  locked?: boolean;
  focusTargetId?: number;
  focusStacks?: number;
  suppressedT?: number;
}

export type BoardCell = WallCell | GemCell | null;

export interface SlotItem {
  elem: ElementId;
  u: number;
  placed: boolean;
}

export interface PreviewResult {
  ok: boolean;
  why?: string;
  isGem?: boolean;
  blocked?: boolean;
  overWall?: boolean;
  route?: RouteResult;
}

export interface CoachAdvice {
  nextBpCells: number[];
  bestWallCell: number;
  bestWallDelta: number;
  bestTowerCell: number;
  bestTowerCov: number;
  pickRecId: number;
  text: string;
}

export interface PoisonStack {
  dps: number;
  t: number;
  tower: GemCell | null;
}

export interface PlagueMark {
  dps: number;
  burst: number;
  tower: GemCell;
  col: string;
}

export interface MirrorMark {
  stored: number;
  pct: number;
  t: number;
  maxT: number;
  rad: number;
  base: number;
  tower: GemCell;
}

export interface EnemyUnit {
  controlScale?: number;
  age: number;
  resolve: number;
  unstoppable: number;
  budget: number;
  reflectCd: number;
  trait?: Trait;
  titan: boolean;
  invulnerable: number;
  lastStand: boolean;
  shield?: number;
  enraged?: boolean;
  id: number;
  kind: string;
  name: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  armor: number;
  speed: number;
  bounty: number;
  leak: number;
  fly: boolean;
  isBoss: boolean;
  regen: boolean;
  dist: number;
  left: number;
  ang: number;
  hitFlash: number;
  dead: boolean;
  slow: number;
  slowT: number;
  stunT: number;
  stunImmT: number;
  shred: number;
  shredT: number;
  amp: number;
  ampT: number;
  lunarCrit: number;
  lunarT: number;
  rewindCd: number;
  kbCd: number;
  midasMult: number;
  midasT: number;
  bossCoinCd: number;
  eclipseStacks: number;
  eclipseT: number;
  mirrorMark: MirrorMark | null;
  poisons: PoisonStack[];
  burnDps: number;
  burnT: number;
  burnTower: GemCell | null;
  plagueMark: PlagueMark | null;
  shatterCd: number;
  conductCd: number;
  pierceCd: number;
  collapseCd: number;
  wallTickCd: number;
  bossAbilityCd: number;
  tempArmor: number;
  tempArmorT: number;
  hasteT: number;
}

export interface SpawnSpec {
  trait?: Trait;
  t: number;
  kind: string;
  name: string;
  hp: number;
  armor: number;
  speed: number;
  bounty: number;
  leak: number;
  fly: boolean;
  isBoss: boolean;
  regen: boolean;
}

export interface ProjectileVfx {
  x: number;
  y: number;
  z: number;
  target: EnemyUnit | null;
  tx: number;
  ty: number;
  tz: number;
  speed: number;
  col: string;
  trail: string;
  size: number;
  tower: GemCell;
  dmg: number;
  kind: string;
}

export interface BeamVfx {
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  col: string;
  core?: string;
  w: number;
  life: number;
  maxLife: number;
  jagged?: boolean;
}

export interface PillarVfx {
  x: number;
  y: number;
  col: string;
  width: number;
  life: number;
  maxLife: number;
}

export interface ZoneVfx {
  kind: 'blackhole' | 'oblivion' | 'solar' | 'timewarp' | 'storm' | 'doomstorm';
  x: number;
  y: number;
  r: number;
  life: number;
  maxLife: number;
  dps?: number;
  implosion?: number;
  slow?: number;
  shred?: number;
  amp?: number;
  pull?: boolean;
  reactionEcho?: boolean;
  zapT?: number;
  zapDmg?: number;
  stunT?: number;
  mirrorPct?: number;
  mirrorDur?: number;
  mirrorRad?: number;
  mirrorBase?: number;
  tower: GemCell | null;
}

export interface CombatDrone {
  ownerId: number;
  idx: number;
  total: number;
  x: number;
  y: number;
  z: number;
  ang: number;
  cd: number;
  col: string;
  hi: string;
  ringCol: string;
}

export interface RuneVfx {
  x: number;
  y: number;
  r: number;
  col: string;
  life: number;
  maxLife: number;
}

export interface RingVfx {
  x: number;
  y: number;
  col: string;
  maxR: number;
  life: number;
  maxLife: number;
}

export interface DecalVfx {
  x: number;
  y: number;
  r: number;
  kind: 'scorch' | 'frost' | 'acid';
  life: number;
  maxLife: number;
}

export interface ShardVfx {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  col: string;
  size: number;
  life: number;
  maxLife: number;
}

export interface FloatText {
  x: number;
  y: number;
  z: number;
  text: string;
  col: string;
  life: number;
  maxLife: number;
  big: boolean;
}

export interface QuarryDrone {
  idx: number;
  lane: number;
  phase: number;
  speed: number;
  carrying: boolean;
  sparkT: number;
  elite: boolean;
}

export interface ToastMsg {
  id: number;
  msg: string;
  kind: '' | 'good' | 'bad' | 'myth' | 'eternal' | 'immortal';
}

export interface CameraFocusEvent {
  u: number;
  v: number;
  duration: number;
  zoomScale: number;
}

export type TerraformMode = 'raise_highland' | 'seal_rift';

export interface GameState {
  field: ReturnType<typeof formation>;
  mapId: MapId;
  terrain: TerrainMap;
  swapCharges: number;
  swapBuys: number;
  swapMode: number;
  terraformCharges: number;
  terraformBuys: number;
  terraformHighlandsUsed: number;
  terraformMode: TerraformMode | null;
  soulCd: number;
  decreeCd: number;
  decreeT: number;
  effects: number;
  run: Run;
  report: Report;
  rnd: ReturnType<typeof mulberry>;
  cells: BoardCell[];
  boardVersion: number;
  phase: GamePhase;
  endless: boolean;
  wave: number;
  lives: number;
  gold: number;
  earnedGold: number;
  miners: number;
  minerEffLv: number;
  qLv: number;
  diff: number;
  risk: number;
  speed: number;
  paused: boolean;
  nextId: number;
  totalDmg: number;
  totalKills: number;
  maxSteps: number;
  legCount: number;
  mythCount: number;
  eternalCount: number;
  immortalCount: number;
  waveRerolls: number;
  directForgeBuys: Record<number, number>;
  forgePickElem: ElementId;
  forgeMode: { elem: ElementId; q: number; cost: number } | null;
  tech: { dmg: number; spd: number; crit: number; healBuys: number };
  spellCd: { overdrive: number; orbital: number; singularity: number };
  overdriveT: number;
  activeTab: 'recipes' | 'economy' | 'intel';
  recFilter: string;
  recCat: string;
  activeBpId: string | null;
  previewBpId: string | null;
  coachOn: boolean;
  coachCollapsed: boolean;
  showTips: boolean;
  advice: CoachAdvice;
  slots: SlotItem[];
  undoSnap: BoardCell[] | null;
  route: RouteResult | null;
  selectedCell: number;
  confirmDemolishId: number | null;
  hoverCell: number;
  hoverPreview: PreviewResult | null;
  hoverSpecId: string | null;
  viewWave: number;
  enemies: EnemyUnit[];
  queue: SpawnSpec[];
  combatTime: number;
  shots: ProjectileVfx[];
  beams: BeamVfx[];
  pillars: PillarVfx[];
  zones: ZoneVfx[];
  drones: CombatDrone[];
  runes: RuneVfx[];
  rings: RingVfx[];
  decals: DecalVfx[];
  shards: ShardVfx[];
  floats: FloatText[];
  quarryDrones: QuarryDrone[];
  time: number;
  shake: number;
  flashAlpha: number;
  flashCol: string;
  toast: ToastMsg | null;
  cameraFocusEvent: CameraFocusEvent | null;
  endSnapshot: {
    win: boolean;
    diffName: string;
    guardianName?: string;
    wave: number;
    maxSteps: number;
    totalDmg: number;
    miners: number;
    minerEffLv: number;
    legCount: number;
    mythCount: number;
    eternalCount: number;
    immortalCount: number;
    topTowerName: string;
    earnedGold: number;
  } | null;
}

export const mulberry = (seed: number) => {
  let a = seed | 0;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // Expose the current generator state without changing its sequence.
  return Object.assign(next, { snapshot: () => a });
};

export function createInitialState(seed = 1): GameState {
  return {
    run: freshRun(),
    report: freshReport(),
    mapId: 'citadel',
    terrain: emptyTerrain(),
    swapCharges: 1,
    swapBuys: 0,
    swapMode: -1,
    terraformCharges: 0,
    terraformBuys: 0,
    terraformHighlandsUsed: 0,
    terraformMode: null,
    rnd: mulberry(seed),
    cells: new Array<BoardCell>(CELLS).fill(null),
    boardVersion: 1,
    phase: 'PLACE',
    endless: false,
    wave: 1,
    lives: ECO.startLives,
    gold: ECO.startGold,
    earnedGold: 0,
    miners: 1,
    minerEffLv: 0,
    qLv: 1,
    diff: 1,
    risk: 0,
    speed: 1,
    paused: false,
    nextId: 1,
    totalDmg: 0,
    totalKills: 0,
    maxSteps: 74,
    legCount: 0,
    mythCount: 0,
    eternalCount: 0,
    field: formation(),
    soulCd: 0,
    decreeCd: 0,
    decreeT: 0,
    effects: 0.65,
    immortalCount: 0,
    waveRerolls: 0,
    directForgeBuys: { 2: 0, 3: 0 },
    forgePickElem: 'pearl',
    forgeMode: null,
    tech: { dmg: 0, spd: 0, crit: 0, healBuys: 0 },
    spellCd: { overdrive: 0, orbital: 0, singularity: 0 },
    overdriveT: 0,
    activeTab: 'recipes',
    recFilter: 'all',
    recCat: 'all',
    activeBpId: 'diag_blade',
    previewBpId: null,
    coachOn: true,
    coachCollapsed: true,
    showTips: false,
    advice: {
      nextBpCells: [],
      bestWallCell: -1,
      bestWallDelta: 0,
      bestTowerCell: -1,
      bestTowerCov: 0,
      pickRecId: -1,
      text: '',
    },
    slots: [],
    undoSnap: null,
    route: null,
    selectedCell: -1,
    confirmDemolishId: null,
    hoverCell: -1,
    hoverPreview: null,
    hoverSpecId: null,
    viewWave: 0,
    enemies: [],
    queue: [],
    combatTime: 0,
    shots: [],
    beams: [],
    pillars: [],
    zones: [],
    drones: [],
    runes: [],
    rings: [],
    decals: [],
    shards: [],
    floats: [],
    quarryDrones: [],
    time: 0,
    shake: 0,
    flashAlpha: 0,
    flashCol: '#ffffff',
    toast: null,
    cameraFocusEvent: null,
    endSnapshot: null,
  };
}

let toastSeq = 1;
export function pushToast(
  S: GameState,
  msg: string,
  kind: ToastMsg['kind'] = '',
): void {
  S.toast = { id: toastSeq++, msg, kind };
}

export function syncQuarryDrones(S: GameState): void {
  const vis = Math.min(34, S.miners);
  while (S.quarryDrones.length < vis) {
    const idx = S.quarryDrones.length;
    S.quarryDrones.push({
      idx,
      lane: 2.7 + (idx % 12) * 1.25 + ((idx / 12) | 0) * 0.34,
      phase: (idx * 0.37) % 1,
      speed: 0.24 + (idx % 3) * 0.03,
      carrying: false,
      sparkT: 0,
      elite: idx >= 12,
    });
  }
  if (S.quarryDrones.length > vis) S.quarryDrones.length = vis;
}

export function stateWaypoints(S: Pick<GameState, 'mapId'>): Waypoint[] {
  return mapWaypoints(S.mapId);
}

export function stateWaySet(S: Pick<GameState, 'mapId'>): Set<number> {
  return mapWaySet(S.mapId);
}

export function stateAirSeg(S: Pick<GameState, 'mapId'>): AirSegData {
  return mapAirSeg(S.mapId);
}

export function reroute(S: GameState): void {
  S.route = computeRoute(c => S.cells[c] !== null || S.terrain[c] === 'rift', stateWaypoints(S));
  if (S.route && S.route.steps > S.maxSteps) S.maxSteps = S.route.steps;
  S.boardVersion++;
}

export function handSlotCount(S: GameState): number {
  return S.run.guardian === 'alchemist' ? 6 : 5;
}

export function effectiveExcavateCost(S: GameState): number {
  if (S.run.guardian === 'architect') return 0;
  return ECO.excavateCost + (S.run.ranks.labyrinth || 0) * 15;
}

export function effectiveRerollCost(S: GameState): number {
  const base = ECO.rerollCost(S.waveRerolls);
  return S.run.guardian === 'alchemist' ? Math.max(5, Math.ceil(base * 0.5)) : base;
}

export function swapBuyCost(buys: number): number {
  return Math.round(120 * Math.pow(1.55, buys));
}

export function terraformBuyCost(buys: number): number {
  return Math.round(140 * Math.pow(1.55, buys));
}

export const MAX_TERRAFORM_HIGHLANDS = 3;

export function guardianLabel(id: GuardianId): string {
  return GUARDIANS[id]?.name ?? GUARDIANS.none.name;
}

export function newRoundSlots(S: GameState): void {
  S.phase = 'PLACE';
  S.undoSnap = null;
  S.waveRerolls = 0;
  S.swapMode = -1;
  S.terraformMode = null;
  const count = handSlotCount(S);
  S.slots = Array.from({ length: count }, () => ({
    elem: ELEM_KEYS[(S.rnd() * ELEM_KEYS.length) | 0],
    u: S.rnd(),
    placed: false,
  }));
  reroute(S);
}

export function rollQFromU(S: GameState, u: number): number {
  const odds = ECO.qLevels[S.qLv - 1].odds;
  let acc = 0;
  const p = u * 100;
  for (let q = 0; q < 4; q++) {
    acc += odds[q];
    if (p < acc) return q;
  }
  return 3;
}

export function currentHand(S: GameState): {
  slot: number;
  elem: ElementId;
  q: number;
  isForge: boolean;
} | null {
  if (S.forgeMode) {
    return { slot: -1, elem: S.forgeMode.elem, q: S.forgeMode.q, isForge: true };
  }
  if (S.phase !== 'PLACE') return null;
  const i = S.slots.findIndex(sl => !sl.placed);
  return i < 0
    ? null
    : { slot: i, elem: S.slots[i].elem, q: rollQFromU(S, S.slots[i].u), isForge: false };
}

let cachedKeptCells: BoardCell[] | null = null;
let cachedKeptVer = -1;
let cachedKeptList: GemCell[] = [];

export function allGems(S: GameState): GemCell[] {
  const out: GemCell[] = [];
  for (let i = 0; i < CELLS; i++) {
    const v = S.cells[i];
    if (v && v.type === 'GEM') out.push(v);
  }
  return out;
}

export function keptGems(S: GameState): GemCell[] {
  const out: GemCell[] = [];
  for (let i = 0; i < CELLS; i++) {
    const v = S.cells[i];
    if (v && v.type === 'GEM' && !v.cand) out.push(v);
  }
  return out;
}

export function keptGemsFast(S: GameState): readonly GemCell[] {
  if (cachedKeptCells === S.cells && cachedKeptVer === S.boardVersion) {
    return cachedKeptList;
  }
  const out: GemCell[] = [];
  for (let i = 0; i < CELLS; i++) {
    const v = S.cells[i];
    if (v && v.type === 'GEM' && !v.cand) out.push(v);
  }
  cachedKeptCells = S.cells;
  cachedKeptVer = S.boardVersion;
  cachedKeptList = out;
  return out;
}

export function candGems(S: GameState): GemCell[] {
  return allGems(S)
    .filter(g => g.cand)
    .sort((a, b) => a.slot - b.slot);
}

export function selectedGem(S: GameState): GemCell | null {
  const v = S.selectedCell >= 0 ? S.cells[S.selectedCell] : null;
  return v && v.type === 'GEM' ? v : null;
}

export interface AuraInfo {
  r: number;
  spd: number;
  dmg: number;
  crit: number;
  critDmg: number;
  col: string;
}

export function towerAuraInfo(g: GemCell): AuraInfo | null {
  if (g.specId) {
    const sp = SPECIALS[g.specId];
    if (!sp.buffAuraR) return null;
    return {
      r: sp.buffAuraR + 0.15 * (g.star || 0),
      spd: sp.buffSpd || 0,
      dmg: sp.buffDmg || 0,
      crit: sp.buffCrit || 0,
      critDmg: sp.buffCritDmg || 0,
      col: sp.ringCol,
    };
  }
  if (g.elem === 'opal') {
    const E = ELEMENTS.opal;
    return {
      r: E.buffAuraR![g.q] + 0.15 * (g.star || 0),
      spd: E.buffSpd![g.q],
      dmg: E.buffDmg![g.q],
      crit: E.buffCrit![g.q],
      critDmg: 0,
      col: E.hex,
    };
  }
  return null;
}

export function refreshAuras(S: GameState): void {
  const kept = keptGems(S);
  for (const g of allGems(S)) {
    g.auraSpd = 0;
    g.auraDmg = 0;
    g.auraCrit = 0;
    g.auraCritDmg = 0;
    g.auraSources = 0;
  }
  collect(S, kept);
  const emitters: { g: GemCell; info: AuraInfo }[] = [];
  for (const g of kept) {
    const info = towerAuraInfo(g);
    if (info) emitters.push({ g, info });
  }
  for (const t of kept) {
    const providers = new Set<GemCell>();
    const buffs: typeof emitters = [];
    const lord = S.field.lord;
    for (const source of emitters) {
      const { g, info } = source;
      if (!nearby(t, g, info.r)) continue;
      const key = g.specId && SPECIALS[g.specId].sigil;
      if (key) {
        if (!['tree', 'glass', 'soul'].includes(key) && grant(t, g, key)) providers.add(g);
      } else if (t !== g) buffs.push(source);
    }
    // Match credit to the three actual providers of each stat. A fourth aura
    // must not count toward the support report just because it is nearby.
    const stat = (key: 'spd' | 'dmg' | 'crit' | 'critDmg') => {
      const best = buffs
        .filter((b) => b.info[key] > 0)
        .sort((a, b) => b.info[key] - a.info[key])
        .slice(0, 3);
      for (const b of best) providers.add(b.g);
      return stack(best.map((b) => b.info[key]));
    };
    t.auraSpd = stat('spd');
    t.auraDmg = stat('dmg');
    t.auraCrit = stat('crit');
    t.auraCritDmg = stat('critDmg');
    if (lord && lord !== t && lord.level! >= 31 && nearby(t, lord, 8)) {
      t.auraDmg += 0.18;
      providers.add(lord);
    }
    t.auraSources = providers.size;
    for (const g of providers) g.beneficiaries!++;
    if (providers.size)
      S.field.providers.set(
        t.id,
        Array.from(providers, (g) => g.id),
      );
    if (t.gifts?.prism) {
      const types = new Set(kept.filter((g) => nearby(g, t, 5)).map((g) => g.specId || g.elem));
      t.auraDmg += 0.03 * Math.min(8, types.size) * t.gifts.prism;
    }
  }
}

export function syncCombatDrones(S: GameState): void {
  const carriers = new Map<number, { g: GemCell; sp: (typeof SPECIALS)[string] }>();
  for (const g of keptGems(S)) {
    const sp = g.specId ? SPECIALS[g.specId] : null;
    if (sp && sp.drones) carriers.set(g.id, { g, sp });
  }
  S.drones = S.drones.filter(d => carriers.has(d.ownerId));
  for (const [id, { g, sp }] of carriers.entries()) {
    const cur = S.drones.filter(d => d.ownerId === id);
    const gx = gxOf(g.c) + 0.5;
    const gy = gyOf(g.c) + 0.5;
    const total = sp.drones!;
    for (let i = cur.length; i < total; i++) {
      S.drones.push({
        ownerId: id,
        idx: i,
        total,
        x: gx,
        y: gy,
        z: 1.55 + (i % 4) * 0.14,
        ang: (i / total) * Math.PI * 2,
        cd: 0.1 * i,
        col: sp.hex,
        hi: sp.hi,
        ringCol: sp.ringCol,
      });
    }
  }
}

export interface ComputedGemStat {
  name: string;
  tier: 'base' | 'legendary' | 'mythic' | 'eternal' | 'immortal';
  tierName: string;
  dmg: number;
  rate: number;
  range: number;
  critC: number;
  critX: number;
  dps: number;
  desc: string;
  rgb: [number, number, number];
  rgb2?: [number, number, number];
  hex: string;
  hi: string;
  dark: string;
  cut: string;
  m: number;
  techDot: number;
}

export function gemStat(S: GameState, g: GemCell): ComputedGemStat {
  const ranks = S.run.ranks;
  const onHighland = S.terrain[g.c] === 'highland';
  const steps = S.route ? S.route.steps : 74;
  const architectActive = S.run.guardian === 'architect' && steps >= 180;
  const labBonus =
    ranks.labyrinth > 0 && steps > 100
      ? Math.min(0.8, Math.floor((steps - 100) / 50) * 0.1 * ranks.labyrinth)
      : 0;
  const salvageBonus =
    ranks.salvage > 0 && S.run.salvageSouls > 0
      ? Math.min(0.9, Math.floor(S.run.salvageSouls / 10) * 0.03 * ranks.salvage)
      : 0;
  const asceticActive = ranks.ascetic > 0 && S.gold < 200;
  const sovereignBonus = S.run.guardian === 'sovereign' && g.specId ? 1.12 : 1;

  const starDmg =
    starPower(g.star || 0) *
    crownPower(g) *
    (S.field.types >= 5 ? 1.12 : 1) *
    (S.decreeT > 0 ? 1.45 : 1) *
    ((S.field.counts.ruby || 0) >= 3 &&
    (g.elem === 'ruby' || (g.specId && (SPECIALS[g.specId].burnDps || SPECIALS[g.specId].sigil === 'lava')))
      ? 1.4
      : 1) *
    Math.pow(1.12, ranks.power) *
    (g.path === 'sun' ? 1.35 : 1) *
    (onHighland ? HIGHLAND_DMG_MULT : 1) *
    (architectActive ? 1.18 : 1) *
    sovereignBonus *
    (1 + (S.run.contractDmgBonus || 0) * 0.02) *
    (1 + labBonus + salvageBonus);
  const speedBonus = haste(S, g);
  const starSpd =
    (1 + 0.06 * (g.star || 0)) * speedBonus * (g.suppressedT && g.suppressedT > 0 ? 0.8 : 1);
  const starRng =
    (g.gifts?.compass || 0) +
    (S.field.types === 10 ? 1 : 0) +
    0.18 * (g.star || 0) +
    ranks.reach * 0.2 +
    (g.path === 'sky' ? 1.2 : 0) +
    (onHighland ? HIGHLAND_RANGE_ADD : 0) +
    (architectActive ? 0.4 : 0) +
    ruleFor(S).range;
  const mvpM = 1 + 0.1 * (g.mvp || 0);
  const auraDmgM = 1 + (g.auraDmg || 0);
  const auraSpdM = 1 + (S.field.types === 10 ? 0.2 : 0) + (g.auraSpd || 0);
  const auraCritAdd = (g.auraCrit || 0) + (asceticActive ? 0.25 * ranks.ascetic : 0);
  const auraCritDmgAdd = (g.auraCritDmg || 0) + (asceticActive ? 0.65 * ranks.ascetic : 0);
  const techDmg = (1 + S.tech.dmg * 0.12) * Math.pow(1.14, S.tech.dmg);
  const techSpd = (1 + S.tech.spd * 0.08) * (S.overdriveT > 0 ? 1.45 : 1);
  const techDot = (1 + S.tech.crit * 0.15) * Math.pow(1.08, S.tech.crit);
  const bonusCrit = S.tech.crit * 0.04 + auraCritAdd;

  if (g.specId) {
    const sp = SPECIALS[g.specId];
    const treasM = sp.treasuryPct
      ? 1 + Math.min(sp.treasuryCap || 2, Math.floor(S.gold / 100) * sp.treasuryPct)
      : 1;
    const m = starDmg * mvpM * techDmg * auraDmgM * treasM * (g.pow || 1);
    const rawRate = sp.rate * starSpd * techSpd * auraSpdM;
    const extra = overflow(rawRate / speedBonus, speedBonus);
    const dmg = Math.round((sp.dmg + (g.greedBonus || 0)) * m * extra);
    const rate = +(rawRate / extra).toFixed(2);
    const range = +(sp.range + starRng).toFixed(2);
    const critC = Math.min(0.98, (sp.critC || 0) + bonusCrit);
    const critX = (sp.critX || 2.0) + auraCritDmgAdd;
    let dps = dmg * rate * (1 + critC * (critX - 1));
    if (sp.multi) dps *= sp.multi;
    if (sp.bounces) dps *= 1 + sp.bounces * 0.58;
    // Combine secondary combat multipliers additively so multi-trait towers don't inflate sheet DPS exponentially
    let traitMult = 1;
    if (sp.refract) traitMult += sp.refract * (sp.refractK || 0.65) * 0.55;
    if (sp.chain) traitMult += sp.tier === 'immortal' ? 1.8 : Math.min(1.6, sp.chain * 0.28);
    if (sp.pierce) traitMult += 1.1;
    if (sp.execScale) traitMult += sp.execScale * 0.28;
    if (sp.mirrorPct) traitMult += sp.mirrorPct * 0.9;
    if (sp.eclipseStep) traitMult += 0.75;
    if (sp.crushPct) traitMult += 0.35;
    dps *= traitMult;
    if (sp.drones && sp.droneDmg && sp.droneRate) {
      dps +=
        sp.drones *
        sp.droneDmg *
        ((g.level || 1) >= 21 ? 1.6 : 1) *
        m *
        (sp.droneRate * starSpd * techSpd * auraSpdM) *
        (1 + critC * (critX - 1) * 0.5);
    }
    if ((sp.stormCloud || sp.doomCloud) && sp.cloudZapDmg) dps += sp.cloudZapDmg * m * 3.8;
    if (sp.blackHole && sp.bhDps) dps += sp.bhDps * m * techDot * 1.4;
    if (sp.poisonDps) dps += sp.poisonDps * m * techDot * 1.4;
    if (sp.burnDps) dps += sp.burnDps * m * techDot * 1.1;
    const tierName =
      sp.tier === 'immortal'
        ? '不朽'
        : sp.tier === 'eternal'
          ? '永恒'
          : sp.tier === 'mythic'
            ? '神话'
            : '传奇';
    let extraDesc = sp.desc;
    if (onHighland) extraDesc += '（星辉高台：射程+1.5、伤害+22%）';
    if (g.pow > 1.01) extraDesc += `（高阶材料 +${Math.round((g.pow - 1) * 100)}%）`;
    if (g.greedBonus > 0) extraDesc += `（贪婪 +${Math.round(g.greedBonus)} 基础伤）`;
    if (sp.treasuryPct) extraDesc += `（金库增伤 +${Math.round((treasM - 1) * 100)}%）`;
    return {
      name: sp.name + (g.level ? ` Lv.${g.level}` : '') + (g.star ? ` ★${g.star}` : ''),
      tier: sp.tier,
      tierName,
      dmg,
      rate,
      range,
      critC,
      critX,
      dps: Math.round(dps),
      desc: extraDesc,
      rgb: sp.rgb,
      rgb2: sp.rgb2,
      hex: sp.hex,
      hi: sp.hi,
      dark: sp.dark,
      cut: sp.cut,
      m,
      techDot,
    };
  }

  const E = ELEMENTS[g.elem!];
  const Q = QUAL[g.q];
  const m = starDmg * mvpM * techDmg * auraDmgM;
  const rawRate = E.rate * Q.rateAdd * starSpd * techSpd * auraSpdM;
  const extra = overflow(rawRate / speedBonus, speedBonus);
  const dmg = Math.round(E.dmg * Q.mult * m * extra);
  const rate = +(rawRate / extra).toFixed(2);
  const range = +(E.range + Q.rangeAdd + starRng).toFixed(2);
  const critC = Math.min(0.95, (E.critC ? E.critC[g.q] : 0) + bonusCrit);
  const critX = (E.critX ? E.critX[g.q] : 2.0) + auraCritDmgAdd;
  let dps = dmg * rate * (1 + critC * (critX - 1));
  if (g.elem === 'emerald' && E.multi) dps *= E.multi[g.q];
  if (g.elem === 'pearl' && E.bounces) dps *= 1 + E.bounces[g.q] * 0.68;
  if (g.elem === 'amber' && E.execScale) dps *= 1 + E.execScale[g.q] * 0.45;
  if (g.elem === 'amethyst' && E.poisonDps) dps += E.poisonDps[g.q] * m * techDot * 1.5;
  if (g.elem === 'onyx') dps *= 1.35;
  return {
    name: Q.name + E.name + (g.star ? ` ★${g.star}` : ''),
    tier: 'base',
    tierName: Q.name,
    dmg,
    rate,
    range,
    critC,
    critX,
    dps: Math.round(dps),
    desc: E.desc(g.q) + (onHighland ? '（星辉高台：射程+1.5、伤害+22%）' : ''),
    rgb: E.rgb,
    hex: E.hex,
    hi: E.hi,
    dark: E.dark,
    cut: E.cut,
    m,
    techDot,
  };
}

export function cellCoverage(c: number, range: number, route: RouteResult | null): number {
  if (!route) return 0;
  const r2 = range * range;
  const gx = gxOf(c);
  const gy = gyOf(c);
  let n = 0;
  for (const rc of route.cells) {
    const dx = gxOf(rc) - gx;
    const dy = gyOf(rc) - gy;
    if (dx * dx + dy * dy <= r2) n++;
  }
  return n;
}

export function gemCoverage(S: GameState, g: GemCell): number {
  return cellCoverage(g.c, gemStat(S, g).range, S.route);
}

export function comboSteps(S: GameState, g: GemCell): number {
  const n = candGems(S).filter(o => o.elem === g.elem && o.q === g.q).length;
  return n >= 3 ? 2 : n === 2 ? 1 : 0;
}

export function recipeQualityDiscount(S: GameState): number {
  return S.run.guardian === 'sovereign' ? 1 : 0;
}

export function satisfiesReq(g: GemCell, r: RecipeReq, qualityDiscount = 0): boolean {
  if (r.kind === 'spec') return g.specId === r.specId;
  if (r.kind === 'anyFlawless') return !g.specId && g.q >= Math.max(0, 3 - qualityDiscount);
  if (r.kind === 'anyEternal') return !!g.specId && SPECIALS[g.specId].tier === 'eternal';
  return !g.specId && g.elem === r.elem && g.q >= Math.max(0, r.minQ - qualityDiscount);
}

export function matchRecipe(
  S: GameState,
  specId: string,
  preferredGem: GemCell | null = null,
): { ready: true; slots: GemCell[]; gems: GemCell[] } | null {
  const sp = SPECIALS[specId];
  const discount = recipeQualityDiscount(S);
  const poolBase = keptGems(S);
  const poolAll = S.phase === 'PICK' ? poolBase.concat(candGems(S)) : poolBase;
  const prio = (r: RecipeReq) =>
    r.kind === 'anyEternal' ? 30 : r.kind === 'spec' ? 20 : r.kind === 'elem' ? 10 + r.minQ : 5;
  const tryPool = (pool: GemCell[]) => {
    const used = new Set<number>();
    const slots: (GemCell | null)[] = new Array(sp.need.length).fill(null);
    const order = sp.need.map((r, i) => ({ r, i })).sort((a, b) => prio(b.r) - prio(a.r));
    if (preferredGem && pool.includes(preferredGem)) {
      const hit = order.find(o => satisfiesReq(preferredGem, o.r, discount));
      if (hit) {
        slots[hit.i] = preferredGem;
        used.add(preferredGem.id);
      }
    }
    for (const { r, i } of order) {
      if (slots[i]) continue;
      const cands = pool
        .filter(g => !used.has(g.id) && satisfiesReq(g, r, discount))
        .sort(
          (a, b) =>
            a.q - b.q || (a.star || 0) - (b.star || 0) || (a.mvp || 0) - (b.mvp || 0),
        );
      if (!cands.length) return null;
      slots[i] = cands[0];
      used.add(cands[0].id);
    }
    const filled = slots as GemCell[];
    return { ready: true as const, slots: filled, gems: filled };
  };
  return tryPool(poolBase) || (poolAll !== poolBase ? tryPool(poolAll) : null);
}

export function recipeLamps(S: GameState, specId: string): boolean[] {
  const sp = SPECIALS[specId];
  const discount = recipeQualityDiscount(S);
  const pool = keptGems(S).concat(
    S.phase === 'PICK' || S.phase === 'PLACE' ? candGems(S) : [],
  );
  const used = new Set<number>();
  const lamps = new Array<boolean>(sp.need.length).fill(false);
  const prio = (r: RecipeReq) =>
    r.kind === 'anyEternal' ? 30 : r.kind === 'spec' ? 20 : r.kind === 'elem' ? 10 + r.minQ : 5;
  const order = sp.need.map((r, i) => ({ r, i })).sort((a, b) => prio(b.r) - prio(a.r));
  for (const { r, i } of order) {
    const g = pool
      .filter(x => !used.has(x.id) && satisfiesReq(x, r, discount))
      .sort((a, b) => a.q - b.q)[0];
    if (g) {
      used.add(g.id);
      lamps[i] = true;
    }
  }
  return lamps;
}

export function previewCell(S: GameState, c: number, forForge = false): PreviewResult | null {
  if (c < 0 || c >= CELLS) return null;
  if (stateWaySet(S).has(c)) return { ok: false, why: '路径起终点与检查点不可占用' };
  if (S.terrain[c] === 'rift') return { ok: false, why: '虚空裂隙不可建造或通行', blocked: true };
  const v = S.cells[c];
  if (v && v.type === 'GEM') return { ok: false, why: '此格已有宝石', isGem: true };
  if (v && v.type === 'WALL') return { ok: true, route: S.route || undefined, overWall: true };
  if (forForge && S.phase === 'COMBAT') {
    return { ok: false, why: '战斗中定向铸晶仅可覆写在现有石墙上' };
  }
  if (S.route?.cellSet && !S.route.cellSet.has(c)) {
    return { ok: true, route: S.route, overWall: false };
  }
  const r = computeRoute(k => k === c || S.cells[k] !== null || S.terrain[k] === 'rift', stateWaypoints(S));
  return r
    ? { ok: true, route: r, overWall: false }
    : { ok: false, why: '此格会彻底封死路线！禁止放置', blocked: true };
}

export function interestPreview(S: GameState): number {
  const capMult = S.run.guardian === 'prospector' ? 1.3 : 1;
  return Math.min(Math.round(ECO.interestCap(S.minerEffLv) * capMult), Math.floor(S.gold * ECO.interestRate));
}

export function towerWaveGoldBonus(S: GameState): number {
  let g = 0;
  const idolShares: number[] = [];
  const w = getWaveSpec(S.wave);
  const baseWaveBounty = w.bounty * w.count + (w.boss?.bounty || 0) * (w.bossCount || 1);
  for (const t of keptGems(S)) {
    if (t.specId === 'order_idol') {
      idolShares.push(0.3 * baseWaveBounty);
    }
    if (t.specId && SPECIALS[t.specId].waveGold) g += SPECIALS[t.specId].waveGold!;
  }
  if (idolShares.length) g += Math.round(stack(idolShares));
  return g;
}

export function totalWaveClearIncome(S: GameState): number {
  const prospectorMult = S.run.guardian === 'prospector' ? 1.35 : 1;
  return (
    ECO.baseWaveGold +
    Math.round(
      S.miners *
        ECO.minerYield(S.minerEffLv) *
        (1 + S.run.ranks.quarry * 0.15) *
        prospectorMult,
    ) +
    interestPreview(S) +
    ECO.risks[S.risk].bonusClear +
    towerWaveGoldBonus(S)
  );
}

export function evaluateThreat(S: GameState): { label: string; color: string; ratio: number } {
  const w = getWaveSpec(S.wave);
  const diffM = ECO.diff[S.diff].hpMult * (S.run.guardian === 'prospector' ? 1.15 : 1);
  const riskM = ECO.risks[S.risk].hpMult;
  const rule = ruleFor(S);
  const aMult = (a: number) => (a >= 0 ? 20 / (20 + a) : 1 - a * 0.03);
  let ehp = (w.count * w.hp * diffM * riskM) / aMult(w.armor + rule.armor);
  if (w.boss) {
    ehp +=
      ((w.bossCount || 1) * w.boss.hp * diffM * riskM * 1.2) /
      (aMult(w.boss.armor + rule.armor) * (1 + S.run.ranks.hunter * 0.25));
  }
  const pathLen = w.fly ? stateAirSeg(S).len : S.route ? S.route.steps : 74;
  const reqDps = ehp / Math.max(14, pathLen / (w.speed * rule.speed) + w.count * w.gap * 0.55);
  let teamDps = 0;
  const kept = keptGems(S);
  for (const g of kept) {
    const st = gemStat(S, g);
    const covRatio = w.fly
      ? 0.55
      : Math.min(0.95, (gemCoverage(S, g) / Math.max(24, pathLen)) * 1.9 + 0.16);
    teamDps += st.dps * covRatio;
  }
  const ratio = teamDps / Math.max(1, reqDps);
  if (!kept.length) return { label: '尚未落塔', color: '#9ba5b7', ratio: 0 };
  if (ratio >= 1.35) return { label: '防线充裕', color: '#54cca8', ratio };
  if (ratio >= 0.85) return { label: '势均力敌', color: '#ebc26c', ratio };
  return { label: '危险预警', color: '#ff7d87', ratio };
}

// VFX Queue Spawners (throttled cleanly for 5x speed stability)
export function spawnRing(S: GameState, x: number, y: number, col: string, maxR: number, dur = 0.35): void {
  const cap = S.effects * (S.speed >= 5 ? 18 : 30);
  maxR *= 0.5 + 0.5 * S.effects;
  const last = S.rings.at(-1);
  if (last && last.maxLife - last.life < 0.08 && Math.abs(last.x - x) + Math.abs(last.y - y) < 0.35) return;
  if (S.rings.length < cap) S.rings.push({ x, y, col, maxR, life: dur, maxLife: dur });
}

export function spawnPillar(S: GameState, x: number, y: number, col: string, width = 1.0, dur = 0.55): void {
  const last = S.pillars.at(-1);
  if (last && last.maxLife - last.life < 0.12 && Math.abs(last.x - x) + Math.abs(last.y - y) < 1) return;
  const cap = S.effects * (S.speed >= 5 ? 8 : 14);
  width *= S.effects;
  if (S.pillars.length < cap) S.pillars.push({ x, y, col, width, life: dur, maxLife: dur });
}

export function spawnRune(S: GameState, x: number, y: number, r: number, col: string, dur = 1.0): void {
  r *= S.effects;
  if (S.runes.length < 8 * S.effects) S.runes.push({ x, y, r, col, life: dur, maxLife: dur });
}

export function addDecal(S: GameState, x: number, y: number, r: number, kind: DecalVfx['kind']): void {
  if (S.decals.length > 36) S.decals.shift();
  S.decals.push({ x, y, r, kind, life: 5.5, maxLife: 5.5 });
}

// Keep cosmetic particle density out of combat's random stream.
let particleSeed = 2191;
function particleRandom() {
  particleSeed = (Math.imul(particleSeed, 1664525) + 1013904223) >>> 0;
  return particleSeed / 4294967296;
}

export function spawnShards(S: GameState, x: number, y: number, z: number, col: string, count: number): void {
  const cap = S.effects * (S.speed >= 5 ? 120 : 220);
  const effCount = S.speed >= 5 ? Math.max(1, Math.ceil(count * 0.55)) : count;
  for (let i = 0; i < effCount && S.shards.length < cap; i++) {
    const a = particleRandom() * Math.PI * 2;
    const sp = 1.2 + particleRandom() * 2.9;
    S.shards.push({
      x,
      y,
      z,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      vz: 1.6 + particleRandom() * 2.7,
      col,
      size: 1.8 + particleRandom() * 2.4,
      life: 0.38 + particleRandom() * 0.3,
      maxLife: 0.68,
    });
  }
}

export function spawnBeam(S: GameState, b: BeamVfx): void {
  const cap = S.effects * (S.speed >= 5 ? 48 : 90);
  b.w *= 0.4 + 0.6 * S.effects;
  for (let i = S.beams.length - 1; i >= Math.max(0, S.beams.length - 12); i--) {
    const prev = S.beams[i];
    if (
      prev.maxLife - prev.life < 0.1 &&
      Math.abs(prev.x1 - b.x1) + Math.abs(prev.y1 - b.y1) < 0.35 &&
      Math.abs(prev.x2 - b.x2) + Math.abs(prev.y2 - b.y2) < 0.45
    ) {
      prev.life = prev.maxLife;
      return;
    }
  }
  if (S.beams.length < cap) S.beams.push(b);
}
