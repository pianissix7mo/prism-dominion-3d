import { consolidate, lifeCap } from './formation';
import { CONTRACTS, type ContractId } from './contracts';
import { GUARDIANS, SOVEREIGN_TOWER_CAP, type GuardianId } from './guardians';
import { invasion, type Trait } from './invasion';
import { MAPS, pickRandomMapId, type MapChoice } from './maps';
import { freshRun, freshReport, ruleFor } from './progression';
import { countTerrain, generateTerrain } from './terrain';
import { CELLS, ECO, QUAL, coordLabel, fmtNum, gxOf, gyOf } from '../data/constants';
import { ELEMENTS, ELEM_KEYS, type ElementId } from '../data/elements';
import { SPECIALS } from '../data/specials';
import { BLUEPRINTS } from '../data/blueprints';
import { getWaveSpec } from '../data/waves';
import { Sound } from '../audio/sound';
import { computeCoachAdvice } from './coach';
import { applyDamage, addSlow } from './combat';
import { captureWaveStart } from './storage';
import {
  MAX_TERRAFORM_HIGHLANDS,
  allGems,
  candGems,
  cellCoverage,
  comboSteps,
  currentHand,
  effectiveExcavateCost,
  effectiveRerollCost,
  gemCoverage,
  gemStat,
  keptGems,
  matchRecipe,
  newRoundSlots,
  previewCell,
  pushToast,
  refreshAuras,
  reroute,
  rollQFromU,
  spawnBeam,
  spawnPillar,
  spawnRing,
  spawnRune,
  spawnShards,
  stateWaySet,
  swapBuyCost,
  syncCombatDrones,
  syncQuarryDrones,
  terraformBuyCost,
  type BoardCell,
  type GameState,
  type GemCell,
  type SpawnSpec,
  type TerraformMode,
} from './state';

export const TECH_BASES = {
  dmg: 140,
  spd: 150,
  crit: 160,
} as const;

export function sellRefund(g: GemCell): number {
  if (g.specId) {
    const t = SPECIALS[g.specId].tier;
    const base = t === 'immortal' ? 1800 : t === 'eternal' ? 680 : t === 'mythic' ? 320 : 140;
    return base + (g.star || 0) * 65;
  }
  return [18, 42, 95, 210][g.q] + (g.star || 0) * 35;
}

export function createGemObj(
  S: GameState,
  c: number,
  elem: ElementId | null,
  q: number,
  opts: Partial<GemCell> = {},
): GemCell {
  return {
    type: 'GEM',
    id: S.nextId++,
    c,
    elem,
    q,
    path: opts.path,
    specId: opts.specId ?? null,
    star: opts.star ?? 0,
    mvp: opts.mvp ?? 0,
    pow: opts.pow ?? 1,
    greedBonus: opts.greedBonus ?? 0,
    cand: opts.cand ?? false,
    slot: opts.slot ?? -1,
    wasWall: opts.wasWall ?? false,
    dmg: opts.dmg ?? 0,
    waveDmg: 0,
    kills: opts.kills ?? 0,
    mode: opts.mode ?? 'first',
    cd: 0,
    recoil: 0,
    dropAnim: opts.dropAnim ?? 1,
    spin: S.rnd() * Math.PI * 2,
    shotsFired: 0,
    auraSpd: 0,
    auraDmg: 0,
    auraCrit: 0,
    auraCritDmg: 0,
    auraSources: 0,
    locked: opts.locked ?? false,
  };
}

function cloneBoard(cells: BoardCell[]): BoardCell[] {
  return cells.map(v => (v ? { ...v } : null));
}

export function initGame(
  S: GameState,
  diffIdx = S.diff,
  guardian: GuardianId = S.run.guardian,
  mapChoice: MapChoice = 'citadel',
): void {
  S.run = freshRun();
  S.run.seed = Math.floor(S.rnd() * 0x100000000);
  S.run.guardian = guardian;
  S.mapId = mapChoice === 'random' ? pickRandomMapId(S.rnd) : mapChoice;
  S.report = freshReport();
  const prevBp = S.activeBpId;
  const prevCoach = S.coachOn;
  S.diff = diffIdx;
  S.cells = new Array<BoardCell>(CELLS).fill(null);
  S.terrain = generateTerrain(S.rnd, S.mapId);
  S.swapCharges = guardian === 'architect' ? 3 : 1;
  S.swapBuys = 0;
  S.swapMode = -1;
  S.terraformCharges = 0;
  S.terraformBuys = 0;
  S.terraformHighlandsUsed = 0;
  S.terraformMode = null;
  S.boardVersion++;
  S.phase = 'PLACE';
  S.endless = false;
  S.wave = 1;
  S.lives = ECO.startLives;
  S.gold = ECO.startGold;
  S.earnedGold = 0;
  S.miners = guardian === 'prospector' ? 2 : 1;
  S.minerEffLv = 0;
  S.qLv = 1;
  S.risk = 0;
  S.paused = false;
  S.nextId = 1;
  S.totalDmg = 0;
  S.totalKills = 0;
  S.maxSteps = 74;
  S.legCount = 0;
  S.mythCount = 0;
  S.eternalCount = 0;
  S.soulCd = S.decreeCd = S.decreeT = 0;
  S.immortalCount = 0;
  S.waveRerolls = 0;
  S.directForgeBuys = { 2: 0, 3: 0 };
  S.forgeMode = null;
  S.tech = { dmg: 0, spd: 0, crit: 0, healBuys: 0 };
  S.spellCd = { overdrive: 0, orbital: 0, singularity: 0 };
  S.overdriveT = 0;
  S.activeBpId = prevBp;
  S.previewBpId = null;
  S.coachOn = prevCoach;
  S.selectedCell = -1;
  S.confirmDemolishId = null;
  S.hoverCell = -1;
  S.hoverPreview = null;
  S.viewWave = 0;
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
  S.endSnapshot = null;

  syncQuarryDrones(S);
  newRoundSlots(S);
  if (S.route) S.maxSteps = S.route.steps;
  refreshAuras(S);
  syncCombatDrones(S);
  computeCoachAdvice(S);
  const gTag = guardian !== 'none' ? ` · ${GUARDIANS[guardian].icon}${GUARDIANS[guardian].name}` : '';
  const mDef = MAPS[S.mapId];
  pushToast(S, `已开启【${mDef.icon}${mDef.name} · ${ECO.diff[S.diff].name}${gTag}】战局！按 A 可一键摆阵`, 'good');
}

export function canUndo(S: GameState): boolean {
  return S.phase === 'PLACE' && S.slots.some(sl => sl.placed);
}

export function undoAction(S: GameState): boolean {
  if (!canUndo(S)) return false;
  const cands = candGems(S);
  if (!cands.length) return false;
  const last = cands[cands.length - 1];
  S.cells[last.c] = last.wasWall ? { type: 'WALL', c: last.c } : null;
  if (last.slot >= 0 && last.slot < S.slots.length) {
    S.slots[last.slot].placed = false;
  }
  S.selectedCell = -1;
  reroute(S);
  refreshAuras(S);
  computeCoachAdvice(S);
  Sound.chisel();
  return true;
}

export function undoAllPlaced(S: GameState): boolean {
  if (S.phase !== 'PLACE' && S.phase !== 'PICK') return false;
  const cands = candGems(S);
  if (!cands.length) return false;
  for (const g of cands) {
    S.cells[g.c] = g.wasWall ? { type: 'WALL', c: g.c } : null;
  }
  for (const sl of S.slots) sl.placed = false;
  S.phase = 'PLACE';
  S.selectedCell = -1;
  reroute(S);
  refreshAuras(S);
  computeCoachAdvice(S);
  Sound.chisel();
  pushToast(S, '已撤销本波所有候选落子，可重新布阵');
  return true;
}

export function placeAt(S: GameState, c: number, silent = false): boolean {
  if (S.forgeMode) {
    if (S.run.guardian === 'sovereign' && keptGems(S).length >= SOVEREIGN_TOWER_CAP) {
      if (!silent) {
        Sound.invalid();
        pushToast(S, `万象主宰已达 ${SOVEREIGN_TOWER_CAP} 座晶塔上限，请先融合或拆除！`, 'bad');
      }
      S.forgeMode = null;
      return false;
    }
    const pv = previewCell(S, c, true);
    if (!pv?.ok) {
      if (!silent) {
        Sound.invalid();
        pushToast(S, pv?.why || '无法铸晶于此格', 'bad');
      }
      return false;
    }
    const { elem, q, cost } = S.forgeMode;
    if (S.gold < cost) {
      if (!silent) {
        Sound.invalid();
        pushToast(S, '灵金不足！', 'bad');
      }
      S.forgeMode = null;
      computeCoachAdvice(S);
      return false;
    }
    S.gold -= cost;
    S.directForgeBuys[q] = (S.directForgeBuys[q] || 0) + 1;
    const g = createGemObj(S, c, elem, q, { cand: false, dropAnim: 1 });
    S.cells[c] = g;
    S.forgeMode = null;
    S.selectedCell = c;
    reroute(S);
    refreshAuras(S);
    syncCombatDrones(S);
    computeCoachAdvice(S);
    Sound.upgrade();
    spawnRing(S, gxOf(c) + 0.5, gyOf(c) + 0.5, ELEMENTS[elem].hex, 1.8, 0.45);
    spawnShards(S, gxOf(c) + 0.5, gyOf(c) + 0.5, 0.7, ELEMENTS[elem].hi, 12);
    S.floats.push({
      x: gxOf(c) + 0.5,
      y: gyOf(c) + 0.5,
      z: 1.3,
      text: `定向铸晶 ${QUAL[q].name}${ELEMENTS[elem].name}!`,
      col: ELEMENTS[elem].hi,
      life: 1.0,
      maxLife: 1.0,
      big: true,
    });
    pushToast(S, `成功铸造【${QUAL[q].name}${ELEMENTS[elem].name}】于 ${coordLabel(c)}`, 'good');
    return true;
  }

  if (S.phase !== 'PLACE') return false;
  const h = currentHand(S);
  if (!h || h.isForge) return false;
  const pv = previewCell(S, c, false);
  if (!pv?.ok) {
    if (!silent) {
      Sound.invalid();
      pushToast(S, pv?.why || '此格不可放置', 'bad');
    }
    return false;
  }
  if (!S.undoSnap) S.undoSnap = cloneBoard(S.cells);
  const wasWall = S.cells[c]?.type === 'WALL';
  const g = createGemObj(S, c, h.elem, h.q, { cand: true, slot: h.slot, wasWall, dropAnim: 1 });
  S.cells[c] = g;
  S.slots[h.slot].placed = true;
  if (!silent) Sound.place(h.q);
  spawnRing(S, gxOf(c) + 0.5, gyOf(c) + 0.5, ELEMENTS[h.elem].hex, 1.15, 0.3);
  reroute(S);

  const allPlaced = S.slots.every(sl => sl.placed);
  if (allPlaced) {
    S.phase = 'PICK';
    computeCoachAdvice(S);
    const rec = candGems(S).find(cg => cg.id === S.advice.pickRecId) || candGems(S)[0];
    if (rec) S.selectedCell = rec.c;
  } else {
    S.selectedCell = c;
    computeCoachAdvice(S);
  }
  return true;
}

export function autoPlaceBlueprint(S: GameState): boolean {
  if (S.phase !== 'PLACE' || S.forgeMode) return false;
  const waySet = stateWaySet(S);
  const bp = S.activeBpId && MAPS[S.mapId]?.classicBlueprints ? BLUEPRINTS[S.activeBpId] : null;
  const unplaced = S.slots
    .map((sl, i) => ({
      i,
      elem: sl.elem,
      q: rollQFromU(S, sl.u),
      placed: sl.placed,
    }))
    .filter(x => !x.placed);
  if (!unplaced.length) return false;

  let bestSlotIdx = unplaced[0].i;
  let bestSlotVal = -1;
  for (const sl of unplaced) {
    const E = ELEMENTS[sl.elem];
    const Q = QUAL[sl.q];
    const val = E.dmg * Q.mult * E.rate + (sl.elem === 'opal' ? 80 : 0) + sl.q * 35;
    if (val > bestSlotVal) {
      bestSlotVal = val;
      bestSlotIdx = sl.i;
    }
  }

  let placedCount = 0;
  while (S.phase === 'PLACE') {
    const h = currentHand(S);
    if (!h || h.isForge) break;
    let targetCell = -1;
    const isBest = h.slot === bestSlotIdx;

    if (bp) {
      const hRange = ELEMENTS[h.elem].range + QUAL[h.q].rangeAdd;
      if (isBest) {
        // Priority 0: Astral Highland tile that covers the route (gives +1.5 range & +22% dmg!)
        let bestHlCov = 0;
        for (let c = 0; c < CELLS; c++) {
          if (S.terrain[c] !== 'highland' || S.cells[c]?.type === 'GEM') continue;
          const pv = previewCell(S, c);
          if (pv?.ok && pv.route) {
            const cov = cellCoverage(c, hRange + 1.5, pv.route);
            if (cov > bestHlCov) {
              bestHlCov = cov;
              targetCell = c;
            }
          }
        }
        // First pass: prime tower slot that covers the current route
        if (targetCell < 0) {
          for (const tc of bp.towerOrder) {
            if (S.cells[tc]?.type !== 'GEM') {
              const pv = previewCell(S, tc);
              if (pv?.ok && pv.route && cellCoverage(tc, hRange, pv.route) > 0) {
                targetCell = tc;
                break;
              }
            }
          }
        }
        // Second pass (early waves before maze bends to center): blueprint cell with highest current route coverage
        if (targetCell < 0) {
          let bestBpCov = 0;
          for (const bc of bp.order) {
            if (S.cells[bc]?.type !== 'GEM') {
              const pv = previewCell(S, bc);
              if (pv?.ok && pv.route) {
                const cov = cellCoverage(bc, hRange, pv.route);
                if (cov > bestBpCov) {
                  bestBpCov = cov;
                  targetCell = bc;
                }
              }
            }
          }
        }
        // Third pass: any available prime tower slot
        if (targetCell < 0) {
          for (const tc of bp.towerOrder) {
            if (S.cells[tc]?.type !== 'GEM' && previewCell(S, tc)?.ok) {
              targetCell = tc;
              break;
            }
          }
        }
      }
      if (targetCell < 0) {
        for (const bc of bp.order) {
          if (S.cells[bc] === null && previewCell(S, bc)?.ok) {
            targetCell = bc;
            break;
          }
        }
      }
      if (targetCell < 0) {
        for (const tc of bp.towerOrder) {
          if (S.cells[tc]?.type === 'WALL' && previewCell(S, tc)?.ok) {
            targetCell = tc;
            break;
          }
        }
      }
      if (targetCell < 0) {
        for (const bc of bp.order) {
          if (S.cells[bc]?.type === 'WALL' && previewCell(S, bc)?.ok) {
            targetCell = bc;
            break;
          }
        }
      }
    }

    if (targetCell < 0) {
      computeCoachAdvice(S);
      const candC = isBest ? S.advice.bestTowerCell : S.advice.bestWallCell;
      if (candC >= 0 && previewCell(S, candC)?.ok) {
        targetCell = candC;
      }
    }
    if (targetCell < 0) {
      let bestScore = -1e9;
      for (let c = 0; c < CELLS; c++) {
        if (waySet.has(c) || S.cells[c]?.type === 'GEM') continue;
        const pv = previewCell(S, c);
        if (!pv?.ok || !pv.route) continue;
        const delta = S.route ? pv.route.steps - S.route.steps : 0;
        const cov = cellCoverage(c, ELEMENTS[h.elem].range + QUAL[h.q].rangeAdd, pv.route);
        const hlBonus = isBest && S.terrain[c] === 'highland' ? 28 : 0;
        const sc = isBest ? cov * 2 + delta + hlBonus : delta * 3 + cov * 0.5 - (pv.overWall ? 20 : 0);
        if (sc > bestScore) {
          bestScore = sc;
          targetCell = c;
        }
      }
    }
    if (targetCell < 0) break;
    if (!placeAt(S, targetCell, true)) break;
    placedCount++;
  }

  if (placedCount > 0) {
    Sound.autoPlace(placedCount);
    if (bp) {
      let emptyLeft = 0;
      let conflicts = 0;
      for (const c of bp.order) {
        if (S.terrain[c] === 'rift') continue;
        const cell = S.cells[c];
        if (cell === null) emptyLeft++;
        else if (cell.type === 'GEM' && !cell.cand && !bp.towerSet.has(c)) conflicts++;
      }
      const progNote =
        emptyLeft === 0
          ? '（蓝图骨架已成型，现有高阶晶塔均已自动保护）'
          : `（蓝图剩余 ${emptyLeft} 格${conflicts > 0 ? ` · ${conflicts} 处现有塔位自动跳过保护` : ''}）`;
      pushToast(S, `已按【${bp.name}】智能落子 ${placedCount} 颗${progNote}，请选择保留 1 颗`, 'good');
    } else {
      pushToast(S, `已完成智能布阵（落子 ${placedCount} 颗）！请选择保留 1 颗晶塔`, 'good');
    }
  } else {
    Sound.invalid();
    pushToast(S, '当前无可用安全落子点，请检查路径或凿开冗余石墙', 'bad');
  }
  return placedCount > 0;
}

export function rerollHand(S: GameState): boolean {
  if (S.phase !== 'PLACE' || S.forgeMode) return false;
  const cost = effectiveRerollCost(S);
  if (S.gold < cost) {
    Sound.invalid();
    pushToast(S, `灵金不足！重铸需要 ${fmtNum(cost)}g`, 'bad');
    return false;
  }
  if (!S.slots.some(sl => !sl.placed)) return false;
  S.gold -= cost;
  S.waveRerolls++;
  for (const sl of S.slots) {
    if (!sl.placed) {
      sl.elem = ELEM_KEYS[(S.rnd() * ELEM_KEYS.length) | 0];
      sl.u = S.rnd();
    }
  }
  Sound.reroll();
  computeCoachAdvice(S);
  pushToast(S, `已重铸剩余原石手牌（消耗 ${fmtNum(cost)}g）`, 'good');
  return true;
}

export function discardAllCandidates(S: GameState): boolean {
  if (S.phase !== 'PICK') return false;
  const cands = candGems(S);
  for (const o of cands) {
    S.cells[o.c] = { type: 'WALL', c: o.c, elem: o.elem ?? undefined };
  }
  S.phase = 'READY';
  S.undoSnap = null;
  S.selectedCell = -1;
  reroute(S);
  refreshAuras(S);
  syncCombatDrones(S);
  computeCoachAdvice(S);
  Sound.chisel();
  pushToast(S, `已将本波 ${cands.length} 颗候选原石全部化为迷宫石墙`);
  return true;
}

export function pickCandidate(S: GameState, g: GemCell, comboMode = false): boolean {
  if (S.phase !== 'PICK' || !g.cand) return false;
  if (S.run.guardian === 'sovereign' && keptGems(S).length >= SOVEREIGN_TOWER_CAP) {
    Sound.invalid();
    pushToast(
      S,
      `万象主宰已达 ${SOVEREIGN_TOWER_CAP} 座晶塔上限！请先融合神塔、拆除旧塔，或点击「全化为墙」`,
      'bad',
    );
    return false;
  }
  const up = comboMode ? comboSteps(S, g) : 0;
  const cands = candGems(S);
  for (const o of cands) {
    if (o.id === g.id) continue;
    S.cells[o.c] = { type: 'WALL', c: o.c, elem: o.elem ?? undefined };
  }
  g.cand = false;
  g.slot = -1;
  g.wasWall = false;

  if (up > 0) {
    const nextQ = g.q + up;
    if (nextQ <= 3) {
      g.q = nextQ;
    } else {
      g.q = 3;
      g.star += nextQ - 3;
    }
    if (S.run.guardian === 'alchemist') {
      g.star += 1;
    }
    Sound.combine(up);
    spawnRing(S, gxOf(g.c) + 0.5, gyOf(g.c) + 0.5, '#ffe285', 2.4, 0.55);
    spawnShards(S, gxOf(g.c) + 0.5, gyOf(g.c) + 0.5, 0.8, '#ffe9a6', 18);
    S.floats.push({
      x: gxOf(g.c) + 0.5,
      y: gyOf(g.c) + 0.5,
      z: 1.35,
      text: `${up >= 2 ? '三连' : '双连'}直合 ${gemStat(S, g).name}!`,
      col: '#ffe58f',
      life: 1.15,
      maxLife: 1.15,
      big: true,
    });
    pushToast(
      S,
      `触发${up >= 2 ? '三连' : '双连'}直合${S.run.guardian === 'alchemist' ? '（炼金赌圣额外 +1★）' : ''}！进阶为【${gemStat(S, g).name}】`,
      'good',
    );
  } else {
    Sound.keep();
    spawnRing(S, gxOf(g.c) + 0.5, gyOf(g.c) + 0.5, ELEMENTS[g.elem!].hex, 1.5, 0.4);
    pushToast(S, `已保留【${gemStat(S, g).name}】，其余 ${cands.length - 1} 颗化为玄武岩迷宫墙`);
  }

  S.phase = 'READY';
  S.undoSnap = null;
  S.selectedCell = g.c;
  reroute(S);
  refreshAuras(S);
  syncCombatDrones(S);
  computeCoachAdvice(S);
  return true;
}

export function fuseSpecial(
  S: GameState,
  specId: string,
  preferredGem: GemCell | null = null,
): boolean {
  const sp = SPECIALS[specId];
  if (!sp) return false;
  const m = matchRecipe(S, specId, preferredGem);
  if (!m) {
    Sound.invalid();
    pushToast(S, `材料不足，无法融合【${sp.name}】`, 'bad');
    return false;
  }

  const anchor =
    preferredGem && m.gems.includes(preferredGem)
      ? preferredGem
      : [...m.gems].sort((a, b) => {
          const ta = a.specId
            ? SPECIALS[a.specId].tier === 'eternal'
              ? 4
              : SPECIALS[a.specId].tier === 'mythic'
                ? 3
                : 2
            : 1;
          const tb = b.specId
            ? SPECIALS[b.specId].tier === 'eternal'
              ? 4
              : SPECIALS[b.specId].tier === 'mythic'
                ? 3
                : 2
            : 1;
          if (tb !== ta) return tb - ta;
          return gemCoverage(S, b) - gemCoverage(S, a);
        })[0];

  let maxStar = 0;
  let sumMvp = 0;
  let sumDmg = 0;
  let sumKills = 0;
  let extraQ = 0;
  let usedCand = false;

  m.slots.forEach((g, idx) => {
    const req = sp.need[idx];
    maxStar = Math.max(maxStar, g.star || 0);
    sumMvp += g.mvp || 0;
    sumDmg += g.dmg || 0;
    sumKills += g.kills || 0;
    if (g.cand) usedCand = true;
    if (req.kind === 'elem' && g.q > req.minQ) {
      extraQ += g.q - req.minQ;
    }
  });

  const inheritedPow = 1 + extraQ * 0.08;

  for (const g of m.gems) {
    if (g.id !== anchor.id) {
      S.cells[g.c] = { type: 'WALL', c: g.c, elem: g.elem ?? undefined };
    }
  }

  if (usedCand && S.phase === 'PICK') {
    for (const cg of candGems(S)) {
      if (cg.id !== anchor.id && !m.gems.some(x => x.id === cg.id)) {
        S.cells[cg.c] = { type: 'WALL', c: cg.c, elem: cg.elem ?? undefined };
      }
    }
    S.phase = 'READY';
    S.undoSnap = null;
  }

  if (S.run.ranks.salvage > 0 && sumKills > 0) {
    S.run.salvageSouls += Math.max(1, Math.round(sumKills * 0.15));
  }

  const existing = keptGems(S).find((g) => g.specId === sp.id);
  const fused = createGemObj(S, anchor.c, null, 3, {
    path: anchor.path,
    specId: sp.id,
    star: maxStar,
    mvp: sumMvp,
    pow: inheritedPow,
    dmg: sumDmg,
    kills: sumKills,
    cand: false,
    dropAnim: 1.2,
  });
  S.cells[anchor.c] = fused;
  S.selectedCell = anchor.c;

  if (sp.tier === 'immortal') {
    fused.greedBonus = m.gems.reduce((n, g) => n + (g.greedBonus || 0), 0);
    const lord = consolidate(S, existing)!;
    S.selectedCell = lord.c;
    S.immortalCount++;
  } else if (sp.tier === 'eternal') S.eternalCount++;
  else if (sp.tier === 'mythic') S.mythCount++;
  else S.legCount++;

  Sound.fuse(sp.tier);
  const ax = gxOf(anchor.c) + 0.5;
  const ay = gyOf(anchor.c) + 0.5;
  spawnPillar(
    S,
    ax,
    ay,
    sp.ringCol,
    sp.tier === 'immortal' ? 3.2 : sp.tier === 'eternal' ? 2.1 : 1.3,
    sp.tier === 'immortal' ? 1.25 : 0.72,
  );
  spawnRing(
    S,
    ax,
    ay,
    sp.ringCol,
    sp.tier === 'immortal' ? 6.2 : sp.tier === 'eternal' ? 4.4 : 2.8,
    0.75,
  );
  spawnRune(S, ax, ay, sp.tier === 'immortal' ? 5.2 : 3.2, sp.hi, 1.4);
  spawnShards(
    S,
    ax,
    ay,
    1.1,
    sp.hi,
    sp.tier === 'immortal' ? 42 : sp.tier === 'eternal' ? 28 : 16,
  );

  if (sp.tier === 'immortal') {
    S.shake = Math.max(S.shake, 14);
    S.flashCol = '#ffe8a3';
    S.flashAlpha = 0.5;
    S.cameraFocusEvent = { u: ax, v: ay, duration: 1.35, zoomScale: 0.52 };
  } else if (sp.tier === 'eternal') {
    S.shake = Math.max(S.shake, 8);
    S.flashCol = sp.ringCol;
    S.flashAlpha = 0.3;
    S.cameraFocusEvent = { u: ax, v: ay, duration: 0.9, zoomScale: 0.72 };
  }

  S.floats.push({
    x: ax,
    y: ay,
    z: 1.65,
    text: `${sp.tier === 'immortal' ? '👑 鸿蒙降世 · ' : sp.tier === 'eternal' ? '🌌 永恒觉醒 · ' : '✦ 融合 · '}${sp.name}!`,
    col: sp.hi,
    life: 1.5,
    maxLife: 1.5,
    big: true,
  });

  reroute(S);
  refreshAuras(S);
  syncCombatDrones(S);
  computeCoachAdvice(S);

  const toastKind =
    sp.tier === 'immortal'
      ? 'immortal'
      : sp.tier === 'eternal'
        ? 'eternal'
        : sp.tier === 'mythic'
          ? 'myth'
          : 'good';
  pushToast(
    S,
    `成功融合【${sp.name}】${sp.tier === 'immortal' ? ` Lv.${S.field.lord?.level}` : ''}！${sumMvp > 0 ? `（继承 ${sumMvp} 次 MVP）` : ''}`,
    toastKind,
  );
  return true;
}

export function starInfuseGem(S: GameState, g: GemCell): boolean {
  if (g.cand) return false;
  const st = gemStat(S, g);
  const cost = ECO.starCost(st.tier, g.star || 0);
  if (S.gold < cost) {
    Sound.invalid();
    pushToast(S, `灵金不足！精炼需 ${fmtNum(cost)}g`, 'bad');
    return false;
  }
  S.gold -= cost;
  g.star = (g.star || 0) + 1;
  S.boardVersion++;
  Sound.starUp();
  const ax = gxOf(g.c) + 0.5;
  const ay = gyOf(g.c) + 0.5;
  spawnRing(S, ax, ay, '#ffe082', 2.0, 0.45);
  spawnShards(S, ax, ay, 0.9, '#fff0b3', 12);
  S.floats.push({
    x: ax,
    y: ay,
    z: 1.4,
    text: `★${g.star} 精炼!`,
    col: '#ffe58f',
    life: 0.95,
    maxLife: 0.95,
    big: true,
  });
  refreshAuras(S);
  pushToast(
    S,
    `【${gemStat(S, g).name}】精炼成功（${g.star > 32 ? '伤害线性成长' : '伤害×1.32'} 攻速+6% 射程+0.18）`,
    'good',
  );
  return true;
}

export function ascendBaseGem(S: GameState, g: GemCell): boolean {
  if (g.cand || g.specId || g.q >= 3) return false;
  const cost = QUAL[g.q].ascendCost;
  if (S.gold < cost) {
    Sound.invalid();
    pushToast(S, `灵金不足！升阶需 ${fmtNum(cost)}g`, 'bad');
    return false;
  }
  S.gold -= cost;
  g.q++;
  S.boardVersion++;
  Sound.upgrade();
  const ax = gxOf(g.c) + 0.5;
  const ay = gyOf(g.c) + 0.5;
  spawnRing(S, ax, ay, ELEMENTS[g.elem!].hi, 1.9, 0.45);
  spawnShards(S, ax, ay, 0.85, ELEMENTS[g.elem!].hi, 14);
  S.floats.push({
    x: ax,
    y: ay,
    z: 1.35,
    text: `升阶 · ${QUAL[g.q].name}!`,
    col: QUAL[g.q].text,
    life: 0.95,
    maxLife: 0.95,
    big: true,
  });
  refreshAuras(S);
  computeCoachAdvice(S);
  pushToast(S, `宝石已精粹升阶为【${gemStat(S, g).name}】`, 'good');
  return true;
}

export function armDirectForge(S: GameState, elem: ElementId, q: number): boolean {
  if (S.run.guardian === 'alchemist') {
    Sound.invalid();
    pushToast(S, '炼金赌圣禁用定向铸晶！请善用半价重铸与 6 牌直合', 'bad');
    return false;
  }
  if (S.forgeMode && S.forgeMode.elem === elem && S.forgeMode.q === q) {
    S.forgeMode = null;
    computeCoachAdvice(S);
    return true;
  }
  const cost = ECO.directForgeCost(q, S.directForgeBuys[q] || 0);
  if (S.gold < cost) {
    Sound.invalid();
    pushToast(S, `灵金不足！定向铸晶需 ${fmtNum(cost)}g`, 'bad');
    return false;
  }
  S.swapMode = -1;
  S.terraformMode = null;
  S.forgePickElem = elem;
  S.forgeMode = { elem, q, cost };
  Sound.coin();
  computeCoachAdvice(S);
  pushToast(S, `请点击棋盘空地或石墙，直接铸造【${QUAL[q].name}${ELEMENTS[elem].name}】`, 'good');
  return true;
}

export function toggleLockGem(S: GameState, g: GemCell): boolean {
  if (g.cand) return false;
  g.locked = !g.locked;
  if (g.locked && S.confirmDemolishId === g.id) {
    S.confirmDemolishId = null;
  }
  S.boardVersion++;
  Sound.coin();
  pushToast(
    S,
    g.locked
      ? `🔒 已锁定【${gemStat(S, g).name}】，防止百波误拆误卖`
      : `🔓 已解锁【${gemStat(S, g).name}】`,
    g.locked ? 'good' : '',
  );
  return true;
}

export function demolishGem(S: GameState, g: GemCell): boolean {
  if (g.cand) return false;
  if (g.locked) {
    Sound.invalid();
    S.confirmDemolishId = null;
    pushToast(S, `🔒【${gemStat(S, g).name}】已开启锁定保护，请先解锁再拆除！`, 'bad');
    return false;
  }
  const refund = sellRefund(g);
  S.gold += refund;
  if (S.run.ranks.salvage > 0 && g.kills > 0) {
    S.run.salvageSouls += Math.max(1, Math.round(g.kills * 0.15));
  }
  S.cells[g.c] = { type: 'WALL', c: g.c, elem: g.elem ?? undefined };
  S.confirmDemolishId = null;
  if (S.swapMode === g.c) S.swapMode = -1;
  Sound.chisel();
  const ax = gxOf(g.c) + 0.5;
  const ay = gyOf(g.c) + 0.5;
  spawnShards(S, ax, ay, 0.6, '#c7b89c', 12);
  S.floats.push({
    x: ax,
    y: ay,
    z: 1.1,
    text: `+${fmtNum(refund)}g`,
    col: '#f0ca72',
    life: 0.85,
    maxLife: 0.85,
    big: false,
  });
  reroute(S);
  refreshAuras(S);
  syncCombatDrones(S);
  computeCoachAdvice(S);
  pushToast(S, `已拆除晶塔并保留石墙，返还 ${fmtNum(refund)}g`);
  return true;
}

export function excavateWall(S: GameState, c: number): boolean {
  const cell = S.cells[c];
  if (!cell || cell.type !== 'WALL') return false;
  if (S.phase === 'COMBAT') {
    Sound.invalid();
    pushToast(S, '战斗中禁止凿墙改变路径！', 'bad');
    return false;
  }
  const cost = effectiveExcavateCost(S);
  if (S.gold < cost) {
    Sound.invalid();
    pushToast(S, `灵金不足！凿墙需要 ${cost}g`, 'bad');
    return false;
  }
  S.gold -= cost;
  S.cells[c] = null;
  S.selectedCell = -1;
  if (S.swapMode === c) S.swapMode = -1;
  Sound.chisel();
  spawnShards(S, gxOf(c) + 0.5, gyOf(c) + 0.5, 0.35, '#8b92a6', 10);
  reroute(S);
  computeCoachAdvice(S);
  pushToast(S, `已凿除 ${coordLabel(c)} 玄武岩墙${cost > 0 ? `（消耗 ${cost}g）` : '（筑城大匠免费）'}`);
  return true;
}

function isSwappableCell(S: GameState, c: number): boolean {
  if (c < 0 || c >= CELLS) return false;
  const cell = S.cells[c];
  if (!cell) return false;
  if (cell.type === 'GEM' && cell.cand) return false;
  return true;
}

export function armSwap(S: GameState, c: number): boolean {
  if (S.swapMode === c) {
    S.swapMode = -1;
    computeCoachAdvice(S);
    return true;
  }
  if (S.swapCharges <= 0) {
    Sound.invalid();
    pushToast(S, '相位换位次数不足！可在灵金商店购买或每 5 波自动获得', 'bad');
    return false;
  }
  if (!isSwappableCell(S, c)) {
    Sound.invalid();
    pushToast(S, '仅可对已保留晶塔或石墙使用相位换位', 'bad');
    return false;
  }
  S.forgeMode = null;
  S.terraformMode = null;
  S.swapMode = c;
  S.selectedCell = c;
  Sound.coin();
  computeCoachAdvice(S);
  pushToast(S, `相位换位已就绪：点击任意另一座晶塔或石墙互换位置（不改变路径）`, 'good');
  return true;
}

export function executeSwap(S: GameState, cellA: number, cellB: number): boolean {
  if (S.swapCharges <= 0 || cellA === cellB) {
    S.swapMode = -1;
    return false;
  }
  if (!isSwappableCell(S, cellA) || !isSwappableCell(S, cellB)) {
    Sound.invalid();
    pushToast(S, '相位换位目标必须是已保留的晶塔或石墙（保证路径不断）', 'bad');
    return false;
  }
  const a = S.cells[cellA]!;
  const b = S.cells[cellB]!;
  a.c = cellB;
  b.c = cellA;
  S.cells[cellA] = b;
  S.cells[cellB] = a;
  if (a.type === 'GEM') a.dropAnim = 0.85;
  if (b.type === 'GEM') b.dropAnim = 0.85;
  S.swapCharges--;
  S.swapMode = -1;
  S.selectedCell = cellB;
  S.boardVersion++;
  refreshAuras(S);
  syncCombatDrones(S);
  computeCoachAdvice(S);

  const ax = gxOf(cellA) + 0.5;
  const ay = gyOf(cellA) + 0.5;
  const bx = gxOf(cellB) + 0.5;
  const by = gyOf(cellB) + 0.5;
  Sound.upgrade();
  spawnRing(S, ax, ay, '#7aefff', 1.8, 0.45);
  spawnRing(S, bx, by, '#ffe082', 1.8, 0.45);
  spawnBeam(S, {
    x1: ax,
    y1: ay,
    z1: 0.9,
    x2: bx,
    y2: by,
    z2: 0.9,
    col: '#7aefff',
    core: '#ffffff',
    w: 2.6,
    life: 0.35,
    maxLife: 0.35,
  });
  S.floats.push({
    x: bx,
    y: by,
    z: 1.35,
    text: '⇄ 相位换位!',
    col: '#8ef5ff',
    life: 0.95,
    maxLife: 0.95,
    big: true,
  });
  pushToast(S, `⇄ 已互换 ${coordLabel(cellA)} 与 ${coordLabel(cellB)}（剩余换位 ${S.swapCharges} 次）`, 'good');
  return true;
}

export function buySwapCharge(S: GameState): boolean {
  const cost = swapBuyCost(S.swapBuys);
  if (S.gold < cost) {
    Sound.invalid();
    pushToast(S, `灵金不足！购买相位换位需 ${fmtNum(cost)}g`, 'bad');
    return false;
  }
  S.gold -= cost;
  S.swapBuys++;
  S.swapCharges++;
  S.boardVersion++;
  Sound.coin();
  pushToast(S, `购得 1 次相位换位（当前 ${S.swapCharges} 次）`, 'good');
  return true;
}

export function selectContract(S: GameState, id: ContractId): boolean {
  if (S.phase === 'COMBAT' || S.phase === 'VICTORY' || S.phase === 'DEFEAT') {
    Sound.invalid();
    pushToast(S, '仅在开战前可调整波次赏金契约', 'bad');
    return false;
  }
  if (id === 'none' || S.run.contract === id) {
    S.run.contract = 'none';
    Sound.coin();
    pushToast(S, '已取消本波赏金契约，恢复常规出兵');
    return true;
  }
  if (S.run.contractCds[id] > 0) {
    Sound.invalid();
    pushToast(S, `【${CONTRACTS[id].name}】冷却中（还需 ${S.run.contractCds[id]} 波）`, 'bad');
    return false;
  }
  S.run.contract = id;
  Sound.upgrade();
  pushToast(S, `已签下契约【${CONTRACTS[id].icon}${CONTRACTS[id].name}】：${CONTRACTS[id].challenge} → ${CONTRACTS[id].reward}`, 'good');
  return true;
}

export function buyTerraformCharge(S: GameState): boolean {
  const cost = terraformBuyCost(S.terraformBuys);
  if (S.gold < cost) {
    Sound.invalid();
    pushToast(S, `灵金不足！购买星界地脉令需 ${fmtNum(cost)}g`, 'bad');
    return false;
  }
  S.gold -= cost;
  S.terraformBuys++;
  S.terraformCharges++;
  S.boardVersion++;
  Sound.coin();
  pushToast(S, `购得 1 枚星界地脉令（当前 ${S.terraformCharges} 枚，可升起高台或净化裂隙）`, 'good');
  return true;
}

export function armTerraform(S: GameState, mode: TerraformMode): boolean {
  if (S.terraformMode === mode) {
    S.terraformMode = null;
    computeCoachAdvice(S);
    return true;
  }
  if (S.terraformCharges <= 0) {
    Sound.invalid();
    pushToast(S, '星界地脉令不足！可在灵金商店购买（第 8 / 15 波也会免费获赠）', 'bad');
    return false;
  }
  if (mode === 'raise_highland' && S.terraformHighlandsUsed >= MAX_TERRAFORM_HIGHLANDS) {
    Sound.invalid();
    pushToast(S, `本局最多人工升起 ${MAX_TERRAFORM_HIGHLANDS} 座星辉高台！`, 'bad');
    return false;
  }
  if (mode === 'seal_rift') {
    if (S.phase === 'COMBAT') {
      Sound.invalid();
      pushToast(S, '战斗中禁止净化裂隙改变路径！请在开战前使用', 'bad');
      return false;
    }
    if (countTerrain(S.terrain, 'rift') <= 0) {
      Sound.invalid();
      pushToast(S, '棋盘上已无虚空裂隙可净化', 'bad');
      return false;
    }
  }
  S.forgeMode = null;
  S.swapMode = -1;
  S.terraformMode = mode;
  Sound.coin();
  computeCoachAdvice(S);
  pushToast(
    S,
    mode === 'raise_highland'
      ? '星界地形改造就绪：点击任意普通格（含已建晶塔下方）升起星辉高台！'
      : '裂隙净化就绪：点击紫色虚空裂隙将其化为 +45% 灵金的晶脉聚能区！',
    'good',
  );
  return true;
}

export function executeTerraform(S: GameState, cell: number): boolean {
  const mode = S.terraformMode;
  if (!mode || S.terraformCharges <= 0 || cell < 0 || cell >= CELLS) {
    S.terraformMode = null;
    return false;
  }
  const ax = gxOf(cell) + 0.5;
  const ay = gyOf(cell) + 0.5;
  if (mode === 'raise_highland') {
    if (S.terraformHighlandsUsed >= MAX_TERRAFORM_HIGHLANDS) {
      S.terraformMode = null;
      return false;
    }
    if (stateWaySet(S).has(cell) || S.terrain[cell] !== null) {
      Sound.invalid();
      pushToast(S, '仅可将非路径点的普通平地（或塔/墙下方）升起为星辉高台', 'bad');
      return false;
    }
    S.terrain[cell] = 'highland';
    S.terraformHighlandsUsed++;
    S.terraformCharges--;
    S.terraformMode = null;
    const occ = S.cells[cell];
    if (occ?.type === 'GEM') occ.dropAnim = 0.85;
    S.boardVersion++;
    refreshAuras(S);
    computeCoachAdvice(S);
    Sound.starUp();
    spawnRing(S, ax, ay, '#7ce8ff', 2.2, 0.55);
    spawnShards(S, ax, ay, 0.7, '#9bf5ff', 16);
    S.floats.push({
      x: ax,
      y: ay,
      z: 1.4,
      text: '✦ 升起星辉高台!',
      col: '#8ef5ff',
      life: 1.05,
      maxLife: 1.05,
      big: true,
    });
    pushToast(S, `✦ 已在 ${coordLabel(cell)} 升起星辉高台（+1.5 射程 / +22% 伤害）`, 'good');
    return true;
  }

  if (S.phase === 'COMBAT') {
    Sound.invalid();
    S.terraformMode = null;
    pushToast(S, '战斗中禁止净化裂隙改变路径！', 'bad');
    return false;
  }
  if (S.terrain[cell] !== 'rift') {
    Sound.invalid();
    pushToast(S, '请点击紫色虚空裂隙进行净化', 'bad');
    return false;
  }
  S.terrain[cell] = 'leyline';
  S.terraformCharges--;
  S.terraformMode = null;
  reroute(S);
  refreshAuras(S);
  computeCoachAdvice(S);
  Sound.starUp();
  spawnRing(S, ax, ay, '#5ef2a8', 2.4, 0.55);
  spawnShards(S, ax, ay, 0.7, '#7effc4', 18);
  S.floats.push({
    x: ax,
    y: ay,
    z: 1.4,
    text: '◈ 裂隙净化·晶脉!',
    col: '#79f2c8',
    life: 1.1,
    maxLife: 1.1,
    big: true,
  });
  pushToast(S, `◈ 已净化 ${coordLabel(cell)} 虚空裂隙并转化为晶脉聚能区（+45% 击杀灵金）`, 'good');
  return true;
}

export function buyMiner(S: GameState, count = 1): boolean {
  let bought = 0;
  for (let i = 0; i < count; i++) {
    if (S.miners >= ECO.minerMax) break;
    const cost = ECO.minerCost(S.miners);
    if (S.gold < cost) break;
    S.gold -= cost;
    S.miners++;
    bought++;
  }
  if (!bought) {
    Sound.invalid();
    pushToast(
      S,
      S.miners >= ECO.minerMax
        ? '采矿傀儡已达上限！'
        : `灵金不足！雇佣需 ${fmtNum(ECO.minerCost(S.miners))}g`,
      'bad',
    );
    return false;
  }
  syncQuarryDrones(S);
  Sound.coin();
  pushToast(
    S,
    `雇佣 +${bought} 台采矿傀儡（当前 ${S.miners}/${ECO.minerMax}，每波 +${fmtNum(S.miners * ECO.minerYield(S.minerEffLv))}g）`,
    'good',
  );
  return true;
}

export function buyMinerEff(S: GameState, count = 1): boolean {
  let bought = 0;
  for (let i = 0; i < count; i++) {
    if (S.minerEffLv >= ECO.minerEffMax) break;
    const cost = ECO.minerEffCost(S.minerEffLv);
    if (S.gold < cost) break;
    S.gold -= cost;
    S.minerEffLv++;
    bought++;
  }
  if (!bought) {
    Sound.invalid();
    pushToast(
      S,
      S.minerEffLv >= ECO.minerEffMax
        ? '矿工效率已达满级 Lv.100！'
        : `灵金不足！升级矿效需 ${fmtNum(ECO.minerEffCost(S.minerEffLv))}g`,
      'bad',
    );
    return false;
  }
  S.boardVersion++;
  Sound.upgrade();
  pushToast(
    S,
    `矿工效率升至 Lv.${S.minerEffLv}！单矿每波 +${fmtNum(ECO.minerYield(S.minerEffLv))}g，利息上限 ${fmtNum(ECO.interestCap(S.minerEffLv))}g`,
    'good',
  );
  return true;
}

export function upgradeQuality(S: GameState): boolean {
  if (S.qLv >= ECO.qLevels.length) return false;
  const next = ECO.qLevels[S.qLv];
  if (S.gold < next.cost) {
    Sound.invalid();
    pushToast(S, `灵金不足！升级原石锻炉需 ${fmtNum(next.cost)}g`, 'bad');
    return false;
  }
  S.gold -= next.cost;
  S.qLv++;
  Sound.upgrade();
  computeCoachAdvice(S);
  pushToast(S, `原石锻炉升至 Lv.${S.qLv}！完美出率提升至 ${next.odds[3]}%`, 'good');
  return true;
}

export function buyTech(S: GameState, key: 'dmg' | 'spd' | 'crit'): boolean {
  const lv = S.tech[key];
  const cost = ECO.techCost(TECH_BASES[key], lv);
  if (S.gold < cost) {
    Sound.invalid();
    pushToast(S, `灵金不足！升级科技需 ${fmtNum(cost)}g`, 'bad');
    return false;
  }
  S.gold -= cost;
  S.tech[key]++;
  Sound.upgrade();
  const names = { dmg: '棱镜增幅', spd: '星轨加速', crit: '致命折射' };
  pushToast(S, `【${names[key]}】升至 Lv.${S.tech[key]}！全塔战力大幅提升`, 'good');
  return true;
}

export function buyHealLives(S: GameState): boolean {
  if (S.lives >= lifeCap(S)) {
    pushToast(S, '圣坛耐久已达上限');
    return false;
  }
  const cost = ECO.healCost(S.tech.healBuys);
  if (S.gold < cost) {
    Sound.invalid();
    pushToast(S, `灵金不足！修复圣坛需 ${fmtNum(cost)}g`, 'bad');
    return false;
  }
  S.gold -= cost;
  S.tech.healBuys++;
  S.lives = Math.min(lifeCap(S), S.lives + 3);
  Sound.upgrade();
  pushToast(S, `圣坛已修复 +3 点耐久（当前 ${S.lives}/${lifeCap(S)}）`, 'good');
  return true;
}

export function castOverdrive(S: GameState): boolean {
  if (S.phase !== 'COMBAT') {
    pushToast(S, '仅在战斗波次中可激活超频共鸣', 'bad');
    return false;
  }
  if (S.spellCd.overdrive > 0) {
    Sound.invalid();
    return false;
  }
  const cfg = ECO.spells.overdrive;
  if (S.gold < cfg.cost) {
    Sound.invalid();
    pushToast(S, `灵金不足！棱镜超频需 ${cfg.cost}g`, 'bad');
    return false;
  }
  S.gold -= cfg.cost;
  S.overdriveT = cfg.dur;
  S.spellCd.overdrive = cfg.cd;
  S.flashCol = '#ffe394';
  S.flashAlpha = 0.28;
  Sound.overdrive();
  for (const g of keptGems(S)) {
    spawnRing(S, gxOf(g.c) + 0.5, gyOf(g.c) + 0.5, '#ffe394', 1.6, 0.45);
  }
  pushToast(S, `⚡ 棱镜超频激活！全场晶塔攻速 +45%，持续 ${cfg.dur} 秒！`, 'good');
  return true;
}

export function castOrbitalStrike(S: GameState): boolean {
  if (S.phase !== 'COMBAT') {
    pushToast(S, '仅在战斗波次中可召唤天穹光陨', 'bad');
    return false;
  }
  if (S.spellCd.orbital > 0) {
    Sound.invalid();
    return false;
  }
  const cfg = ECO.spells.orbital;
  if (S.gold < cfg.cost) {
    Sound.invalid();
    pushToast(S, `灵金不足！天穹光陨需 ${cfg.cost}g`, 'bad');
    return false;
  }
  S.gold -= cfg.cost;
  S.spellCd.orbital = cfg.cd;
  S.shake = Math.max(S.shake, 12);
  S.flashCol = '#9ee5ff';
  S.flashAlpha = 0.42;
  Sound.orbital();

  const teamDps = keptGems(S).reduce((acc, g) => acc + gemStat(S, g).dps, 0);
  const strikeDmg = Math.max(400 * S.wave, teamDps * 2.6);
  const targets = S.enemies.filter(e => !e.dead);
  for (const e of targets) {
    spawnPillar(S, e.x, e.y, '#8ce8ff', e.isBoss ? 2.2 : 1.0, 0.65);
    spawnRing(S, e.x, e.y, '#c4f5ff', 2.4, 0.5);
    addSlow(e, 0.55, 4.0);
    applyDamage(S, e, e.maxHp * (e.isBoss ? 0.06 : 0.16), null, {
      pure: true, fractional: true, silent: true,
    });
    applyDamage(S, e, strikeDmg, null, {
      pure: true,
      silent: true,
    });
  }
  pushToast(S, `☄️ 天穹光陨降临！轰击 ${targets.length} 名敌人并施加 55% 极寒减速！`, 'good');
  return true;
}

export function castSingularity(S: GameState): boolean {
  if (S.phase !== 'COMBAT') {
    pushToast(S, '仅在战斗波次中可开启时空奇点', 'bad');
    return false;
  }
  if (S.spellCd.singularity > 0) {
    Sound.invalid();
    return false;
  }
  const cfg = ECO.spells.singularity;
  if (S.gold < cfg.cost) {
    Sound.invalid();
    pushToast(S, `灵金不足！时空奇点需 ${cfg.cost}g`, 'bad');
    return false;
  }
  const living = S.enemies.filter(e => !e.dead);
  if (!living.length) {
    Sound.invalid();
    pushToast(S, '当前场上暂无敌军目标', 'bad');
    return false;
  }
  // Lock onto the leading boss or furthest-progressed enemy cluster
  const boss = living.find(e => e.isBoss);
  const anchor = boss || [...living].sort((a, b) => a.left - b.left)[0];
  S.gold -= cfg.cost;
  S.spellCd.singularity = cfg.cd;
  S.shake = Math.max(S.shake, 7);
  S.flashCol = '#b97aff';
  S.flashAlpha = 0.28;
  Sound.mirrorBoom();

  const teamDps = keptGems(S).reduce((acc, g) => acc + gemStat(S, g).dps, 0);
  S.zones.push({
    kind: 'oblivion',
    x: anchor.x,
    y: anchor.y,
    r: cfg.rad,
    life: cfg.dur,
    maxLife: cfg.dur,
    slow: 0.45,
    amp: 0.25,
    pull: true,
    reactionEcho: true,
    dps: Math.max(90 * S.wave, teamDps * 0.35),
    implosion: Math.max(260 * S.wave, teamDps * 1.15),
    tower: null,
  });
  spawnRing(S, anchor.x, anchor.y, '#c98aff', cfg.rad, 0.55);
  spawnPillar(S, anchor.x, anchor.y, '#d69eff', 1.6, 0.6);
  S.floats.push({
    x: anchor.x,
    y: anchor.y,
    z: 1.5,
    text: '🌀 时空奇点!',
    col: '#e0b0ff',
    life: 1.1,
    maxLife: 1.1,
    big: true,
  });
  pushToast(S, '🌀 时空奇点展开！牵引敌军、施加 25% 易伤并放大元素反应！', 'good');
  return true;
}

export function startWave(S: GameState): boolean {
  if (S.phase !== 'READY' || S.run.offers.length) return false;
  captureWaveStart(S);
  S.report = freshReport();
  S.report.wave = S.wave;
  const rule = ruleFor(S);
  const w = getWaveSpec(S.wave);
  const contract = S.run.contract;
  const diffM = ECO.diff[S.diff].hpMult * (S.run.guardian === 'prospector' ? 1.15 : 1);
  const riskM = ECO.risks[S.risk].hpMult;
  const riskSpdM = S.risk === 2 ? 1.15 : S.risk === 1 ? 1.05 : 1.0;
  const goldM = ECO.risks[S.risk].goldMult * rule.gold * (1 + S.run.ranks.harvest * 0.15);

  const contractSpdM = contract === 'haste_bounty' ? 1.25 : 1;
  const contractArmorAdd = contract === 'iron_trial' ? 14 : 0;
  const contractHpM = contract === 'swarm_surge' ? 0.85 : 1;
  const unitCount = contract === 'swarm_surge' ? Math.round(w.count * 1.4) : w.count;
  const unitGap = contract === 'swarm_surge' ? w.gap * 0.78 : w.gap;

  const baseTrait = invasion(S);
  const fallbackTraits: Trait[] = ['veil', 'rush', 'ward', 'thorns'];
  const contractTrait: Trait | null =
    contract === 'elite_hunt'
      ? baseTrait || fallbackTraits[(S.run.seed + S.wave) % fallbackTraits.length]
      : baseTrait;

  const q: SpawnSpec[] = [];
  for (let i = 0; i < unitCount; i++) {
    const elite =
      contract === 'elite_hunt'
        ? !!contractTrait && i % 4 === 1
        : !!baseTrait && i % (S.endless ? 5 : 8) === 2;
    q.push({
      trait: elite ? contractTrait || undefined : undefined,
      t: i * unitGap,
      kind: w.kind,
      name: w.name,
      hp: Math.round(w.hp * diffM * riskM * contractHpM * (elite ? 1.45 : 1)),
      armor: w.armor + rule.armor + contractArmorAdd,
      speed: w.speed * rule.speed * riskSpdM * contractSpdM,
      bounty: Math.max(1, Math.round(w.bounty * goldM)),
      leak: elite ? 2 : 1,
      fly: !!w.fly,
      isBoss: false,
      regen: w.kind === 'regen' || !!w.dualRegen,
    });
  }
  if (w.boss) {
    const bc = w.bossCount || 1;
    for (let i = 0; i < bc; i++) {
      q.push({
        t: unitCount * unitGap + 0.9 + i * 2.2,
        kind: 'boss',
        name: w.boss.name,
        hp: Math.round(w.boss.hp * diffM * riskM * contractHpM),
        armor: w.boss.armor + rule.armor + contractArmorAdd,
        // Long late-game mazes should delay a siege, not trivialise it.
        speed:
          (w.boss.speed * rule.speed * riskSpdM +
            (S.endless ? Math.min(10, (S.route?.steps ?? 74) / 65) : 0)) *
          contractSpdM,
        bounty: Math.max(10, Math.round(w.boss.bounty * goldM)),
        leak: w.boss.leak,
        fly: false,
        isBoss: true,
        regen: false,
      });
    }
  }
  q.sort((a, b) => a.t - b.t);

  for (const g of allGems(S)) {
    g.waveDmg = 0;
    g.focusTargetId = undefined;
    g.focusStacks = 0;
    g.suppressedT = 0;
  }
  S.queue = q;
  S.enemies = [];
  S.combatTime = 0;
  S.phase = 'COMBAT';
  S.forgeMode = null;
  S.terraformMode = null;
  S.confirmDemolishId = null;
  Sound.wave(!!w.boss, !!w.fly);
  computeCoachAdvice(S);
  const cTag = contract !== 'none' ? ` · 契约【${CONTRACTS[contract].name}】生效` : '';
  pushToast(
    S,
    `第 ${S.wave} 波【${w.name}】来袭${cTag}！${w.boss ? '⚠️ 首领降临，全力迎战！' : w.fly ? '🪽 飞行波次，注意防空！' : ''}`,
    w.boss ? 'bad' : '',
  );
  return true;
}

export function enterEndless(S: GameState): void {
  S.endless = true;
  S.endSnapshot = null;
  S.wave = 21;
  newRoundSlots(S);
  refreshAuras(S);
  syncCombatDrones(S);
  computeCoachAdvice(S);
  pushToast(S, '🌌 已踏入无尽圣域（W21~100+）！升级百波矿效、冲击不朽鸿蒙主宰！', 'eternal');
}
