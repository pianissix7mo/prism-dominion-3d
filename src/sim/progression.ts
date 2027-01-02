import { ECO } from '../data/constants';
import {
  PICKABLE_CONTRACT_IDS,
  freshContractCds,
  isContractId,
  type ContractId,
} from './contracts';
import { isGuardianId, type GuardianId } from './guardians';
import type { GameState, GemCell } from './state';

export const blessings = {
  power: ['烈日', '全塔伤害 ×1.12'],
  haste: ['疾风', '全塔攻速 +8%'],
  reach: ['远星', '全塔射程 +0.2 格'],
  quarry: ['金脉', '每波矿金 +15%'],
  hunter: ['猎王', '对首领伤害 +25%'],
  harvest: ['丰收', '击杀赏金 +15%'],
  // Rule-bending Relics (法则圣物)
  ascetic: ['散财棱镜', '存款 <200g 时全塔暴击率 +25%、暴伤 +65%'],
  labyrinth: ['曲径通幽', '迷宫超 100 步每 50 步增伤 +10%（上限+80%）；凿墙 +15g'],
  elem_wall: ['废石点睛', '废石转为元素晶壁，贴壁敌军受灼烧/减速/破甲/毒蚀'],
  catalyst: ['反应过载', '四大元素反应伤害 +55%，触发冷却 −20%'],
  salvage: ['借壳转生', '融合或拆除塔积攒英魂，每 10 英魂全塔增伤 +3%'],
  prism_echo: ['棱镜回响', '暴击或元素反应有 20%（每层+12%）立即缩减 35% 攻击冷却'],
} as const;
export type Blessing = keyof typeof blessings;
export const blessingIds = Object.keys(blessings) as Blessing[];
export const relicBlessingIds: Blessing[] = [
  'ascetic',
  'labyrinth',
  'elem_wall',
  'catalyst',
  'salvage',
  'prism_echo',
];
export const classicBlessingIds: Blessing[] = [
  'power',
  'haste',
  'reach',
  'quarry',
  'hunter',
  'harvest',
];
export function isRelicBlessing(id: Blessing): boolean {
  return relicBlessingIds.includes(id);
}

export const paths = {
  sun: ['烈焰·聚光', '伤+35% · 连击同目标每层+8%(最高+80%)', '#ffb783'],
  tide: ['潮汐·散射', '速+28% · 每3击折射55%副棱光打击邻敌', '#78e6ff'],
  sky: ['星轨·共振', '程+1.2 · 每4击脉冲减周围友塔20%冷却并延减益', '#d2acff'],
} as const;
export type Path = keyof typeof paths;
export const pathIds = Object.keys(paths) as Path[];

export function haste(S: GameState, g: GemCell) {
  return (1 + S.run.ranks.haste * 0.08) * (g.path === 'tide' ? 1.28 : 1);
}

// At most one volley per simulation tick. Convert only the new speed bonus
// beyond that limit to hit strength, keeping legacy high-speed builds intact.
export function overflow(baseRate: number, bonus: number) {
  return Math.max(1, (baseRate * bonus) / Math.max(60, baseRate));
}

export function freshRun() {
  return {
    ranks: {
      power: 0,
      haste: 0,
      reach: 0,
      quarry: 0,
      hunter: 0,
      harvest: 0,
      ascetic: 0,
      labyrinth: 0,
      elem_wall: 0,
      catalyst: 0,
      salvage: 0,
      prism_echo: 0,
    },
    offers: [] as Blessing[],
    seed: 0,
    auto: false,
    reserve: 100,
    lastBuy: '',
    guardian: 'none' as GuardianId,
    salvageSouls: 0,
    contract: 'none' as ContractId,
    contractCds: freshContractCds(),
    contractWins: 0,
    contractDmgBonus: 0,
  };
}
export type Run = ReturnType<typeof freshRun>;

export function readRun(saved?: Run): Run {
  const run = freshRun();
  if (!saved) return run;
  run.seed = saved.seed >>> 0;
  run.auto = saved.auto === true;
  if (Number.isSafeInteger(saved.reserve) && saved.reserve >= 0) run.reserve = saved.reserve;
  if (isGuardianId(saved.guardian)) run.guardian = saved.guardian;
  if (typeof saved.salvageSouls === 'number' && Number.isFinite(saved.salvageSouls) && saved.salvageSouls >= 0) {
    run.salvageSouls = Math.floor(saved.salvageSouls);
  }
  if (isContractId(saved.contract)) run.contract = saved.contract;
  for (const cid of PICKABLE_CONTRACT_IDS) {
    const cd = saved.contractCds?.[cid];
    if (Number.isSafeInteger(cd) && cd >= 0) run.contractCds[cid] = cd;
  }
  if (Number.isSafeInteger(saved.contractWins) && saved.contractWins >= 0) {
    run.contractWins = saved.contractWins;
  }
  if (Number.isSafeInteger(saved.contractDmgBonus) && saved.contractDmgBonus >= 0) {
    run.contractDmgBonus = saved.contractDmgBonus;
  }
  for (const id of blessingIds) {
    const n = saved.ranks?.[id];
    if (Number.isSafeInteger(n) && n >= 0) run.ranks[id] = n;
  }
  if (Array.isArray(saved.offers) && new Set(saved.offers).size === 3 &&
      saved.offers.length === 3 && saved.offers.every(id => blessingIds.includes(id))) {
    run.offers = [...saved.offers];
  }
  return run;
}

export function offerBlessings(S: GameState) {
  // Guarantee at least 1 rule-bending relic in every 3-choice draft for meaningful build diversity
  const relicPool = [...relicBlessingIds];
  const guaranteedRelic = relicPool.splice(Math.floor(S.rnd() * relicPool.length), 1)[0];
  const restPool = blessingIds.filter(id => id !== guaranteedRelic);
  const picks: Blessing[] = [guaranteedRelic];
  for (let i = 0; i < 2; i++) {
    picks.push(restPool.splice(Math.floor(S.rnd() * restPool.length), 1)[0]);
  }
  // Shuffle display order deterministically
  for (let i = picks.length - 1; i > 0; i--) {
    const j = Math.floor(S.rnd() * (i + 1));
    [picks[i], picks[j]] = [picks[j], picks[i]];
  }
  S.run.offers = picks;
}

export function chooseBlessing(S: GameState, id: Blessing) {
  if (!S.run.offers.includes(id)) return false;
  S.run.ranks[id]++;
  S.run.offers = [];
  S.boardVersion++;
  return true;
}

export function evolve(S: GameState, g: GemCell, path: Path) {
  if (S.cells[g.c] !== g || g.cand || g.path || !pathIds.includes(path) ||
      !['PLACE', 'READY', 'PICK'].includes(S.phase) || S.run.offers.length) return false;
  g.path = path;
  S.boardVersion++;
  return true;
}

// Buy the greatest additional ore yield per gold, repricing after each purchase.
// No loops depend on the size of the bank, only on the two upgrade caps.
export function invest(S: GameState) {
  const run = S.run;
  run.lastBuy = '';
  if (!run.auto) return false;
  const miners = S.miners, level = S.minerEffLv;
  while (true) {
    const budget = S.gold - run.reserve;
    const hire = ECO.minerCost(S.miners), upgrade = ECO.minerEffCost(S.minerEffLv);
    const canHire = S.miners < ECO.minerMax && hire <= budget;
    const canUpgrade = S.minerEffLv < ECO.minerEffMax && upgrade <= budget;
    if (!canHire && !canUpgrade) break;
    const yieldNow = ECO.minerYield(S.minerEffLv);
    const gain = S.miners * (ECO.minerYield(S.minerEffLv + 1) - yieldNow);
    if (canHire && (!canUpgrade || yieldNow / hire >= gain / upgrade)) {
      S.gold -= hire;
      S.miners++;
    } else {
      S.gold -= upgrade;
      S.minerEffLv++;
    }
  }
  if (miners === S.miners && level === S.minerEffLv) return false;
  run.lastBuy = '矿工 +' + (S.miners - miners) + ' · 矿效 +' + (S.minerEffLv - level);
  S.boardVersion++;
  return true;
}

const rules = [
  { name: '疾行', detail: '敌军移速 +15% · 击杀赏金 +20%', speed: 1.15, gold: 1.2, armor: 0, range: 0 },
  { name: '铁壁', detail: '敌军护甲 +5 · 全塔射程 +0.6 格', speed: 1, gold: 1, armor: 5, range: 0.6 },
  { name: '长夜', detail: '全塔射程 −0.35 格 · 敌军移速 −12%', speed: 0.88, gold: 1, armor: 0, range: -0.35 },
];
const normal = { name: '常规', detail: '第 25 波开启轮换', speed: 1, gold: 1, armor: 0, range: 0 };
export function ruleFor(S: GameState) {
  return S.endless && S.wave >= 25 ? rules[(Math.floor(S.wave / 25) - 1) % rules.length] : normal;
}

export function bossSkill(wave: number) {
  return Math.floor(wave / 5) % 2 ? '召唤' : '分裂';
}

export type ReactionKind = 'shatter' | 'conduct' | 'pierce' | 'collapse';

// Short rolling samples keyed by tower ID retain contributions from fused or sold towers.
export function freshReport() {
  return {
    wave: 0,
    total: 0,
    leaked: 0,
    lost: 0,
    blocked: 0,
    extraGold: 0,
    healed: 0,
    assists: 0,
    reactions: 0,
    reactionDmg: 0,
    reactionCounts: { shatter: 0, conduct: 0, pierce: 0, collapse: 0 },
    support: new Map<number, number>(),
    rows: new Map<
      number,
      {
        tower: GemCell;
        damage: number;
        hits: Float64Array;
        bucket: number;
      }
    >(),
  };
}
export type Report = ReturnType<typeof freshReport>;
export function recordDamage(S: GameState, g: GemCell, amount: number) {
  let row = S.report.rows.get(g.id);
  const now = Math.floor(S.combatTime * 10);
  if (!row) {
    row = { tower: g, damage: 0, hits: new Float64Array(30), bucket: now };
    S.report.rows.set(g.id, row);
  }
  if (now - row.bucket >= 30) row.hits.fill(0);
  else for (let i = row.bucket + 1; i <= now; i++) row.hits[i % 30] = 0;
  row.bucket = now;
  row.hits[now % 30] += amount;
  row.damage += amount;
  S.report.total += amount;
}
export function damageRows(S: GameState) {
  const now = Math.floor(S.combatTime * 10);
  const rows = [...S.report.rows.values()].map(row => {
    let recent = 0;
    for (let i = row.bucket; i >= Math.max(0, now - 29); i--) recent += row.hits[i % 30];
    return {
      g: row.tower,
      damage: row.damage,
      share: (row.damage / Math.max(1, S.report.total)) * 100,
      dps: recent / Math.max(0.1, Math.min(3, S.combatTime)),
    };
  });
  if (S.report.wave) {
    for (const g of S.cells) {
      if (g?.type === 'GEM' && !g.cand && !S.report.rows.has(g.id)) {
        rows.push({ g, damage: 0, share: 0, dps: 0 });
      }
    }
  }
  return rows.sort((a, b) => b.damage - a.damage);
}
