import { ECO, QUAL, CELLS, gxOf, gyOf } from '../data/constants';
import { ELEMENTS, ELEM_KEYS, type ElementId } from '../data/elements';
import { ALL_SPEC_IDS, ETERNAL_IDS, LEGEND_IDS, MYTHIC_IDS, SPECIALS, type SpecialDef } from '../data/specials';
import { BLUEPRINTS } from '../data/blueprints';
import { getWaveSpec } from '../data/waves';
import type { MapChoice } from './maps';
import {
  allGems,
  candGems,
  cellCoverage,
  comboSteps,
  createInitialState,
  currentHand,
  evaluateThreat,
  gemCoverage,
  gemStat,
  keptGems,
  matchRecipe,
  mulberry,
  previewCell,
  refreshAuras,
  rollQFromU,
  stateWaySet,
  syncCombatDrones,
  type GameState,
  type GemCell,
} from './state';
import {
  TECH_BASES,
  armDirectForge,
  ascendBaseGem,
  autoPlaceBlueprint,
  buyHealLives,
  buyMiner,
  buyMinerEff,
  buyTech,
  castOrbitalStrike,
  castOverdrive,
  createGemObj,
  discardAllCandidates,
  enterEndless,
  fuseSpecial,
  initGame,
  pickCandidate,
  placeAt,
  starInfuseGem,
  startWave,
  upgradeQuality,
} from './actions';
import { castDecree, stepSim } from './combat';
import { SOVEREIGN_TOWER_CAP, type GuardianId } from './guardians';
import { chooseBlessing, evolve, type Blessing, type Path } from './progression';

export type StrategyId =
  | 'casual_novice'
  | 'balanced_classic'
  | 'econ_greed'
  | 'gamble_risk2'
  | 'burst_crit'
  | 'ctrl_dot'
  | 'summon_air'
  | 'amber_exec'
  | 'aura_relic'
  | 'no_fuse_base'
  | 'no_maze_random'
  | 'endless_push';

export interface StrategyConfig {
  id: StrategyId;
  label: string;
  bpId: string | null;
  diff: number;
  maxWave: number;
  guardian?: GuardianId;
  mapChoice?: MapChoice;
  preferElems: ElementId[];
  preferSpecs: string[];
  preferBlessings: Blessing[];
  preferPath: Path;
  targetRisk: number;
  allowFuse: boolean;
  allowDirectForge: boolean;
  allowSpells: boolean;
  econAggression: number; // 0.3..1.0
  forgeAggression: number; // 0.3..1.0
  starAggression: number; // 0.2..1.0
  noMaze?: boolean;
}

export const STRATEGIES: Record<StrategyId, StrategyConfig> = {
  casual_novice: {
    id: 'casual_novice',
    label: '新手入门(三肋蛇)',
    bpId: 'easy_snake',
    diff: 1,
    maxWave: 20,
    preferElems: ['ruby', 'emerald', 'diamond', 'sapphire'],
    preferSpecs: [],
    preferBlessings: ['power', 'haste', 'quarry', 'harvest', 'hunter', 'reach'],
    preferPath: 'sun',
    targetRisk: 0,
    allowFuse: true,
    allowDirectForge: false,
    allowSpells: false,
    econAggression: 0.35,
    forgeAggression: 0.45,
    starAggression: 0.25,
  },
  balanced_classic: {
    id: 'balanced_classic',
    label: '经典均衡(斜刃龙脊)',
    bpId: 'diag_blade',
    diff: 1,
    maxWave: 20,
    preferElems: ['diamond', 'emerald', 'sapphire', 'topaz', 'opal', 'ruby'],
    preferSpecs: ['astral_prism', 'voltaic_core', 'glacial_monolith', 'harmonic_spire', 'celestial_arbiter'],
    preferBlessings: ['power', 'quarry', 'haste', 'hunter', 'harvest', 'reach'],
    preferPath: 'sun',
    targetRisk: 0,
    allowFuse: true,
    allowDirectForge: true,
    allowSpells: true,
    econAggression: 0.65,
    forgeAggression: 0.65,
    starAggression: 0.5,
  },
  econ_greed: {
    id: 'econ_greed',
    label: '贪婪采矿(斜刃龙脊)',
    bpId: 'diag_blade',
    diff: 1,
    maxWave: 20,
    preferElems: ['amber', 'topaz', 'opal', 'pearl', 'diamond'],
    preferSpecs: ['midas_chalice', 'molten_amber_vault', 'harmonic_spire', 'relic_idol', 'sovereign_treasury', 'solar_amber_dynasty', 'order_idol'],
    preferBlessings: ['quarry', 'harvest', 'power', 'haste', 'hunter', 'reach'],
    preferPath: 'sun',
    targetRisk: 1,
    allowFuse: true,
    allowDirectForge: true,
    allowSpells: true,
    econAggression: 0.95,
    forgeAggression: 0.85,
    starAggression: 0.75,
  },
  gamble_risk2: {
    id: 'gamble_risk2',
    label: '赌命高风险(斜刃龙脊)',
    bpId: 'diag_blade',
    diff: 1,
    maxWave: 20,
    preferElems: ['diamond', 'pearl', 'amber', 'topaz', 'opal'],
    preferSpecs: ['molten_amber_vault', 'lunar_ricochet', 'astral_prism', 'harmonic_spire', 'solar_amber_dynasty', 'lunar_eclipse_halo'],
    preferBlessings: ['quarry', 'power', 'harvest', 'haste', 'hunter', 'reach'],
    preferPath: 'sun',
    targetRisk: 2,
    allowFuse: true,
    allowDirectForge: true,
    allowSpells: true,
    econAggression: 0.85,
    forgeAggression: 0.8,
    starAggression: 0.7,
  },
  no_maze_random: {
    id: 'no_maze_random',
    label: '无迷宫随手摆(测路线价值)',
    bpId: null,
    diff: 1,
    maxWave: 20,
    preferElems: ['diamond', 'emerald', 'pearl', 'ruby', 'sapphire', 'topaz'],
    preferSpecs: [],
    preferBlessings: ['power', 'haste', 'quarry', 'hunter', 'harvest', 'reach'],
    preferPath: 'sun',
    targetRisk: 0,
    allowFuse: true,
    allowDirectForge: true,
    allowSpells: true,
    econAggression: 0.6,
    forgeAggression: 0.65,
    starAggression: 0.55,
    noMaze: true,
  },
  burst_crit: {
    id: 'burst_crit',
    label: '暴击破甲(人字斜翼)',
    bpId: 'diag_chevron',
    diff: 1,
    maxWave: 20,
    preferElems: ['diamond', 'topaz', 'ruby', 'pearl', 'emerald'],
    preferSpecs: ['astral_prism', 'voltaic_core', 'crimson_supernova', 'lunar_ricochet', 'celestial_arbiter', 'lunar_eclipse_halo', 'genesis_omniprism'],
    preferBlessings: ['power', 'hunter', 'haste', 'quarry', 'reach', 'harvest'],
    preferPath: 'sun',
    targetRisk: 0,
    allowFuse: true,
    allowDirectForge: true,
    allowSpells: true,
    econAggression: 0.6,
    forgeAggression: 0.7,
    starAggression: 0.65,
  },
  ctrl_dot: {
    id: 'ctrl_dot',
    label: '控场剧毒(闪电锯齿)',
    bpId: 'diag_zigzag',
    diff: 1,
    maxWave: 20,
    preferElems: ['sapphire', 'amethyst', 'onyx', 'emerald', 'ruby'],
    preferSpecs: ['glacial_monolith', 'plague_crown', 'void_rift', 'obsidian_hammer', 'siphon_eclipse', 'permafrost_calamity', 'abyssal_judge', 'singularity_oblivion'],
    preferBlessings: ['haste', 'power', 'reach', 'hunter', 'quarry', 'harvest'],
    preferPath: 'tide',
    targetRisk: 0,
    allowFuse: true,
    allowDirectForge: true,
    allowSpells: true,
    econAggression: 0.6,
    forgeAggression: 0.65,
    starAggression: 0.55,
  },
  summon_air: {
    id: 'summon_air',
    label: '召唤防空(菱形斜涡)',
    bpId: 'diag_diamond',
    diff: 1,
    maxWave: 20,
    preferElems: ['emerald', 'opal', 'pearl', 'topaz', 'sapphire', 'diamond'],
    preferSpecs: ['emerald_tempest', 'swarm_hive', 'storm_beacon', 'aegis_bastion', 'celestial_pearl_shrine', 'valkyrie_carrier', 'cataclysm_mirror', 'emperor_aurelia'],
    preferBlessings: ['haste', 'reach', 'power', 'quarry', 'hunter', 'harvest'],
    preferPath: 'sky',
    targetRisk: 0,
    allowFuse: true,
    allowDirectForge: true,
    allowSpells: true,
    econAggression: 0.6,
    forgeAggression: 0.65,
    starAggression: 0.55,
  },
  amber_exec: {
    id: 'amber_exec',
    label: '琥珀熔金(横云斜梯)',
    bpId: 'diag_horizon',
    diff: 1,
    maxWave: 20,
    preferElems: ['amber', 'ruby', 'topaz', 'onyx', 'opal'],
    preferSpecs: ['amber_guillotine', 'molten_amber_vault', 'magma_heart', 'blood_prism', 'solar_amber_dynasty', 'solar_cataclysm', 'primordial_eclipse'],
    preferBlessings: ['power', 'harvest', 'hunter', 'quarry', 'haste', 'reach'],
    preferPath: 'sun',
    targetRisk: 0,
    allowFuse: true,
    allowDirectForge: true,
    allowSpells: true,
    econAggression: 0.65,
    forgeAggression: 0.7,
    starAggression: 0.6,
  },
  aura_relic: {
    id: 'aura_relic',
    label: '光环羁绊(星核光环)',
    bpId: 'aura_cross',
    diff: 1,
    maxWave: 20,
    preferElems: ['opal', 'pearl', 'ruby', 'sapphire', 'emerald', 'amethyst', 'diamond', 'topaz', 'onyx', 'amber'],
    preferSpecs: ['relic_cup', 'relic_prism', 'relic_lava', 'relic_ice', 'relic_eye', 'relic_abyss', 'relic_storm', 'relic_compass', 'relic_idol', 'harmonic_spire', 'order_cup', 'order_prism', 'order_lava', 'order_eye', 'order_compass', 'order_storm'],
    preferBlessings: ['power', 'haste', 'quarry', 'reach', 'hunter', 'harvest'],
    preferPath: 'tide',
    targetRisk: 0,
    allowFuse: true,
    allowDirectForge: true,
    allowSpells: true,
    econAggression: 0.65,
    forgeAggression: 0.6,
    starAggression: 0.55,
  },
  no_fuse_base: {
    id: 'no_fuse_base',
    label: '纯原石无合成(测保底)',
    bpId: 'diag_blade',
    diff: 1,
    maxWave: 20,
    preferElems: ['diamond', 'emerald', 'pearl', 'amber', 'sapphire', 'topaz', 'opal', 'ruby'],
    preferSpecs: [],
    preferBlessings: ['power', 'haste', 'hunter', 'quarry', 'reach', 'harvest'],
    preferPath: 'sun',
    targetRisk: 0,
    allowFuse: false,
    allowDirectForge: false,
    allowSpells: true,
    econAggression: 0.65,
    forgeAggression: 0.8,
    starAggression: 0.85,
  },
  endless_push: {
    id: 'endless_push',
    label: '极限无尽(六肋蛇W50)',
    bpId: 'max_serpent',
    diff: 1,
    maxWave: 50,
    preferElems: ['diamond', 'opal', 'pearl', 'amber', 'topaz', 'emerald', 'ruby', 'sapphire', 'onyx', 'amethyst'],
    preferSpecs: [
      'immortal_sovereign',
      'genesis_omniprism', 'emperor_aurelia', 'primordial_eclipse', 'singularity_oblivion', 'ragnarok_monolith',
      'celestial_arbiter', 'sovereign_treasury', 'solar_amber_dynasty', 'lunar_eclipse_halo', 'valkyrie_carrier',
      'solar_cataclysm', 'permafrost_calamity', 'chrono_weaver', 'abyssal_judge', 'cataclysm_mirror',
      'harmonic_spire', 'midas_chalice', 'astral_prism', 'voltaic_core', 'molten_amber_vault', 'lunar_ricochet',
      'celestial_pearl_shrine', 'amber_guillotine', 'swarm_hive', 'aegis_bastion',
    ],
    preferBlessings: ['quarry', 'power', 'haste', 'hunter', 'harvest', 'reach'],
    preferPath: 'sun',
    targetRisk: 1,
    allowFuse: true,
    allowDirectForge: true,
    allowSpells: true,
    econAggression: 0.9,
    forgeAggression: 0.85,
    starAggression: 0.8,
  },
};

export interface WaveStat {
  wave: number;
  reached: number;
  cleared: number;
  leakedRuns: number;
  totalLeaks: number;
  avgGold: number;
  avgEarnedGold: number;
  avgDps: number;
  avgLives: number;
  avgSteps: number;
  avgMiners: number;
  avgEffLv: number;
  avgLeg: number;
  avgMyth: number;
  avgEternal: number;
}

export interface RunResult {
  seed: number;
  strategy: StrategyId;
  diff: number;
  clearedTarget: boolean;
  clearedCampaign: boolean;
  deathWave: number | null;
  finalWave: number;
  finalLives: number;
  earnedGold: number;
  totalDmg: number;
  maxSteps: number;
  legCount: number;
  mythCount: number;
  eternalCount: number;
  immortalCount: number;
  waveSnapshots: {
    wave: number;
    cleared: boolean;
    leaked: number;
    gold: number;
    earnedGold: number;
    dps: number;
    lives: number;
    steps: number;
    miners: number;
    effLv: number;
    leg: number;
    myth: number;
    eternal: number;
  }[];
  topTowers: { key: string; dmg: number }[];
}

export interface BatchSummary {
  strategy: StrategyId;
  label: string;
  diff: number;
  runs: number;
  maxWave: number;
  campaignClearRate: number;
  targetClearRate: number;
  avgDeathWave: number | null;
  medianFinalWave: number;
  minFinalWave: number;
  maxFinalWave: number;
  avgFinalLives: number;
  avgEarnedGold: number;
  avgTotalDmg: number;
  avgLeg: number;
  avgMyth: number;
  avgEternal: number;
  avgImmortal: number;
  deathWaveHistogram: Record<number, number>;
  waveStats: WaveStat[];
  topDamageShareByKey: { key: string; share: number }[];
}

/**
 * Temporarily binds Math.random to a deterministic PRNG so simulations are 100% repeatable
 * even if any subsystem calls Math.random() directly.
 */
function withDeterministicMathRandom<T>(seed: number, fn: () => T): T {
  const prev = Math.random;
  const rng = mulberry(seed ^ 0x9e3779b9);
  Math.random = rng;
  try {
    return fn();
  } finally {
    Math.random = prev;
  }
}

function scoreCandidate(S: GameState, g: GemCell, cfg: StrategyConfig): number {
  const st = gemStat(S, g);
  const cov = gemCoverage(S, g);
  const up = comboSteps(S, g);
  let score = st.dps * (0.45 + cov / 32) * (1 + up * 0.85);
  if (g.elem && cfg.preferElems.includes(g.elem)) {
    const rank = cfg.preferElems.indexOf(g.elem);
    score *= 1.32 - Math.min(0.25, rank * 0.04);
  }
  if (g.elem === 'opal') score += 95 * (g.q + 1);
  // Bonus for anti-air before air waves (W6, W12, W17, W22...)
  const nextWave = getWaveSpec(S.wave);
  if (nextWave.fly && (g.elem === 'emerald' || g.elem === 'pearl' || g.elem === 'diamond')) {
    score *= 1.45;
  }
  // Bonus for completing elemental bonds in aura_relic strategy
  if (cfg.id === 'aura_relic' && g.elem && !(S.field.counts[g.elem] || 0)) {
    score *= 1.45;
  }
  // Bonus if this candidate completes or advances a desired recipe
  if (cfg.allowFuse) {
    const pool = cfg.preferSpecs.length ? cfg.preferSpecs : LEGEND_IDS;
    for (const sid of pool) {
      const m = matchRecipe(S, sid, g);
      if (m && m.gems.some(x => x.id === g.id)) {
        score += 900;
        break;
      }
    }
  }
  return score;
}

function tryFusions(S: GameState, cfg: StrategyConfig): void {
  if (!cfg.allowFuse) return;
  let fusedAny = true;
  let guard = 0;
  while (fusedAny && guard < 12) {
    fusedAny = false;
    guard++;
    // Always prioritize higher tiers: immortal -> eternal -> mythic -> legendary
    const tierOrder = [
      ...ALL_SPEC_IDS.filter(id => SPECIALS[id].tier === 'immortal'),
      ...ETERNAL_IDS,
      ...MYTHIC_IDS,
      ...LEGEND_IDS,
    ];
    const ordered = cfg.preferSpecs.length
      ? [
          ...tierOrder.filter(id => cfg.preferSpecs.includes(id)),
          ...tierOrder.filter(id => !cfg.preferSpecs.includes(id)),
        ]
      : tierOrder;

    for (const sid of ordered) {
      // Casual novice skips advanced fusions before W6 unless lucky
      if (cfg.id === 'casual_novice' && S.wave < 6 && SPECIALS[sid].tier !== 'legendary') continue;
      // Don't consume base gems needed for 5-color/10-color bond if aura_relic wants to keep them early
      if (cfg.id === 'aura_relic' && !cfg.preferSpecs.includes(sid) && SPECIALS[sid].tier === 'legendary') continue;
      const m = matchRecipe(S, sid);
      if (m) {
        if (fuseSpecial(S, sid)) {
          fusedAny = true;
          break;
        }
      }
    }
  }
}

function pickBestPath(g: GemCell, cfg: StrategyConfig): Path {
  if (g.specId) {
    const sp = SPECIALS[g.specId];
    if (sp.drones || sp.bounces || sp.multi) return 'tide';
    if (sp.aura || sp.range < 5) return 'sky';
    return cfg.preferPath;
  }
  if (g.elem === 'sapphire' || g.elem === 'amethyst' || g.elem === 'onyx') return 'tide';
  if (g.elem === 'opal') return 'sky';
  return cfg.preferPath;
}

function spendBetweenWaves(S: GameState, cfg: StrategyConfig): void {
  // 1. Claim blessings if offered
  if (S.run.offers.length) {
    let pick = S.run.offers[0];
    for (const b of cfg.preferBlessings) {
      if (S.run.offers.includes(b)) {
        pick = b;
        break;
      }
    }
    chooseBlessing(S, pick);
  }

  // 2. Evolve kept towers (free!)
  if (cfg.id !== 'casual_novice' || S.wave >= 4) {
    for (const g of keptGems(S)) {
      if (!g.path && (g.specId || g.q >= 1 || S.wave >= 4)) {
        evolve(S, g, pickBestPath(g, cfg));
      }
    }
  }

  // 3. Heal if lives low
  if (S.lives <= 10 && S.gold >= ECO.healCost(S.tech.healBuys) && S.wave >= 8) {
    buyHealLives(S);
  }

  // 4. Risk selection
  if (cfg.targetRisk > 0) {
    const th = evaluateThreat(S);
    if (S.wave >= 2 && S.lives >= 16 && th.ratio >= 1.2) {
      S.risk = cfg.targetRisk;
    } else if (S.lives < 12 || th.ratio < 0.85) {
      S.risk = 0;
    }
  } else {
    S.risk = 0;
  }

  const threat = evaluateThreat(S);
  const emergency = threat.ratio < 0.9 || S.lives <= 10;

  // 5. Economy investment (miners + minerEff) when safe or early
  const econBudgetRatio = emergency ? 0.25 : cfg.econAggression;
  const maxEconSpend = S.gold * econBudgetRatio;
  let econSpent = 0;
  for (let iter = 0; iter < 12; iter++) {
    const hireCost = ECO.minerCost(S.miners);
    const effCost = ECO.minerEffCost(S.minerEffLv);
    const canHire = S.miners < ECO.minerMax && S.gold >= hireCost && econSpent + hireCost <= maxEconSpend;
    const canEff = S.minerEffLv < ECO.minerEffMax && S.gold >= effCost && econSpent + effCost <= maxEconSpend;
    if (!canHire && !canEff) break;
    const curY = ECO.minerYield(S.minerEffLv);
    const nextY = ECO.minerYield(S.minerEffLv + 1);
    const hireRoi = curY / hireCost;
    const effRoi = (S.miners * (nextY - curY)) / effCost;
    // Also stop investing in economy on the final 2 waves of a 20-wave target
    if (cfg.maxWave <= 20 && S.wave >= 18) break;
    if (canHire && (!canEff || hireRoi >= effRoi)) {
      if (buyMiner(S, 1)) econSpent += hireCost;
      else break;
    } else if (canEff) {
      if (buyMinerEff(S, 1)) econSpent += effCost;
      else break;
    } else break;
  }

  // 6. Upgrade Quality Forge
  if (S.qLv < ECO.qLevels.length && (cfg.maxWave > 20 || S.wave <= 17)) {
    const nextCost = ECO.qLevels[S.qLv].cost;
    const targetQLv = Math.min(9, Math.max(2, Math.floor(S.wave / 2.2) + (cfg.forgeAggression > 0.7 ? 2 : 1)));
    if (S.qLv < targetQLv && S.gold >= nextCost && (!emergency || S.qLv <= 3)) {
      upgradeQuality(S);
    }
  }

  // 7. Direct Forge missing piece for a 1-away preferred recipe (if allowed)
  const canForgeByGuardian =
    S.run.guardian !== 'alchemist' &&
    (S.run.guardian !== 'sovereign' || keptGems(S).length < SOVEREIGN_TOWER_CAP);
  if (cfg.allowDirectForge && cfg.allowFuse && canForgeByGuardian && S.wave >= 6) {
    const costQ2 = ECO.directForgeCost(2, S.directForgeBuys[2] || 0);
    const costQ3 = ECO.directForgeCost(3, S.directForgeBuys[3] || 0);
    const pool = cfg.preferSpecs.length ? cfg.preferSpecs : LEGEND_IDS;
    for (const sid of pool) {
      const sp = SPECIALS[sid];
      if (sp.tier !== 'legendary' && sp.tier !== 'mythic') continue;
      if (matchRecipe(S, sid)) continue;
      // Check if missing exactly one elem or anyFlawless requirement
      const owned = keptGems(S);
      const used = new Set<number>();
      let missingElem: { elem: ElementId; q: number } | null = null;
      let missingCount = 0;
      for (const req of sp.need) {
        const hit = owned.find(g => {
          if (used.has(g.id)) return false;
          if (req.kind === 'spec') return g.specId === req.specId;
          if (req.kind === 'anyFlawless') return !g.specId && g.q >= 3;
          if (req.kind === 'anyEternal') return !!g.specId && SPECIALS[g.specId].tier === 'eternal';
          return !g.specId && g.elem === req.elem && g.q >= req.minQ;
        });
        if (hit) {
          used.add(hit.id);
        } else {
          missingCount++;
          if (req.kind === 'elem' && req.minQ <= 3) {
            missingElem = { elem: req.elem, q: Math.max(2, req.minQ) };
          } else if (req.kind === 'anyFlawless') {
            missingElem = { elem: cfg.preferElems[0] || 'diamond', q: 3 };
          } else {
            missingCount = 99;
          }
        }
      }
      if (missingCount === 1 && missingElem) {
        const cost = missingElem.q === 3 ? costQ3 : costQ2;
        if (S.gold >= cost * 1.1) {
          const bp = S.activeBpId ? BLUEPRINTS[S.activeBpId] : null;
          let spot = -1;
          if (bp) {
            spot = bp.towerOrder.find(c => S.cells[c]?.type === 'WALL' && previewCell(S, c, true)?.ok) ?? -1;
            if (spot < 0) spot = bp.order.find(c => S.cells[c]?.type === 'WALL' && previewCell(S, c, true)?.ok) ?? -1;
          }
          if (spot < 0) {
            for (let c = 0; c < CELLS; c++) {
              if (S.cells[c]?.type === 'WALL' && previewCell(S, c, true)?.ok) {
                spot = c;
                break;
              }
            }
          }
          if (spot >= 0 && armDirectForge(S, missingElem.elem, missingElem.q)) {
            if (!placeAt(S, spot, true)) S.forgeMode = null;
            else tryFusions(S, cfg);
            break;
          }
        }
      }
    }
  }

  // 8. Ascend key base gems or Star Infuse carry towers + Tech upgrades
  const kept = keptGems(S);
  if (kept.length > 0) {
    // Ascend Q0/Q1/Q2 high-coverage gems when no_fuse_base or early emergency
    if (!cfg.allowFuse || emergency) {
      const ascendCands = kept
        .filter(g => !g.specId && g.q < 3 && gemCoverage(S, g) >= 12)
        .sort((a, b) => gemStat(S, b).dps - gemStat(S, a).dps);
      for (const g of ascendCands.slice(0, 2)) {
        if (S.gold >= QUAL[g.q].ascendCost * (emergency ? 1.0 : 1.5)) {
          ascendBaseGem(S, g);
        }
      }
    }

    // Star infuse strongest carry tower
    const carries = [...kept].sort((a, b) => {
      const ta = a.specId ? (SPECIALS[a.specId].tier === 'immortal' ? 5 : SPECIALS[a.specId].tier === 'eternal' ? 4 : SPECIALS[a.specId].tier === 'mythic' ? 3 : 2) : 1;
      const tb = b.specId ? (SPECIALS[b.specId].tier === 'immortal' ? 5 : SPECIALS[b.specId].tier === 'eternal' ? 4 : SPECIALS[b.specId].tier === 'mythic' ? 3 : 2) : 1;
      if (tb !== ta) return tb - ta;
      return gemStat(S, b).dps * (0.4 + gemCoverage(S, b) / 30) - gemStat(S, a).dps * (0.4 + gemCoverage(S, a) / 30);
    });
    const carry = carries[0];
    if (carry) {
      for (let k = 0; k < 4; k++) {
        const st = gemStat(S, carry);
        const sc = ECO.starCost(st.tier, carry.star || 0);
        const reserve = emergency ? 0 : Math.round(ECO.minerCost(S.miners) * (1 - cfg.starAggression));
        if (S.gold - reserve >= sc && (carry.specId || !cfg.allowFuse || emergency || S.wave >= 8)) {
          starInfuseGem(S, carry);
        } else break;
      }
    }

    // Buy global tech when gold permits and we have >= 4 towers
    if (kept.length >= 4 && S.wave >= 7) {
      const keys: ('dmg' | 'spd' | 'crit')[] = ['dmg', 'spd', 'crit'];
      keys.sort((a, b) => ECO.techCost(TECH_BASES[a], S.tech[a]) - ECO.techCost(TECH_BASES[b], S.tech[b]));
      const bestK = keys[0];
      const tc = ECO.techCost(TECH_BASES[bestK], S.tech[bestK]);
      if (S.gold >= tc * (emergency ? 1.0 : 1.4)) {
        buyTech(S, bestK);
      }
    }
  }
}

export function simulateRun(
  strategyId: StrategyId,
  seed: number,
  override?: Partial<StrategyConfig>,
  simDt = 1 / 30,
): RunResult {
  const cfg: StrategyConfig = { ...STRATEGIES[strategyId], ...override };

  return withDeterministicMathRandom(seed, () => {
    const S = createInitialState(seed);
    S.effects = 0; // Disable cosmetic VFX allocations during headless benchmark
    S.activeBpId = cfg.bpId;
    initGame(S, cfg.diff, cfg.guardian ?? 'none', cfg.mapChoice ?? 'citadel');
    S.activeBpId = cfg.bpId;
    const waySet = stateWaySet(S);

    const waveSnapshots: RunResult['waveSnapshots'] = [];
    let deathWave: number | null = null;
    let clearedCampaign = false;
    let loopGuard = 0;

    while (S.wave <= cfg.maxWave && S.phase !== 'DEFEAT' && loopGuard < cfg.maxWave + 5) {
      loopGuard++;
      const curWave = S.wave;
      S.forgeMode = null;

      // Spend before placing if any pending blessings/gold
      if (S.run.offers.length) {
        spendBetweenWaves(S, cfg);
      }

      // 1. PLACE phase
      if (S.phase === 'PLACE') {
        if (cfg.noMaze) {
          // Place around middle rows without intentionally extending maze length
          while (S.phase === 'PLACE') {
            let spot = -1;
            for (let y = 5; y <= 17 && spot < 0; y += 2) {
              for (let x = 5; x <= 17 && spot < 0; x += 2) {
                const c = y * 23 + x;
                if (S.cells[c] === null && !waySet.has(c) && previewCell(S, c)?.ok) {
                  spot = c;
                }
              }
            }
            if (spot < 0) {
              for (let c = 0; c < CELLS && spot < 0; c++) {
                if (!waySet.has(c) && S.cells[c]?.type !== 'GEM' && previewCell(S, c)?.ok) spot = c;
              }
            }
            if (spot < 0 || !placeAt(S, spot, true)) break;
          }
        } else {
          autoPlaceBlueprint(S);
          // Fallback: if any unplaced slots remain (tight board), place on any valid cell
          if (S.phase === 'PLACE') {
            for (let c = 0; c < CELLS && S.phase === 'PLACE'; c++) {
              if (!waySet.has(c) && S.cells[c]?.type !== 'GEM' && previewCell(S, c)?.ok) {
                placeAt(S, c, true);
              }
            }
          }
        }
      }

      // 2. PICK phase
      if (S.phase === 'PICK') {
        tryFusions(S, cfg);
        if (S.phase === 'PICK') {
          const cands = candGems(S);
          if (cands.length) {
            cands.sort((a, b) => scoreCandidate(S, b, cfg) - scoreCandidate(S, a, cfg));
            const best = cands[0];
            if (!pickCandidate(S, best, comboSteps(S, best) > 0)) {
              discardAllCandidates(S);
            }
          }
        }
      }

      // 3. READY phase: fuse, evolve, invest, upgrade
      tryFusions(S, cfg);
      spendBetweenWaves(S, cfg);
      tryFusions(S, cfg);

      const waveStartDps = keptGems(S).reduce((acc, g) => acc + gemStat(S, g).dps, 0);

      // 4. COMBAT phase
      if (S.phase === 'READY') {
        if (!startWave(S)) {
          deathWave = curWave;
          break;
        }
      } else {
        deathWave = curWave;
        break;
      }

      const wSpec = getWaveSpec(curWave);
      let ticks = 0;
      const maxTicks = Math.ceil(360 / simDt); // 6 min safety cap per wave
      while ((S.phase as string) === 'COMBAT' && ticks < maxTicks) {
        stepSim(S, simDt);
        ticks++;

        // Active spell usage on boss/tough waves
        if (cfg.allowSpells && ticks % 30 === 0) {
          if ((S.field.lord?.level || 0) >= 41 && S.decreeCd <= 0 && S.enemies.length > 0) {
            castDecree(S);
          }
          const danger = S.enemies.some(e => !e.dead && (e.isBoss || e.left < 18));
          if (danger && S.spellCd.overdrive <= 0 && S.gold >= ECO.spells.overdrive.cost * 1.4 && (wSpec.boss || S.lives <= 12)) {
            castOverdrive(S);
          }
          if (danger && S.spellCd.orbital <= 0 && S.gold >= ECO.spells.orbital.cost * 1.5 && (wSpec.boss || S.lives <= 8)) {
            castOrbitalStrike(S);
          }
        }
      }

      const cleared = (S.phase as string) !== 'DEFEAT' && ticks < maxTicks;
      waveSnapshots.push({
        wave: curWave,
        cleared,
        leaked: S.report.leaked,
        gold: S.gold,
        earnedGold: S.earnedGold,
        dps: Math.round(waveStartDps),
        lives: S.lives,
        steps: S.route ? S.route.steps : 74,
        miners: S.miners,
        effLv: S.minerEffLv,
        leg: S.legCount,
        myth: S.mythCount,
        eternal: S.eternalCount,
      });

      if (!cleared) {
        deathWave = curWave;
        break;
      }

      if (curWave === 20) {
        clearedCampaign = true;
        if (S.run.offers.length) spendBetweenWaves(S, cfg);
        if (cfg.maxWave > 20 && (S.phase as string) === 'VICTORY') {
          enterEndless(S);
        } else {
          break;
        }
      }
    }

    const towerTotals = new Map<string, number>();
    for (const g of keptGems(S)) {
      const key = g.specId || g.elem || 'unknown';
      towerTotals.set(key, (towerTotals.get(key) || 0) + g.dmg);
    }
    const topTowers = [...towerTotals.entries()]
      .map(([key, dmg]) => ({ key, dmg }))
      .sort((a, b) => b.dmg - a.dmg);

    return {
      seed,
      strategy: strategyId,
      diff: cfg.diff,
      clearedTarget: deathWave === null && (cfg.maxWave <= 20 ? clearedCampaign : S.wave > cfg.maxWave),
      clearedCampaign,
      deathWave,
      finalWave: deathWave ?? Math.min(cfg.maxWave, S.wave),
      finalLives: S.lives,
      earnedGold: S.earnedGold,
      totalDmg: S.totalDmg,
      maxSteps: S.maxSteps,
      legCount: S.legCount,
      mythCount: S.mythCount,
      eternalCount: S.eternalCount,
      immortalCount: S.immortalCount,
      waveSnapshots,
      topTowers,
    };
  });
}

export function simulateBatch(
  strategyId: StrategyId,
  runs: number,
  baseSeed: number,
  override?: Partial<StrategyConfig>,
): BatchSummary {
  const cfg: StrategyConfig = { ...STRATEGIES[strategyId], ...override };
  const results: RunResult[] = [];
  for (let i = 0; i < runs; i++) {
    results.push(simulateRun(strategyId, baseSeed + i * 7919, override));
  }

  const waveBuckets = new Map<
    number,
    {
      reached: number;
      cleared: number;
      leakedRuns: number;
      totalLeaks: number;
      gold: number;
      earnedGold: number;
      dps: number;
      lives: number;
      steps: number;
      miners: number;
      effLv: number;
      leg: number;
      myth: number;
      eternal: number;
    }
  >();

  const deathHist: Record<number, number> = {};
  const keyDmg = new Map<string, number>();
  let totalAllDmg = 0;

  let campaignClears = 0;
  let targetClears = 0;
  let deathWaveSum = 0;
  let deathCount = 0;
  const finalWaves: number[] = [];

  for (const r of results) {
    if (r.clearedCampaign) campaignClears++;
    if (r.clearedTarget) targetClears++;
    if (r.deathWave !== null) {
      deathWaveSum += r.deathWave;
      deathCount++;
      deathHist[r.deathWave] = (deathHist[r.deathWave] || 0) + 1;
    }
    finalWaves.push(r.finalWave);
    for (const t of r.topTowers) {
      keyDmg.set(t.key, (keyDmg.get(t.key) || 0) + t.dmg);
      totalAllDmg += t.dmg;
    }
    for (const ws of r.waveSnapshots) {
      let b = waveBuckets.get(ws.wave);
      if (!b) {
        b = {
          reached: 0,
          cleared: 0,
          leakedRuns: 0,
          totalLeaks: 0,
          gold: 0,
          earnedGold: 0,
          dps: 0,
          lives: 0,
          steps: 0,
          miners: 0,
          effLv: 0,
          leg: 0,
          myth: 0,
          eternal: 0,
        };
        waveBuckets.set(ws.wave, b);
      }
      b.reached++;
      if (ws.cleared) b.cleared++;
      if (ws.leaked > 0) b.leakedRuns++;
      b.totalLeaks += ws.leaked;
      b.gold += ws.gold;
      b.earnedGold += ws.earnedGold;
      b.dps += ws.dps;
      b.lives += ws.lives;
      b.steps += ws.steps;
      b.miners += ws.miners;
      b.effLv += ws.effLv;
      b.leg += ws.leg;
      b.myth += ws.myth;
      b.eternal += ws.eternal;
    }
  }

  finalWaves.sort((a, b) => a - b);
  const waveStats: WaveStat[] = [...waveBuckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([wave, b]) => ({
      wave,
      reached: b.reached,
      cleared: b.cleared,
      leakedRuns: b.leakedRuns,
      totalLeaks: b.totalLeaks,
      avgGold: Math.round(b.gold / b.reached),
      avgEarnedGold: Math.round(b.earnedGold / b.reached),
      avgDps: Math.round(b.dps / b.reached),
      avgLives: +(b.lives / b.reached).toFixed(1),
      avgSteps: Math.round(b.steps / b.reached),
      avgMiners: +(b.miners / b.reached).toFixed(1),
      avgEffLv: +(b.effLv / b.reached).toFixed(1),
      avgLeg: +(b.leg / b.reached).toFixed(2),
      avgMyth: +(b.myth / b.reached).toFixed(2),
      avgEternal: +(b.eternal / b.reached).toFixed(2),
    }));

  const topDamageShareByKey = [...keyDmg.entries()]
    .map(([key, dmg]) => ({ key, share: +((dmg / Math.max(1, totalAllDmg)) * 100).toFixed(2) }))
    .sort((a, b) => b.share - a.share)
    .slice(0, 12);

  return {
    strategy: strategyId,
    label: cfg.label,
    diff: cfg.diff,
    runs,
    maxWave: cfg.maxWave,
    campaignClearRate: +(campaignClears / runs).toFixed(4),
    targetClearRate: +(targetClears / runs).toFixed(4),
    avgDeathWave: deathCount > 0 ? +(deathWaveSum / deathCount).toFixed(2) : null,
    medianFinalWave: finalWaves[Math.floor(finalWaves.length / 2)],
    minFinalWave: finalWaves[0],
    maxFinalWave: finalWaves[finalWaves.length - 1],
    avgFinalLives: +(results.reduce((s, r) => s + r.finalLives, 0) / runs).toFixed(1),
    avgEarnedGold: Math.round(results.reduce((s, r) => s + r.earnedGold, 0) / runs),
    avgTotalDmg: Math.round(results.reduce((s, r) => s + r.totalDmg, 0) / runs),
    avgLeg: +(results.reduce((s, r) => s + r.legCount, 0) / runs).toFixed(2),
    avgMyth: +(results.reduce((s, r) => s + r.mythCount, 0) / runs).toFixed(2),
    avgEternal: +(results.reduce((s, r) => s + r.eternalCount, 0) / runs).toFixed(2),
    avgImmortal: +(results.reduce((s, r) => s + r.immortalCount, 0) / runs).toFixed(2),
    deathWaveHistogram: deathHist,
    waveStats,
    topDamageShareByKey,
  };
}

export interface TowerBenchRow {
  id: string;
  name: string;
  tier: string;
  sheetDps: number;
  swarmDmg: number;
  bossDmg: number;
  flyDmg: number;
  armorDmg: number;
  regenDmg: number;
  goldEarned: number;
  kills: number;
  leaks: number;
}

/**
 * Benchmarks a single tower (base gem at quality q, or any special tower) on a clean
 * standardized arena against 5 wave archetypes (Swarm, Armor, Fly, Regen, Boss).
 */
export function benchmarkTower(
  id: string,
  q = 2,
  seed = 1001,
): TowerBenchRow {
  const isSpec = !!SPECIALS[id];
  const tier = isSpec ? SPECIALS[id].tier : `Q${q}`;
  const waveMap: Record<string, { swarm: number; armor: number; fly: number; regen: number; boss: number }> = {
    Q0: { swarm: 2, armor: 4, fly: 6, regen: 7, boss: 5 },
    Q1: { swarm: 2, armor: 4, fly: 6, regen: 7, boss: 5 },
    Q2: { swarm: 11, armor: 8, fly: 6, regen: 7, boss: 5 },
    Q3: { swarm: 11, armor: 8, fly: 12, regen: 13, boss: 10 },
    legendary: { swarm: 11, armor: 14, fly: 12, regen: 13, boss: 10 },
    mythic: { swarm: 16, armor: 19, fly: 17, regen: 18, boss: 15 },
    eternal: { swarm: 26, armor: 24, fly: 22, regen: 23, boss: 25 },
    immortal: { swarm: 31, armor: 34, fly: 32, regen: 33, boss: 35 },
  };
  const waves = waveMap[tier];

  const runSingleWave = (waveNum: number) =>
    withDeterministicMathRandom(seed + waveNum * 37, () => {
      const S = createInitialState(seed + waveNum * 37);
      S.effects = 0;
      initGame(S, 1);
      // Build easy_snake walls so ground path is standardized (236 steps) and center tower covers heavily
      const bp = BLUEPRINTS.easy_snake;
      for (const c of bp.order) {
        S.cells[c] = { type: 'WALL', c };
      }
      const centerC = bp.towerOrder[0]; // (11,11)
      const g = createGemObj(S, centerC, isSpec ? null : (id as ElementId), isSpec ? 3 : q, {
        specId: isSpec ? id : null,
        cand: false,
      });
      S.cells[centerC] = g;
      S.phase = 'READY';
      S.wave = waveNum;
      S.endless = waveNum > 20;
      S.lives = 9999;
      S.gold = 0;
      refreshAuras(S);
      syncCombatDrones(S);
      // Re-compute route
      S.route = bp.finalRoute;
      const sheetDps = gemStat(S, g).dps;
      const name = gemStat(S, g).name;
      startWave(S);
      for (let t = 0; t < 4500 && (S.phase as string) === 'COMBAT'; t++) {
        stepSim(S, 1 / 30);
      }
      return {
        name,
        sheetDps,
        dmg: Math.round(g.dmg),
        kills: g.kills,
        leaks: S.report.leaked,
        goldEarned: S.earnedGold,
      };
    });

  const sw = runSingleWave(waves.swarm);
  const ar = runSingleWave(waves.armor);
  const fl = runSingleWave(waves.fly);
  const rg = runSingleWave(waves.regen);
  const bs = runSingleWave(waves.boss);

  return {
    id,
    name: sw.name,
    tier,
    sheetDps: sw.sheetDps,
    swarmDmg: sw.dmg,
    armorDmg: ar.dmg,
    flyDmg: fl.dmg,
    regenDmg: rg.dmg,
    bossDmg: bs.dmg,
    goldEarned: sw.goldEarned + ar.goldEarned + fl.goldEarned + rg.goldEarned + bs.goldEarned,
    kills: sw.kills + ar.kills + fl.kills + rg.kills + bs.kills,
    leaks: sw.leaks + ar.leaks + fl.leaks + rg.leaks + bs.leaks,
  };
}

export interface RecipeAuditReport {
  exactDuplicates: [string, string][];
  sameElementSetOverlaps: [string, string][];
  elementDemandInLegendaries: Record<ElementId, number>;
  elementHighQDemand: Record<ElementId, number>;
}

export function auditRecipes(): RecipeAuditReport {
  const exactDuplicates: [string, string][] = [];
  const sameElementSetOverlaps: [string, string][] = [];
  const demand = Object.fromEntries(ELEM_KEYS.map(e => [e, 0])) as Record<ElementId, number>;
  const highQ = Object.fromEntries(ELEM_KEYS.map(e => [e, 0])) as Record<ElementId, number>;

  const sigExact = (sp: SpecialDef) =>
    sp.need
      .map(r => (r.kind === 'elem' ? `e:${r.elem}:${r.minQ}` : r.kind === 'spec' ? `s:${r.specId}` : r.kind))
      .sort()
      .join('|');
  const sigElems = (sp: SpecialDef) =>
    sp.need
      .map(r => (r.kind === 'elem' ? `e:${r.elem}` : r.kind === 'spec' ? `s:${r.specId}` : r.kind))
      .sort()
      .join('|');

  const ids = ALL_SPEC_IDS;
  for (let i = 0; i < ids.length; i++) {
    const a = SPECIALS[ids[i]];
    if (a.tier === 'legendary') {
      for (const r of a.need) {
        if (r.kind === 'elem') {
          demand[r.elem]++;
          if (r.minQ >= 2) highQ[r.elem]++;
        }
      }
    }
    for (let j = i + 1; j < ids.length; j++) {
      const b = SPECIALS[ids[j]];
      if (sigExact(a) === sigExact(b)) {
        exactDuplicates.push([a.id, b.id]);
      } else if (sigElems(a) === sigElems(b)) {
        sameElementSetOverlaps.push([a.id, b.id]);
      }
    }
  }

  return {
    exactDuplicates,
    sameElementSetOverlaps,
    elementDemandInLegendaries: demand,
    elementHighQDemand: highQ,
  };
}
