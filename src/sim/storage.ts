import { consolidate } from './formation';
import { freezeEndSnapshot } from './combat';
import { MAPS, isMapId, type MapId } from './maps';
import { freshReport, readRun, type Run } from './progression';
import { emptyTerrain, sanitizeTerrain, type TerrainMap } from './terrain';
import { CELLS, ECO } from '../data/constants';
import { computeCoachAdvice } from './coach';
import {
  mulberry,
  pushToast,
  refreshAuras,
  reroute,
  syncCombatDrones,
  syncQuarryDrones,
  type BoardCell,
  type GamePhase,
  type GameState,
  type CombatDrone,
  type GemCell,
  type SlotItem,
} from './state';

export const SAVE_KEY = 'prism_dominion_3d_save';
export const SAVE_VERSION = 1;

export interface SavedGameSnapshot {
  run?: Run;
  mapId?: MapId;
  terrain?: TerrainMap;
  swapCharges?: number;
  swapBuys?: number;
  terraformCharges?: number;
  terraformBuys?: number;
  terraformHighlandsUsed?: number;
  endSnapshot?: GameState['endSnapshot'];
  // Optional v1 additions: older saves remain readable.
  waveStart?: true;
  rngState?: number;
  combatState?: {
    time: number;
    decreeCd: number;
    decreeT: number;
    spellCd: { overdrive: number; orbital: number; singularity?: number };
    overdriveT: number;
    drones: CombatDrone[];
  };
  version: number;
  savedAt: number;
  wave: number;
  phase: GamePhase;
  endless: boolean;
  diff: number;
  risk: number;
  speed: number;
  lives: number;
  gold: number;
  earnedGold: number;
  miners: number;
  minerEffLv: number;
  qLv: number;
  nextId: number;
  totalDmg: number;
  totalKills: number;
  maxSteps: number;
  legCount: number;
  mythCount: number;
  eternalCount: number;
  soulCd?: number;
  immortalCount: number;
  waveRerolls: number;
  directForgeBuys: Record<number, number>;
  tech: { dmg: number; spd: number; crit: number; healBuys: number };
  activeBpId: string | null;
  coachOn: boolean;
  slots: SlotItem[];
  cells: BoardCell[];
}

export interface SaveMeta {
  wave: number;
  diff: number;
  diffName: string;
  mapName?: string;
  lives: number;
  gold: number;
  towerCount: number;
  endless: boolean;
  savedAt: number;
}

// Capture before any startWave mutation. Combat can change the economy,
// board, hit counters and RNG; a READY save must never mix post-kill values
// with an unstarted enemy queue.
const waveStarts = new WeakMap<GameState, SavedGameSnapshot>();

export function captureWaveStart(S: GameState): void {
  if (S.phase !== 'READY') return;
  const checkpoint: SavedGameSnapshot = { ...serializeGameState(S), waveStart: true };
  waveStarts.set(S, checkpoint);
  // Also save immediately: a crash or tab kill may skip beforeunload.
  writeSaveSnapshot(checkpoint);
}

export function serializeGameState(S: GameState): SavedGameSnapshot {
  if (S.phase === 'COMBAT') {
    const checkpoint = waveStarts.get(S);
    if (!checkpoint || checkpoint.wave !== S.wave) {
      // Do not overwrite the last safe save if no checkpoint is available.
      throw new Error('Missing wave-start checkpoint');
    }
    return structuredClone({ ...checkpoint, savedAt: Date.now() });
  }

  const cells: BoardCell[] = S.cells.map(cell => {
    if (!cell) return null;
    if (cell.type === 'WALL') return cell.elem ? { type: 'WALL', c: cell.c, elem: cell.elem } : { type: 'WALL', c: cell.c };
    const g: GemCell = {
      ...cell,
      gifts: undefined,
      beneficiaries: undefined,
      recoil: 0,
      dropAnim: 0,
      waveDmg: 0,
      suppressedT: 0,
    };
    return g;
  });

  return {
    version: SAVE_VERSION,
    run: readRun(S.run),
    mapId: S.mapId,
    terrain: [...S.terrain],
    swapCharges: S.swapCharges,
    swapBuys: S.swapBuys,
    terraformCharges: S.terraformCharges,
    terraformBuys: S.terraformBuys,
    terraformHighlandsUsed: S.terraformHighlandsUsed,
    endSnapshot: S.endSnapshot ? { ...S.endSnapshot } : null,
    rngState: S.rnd.snapshot(),
    combatState: {
      time: S.time,
      decreeCd: S.decreeCd,
      decreeT: S.decreeT,
      spellCd: { ...S.spellCd },
      overdriveT: S.overdriveT,
      drones: S.drones.map(d => ({ ...d })),
    },
    savedAt: Date.now(),
    wave: S.wave,
    phase: S.phase,
    endless: S.endless,
    diff: S.diff,
    risk: S.risk,
    speed: S.speed,
    lives: S.lives,
    gold: S.gold,
    earnedGold: S.earnedGold,
    miners: S.miners,
    minerEffLv: S.minerEffLv,
    qLv: S.qLv,
    nextId: S.nextId,
    totalDmg: S.totalDmg,
    totalKills: S.totalKills,
    maxSteps: S.maxSteps,
    legCount: S.legCount,
    mythCount: S.mythCount,
    eternalCount: S.eternalCount,
    soulCd: S.soulCd,
    immortalCount: S.immortalCount,
    waveRerolls: S.waveRerolls,
    directForgeBuys: { ...S.directForgeBuys },
    tech: { ...S.tech },
    activeBpId: S.activeBpId,
    coachOn: S.coachOn,
    slots: S.slots.map(sl => ({ ...sl })),
    cells,
  };
}

export function validateSavePayload(raw: unknown): SavedGameSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<SavedGameSnapshot>;
  if (obj.version !== SAVE_VERSION) return null;
  if (!Array.isArray(obj.cells) || obj.cells.length !== CELLS) return null;
  if (typeof obj.wave !== 'number' || obj.wave < 1) return null;
  if (typeof obj.gold !== 'number' || typeof obj.lives !== 'number') return null;
  if (obj.phase === 'DEFEAT') return null;
  return obj as SavedGameSnapshot;
}

export function deserializeIntoState(S: GameState, snap: SavedGameSnapshot): boolean {
  if (!validateSavePayload(snap)) return false;

  waveStarts.delete(S);
  if (Number.isSafeInteger(snap.rngState)) S.rnd = mulberry(snap.rngState!);
  S.mapId = isMapId(snap.mapId) ? snap.mapId : 'citadel';
  S.cells = snap.cells.map((cell) => (cell ? { ...cell } : null));
  S.terrain = snap.terrain ? sanitizeTerrain(snap.terrain) : emptyTerrain();
  S.swapCharges =
    typeof snap.swapCharges === 'number' && Number.isSafeInteger(snap.swapCharges) && snap.swapCharges >= 0
      ? snap.swapCharges
      : 1;
  S.swapBuys =
    typeof snap.swapBuys === 'number' && Number.isSafeInteger(snap.swapBuys) && snap.swapBuys >= 0
      ? snap.swapBuys
      : 0;
  S.swapMode = -1;
  S.terraformCharges =
    typeof snap.terraformCharges === 'number' && Number.isSafeInteger(snap.terraformCharges) && snap.terraformCharges >= 0
      ? snap.terraformCharges
      : 0;
  S.terraformBuys =
    typeof snap.terraformBuys === 'number' && Number.isSafeInteger(snap.terraformBuys) && snap.terraformBuys >= 0
      ? snap.terraformBuys
      : 0;
  S.terraformHighlandsUsed =
    typeof snap.terraformHighlandsUsed === 'number' &&
    Number.isSafeInteger(snap.terraformHighlandsUsed) &&
    snap.terraformHighlandsUsed >= 0
      ? snap.terraformHighlandsUsed
      : 0;
  S.terraformMode = null;
  consolidate(S);
  S.soulCd = snap.soulCd || 0;
  const nonnegative = (value: number | undefined) =>
    typeof value === 'number' && Number.isFinite(value) ? Math.max(0, value) : 0;
  const combat = snap.combatState;
  S.decreeCd = nonnegative(combat?.decreeCd);
  S.decreeT = nonnegative(combat?.decreeT);
  S.run = readRun(snap.run);
  S.report = freshReport();
  S.wave = snap.wave;
  S.phase = snap.phase === 'COMBAT' ? 'READY' : snap.phase;
  S.endless = !!snap.endless;
  S.diff = Math.max(0, Math.min(ECO.diff.length - 1, snap.diff || 0));
  S.risk = Math.max(0, Math.min(ECO.risks.length - 1, snap.risk || 0));
  S.speed = snap.speed || 1;
  S.lives = Math.max(1, snap.lives);
  S.gold = Math.max(0, snap.gold);
  S.earnedGold = snap.earnedGold || 0;
  S.miners = Math.max(1, snap.miners || 1);
  S.minerEffLv = Math.max(0, snap.minerEffLv || 0);
  S.qLv = Math.max(1, Math.min(ECO.qLevels.length, snap.qLv || 1));
  S.nextId = Math.max(1, snap.nextId || 100);
  S.totalDmg = snap.totalDmg || 0;
  S.totalKills = snap.totalKills || 0;
  S.maxSteps = snap.maxSteps || 74;
  S.legCount = snap.legCount || 0;
  S.mythCount = snap.mythCount || 0;
  S.eternalCount = snap.eternalCount || 0;
  S.immortalCount = snap.immortalCount || 0;
  S.waveRerolls = snap.waveRerolls || 0;
  S.directForgeBuys = { 2: 0, 3: 0, ...(snap.directForgeBuys || {}) };
  S.tech = {
    dmg: snap.tech?.dmg || 0,
    spd: snap.tech?.spd || 0,
    crit: snap.tech?.crit || 0,
    healBuys: snap.tech?.healBuys || 0,
  };
  S.activeBpId = snap.activeBpId ?? null;
  S.previewBpId = null;
  S.coachOn = snap.coachOn ?? true;
  S.slots = Array.isArray(snap.slots) ? snap.slots.map(sl => ({ ...sl })) : [];

  // Clear transient runtime combat & VFX buffers
  S.paused = false;
  S.forgeMode = null;
  S.selectedCell = -1;
  S.confirmDemolishId = null;
  S.hoverCell = -1;
  S.hoverPreview = null;
  S.hoverSpecId = null;
  S.undoSnap = null;
  S.enemies = [];
  S.queue = [];
  S.combatTime = 0;
  S.shots = [];
  S.beams = [];
  S.pillars = [];
  S.zones = [];
  S.drones = [];
  S.runes = [];
  S.rings = [];
  S.decals = [];
  S.shards = [];
  S.floats = [];
  S.quarryDrones = [];
  S.shake = 0;
  S.flashAlpha = 0;
  S.cameraFocusEvent = null;
  S.endSnapshot = S.phase === 'VICTORY' ? (snap.endSnapshot ?? null) : null;
  S.spellCd = {
    overdrive: nonnegative(combat?.spellCd?.overdrive),
    orbital: nonnegative(combat?.spellCd?.orbital),
    singularity: nonnegative(combat?.spellCd?.singularity),
  };
  S.overdriveT = nonnegative(combat?.overdriveT);
  S.time = nonnegative(combat?.time);

  if (S.phase === 'VICTORY' && !S.endSnapshot) freezeEndSnapshot(S, true);
  S.boardVersion++;
  reroute(S);
  syncQuarryDrones(S);
  refreshAuras(S);
  syncCombatDrones(S);
  // Rebuild drones from valid tower owners, then recover their pre-wave pose,
  // cooldown and iteration order. Legacy saves simply use rebuilt defaults.
  if (Array.isArray(combat?.drones)) {
    const rebuilt = new Map(S.drones.map(d => [`${d.ownerId}:${d.idx}`, d]));
    const restored: CombatDrone[] = [];
    for (const old of combat.drones) {
      if (!old) continue;
      const key = `${old.ownerId}:${old.idx}`;
      const drone = rebuilt.get(key);
      if (!drone || ![old.x, old.y, old.ang, old.cd].every(Number.isFinite)) continue;
      drone.x = old.x;
      drone.y = old.y;
      drone.ang = old.ang;
      drone.cd = old.cd;
      restored.push(drone);
      rebuilt.delete(key);
    }
    S.drones = [...restored, ...rebuilt.values()];
  }
  computeCoachAdvice(S);
  if (snap.waveStart && S.phase === 'READY') {
    pushToast(S, '已恢复至本波开战前，战斗收益与消耗一并回退。');
  }
  return true;
}

function writeSaveSnapshot(snap: SavedGameSnapshot): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(snap));
    return true;
  } catch {
    return false;
  }
}

export function saveGame(S: GameState): boolean {
  if (S.phase === 'DEFEAT') return false;
  try {
    return writeSaveSnapshot(serializeGameState(S));
  } catch {
    return false;
  }
}

export function loadSaveSnapshot(): SavedGameSnapshot | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return validateSavePayload(parsed);
  } catch {
    return null;
  }
}

export function loadSaveMeta(): SaveMeta | null {
  const snap = loadSaveSnapshot();
  if (!snap) return null;
  let towerCount = 0;
  for (let i = 0; i < snap.cells.length; i++) {
    const c = snap.cells[i];
    if (c && c.type === 'GEM' && !c.cand) towerCount++;
  }
  const diffDef = ECO.diff[snap.diff] || ECO.diff[1];
  const mapDef = isMapId(snap.mapId) ? MAPS[snap.mapId] : MAPS.citadel;
  return {
    wave: snap.wave,
    diff: snap.diff,
    diffName: diffDef.name,
    mapName: mapDef.name,
    lives: snap.lives,
    gold: snap.gold,
    towerCount,
    endless: snap.endless,
    savedAt: snap.savedAt,
  };
}

export function restoreSavedGame(S: GameState): boolean {
  const snap = loadSaveSnapshot();
  if (!snap) return false;
  if (snap.cells.some((c) => c?.type === 'GEM' && c.specId === 'immortal_sovereign' && !c.level)) {
    try {
      const key = SAVE_KEY + '_pre_crown_' + snap.savedAt;
      const raw = window.localStorage.getItem(SAVE_KEY);
      if (!raw) return false;
      if (window.localStorage.getItem(key) !== raw) window.localStorage.setItem(key, raw);
    } catch {
      return false;
    }
  }
  return deserializeIntoState(S, snap);
}

export function clearSave(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore storage errors
  }
}
