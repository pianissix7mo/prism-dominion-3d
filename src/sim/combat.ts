import { lifeCap } from './formation';
import { bossSignatureForWave } from './bossSkills';
import { CONTRACTS, PICKABLE_CONTRACT_IDS } from './contracts';
import { GUARDIANS } from './guardians';
import { concealed, controlled, fractionRate, warded } from './invasion';
import { bossSkill, haste, overflow, invest, offerBlessings, recordDamage, type ReactionKind } from './progression';
import { LEYLINE_GOLD_MULT, TERRAIN_DEFS, isNearLeyline, triggerTerrainSurge } from './terrain';
import { CELLS, ECO, N, at, coordLabel, fmtNum, gxOf, gyOf } from '../data/constants';
import { ELEMENTS } from '../data/elements';
import { SPECIALS } from '../data/specials';
import { Sound } from '../audio/sound';
import {
  addDecal,
  gemStat,
  keptGems,
  keptGemsFast,
  newRoundSlots,
  pushToast,
  refreshAuras,
  spawnBeam,
  spawnPillar,
  spawnRing,
  spawnRune,
  spawnShards,
  stateAirSeg,
  stateWaypoints,
  syncCombatDrones,
  syncQuarryDrones,
  totalWaveClearIncome,
  type EnemyUnit,
  type GameState,
  type GemCell,
  type PlagueMark,
  type ProjectileVfx,
  type SpawnSpec,
} from './state';
import { computeCoachAdvice } from './coach';

const NATIVE_MATH_RANDOM = Math.random;
function combatRnd(S: GameState): number {
  return Math.random === NATIVE_MATH_RANDOM ? S.rnd() : Math.random();
}

// Reusable 23x23 spatial bucket index for fast O(local) targeting & AoE queries in 100-wave endless
const enemyGrid: EnemyUnit[][] = Array.from({ length: CELLS }, () => []);
const touchedBuckets: number[] = [];
let gridBuiltForTick = false;

function rebuildEnemyGrid(enemies: EnemyUnit[]): void {
  for (let i = 0; i < touchedBuckets.length; i++) {
    enemyGrid[touchedBuckets[i]].length = 0;
  }
  touchedBuckets.length = 0;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (e.dead) continue;
    const gx = Math.max(0, Math.min(N - 1, e.x | 0));
    const gy = Math.max(0, Math.min(N - 1, e.y | 0));
    const idx = gy * N + gx;
    const bucket = enemyGrid[idx];
    if (bucket.length === 0) touchedBuckets.push(idx);
    bucket.push(e);
  }
  gridBuiltForTick = true;
}

function forEachEnemyInRadius(
  S: GameState,
  cx: number,
  cy: number,
  radius: number,
  fn: (e: EnemyUnit, distSq: number) => void,
): void {
  const r2 = radius * radius;
  if (!gridBuiltForTick || S.enemies.length <= 18) {
    for (let i = 0; i < S.enemies.length; i++) {
      const e = S.enemies[i];
      if (e.dead) continue;
      const dx = e.x - cx;
      const dy = e.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 <= r2) fn(e, d2);
    }
    return;
  }
  const minX = Math.max(0, Math.floor(cx - radius));
  const maxX = Math.min(N - 1, Math.floor(cx + radius));
  const minY = Math.max(0, Math.floor(cy - radius));
  const maxY = Math.min(N - 1, Math.floor(cy + radius));
  for (let gy = minY; gy <= maxY; gy++) {
    const row = gy * N;
    for (let gx = minX; gx <= maxX; gx++) {
      const bucket = enemyGrid[row + gx];
      for (let k = 0; k < bucket.length; k++) {
        const e = bucket[k];
        if (e.dead) continue;
        const dx = e.x - cx;
        const dy = e.y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 <= r2) fn(e, d2);
      }
    }
  }
}

function findNearestUnvisited(
  S: GameState,
  cx: number,
  cy: number,
  maxRadius: number,
  visited: Set<number>,
): EnemyUnit | null {
  let best: EnemyUnit | null = null;
  let bestSq = maxRadius * maxRadius;
  forEachEnemyInRadius(S, cx, cy, maxRadius, (e, d2) => {
    if (!visited.has(e.id) && d2 < bestSq) {
      bestSq = d2;
      best = e;
    }
  });
  return best;
}

export function armorFactor(a: number): number {
  return a >= 0 ? 20 / (20 + a) : Math.min(2.0, 1 - a * 0.03);
}

export function execMult(e: EnemyUnit, scale: number): number {
  return scale ? 1 + scale * Math.max(0, 1 - e.hp / e.maxHp) : 1;
}

export function spawnEnemy(S: GameState, spec: SpawnSpec): void {
  const way = stateWaypoints(S);
  const air = stateAirSeg(S);
  S.enemies.push({
    id: S.nextId++,
    controlScale: (S.field.counts.sapphire || 0) >= 5 ? 0.8 : 1,
    trait: spec.trait,
    age: 0, resolve: 0, unstoppable: 0, reflectCd: 0,
    titan: spec.isBoss && S.endless && S.wave % 25 === 0,
    invulnerable: 0, lastStand: false,
    budget: spec.hp * (spec.isBoss ? 0.018 : 0.07),
    kind: spec.kind,
    name: spec.name,
    x: way[0].x + 0.5,
    y: way[0].y + 0.5,
    shield: spec.isBoss ? Math.ceil(spec.hp * 0.1) : 0,
    hp: spec.hp,
    maxHp: spec.hp,
    armor: spec.armor,
    speed: spec.speed,
    bounty: spec.bounty,
    leak: spec.leak,
    fly: spec.fly,
    isBoss: spec.isBoss,
    regen: spec.regen,
    dist: 0,
    left: spec.fly ? air.len : S.route ? S.route.steps : 74,
    ang: 0,
    hitFlash: 0,
    dead: false,
    slow: 0,
    slowT: 0,
    stunT: 0,
    stunImmT: 0,
    shred: 0,
    shredT: 0,
    amp: 0,
    ampT: 0,
    lunarCrit: 0,
    lunarT: 0,
    rewindCd: 0,
    kbCd: 0,
    midasMult: 0,
    midasT: 0,
    bossCoinCd: 0,
    eclipseStacks: 0,
    eclipseT: 0,
    mirrorMark: null,
    poisons: [],
    burnDps: 0,
    burnT: 0,
    burnTower: null,
    plagueMark: null,
    shatterCd: 0,
    conductCd: 0,
    pierceCd: 0,
    collapseCd: 0,
    wallTickCd: 0,
    bossAbilityCd: spec.isBoss ? 5.5 : 0,
    tempArmor: 0,
    tempArmorT: 0,
    hasteT: 0,
  });
}

export function addSlow(e: EnemyUnit, v: number, d: number, source?: GemCell | null): void {
  d *= 1 + 0.4 * (source?.gifts?.ice || 0);
  if (e.unstoppable > 0) return;
  if (e.slowT <= 0) controlled(e);
  if (e.unstoppable > 0) return;
  const eff = (e.isBoss ? v * 0.5 : v) * (1 - e.resolve * 0.6);
  if (eff >= e.slow || e.slowT <= 0) {
    e.slow = eff;
    e.slowT = Math.max(e.slowT, d);
  }
}

export function addStun(e: EnemyUnit, d: number): void {
  if (e.dead || e.unstoppable > 0 || e.stunImmT > 0) return;
  controlled(e);
  if (e.unstoppable > 0) return;
  const eff = (e.isBoss ? d * 0.25 : d) * (1 - e.resolve * 0.6);
  if (eff > e.stunT) {
    e.stunT = eff;
    e.stunImmT = eff + (e.isBoss ? 3.2 : 1.35);
    Sound.stun();
  }
}

export function addShred(S: GameState, e: EnemyUnit, v: number, d: number): void {
  const eff = Math.round(v * (1 + S.tech.crit * 0.15));
  if (eff >= e.shred || e.shredT <= 0) {
    e.shred = eff;
    e.shredT = Math.max(e.shredT, d);
  }
}

export function addAmp(e: EnemyUnit, v: number, d: number): void {
  if (v >= e.amp || e.ampT <= 0) {
    e.amp = v;
    e.ampT = Math.max(e.ampT, d);
  }
}

export function addLunar(e: EnemyUnit, v: number, d: number): void {
  if (v >= e.lunarCrit || e.lunarT <= 0) {
    e.lunarCrit = v;
    e.lunarT = Math.max(e.lunarT, d);
  }
}

export function addMidas(S: GameState, e: EnemyUnit, mult: number, d: number, bossCoin = 0): void {
  if (mult >= e.midasMult || e.midasT <= 0) {
    e.midasMult = mult;
    e.midasT = Math.max(e.midasT, d);
  }
  if (bossCoin > 0 && e.isBoss && e.bossCoinCd <= 0) {
    const scaled = Math.round(bossCoin * (1 + S.minerEffLv * 0.35));
    e.bossCoinCd = 1.0;
    S.gold += scaled;
    S.earnedGold += scaled;
    if (S.floats.length < 48) {
      S.floats.push({
        x: e.x,
        y: e.y,
        z: 1.25,
        text: `+${fmtNum(scaled)}g`,
        col: '#ffe899',
        life: 0.7,
        maxLife: 0.7,
        big: false,
      });
    }
  }
}

export function addMirror(
  e: EnemyUnit,
  pct: number,
  dur: number,
  rad: number,
  base: number,
  tower: GemCell,
): void {
  if (e.dead) return;
  if (!e.mirrorMark) {
    e.mirrorMark = { stored: 0, pct, t: dur, maxT: dur, rad, base, tower };
  } else {
    e.mirrorMark.pct = Math.max(e.mirrorMark.pct, pct);
    e.mirrorMark.rad = Math.max(e.mirrorMark.rad, rad);
    e.mirrorMark.base = Math.max(e.mirrorMark.base, base);
  }
}

export function addKnockback(e: EnemyUnit, distAmt: number): void {
  if (e.dead || e.unstoppable > 0 || e.kbCd > 0) return;
  controlled(e);
  if (e.unstoppable > 0) return;
  e.kbCd = 1.65;
  e.dist = Math.max(0, e.dist - (e.isBoss ? distAmt * 0.25 : distAmt));
}

export function addPoison(
  S: GameState,
  e: EnemyUnit,
  dps: number,
  d: number,
  tower: GemCell | null,
  pm: PlagueMark | null = null,
): void {
  const eff = dps * (1 + S.tech.crit * 0.15) * Math.pow(1.08, S.tech.crit);
  if (e.poisons.length < 3) {
    e.poisons.push({ dps: eff, t: d, tower });
  } else {
    let mi = 0;
    for (let i = 1; i < e.poisons.length; i++) {
      if (e.poisons[i].dps < e.poisons[mi].dps) mi = i;
    }
    if (eff >= e.poisons[mi].dps) e.poisons[mi] = { dps: eff, t: d, tower };
    else e.poisons[mi].t = Math.max(e.poisons[mi].t, d);
  }
  if (pm) e.plagueMark = pm;
}

export function rewindEnemy(
  S: GameState,
  e: EnemyUnit,
  distAmt: number,
  tag = '↺ 回溯',
  col = '#7efce8',
): void {
  if (e.dead || e.unstoppable > 0 || e.rewindCd > 0) return;
  controlled(e);
  if (e.unstoppable > 0) return;
  e.rewindCd = 4.5;
  e.dist = Math.max(0, e.dist - (e.isBoss ? distAmt * 0.3 : distAmt));
  if (S.floats.length < 48) {
    S.floats.push({ x: e.x, y: e.y, z: 1.05, text: tag, col, life: 0.75, maxLife: 0.75, big: false });
  }
}

export function detonateMirror(S: GameState, e: EnemyUnit): void {
  if (!e.mirrorMark) return;
  const mk = e.mirrorMark;
  e.mirrorMark = null;
  const dmg = mk.base + mk.stored * mk.pct;
  if (dmg <= 1) return;
  Sound.mirrorBoom();
  spawnRing(S, e.x, e.y, '#ff5c8a', mk.rad, 0.45);
  spawnRing(S, e.x, e.y, '#ffffff', mk.rad * 0.58, 0.3);
  spawnShards(S, e.x, e.y, 0.5, '#ff8cb0', 12);
  S.floats.push({
    x: e.x,
    y: e.y,
    z: 1.18,
    text: `镜爆 ${fmtNum(dmg)}!`,
    col: '#ff96b8',
    life: 0.9,
    maxLife: 0.9,
    big: true,
  });
  forEachEnemyInRadius(S, e.x, e.y, mk.rad, o => {
    applyDamage(S, o, dmg, mk.tower, { pure: true, silent: true, noMirror: true });
  });
}

function spawnGuards(S: GameState, boss: EnemyUnit) {
  for (let i = 0; i < 2; i++) {
    spawnEnemy(S, {
      t: 0, kind: 'fast', name: '裂晶卫士', hp: Math.ceil(boss.maxHp * 0.05),
      armor: boss.armor * 0.5, speed: boss.speed * 1.3, bounty: 0,
      leak: 1, fly: false, isBoss: false, regen: false,
    });
    const guard = S.enemies[S.enemies.length - 1];
    guard.dist = Math.max(0, boss.dist - i * 0.8);
    guard.left = boss.left + boss.dist - guard.dist;
    guard.x = boss.x;
    guard.y = boss.y;
  }
}

export function killEnemy(S: GameState, e: EnemyUnit, tower: GemCell | null): void {
  e.dead = true;
  const bonusGold = e.midasT > 0 ? Math.max(1, Math.round(e.bounty * e.midasMult)) : 0;
  const bonus = Math.round(e.bounty * 0.3 * (tower?.gifts?.idol || 0));
  const leyBonus = isNearLeyline(S.terrain, e.x, e.y)
    ? Math.max(1, Math.round(e.bounty * LEYLINE_GOLD_MULT))
    : 0;
  S.report.extraGold += bonus + leyBonus;
  const totalGold = e.bounty + bonusGold + bonus + leyBonus;
  if ((S.field.counts.emerald || 0) >= 3 && e.poisons.length) {
    const poison = e.poisons.reduce((a, b) => (a.dps > b.dps ? a : b));
    forEachEnemyInRadius(S, e.x, e.y, 2.4, (t) => {
      if (t.poisons.length < 3 && poison.t > 0)
        t.poisons.push({ ...poison, dps: poison.dps * 0.55, t: Math.min(2, poison.t) });
    });
  }
  S.gold += totalGold;
  S.earnedGold += totalGold;
  S.totalKills++;
  if (tower) {
    tower.kills++;
    const sp = tower.specId ? SPECIALS[tower.specId] : null;
    if (sp && sp.greedPerKill) tower.greedBonus = (tower.greedBonus || 0) + sp.greedPerKill;
  }
  Sound.kill(e.isBoss);
  spawnShards(
    S,
    e.x,
    e.y,
    e.fly ? 1.65 : 0.4,
    e.isBoss ? '#ff9ea8' : leyBonus ? '#6effb8' : e.midasT > 0 ? '#ffe58a' : e.fly ? '#9ecdf7' : '#e6dfd0',
    e.isBoss ? 26 : 6,
  );
  if (e.isBoss) {
    if (bossSkill(S.wave) === '分裂') spawnGuards(S, e);
    S.shake = Math.max(S.shake, 10);
    spawnRing(S, e.x, e.y, '#eb7c85', 3.4, 0.65);
    spawnRing(S, e.x, e.y, '#ffe399', 2.0, 0.45);
  }
  if (S.floats.length < 48) {
    S.floats.push({
      x: e.x,
      y: e.y,
      z: e.fly ? 1.8 : 0.7,
      text: `+${fmtNum(totalGold)}g${leyBonus ? '◆' : bonusGold ? '✦' : ''}`,
      col: leyBonus ? '#7dffbe' : bonusGold ? '#fff0a6' : '#f0ca72',
      life: 0.75,
      maxLife: 0.75,
      big: e.isBoss || bonusGold > 0 || leyBonus > 0,
    });
  }
  if (e.mirrorMark) detonateMirror(S, e);
  if (e.plagueMark && e.poisons.length > 0) {
    const pm = e.plagueMark;
    spawnRing(S, e.x, e.y, pm.col, 2.4, 0.42);
    addDecal(S, e.x, e.y, 1.5, 'acid');
    forEachEnemyInRadius(S, e.x, e.y, 2.4, o => {
      addPoison(S, o, pm.dps, 4.5, pm.tower, pm);
      applyDamage(S, o, pm.burst, pm.tower, { pure: true, silent: true, noReact: true });
    });
  }
}

function isFireSource(g: GemCell): boolean {
  if (g.elem === 'ruby' || g.elem === 'amber') return true;
  if (!g.specId) return false;
  const sp = SPECIALS[g.specId];
  return !!(
    sp.burnDps ||
    sp.solarMeteor ||
    sp.sigil === 'lava' ||
    sp.id === 'crimson_supernova' ||
    sp.id === 'amber_guillotine' ||
    sp.id === 'solar_amber_dynasty' ||
    sp.id === 'immortal_sovereign'
  );
}

function isShockSource(g: GemCell): boolean {
  if (g.elem === 'topaz') return true;
  if (!g.specId) return false;
  const sp = SPECIALS[g.specId];
  return !!(sp.chain || sp.stormCloud || sp.doomCloud || sp.sigil === 'storm');
}

function isVoidCrushSource(g: GemCell): boolean {
  if (g.elem === 'onyx') return true;
  if (!g.specId) return false;
  const sp = SPECIALS[g.specId];
  return !!(sp.crushPct || sp.stunT || sp.sigil === 'abyss' || sp.sigil === 'soul');
}

function recordReaction(S: GameState, kind: ReactionKind, dmg: number): void {
  S.report.reactions++;
  S.report.reactionCounts[kind]++;
  S.report.reactionDmg += dmg;
}

const pendingEchoTowers = new Set<number>();

function tryPrismEcho(S: GameState, tower: GemCell): void {
  const rank = S.run.ranks.prism_echo || 0;
  if (!rank) return;
  const chance = Math.min(0.85, 0.2 + (rank - 1) * 0.12);
  if (combatRnd(S) < chance) {
    if (tower.cd > 0.02) {
      tower.cd *= 0.65;
    } else {
      pendingEchoTowers.add(tower.id);
    }
  }
}

function triggerElementalReactions(
  S: GameState,
  e: EnemyUnit,
  dealt: number,
  tower: GemCell,
  isCrit: boolean,
): void {
  if (dealt <= 0) return;
  const catRank = S.run.ranks.catalyst || 0;
  const reactMult = 1 + catRank * 0.55;
  const cdScale = Math.pow(0.8, catRank);
  let reacted = false;

  // 1. Thermal Shatter (Ice + Fire): AoE steam burst + armor shred
  if (e.slowT > 0 && e.shatterCd <= 0 && isFireSource(tower)) {
    e.shatterCd = 2.2 * cdScale;
    reacted = true;
    const blast = dealt * 0.65 * reactMult;
    let total = 0;
    spawnRing(S, e.x, e.y, '#ff8b42', 2.1, 0.36);
    spawnRing(S, e.x, e.y, '#70e8ff', 1.4, 0.28);
    forEachEnemyInRadius(S, e.x, e.y, 2.1, o => {
      addShred(S, o, 8, 4.0);
      total += applyDamage(S, o, blast, tower, { pure: true, silent: true, noReact: true });
    });
    recordReaction(S, 'shatter', total);
    if (S.floats.length < 48) {
      S.floats.push({ x: e.x, y: e.y, z: 1.2, text: '热寂碎裂!', col: '#ffae70', life: 0.78, maxLife: 0.78, big: false });
    }
  }

  // 2. Plague Conduct (Poison + Lightning): Chain shock & spread strongest poison
  if (e.poisons.length > 0 && e.conductCd <= 0 && isShockSource(tower)) {
    e.conductCd = 2.4 * cdScale;
    reacted = true;
    const bestP = e.poisons.reduce((a, b) => (a.dps > b.dps ? a : b));
    const shock = dealt * 0.55 * reactMult;
    const seen = new Set<number>([e.id]);
    let cur = e;
    let total = 0;
    for (let hop = 0; hop < 2; hop++) {
      const next = findNearestUnvisited(S, cur.x, cur.y, 3.6, seen);
      if (!next) break;
      seen.add(next.id);
      spawnBeam(S, {
        x1: cur.x,
        y1: cur.y,
        z1: cur.fly ? 1.65 : 0.5,
        x2: next.x,
        y2: next.y,
        z2: next.fly ? 1.65 : 0.5,
        col: '#9eff7a',
        core: '#ffffff',
        w: 2.1,
        life: 0.2,
        maxLife: 0.2,
        jagged: true,
      });
      addPoison(S, next, bestP.dps * 0.75, 3.5, tower);
      total += applyDamage(S, next, shock, tower, { pure: true, silent: true, noReact: true });
      cur = next;
    }
    if (total === 0 && !e.dead) {
      total += applyDamage(S, e, shock * 0.7, tower, { pure: true, silent: true, noReact: true });
    }
    recordReaction(S, 'conduct', total);
    if (S.floats.length < 48) {
      S.floats.push({ x: e.x, y: e.y, z: 1.25, text: '瘟疫感电!', col: '#a8ff8a', life: 0.78, maxLife: 0.78, big: false });
    }
  }

  // 3. Shatter Pierce (Armor Shred + Crit): Prismatic lance pierces to nearby enemies
  if (isCrit && e.shredT > 0 && e.armor - e.shred <= 4 && e.pierceCd <= 0) {
    e.pierceCd = 2.0 * cdScale;
    reacted = true;
    const lance = dealt * 0.6 * reactMult;
    const seen = new Set<number>([e.id]);
    let total = 0;
    for (let k = 0; k < 2; k++) {
      const next = findNearestUnvisited(S, e.x, e.y, 4.2, seen);
      if (!next) break;
      seen.add(next.id);
      spawnBeam(S, {
        x1: e.x,
        y1: e.y,
        z1: e.fly ? 1.65 : 0.5,
        x2: next.x,
        y2: next.y,
        z2: next.fly ? 1.65 : 0.5,
        col: '#fff2a6',
        core: '#ffffff',
        w: 2.3,
        life: 0.22,
        maxLife: 0.22,
      });
      total += applyDamage(S, next, lance, tower, { pure: true, silent: true, noReact: true });
    }
    if (total === 0 && !e.dead) {
      total += applyDamage(S, e, lance * 0.5, tower, { pure: true, silent: true, noReact: true });
    }
    recordReaction(S, 'pierce', total);
    if (S.floats.length < 48) {
      S.floats.push({ x: e.x, y: e.y, z: 1.3, text: '碎晶穿刺!', col: '#fff2a6', life: 0.78, maxLife: 0.78, big: false });
    }
  }

  // 4. Eclipse Collapse (Lunar Mark + Void/Crush/Stun): Pull nearby non-boss enemies together + void pulse
  if (e.lunarT > 0 && e.collapseCd <= 0 && isVoidCrushSource(tower)) {
    e.collapseCd = 2.6 * cdScale;
    reacted = true;
    const pulse = dealt * 0.6 * reactMult;
    let total = 0;
    spawnRing(S, e.x, e.y, '#d08cff', 2.8, 0.38);
    const maxDist = S.route ? S.route.cells.length - 1 : 74;
    forEachEnemyInRadius(S, e.x, e.y, 2.8, o => {
      if (!o.isBoss && o.id !== e.id && !o.fly && o.unstoppable <= 0) {
        o.dist = Math.max(0, Math.min(maxDist - 0.1, o.dist + (e.dist - o.dist) * 0.5));
      }
      addStun(o, 0.35);
      total += applyDamage(S, o, pulse, tower, { pure: true, silent: true, noReact: true });
    });
    recordReaction(S, 'collapse', total);
    if (S.floats.length < 48) {
      S.floats.push({ x: e.x, y: e.y, z: 1.25, text: '日食坍缩!', col: '#deb0ff', life: 0.78, maxLife: 0.78, big: false });
    }
  }

  if (reacted) {
    // Singularity Spell Synergy: enemies inside a reactionEcho zone suffer +30% void resonance aftershock
    for (let zi = 0; zi < S.zones.length; zi++) {
      const z = S.zones[zi];
      if (!z.reactionEcho) continue;
      const dx = e.x - z.x;
      const dy = e.y - z.y;
      if (dx * dx + dy * dy <= z.r * z.r) {
        const echoDmg = dealt * 0.3 * reactMult;
        const extra = applyDamage(S, e, echoDmg, tower, { pure: true, silent: true, noReact: true });
        S.report.reactionDmg += extra;
        spawnRing(S, e.x, e.y, '#c98aff', 1.6, 0.28);
        break;
      }
    }
    tryPrismEcho(S, tower);
  }
}

export function applyDamage(
  S: GameState,
  e: EnemyUnit | null,
  raw: number,
  tower: GemCell | null,
  opts: {
    fractional?: boolean;
    pure?: boolean;
    isCrit?: boolean;
    silent?: boolean;
    noMirror?: boolean;
    noReact?: boolean;
    execPct?: number;
    execBoss?: number;
  } = {},
): number {
  if (!e || e.dead || e.invulnerable > 0) return 0;
  const gifts = tower?.gifts;
  let d = raw;
  // Mechanical evolution: Sun Focus ramps consecutive hits on the same target (+8%/stack, max +80%)
  if (tower?.path === 'sun' && !opts.silent && !opts.fractional && !opts.noReact) {
    if (tower.focusTargetId === e.id) {
      tower.focusStacks = Math.min(10, (tower.focusStacks || 0) + 1);
    } else {
      tower.focusTargetId = e.id;
      tower.focusStacks = 0;
    }
    if (tower.focusStacks > 0) {
      d *= 1 + tower.focusStacks * 0.08;
    }
  }
  if (opts.pure && warded(e)) {
    if (!gifts?.eye) return 0;
    d *= 0.5 * gifts.eye;
  }
  if (gifts?.abyss && (e.trait || e.isBoss)) d *= 1 + 0.25 * gifts.abyss;
  if (gifts?.lava && !opts.fractional) addShred(S, e, 12 * gifts.lava, 4);
  if (!opts.pure) {
    const effArmor = e.armor + (e.tempArmorT > 0 ? e.tempArmor : 0) - (e.shredT > 0 ? e.shred : 0);
    d *= armorFactor(effArmor);
  }
  if (e.ampT > 0) d *= 1 + e.amp;
  d = Math.max(1, d);
  if (e.isBoss) d *= 1 + S.run.ranks.hunter * 0.25;
  if (opts.fractional || opts.noMirror) {
    d = Math.min(d, e.budget);
    if (d <= 0) return 0;
    e.budget -= d;
  }
  if (tower && e.trait === 'thorns' && e.reflectCd <= 0) {
    e.reflectCd = 3;
    tower.cd = Math.max(tower.cd, 0.45);
    spawnRing(S, e.x, e.y, '#ff9757', 0.95, 0.28);
  }
  const absorbed = Math.min(e.shield || 0, d);
  if (absorbed) {
    e.shield = (e.shield || 0) - absorbed;
    d -= absorbed;
    if (!e.shield) spawnRing(S, e.x, e.y, '#70e7ff', 1.65, 0.45);
  }
  // Preserve both Titan transitions even against a single massive critical hit.
  if (e.titan && !e.lastStand) {
    const floor = e.maxHp * (e.enraged ? 0.22 : 0.5);
    d = Math.min(d, Math.max(0, e.hp - floor));
  }
  const dealt = absorbed + Math.min(e.hp, d);
  e.hp -= d;
  if (e.isBoss && !e.enraged && e.hp <= e.maxHp / 2) {
    e.enraged = true;
    if (e.titan) e.invulnerable = 1.1;
    e.speed *= 1.25;
    if (bossSkill(S.wave) === '召唤') spawnGuards(S, e);
    spawnRing(S, e.x, e.y, '#ff685a', 2.4, 0.55);
  }
  if (e.titan && !e.lastStand && e.hp <= e.maxHp * 0.220001) {
    e.lastStand = true;
    e.invulnerable = 0.8;
    e.speed *= 1.35;
    spawnGuards(S, e);
    spawnRing(S, e.x, e.y, '#ffe483', 3.1, 0.7);
  }
  e.hitFlash = Math.max(e.hitFlash, opts.fractional ? 0.25 : 0.62);
  S.totalDmg += dealt;
  if (tower) {
    const sources = S.field.providers.get(tower.id);
    if (sources && dealt > 0) {
      S.report.assists++;
      for (const id of sources) S.report.support.set(id, (S.report.support.get(id) || 0) + 1);
    }
    recordDamage(S, tower, dealt);
    tower.dmg += dealt;
    tower.waveDmg = (tower.waveDmg || 0) + dealt;
  }
  if (!opts.noMirror && e.mirrorMark) e.mirrorMark.stored += dealt;

  if (opts.isCrit) {
    if (tower && !opts.silent) tryPrismEcho(S, tower);
    Sound.hit(tower?.specId || tower?.elem || 'diamond', true);
    if (S.floats.length < 48) {
      S.floats.push({
        x: e.x,
        y: e.y,
        z: e.fly ? 2.1 : 0.95,
        text: `${fmtNum(d)}!`,
        col: '#ffe594',
        life: 0.7,
        maxLife: 0.7,
        big: true,
      });
    }
    if (
      tower?.specId === 'celestial_arbiter' ||
      tower?.specId === 'genesis_omniprism' ||
      tower?.specId === 'immortal_sovereign'
    ) {
      S.shake = Math.max(S.shake, 3.0);
    }
  } else if (!opts.silent) {
    Sound.hit(tower?.specId || tower?.elem || 'std', false);
  }

  if (!e.dead && e.hp > 0 && !e.shield && opts.execPct) {
    const th = e.titan ? 0.025 : e.isBoss ? Math.min(0.06, opts.execBoss || 0.05) : opts.execPct;
    if (e.hp / e.maxHp <= th) {
      S.totalDmg += e.hp;
      if (tower) {
        recordDamage(S, tower, e.hp);
        tower.dmg += e.hp;
        tower.waveDmg += e.hp;
      }
      e.hp = 0;
      S.floats.push({
        x: e.x,
        y: e.y,
        z: 1.15,
        text: '终焉斩杀!',
        col: '#ffdf9e',
        life: 0.85,
        maxLife: 0.85,
        big: true,
      });
      spawnRing(S, e.x, e.y, '#c490ff', 2.0, 0.4);
    }
  }
  const killedNow = e.hp <= 0.001 && !e.dead;
  if (killedNow) killEnemy(S, e, tower);

  if (tower && !opts.noReact && !opts.fractional && dealt > 0) {
    triggerElementalReactions(S, e, dealt, tower, !!opts.isCrit);
  }
  return dealt;
}

function doRicochet(
  S: GameState,
  g: GemCell,
  st: ReturnType<typeof gemStat>,
  firstTarget: EnemyUnit,
  cfg: {
    bounces?: number;
    bounceGrow?: number;
    col?: string;
    lunarCrit?: number;
    slow?: number;
    shred?: number;
    midasMult?: number;
    bossCoin?: number;
    execScale?: number;
    execPct?: number;
    execBoss?: number;
    echoBoss?: boolean;
  },
): void {
  let cur = firstTarget;
  let curDmg = st.dmg;
  const hitCount = new Map<number, number>([[cur.id, 1]]);
  const applyHit = (e: EnemyUnit, d: number, first: boolean) => {
    if (cfg.lunarCrit) addLunar(e, cfg.lunarCrit, 4.5);
    if (cfg.slow) addSlow(e, cfg.slow, 2.2, g);
    if (cfg.shred) addShred(S, e, cfg.shred, 5.0);
    if (cfg.midasMult) addMidas(S, e, cfg.midasMult, 6.0, cfg.bossCoin || 0);
    const isCrit = combatRnd(S) < Math.min(0.99, st.critC + (e.lunarT > 0 ? e.lunarCrit : 0));
    const finalD = d * execMult(e, cfg.execScale || 0) * (isCrit ? st.critX : 1);
    applyDamage(S, e, finalD, g, {
      isCrit: isCrit && first,
      silent: !first,
      execPct: cfg.execPct || 0,
      execBoss: cfg.execBoss,
    });
  };
  applyHit(cur, curDmg, true);
  const totalBounces = cfg.bounces || 3;
  for (let b = 0; b < totalBounces; b++) {
    let nextTarget: EnemyUnit | null = null;
    let bd = 4.6;
    forEachEnemyInRadius(S, cur.x, cur.y, 4.6, (e, d2) => {
      if (e.id === cur.id) return;
      const pen = (hitCount.get(e.id) || 0) * 2.4;
      const score = Math.sqrt(d2) + pen;
      if (score < bd) {
        bd = score;
        nextTarget = e;
      }
    });
    const next = nextTarget as EnemyUnit | null;
    if (!next && cfg.echoBoss && !cur.dead && cur.isBoss && b < Math.ceil(totalBounces * 0.5)) {
      curDmg *= 1 + (cfg.bounceGrow || 0.14);
      const a = b * 1.9 + S.time * 4;
      spawnBeam(S, {
        x1: cur.x + Math.cos(a) * 1.2,
        y1: cur.y + Math.sin(a) * 1.2,
        z1: 1.1,
        x2: cur.x,
        y2: cur.y,
        z2: 0.5,
        col: cfg.col || '#f0ccff',
        core: '#ffffff',
        w: 2.2,
        life: 0.22,
        maxLife: 0.22,
      });
      applyHit(cur, curDmg * 0.65, false);
      continue;
    }
    if (!next) break;
    curDmg *= 1 + (cfg.bounceGrow || 0.14);
    hitCount.set(next.id, (hitCount.get(next.id) || 0) + 1);
    spawnBeam(S, {
      x1: cur.x,
      y1: cur.y,
      z1: cur.fly ? 1.65 : 0.45,
      x2: next.x,
      y2: next.y,
      z2: next.fly ? 1.65 : 0.45,
      col: cfg.col || '#f0ccff',
      core: '#ffffff',
      w: 2.0,
      life: 0.22,
      maxLife: 0.22,
    });
    applyHit(next, curDmg, false);
    cur = next;
  }
}

function acquireTargets(S: GameState, g: GemCell, range: number, maxN = 1): EnemyUnit[] {
  const gx = gxOf(g.c) + 0.5;
  const gy = gyOf(g.c) + 0.5;
  const rad = range + 0.15;
  if (maxN === 1 && g.specId !== 'order_storm') {
    let best: EnemyUnit | null = null;
    let bestMetric = g.mode === 'strong' ? -1 : 1e9;
    forEachEnemyInRadius(S, gx, gy, rad, (e, d2) => {
      if ((concealed(e) && !g.gifts?.eye) || e.invulnerable > 0) return;
      if (g.mode === 'strong') {
        if (e.hp > bestMetric) {
          bestMetric = e.hp;
          best = e;
        }
      } else if (g.mode === 'close') {
        if (d2 < bestMetric) {
          bestMetric = d2;
          best = e;
        }
      } else if (e.left < bestMetric) {
        bestMetric = e.left;
        best = e;
      }
    });
    return best ? [best] : [];
  }
  const list: EnemyUnit[] = [];
  forEachEnemyInRadius(S, gx, gy, rad, (e) => {
    if ((!concealed(e) || g.gifts?.eye) && e.invulnerable <= 0) list.push(e);
  });
  if (!list.length) return [];
  if (g.mode === 'strong') list.sort((a, b) => b.hp - a.hp);
  else if (g.mode === 'close') {
    list.sort((a, b) => {
      const da = (a.x - gx) * (a.x - gx) + (a.y - gy) * (a.y - gy);
      const db = (b.x - gx) * (b.x - gx) + (b.y - gy) * (b.y - gy);
      return da - db;
    });
  } else list.sort((a, b) => a.left - b.left);
  if (g.specId === 'order_storm') list.sort((a, b) => Number(b.fly) - Number(a.fly));
  return list.slice(0, maxN);
}

const droneKeptMap = new Map<number, GemCell>();

function stepDrones(S: GameState, dt: number): void {
  if (!S.drones.length) return;
  let previous: GemCell | undefined;
  let st!: ReturnType<typeof gemStat>;
  const list: EnemyUnit[] = [];
  droneKeptMap.clear();
  const kept = keptGemsFast(S);
  for (let i = 0; i < kept.length; i++) droneKeptMap.set(kept[i].id, kept[i]);
  for (const d of S.drones) {
    const owner = droneKeptMap.get(d.ownerId);
    if (!owner || !owner.specId) continue;
    const sp = SPECIALS[owner.specId];

    const ox = gxOf(owner.c) + 0.5;
    const oy = gyOf(owner.c) + 0.5;
    if (d.cd > 0) d.cd -= dt;
    let target: EnemyUnit | null = null;
    // Drones from one carrier share target acquisition and computed stats per tick.
    if (previous !== owner || list.some((e) => e.dead || e.invulnerable > 0)) {
      previous = owner;
      st = gemStat(S, owner);
      list.length = 0;
      if (S.phase === 'COMBAT' && S.enemies.length) {
        forEachEnemyInRadius(S, ox, oy, st.range + 0.5, (e) => {
          if ((!concealed(e) || owner.gifts?.eye) && e.invulnerable <= 0) list.push(e);
        });
        list.sort((a, b) => a.left - b.left);
      }
    }
    if (list.length) target = list[d.idx % Math.min(list.length, 4)];
    let gx: number;
    let gy: number;
    if (target) {
      const oa = S.time * 2.8 + d.idx * 1.7;
      gx = target.x + Math.cos(oa) * 1.2;
      gy = target.y + Math.sin(oa) * 1.2;
    } else {
      const oa = S.time * 1.45 + (d.idx / d.total) * Math.PI * 2;
      const r =
        sp.tier === 'immortal' ? 2.1 : sp.tier === 'eternal' ? 1.55 : sp.tier === 'mythic' ? 1.25 : 0.95;
      gx = ox + Math.cos(oa) * r;
      gy = oy + Math.sin(oa) * r;
    }
    const dx = gx - d.x;
    const dy = gy - d.y;
    const distSq = dx * dx + dy * dy;
    const spd = target ? (sp.tier === 'immortal' ? 12.0 : 8.2) : 4.5;
    if (distSq > 0.0025) {
      const dist = Math.sqrt(distSq);
      d.x += (dx / dist) * Math.min(dist, spd * dt);
      d.y += (dy / dist) * Math.min(dist, spd * dt);
      d.ang = Math.atan2(dy, dx);
    }
    if (
      target &&
      d.cd <= 0 &&
      (target.x - d.x) * (target.x - d.x) + (target.y - d.y) * (target.y - d.y) <= 10.24
    ) {
      const droneSpd =
        (sp.droneRate || 2.5) *
        (1 + 0.06 * (owner.star || 0)) *
        (1 + S.tech.spd * 0.08) *
        (1 + (owner.auraSpd || 0) + (S.field.types === 10 ? 0.2 : 0)) *
        (S.overdriveT > 0 ? 1.45 : 1);
      const bonus = haste(S, owner);
      const interval = 1 / (droneSpd * bonus);
      d.cd = interval >= dt ? Math.max(0, d.cd + interval) : interval;
      const dmg =
        (sp.droneDmg || 50) *
        ((owner.level || 1) >= 21 ? 1.6 : 1) *
        overflow(droneSpd, bonus) *
        st.m *
        (target.fly ? sp.airBonus || 1 : 1) *
        execMult(target, sp.execScale ? sp.execScale * 0.4 : 0);
      const isCrit =
        combatRnd(S) < Math.min(0.99, st.critC + (target.lunarT > 0 ? target.lunarCrit : 0));
      spawnBeam(S, {
        x1: d.x,
        y1: d.y,
        z1: d.z,
        x2: target.x,
        y2: target.y,
        z2: target.fly ? 1.65 : 0.4,
        col: d.col,
        core: '#ffffff',
        w: sp.tier === 'immortal' ? 2.8 : sp.tier === 'eternal' ? 2.2 : 1.5,
        life: 0.14,
        maxLife: 0.14,
      });
      if (sp.shred) addShred(S, target, sp.shred, 4.5);
      if (sp.kbDist) addKnockback(target, sp.kbDist * 0.45);
      if (sp.midasMult) addMidas(S, target, sp.midasMult, 5.0, sp.bossCoin || 0);
      applyDamage(S, target, isCrit ? dmg * st.critX : dmg, owner, {
        isCrit,
        silent: true,
        execPct: sp.tier === 'immortal' ? sp.execPct : 0,
        execBoss: sp.execBoss,
      });
    }
  }
}

export function castDecree(S: GameState) {
  if (S.phase !== 'COMBAT' || S.paused || (S.field.lord?.level || 0) < 41 || S.decreeCd > 0) return false;
  S.decreeT = 6;
  S.decreeCd = 32;
  pushToast(S, '帝令 · 全塔伤害提升 45%，持续 6 秒', 'immortal');
  return true;
}

// One auxiliary volley per attack. Secondary hits never recursively trigger a volley.
function auxiliaryVolley(S: GameState, g: GemCell, p: EnemyUnit, base: number) {
  const a = g.gifts;
  if (a?.cup) {
    const splash = base * 0.28 * a.cup;
    forEachEnemyInRadius(S, p.x, p.y, 1.6, (e) => {
      if (e !== p) applyDamage(S, e, splash, g, { silent: true });
    });
  }
  const lightning = !!a?.storm && combatRnd(S) < 0.22 * a.storm;
  const violet = (S.field.counts.amethyst || 0) >= 4;
  const compass = a?.compass || 0;
  const jumps = Math.ceil(compass) + (lightning ? 3 : 0) + (violet ? 1 : 0);
  if (!jumps) return;
  const seen = new Set([p.id]);
  let last = p;
  for (let i = 0; i < jumps; i++) {
    const next = findNearestUnvisited(S, last.x, last.y, 4, seen);
    if (!next) break;
    seen.add(next.id);
    spawnBeam(S, {
      x1: last.x,
      y1: last.y,
      z1: 0.6,
      x2: next.x,
      y2: next.y,
      z2: 0.6,
      col: '#80bcff',
      core: '#fff',
      w: 1.3,
      life: 0.11,
      maxLife: 0.11,
      jagged: true,
    });
    const weight = i === 1 && compass > 1 ? compass - 1 : 1;
    applyDamage(S, next, base * 0.45 * 0.86 ** i * weight, g, { silent: true });
    last = next;
  }
}

function triggerEvolutionPerk(
  S: GameState,
  g: GemCell,
  st: ReturnType<typeof gemStat>,
  gx: number,
  gy: number,
  focus: EnemyUnit | undefined,
): void {
  if (g.path === 'tide' && g.shotsFired > 0 && g.shotsFired % 3 === 0 && focus) {
    const seen = new Set<number>([focus.id]);
    const side = findNearestUnvisited(S, focus.x, focus.y, 3.2, seen);
    if (side) {
      spawnBeam(S, {
        x1: focus.x,
        y1: focus.y,
        z1: focus.fly ? 1.65 : 0.45,
        x2: side.x,
        y2: side.y,
        z2: side.fly ? 1.65 : 0.45,
        col: '#78e6ff',
        core: '#ffffff',
        w: 1.7,
        life: 0.16,
        maxLife: 0.16,
      });
      applyDamage(S, side, st.dmg * 0.55, g, { silent: true });
    }
  } else if (g.path === 'sky' && g.shotsFired > 0 && g.shotsFired % 4 === 0) {
    spawnRing(S, gx, gy, '#d2acff', 3.5, 0.3);
    const kept = keptGemsFast(S);
    const r2 = 3.5 * 3.5;
    for (let i = 0; i < kept.length; i++) {
      const o = kept[i];
      if (o.id === g.id || o.cd <= 0.02) continue;
      const dx = gxOf(o.c) + 0.5 - gx;
      const dy = gyOf(o.c) + 0.5 - gy;
      if (dx * dx + dy * dy <= r2) {
        o.cd *= 0.8;
      }
    }
    if (focus && !focus.dead) {
      if (focus.slowT > 0) focus.slowT += 0.6;
      if (focus.shredT > 0) focus.shredT += 0.6;
      if (focus.ampT > 0) focus.ampT += 0.6;
      if (focus.lunarT > 0) focus.lunarT += 0.6;
      if (focus.burnT > 0) focus.burnT += 0.6;
    }
  }
}

function fireTowerWithStat(S: GameState, g: GemCell, st: ReturnType<typeof gemStat>): boolean {
  const gx = gxOf(g.c) + 0.5;
  const gy = gyOf(g.c) + 0.5;
  const gz = g.specId ? 1.15 : 0.45 + g.q * 0.16;
  const needFocus =
    g.path === 'tide' ||
    g.path === 'sky' ||
    g.gifts?.cup ||
    g.gifts?.compass ||
    g.gifts?.storm ||
    (S.field.counts.amethyst || 0) >= 4;
  const focus = needFocus ? acquireTargets(S, g, st.range, 1)[0] : undefined;
  const fired = shoot(S, g, st, gx, gy, gz);
  if (fired) {
    if (!g.specId) g.shotsFired = (g.shotsFired || 0) + 1;
    if (focus) auxiliaryVolley(S, g, focus, st.dmg);
    if (g.path === 'tide' || g.path === 'sky') {
      triggerEvolutionPerk(S, g, st, gx, gy, focus);
    }
  }
  return fired;
}

export function fireTower(S: GameState, g: GemCell): boolean {
  return fireTowerWithStat(S, g, gemStat(S, g));
}

function shoot(S: GameState, g: GemCell, st: ReturnType<typeof gemStat>, gx: number, gy: number, gz: number) {
  const rollCrit = (t: EnemyUnit | null) => {
    const c = Math.min(0.99, st.critC + (t && t.lunarT > 0 ? t.lunarCrit : 0));
    const isCrit = combatRnd(S) < c;
    return { isCrit, dmg: isCrit ? st.dmg * st.critX : st.dmg };
  };

  if (g.specId) {
    const sp = SPECIALS[g.specId];
    g.shotsFired = (g.shotsFired || 0) + 1;

    if (sp.sigil) {
      const hits = acquireTargets(S, g, st.range, sp.multi);
      if (!hits.length) return false;
      g.recoil = 1;
      for (const t of hits) {
        let { dmg, isCrit } = rollCrit(t);
        if (sp.tier === 'mythic') {
          switch (sp.sigil) {
            case 'ice':
              addSlow(t, 0.5, 2, g);
              spawnRing(S, t.x, t.y, '#7ae8ff', 1.5, 0.25);
              forEachEnemyInRadius(S, t.x, t.y, 1.5, o => {
                if (o.id === t.id) return;
                addSlow(o, 0.42, 1.8, g);
                applyDamage(S, o, dmg * 0.55, g, { silent: true });
              });
              break;
            case 'eye':
              if (t.isBoss || t.trait) dmg *= 2;
              break;
            case 'lava': {
              const burn = st.dmg * 0.48;
              if (t.burnDps <= burn || t.burnT <= 0) {
                t.burnDps = burn;
                t.burnTower = g;
                t.burnT = 3;
              }
              break;
            }
            case 'glass':
              addKnockback(t, 1.2);
              spawnRing(S, t.x, t.y, '#78f2df', 1.5, 0.26);
              forEachEnemyInRadius(S, t.x, t.y, 1.5, o => {
                if (o.id === t.id) return;
                addKnockback(o, 0.65);
                applyDamage(S, o, dmg * 0.55, g, { silent: true });
              });
              break;
            case 'abyss': {
              dmg += (Math.min(t.shield || 0, dmg * 3) * 2) / 3;
              applyDamage(S, t, t.hp * 0.02, g, { pure: true, fractional: true, silent: true });
              break;
            }
            case 'prism':
              addAmp(t, 0.35, 3);
              break;
            case 'storm':
              if (t.fly) dmg *= 4;
              break;
            case 'soul':
              addStun(t, 0.8);
              spawnRing(S, t.x, t.y, '#ff9db9', 1.5, 0.26);
              forEachEnemyInRadius(S, t.x, t.y, 1.5, o => {
                if (o.id === t.id) return;
                addStun(o, 0.42);
                applyDamage(S, o, dmg * 0.55, g, { silent: true });
              });
              break;
          }
        } else {
          // Base Relic Legendaries retain a lighter thematic combat perk so crafting them is always rewarding
          switch (sp.sigil) {
            case 'ice':
              addSlow(t, 0.34, 1.8, g);
              forEachEnemyInRadius(S, t.x, t.y, 1.3, o => {
                if (o.id === t.id) return;
                addSlow(o, 0.28, 1.5, g);
                applyDamage(S, o, dmg * 0.42, g, { silent: true });
              });
              break;
            case 'eye':
              if (t.isBoss || t.trait) dmg *= 1.45;
              break;
            case 'tree':
              addPoison(S, t, st.dmg * 0.32, 3.0, g);
              break;
            case 'idol':
              addMidas(S, t, 0.25, 4.5, 2);
              break;
            case 'compass':
              if (t.fly) dmg *= 1.85;
              break;
            case 'lava': {
              const burn = st.dmg * 0.32;
              if (t.burnDps <= burn || t.burnT <= 0) {
                t.burnDps = burn;
                t.burnTower = g;
                t.burnT = 2.6;
              }
              forEachEnemyInRadius(S, t.x, t.y, 1.35, o => {
                if (o.id === t.id) return;
                applyDamage(S, o, dmg * 0.4, g, { silent: true });
              });
              break;
            }
            case 'glass':
              addKnockback(t, 0.65);
              forEachEnemyInRadius(S, t.x, t.y, 1.25, o => {
                if (o.id === t.id) return;
                applyDamage(S, o, dmg * 0.38, g, { silent: true });
              });
              break;
            case 'abyss':
              dmg += (Math.min(t.shield || 0, dmg * 2) * 1) / 2;
              applyDamage(S, t, t.hp * 0.012, g, { pure: true, fractional: true, silent: true });
              break;
            case 'prism':
              addAmp(t, 0.2, 2.5);
              break;
            case 'storm':
              if (t.fly) dmg *= 2.2;
              break;
            case 'soul':
              addStun(t, 0.42);
              forEachEnemyInRadius(S, t.x, t.y, 1.25, o => {
                if (o.id === t.id) return;
                applyDamage(S, o, dmg * 0.38, g, { silent: true });
              });
              break;
          }
        }
        spawnBeam(S, {
          x1: gx,
          y1: gy,
          z1: gz,
          x2: t.x,
          y2: t.y,
          z2: t.fly ? 1.65 : 0.45,
          col: sp.hex,
          core: sp.hi,
          w: 1.6,
          life: 0.13,
          maxLife: 0.13,
        });
        applyDamage(S, t, dmg, g, { isCrit });
        // A modest, budgeted siege hit keeps support upgrades useful in deep endless.
        if (S.endless && sp.tier === 'mythic' && !t.dead && sp.sigil !== 'abyss') {
          applyDamage(S, t, t.hp * (t.isBoss ? 0.001 : 0.004), g, {
            pure: true,
            fractional: true,
            silent: true,
          });
        }
      }
      return true;
    }

    // === TIER 4 IMMORTAL GOD CANNON ===
    if (sp.id === 'immortal_sovereign') {
      const targets = acquireTargets(S, g, st.range, (g.level || 1) >= 11 ? 2 : 1);
      if (!targets.length) return false;
      const p = targets[0];
      const pz = p.fly ? 1.65 : 0.4;
      g.recoil = 1;
      p.eclipseStacks = Math.min(50, (p.eclipseStacks || 0) + 4);
      p.eclipseT = 6.5;
      const { isCrit, dmg } = rollCrit(p);
      const second = targets[1];
      if (second) {
        spawnBeam(S, {
          x1: gx,
          y1: gy,
          z1: gz,
          x2: second.x,
          y2: second.y,
          z2: 0.7,
          col: '#ffcc62',
          core: '#fff',
          w: 2,
          life: 0.18,
          maxLife: 0.18,
        });
        applyDamage(S, second, dmg, g);
      }
      const cols = ['#ffe48a', '#ff7096', '#8ef5ff', '#d49eff'];
      const col = cols[g.shotsFired % cols.length];
      const mult = (1 + p.eclipseStacks * (sp.eclipseStep || 0.45)) * execMult(p, sp.execScale || 6.5);

      spawnPillar(S, p.x, p.y, col, isCrit ? 2.1 : 1.5, 0.55);
      spawnBeam(S, {
        x1: gx,
        y1: gy,
        z1: gz + 0.55,
        x2: p.x,
        y2: p.y,
        z2: pz,
        col,
        core: '#ffffff',
        w: isCrit ? 6.0 : 4.2,
        life: 0.32,
        maxLife: 0.32,
      });
      spawnRing(S, p.x, p.y, col, sp.splashR!, 0.45);
      Sound.hit('immortal_sovereign', isCrit);

      forEachEnemyInRadius(S, p.x, p.y, sp.splashR!, e => {
        addShred(S, e, sp.shred!, 7.0);
        addSlow(e, sp.slow!, 3.0, g);
        addAmp(e, sp.amp!, 4.0);
        addLunar(e, sp.lunarCrit!, 5.0);
        addMidas(S, e, sp.midasMult!, 7.0, sp.bossCoin);
        addMirror(e, sp.mirrorPct!, sp.mirrorDur!, sp.mirrorRad!, sp.mirrorBase! * st.m, g);
        if (combatRnd(S) < 0.55) addStun(e, sp.stunT!);
        const crush = e.hp * sp.crushPct! * (e.isBoss ? 0.38 : 1);
        applyDamage(S, e, dmg * mult * (e.id === p.id ? 1 : 0.72), g, {
          isCrit: isCrit && e.id === p.id,
          silent: e.id !== p.id,
          execPct: sp.execPct,
          execBoss: sp.execBoss,
        });
        if (!e.dead) {
          applyDamage(S, e, crush, g, { fractional: true,
            pure: true,
            silent: true,
            execPct: sp.execPct,
            execBoss: sp.execBoss,
          });
        }
      });
      const vis = new Set<number>([p.id]);
      let cur = p;
      let cDmg = dmg * 0.75;
      for (let h = 1; h < (sp.chain || 12); h++) {
        const next = findNearestUnvisited(S, cur.x, cur.y, 6.5, vis);
        if (!next) break;
        vis.add(next.id);
        spawnBeam(S, {
          x1: cur.x,
          y1: cur.y,
          z1: cur.fly ? 1.65 : 0.4,
          x2: next.x,
          y2: next.y,
          z2: next.fly ? 1.65 : 0.4,
          col: cols[(h + g.shotsFired) % 4],
          core: '#ffffff',
          w: 2.6,
          life: 0.28,
          maxLife: 0.28,
          jagged: true,
        });
        addShred(S, next, sp.shred!, 6.5);
        addAmp(next, sp.amp!, 4.0);
        addMidas(S, next, sp.midasMult!, 6.5, sp.bossCoin);
        applyDamage(S, next, cDmg * execMult(next, sp.execScale! * 0.6), g, {
          silent: true,
          execPct: sp.execPct,
          execBoss: sp.execBoss,
        });
        cDmg *= 0.94;
        cur = next;
      }
      if (g.shotsFired % (sp.cataclysmEvery || 3) === 0) {
        S.shake = Math.max(S.shake, 7.5);
        spawnRune(S, p.x, p.y, 4.8, '#ffe699', 1.3);
        const victims = S.enemies.filter(e => !e.dead).slice(0, 18);
        victims.forEach((v, idx) => {
          spawnPillar(S, v.x, v.y, cols[idx % 4], 0.72, 0.38);
          rewindEnemy(S, v, 4.2, '👑 鸿蒙放逐!', '#ffe48a');
          applyDamage(S, v, st.dmg * 2.2 * execMult(v, sp.execScale! * 0.5), g, {
            pure: true,
            silent: true,
            execPct: sp.execPct,
            execBoss: sp.execBoss,
          });
        });
        if (S.zones.length < 6) {
          S.zones.push({
            kind: 'oblivion',
            x: p.x,
            y: p.y,
            r: 3.6,
            life: 3.2,
            maxLife: 3.2,
            dps: st.dmg * 1.4,
            implosion: st.dmg * 4.5,
            slow: 0.7,
            tower: g,
          });
          S.zones.push({
            kind: 'doomstorm',
            x: p.x,
            y: p.y,
            r: 3.4,
            life: 4.5,
            maxLife: 4.5,
            zapT: 0.12,
            zapDmg: st.dmg * 0.9,
            slow: 0.6,
            stunT: 0.55,
            mirrorPct: sp.mirrorPct,
            mirrorDur: sp.mirrorDur,
            mirrorRad: sp.mirrorRad,
            mirrorBase: sp.mirrorBase! * st.m,
            tower: g,
          });
        }
      }
      return true;
    }

    if (sp.aura) {
      const hits = acquireTargets(S, g, st.range, 99);
      if (!hits.length) return false;
      g.recoil = 1;
      Sound.hit(sp.id, false);
      spawnRing(S, gx, gy, sp.ringCol, 0.86, 0.32);
      addDecal(S, gx, gy, 0.64, 'frost');
      const pm = sp.deathBurst
        ? { dps: sp.poisonDps! * st.m, burst: sp.deathBurst * st.m, tower: g, col: sp.ringCol }
        : null;
      for (const e of hits) {
        addSlow(e, sp.slow!, 2.2, g);
        addAmp(e, sp.amp!, 2.4);
        if (sp.poisonDps) addPoison(S, e, sp.poisonDps * st.m, 4.2, g, pm);
        if (sp.rewindDist && g.shotsFired % 3 === 0) rewindEnemy(S, e, sp.rewindDist);
        applyDamage(S, e, st.dmg, g, {
          pure: true,
          silent: true,
          execPct: sp.execPct || 0,
          execBoss: sp.execBoss,
        });
      }
      if (sp.bhEvery && g.shotsFired % sp.bhEvery === 0) {
        const t0 = hits[0];
        S.zones.push({
          kind: 'oblivion',
          x: t0.x,
          y: t0.y,
          r: 3.2,
          life: 2.8,
          maxLife: 2.8,
          dps: st.dmg * 0.9,
          implosion: st.dmg * 2.2,
          slow: 0.65,
          tower: g,
        });
        spawnRune(S, t0.x, t0.y, 3.2, '#c48eff', 1.2);
      }
      return true;
    }

    const targets = acquireTargets(S, g, st.range, sp.multi || 1);
    if (!targets.length) return false;
    const p = targets[0];
    const pz = p.fly ? 1.65 : 0.4;
    g.recoil = 1;

    if (sp.bounces) {
      for (const t of targets) {
        spawnBeam(S, {
          x1: gx,
          y1: gy,
          z1: gz,
          x2: t.x,
          y2: t.y,
          z2: t.fly ? 1.65 : 0.4,
          col: sp.ringCol,
          core: '#ffffff',
          w: sp.tier === 'eternal' ? 3.2 : sp.tier === 'mythic' ? 2.6 : 2.0,
          life: 0.22,
          maxLife: 0.22,
        });
        doRicochet(S, g, st, t, {
          bounces: sp.bounces,
          bounceGrow: sp.bounceGrow,
          col: sp.ringCol,
          lunarCrit: sp.lunarCrit,
          slow: sp.slow,
          shred: sp.shred,
          midasMult: sp.midasMult,
          bossCoin: sp.bossCoin,
          execScale: sp.execScale,
          execPct: sp.execPct,
          execBoss: sp.execBoss,
          echoBoss: sp.echoBoss,
        });
      }
      return true;
    }

    if (
      sp.id === 'amber_guillotine' ||
      sp.id === 'molten_amber_vault' ||
      sp.id === 'solar_amber_dynasty'
    ) {
      S.shots.push({
        x: gx,
        y: gy,
        z: gz,
        target: p,
        tx: p.x,
        ty: p.y,
        tz: pz,
        speed: 17.5,
        col: sp.hi,
        trail: sp.hex,
        size: sp.tier === 'mythic' ? 6.6 : 5.2,
        tower: g,
        dmg: st.dmg,
        kind: sp.id,
      });
      return true;
    }

    if (sp.id === 'astral_prism') {
      const { isCrit, dmg } = rollCrit(p);
      spawnBeam(S, {
        x1: gx,
        y1: gy,
        z1: gz,
        x2: p.x,
        y2: p.y,
        z2: pz,
        col: '#b8d4ff',
        core: '#ffffff',
        w: isCrit ? 3.4 : 2.3,
        life: 0.24,
        maxLife: 0.24,
      });
      applyDamage(S, p, dmg, g, { isCrit });
      const refs: EnemyUnit[] = [];
      forEachEnemyInRadius(S, p.x, p.y, 3.6, e => {
        if (e.id !== p.id) refs.push(e);
      });
      refs.sort((a, b) => {
        const da = (a.x - p.x) * (a.x - p.x) + (a.y - p.y) * (a.y - p.y);
        const db = (b.x - p.x) * (b.x - p.x) + (b.y - p.y) * (b.y - p.y);
        return da - db;
      });
      const topRefs = refs.slice(0, sp.refract);
      ['#ff8e99', '#ffe18f', '#8ce3c4'].forEach((rc, i) => {
        const o = topRefs[i];
        if (!o) return;
        spawnBeam(S, {
          x1: p.x,
          y1: p.y,
          z1: pz,
          x2: o.x,
          y2: o.y,
          z2: o.fly ? 1.65 : 0.4,
          col: rc,
          core: '#ffffff',
          w: 1.8,
          life: 0.28,
          maxLife: 0.28,
        });
        applyDamage(S, o, dmg * (sp.refractK || 0.68), g, { silent: true });
      });
    } else if (sp.id === 'voltaic_core') {
      const vis = new Set<number>([p.id]);
      let cur = p;
      let dmg = rollCrit(p).dmg;
      spawnBeam(S, {
        x1: gx,
        y1: gy,
        z1: gz,
        x2: cur.x,
        y2: cur.y,
        z2: pz,
        col: '#ffe285',
        core: '#ffffff',
        w: 2.3,
        life: 0.22,
        maxLife: 0.22,
        jagged: true,
      });
      addShred(S, cur, sp.shred!, 5.0);
      applyDamage(S, cur, dmg, g);
      for (let h = 1; h < (sp.chain || 6); h++) {
        const next = findNearestUnvisited(S, cur.x, cur.y, 3.5, vis);
        if (!next) break;
        vis.add(next.id);
        dmg *= 0.93;
        spawnBeam(S, {
          x1: cur.x,
          y1: cur.y,
          z1: cur.fly ? 1.65 : 0.4,
          x2: next.x,
          y2: next.y,
          z2: next.fly ? 1.65 : 0.4,
          col: '#8fd4ff',
          core: '#ffffff',
          w: 1.8,
          life: 0.24,
          maxLife: 0.24,
          jagged: true,
        });
        addShred(S, next, sp.shred!, 5.0);
        applyDamage(S, next, dmg, g, { silent: true });
        cur = next;
      }
    } else if (sp.id === 'crimson_supernova') {
      const dx = p.x - gx;
      const dy = p.y - gy;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const reach = st.range + 1.8;
      const { isCrit, dmg } = rollCrit(p);
      spawnBeam(S, {
        x1: gx,
        y1: gy,
        z1: gz,
        x2: gx + ux * reach,
        y2: gy + uy * reach,
        z2: 0.45,
        col: '#ff4f6c',
        core: '#fff2cf',
        w: isCrit ? 4.8 : 3.4,
        life: 0.32,
        maxLife: 0.32,
      });
      Sound.hit('crimson_supernova', isCrit);
      for (const e of S.enemies) {
        if (e.dead) continue;
        const proj = (e.x - gx) * ux + (e.y - gy) * uy;
        if (
          proj >= -0.3 &&
          proj <= reach + 0.4 &&
          Math.abs((e.x - gx) * -uy + (e.y - gy) * ux) <= 0.88
        ) {
          applyDamage(S, e, dmg * (e.isBoss ? sp.bossBonus || 1.25 : 1), g, {
            isCrit: isCrit && e.id === p.id,
            silent: true,
          });
          spawnShards(S, e.x, e.y, 0.45, '#ffba82', 3);
        }
      }
    } else if (sp.id === 'void_rift') {
      spawnBeam(S, {
        x1: gx,
        y1: gy,
        z1: gz,
        x2: p.x,
        y2: p.y,
        z2: pz,
        col: '#9a7aff',
        core: '#e5d9ff',
        w: 2.0,
        life: 0.28,
        maxLife: 0.28,
      });
      S.zones.push({
        kind: 'blackhole',
        x: p.x,
        y: p.y,
        r: sp.bhR!,
        life: sp.bhDur!,
        maxLife: sp.bhDur!,
        dps: sp.bhDps! * st.m,
        implosion: st.dmg * 1.45,
        slow: 0.46,
        tower: g,
      });
      applyDamage(S, p, st.dmg * 0.65, g, { pure: true, silent: true });
    } else if (sp.id === 'midas_chalice') {
      const { isCrit, dmg } = rollCrit(p);
      spawnBeam(S, {
        x1: gx,
        y1: gy,
        z1: gz,
        x2: p.x,
        y2: p.y,
        z2: pz,
        col: '#ffd45c',
        core: '#fffbe6',
        w: isCrit ? 3.2 : 2.2,
        life: 0.22,
        maxLife: 0.22,
      });
      addMidas(S, p, sp.midasMult!, 6.0, sp.bossCoin);
      applyDamage(S, p, dmg, g, { isCrit });
    } else if (sp.id === 'harmonic_spire' || sp.id === 'sovereign_treasury') {
      for (const t of targets) {
        const { isCrit, dmg } = rollCrit(t);
        spawnBeam(S, {
          x1: gx,
          y1: gy,
          z1: gz + 0.1,
          x2: t.x,
          y2: t.y,
          z2: t.fly ? 1.65 : 0.4,
          col: sp.hex,
          core: '#ffffff',
          w: sp.tier === 'mythic' ? 3.0 : 2.0,
          life: 0.2,
          maxLife: 0.2,
        });
        if (sp.midasMult) addMidas(S, t, sp.midasMult, 6.5, sp.bossCoin);
        applyDamage(S, t, dmg, g, { isCrit });
      }
    } else if (sp.id === 'obsidian_hammer') {
      S.shots.push({
        x: gx,
        y: gy,
        z: gz,
        target: p,
        tx: p.x,
        ty: p.y,
        tz: pz,
        speed: 15.5,
        col: '#e3c8ff',
        trail: '#7b52a8',
        size: 6.2,
        tower: g,
        dmg: st.dmg,
        kind: 'obsidian_hammer',
      });
    } else if (sp.id === 'siphon_eclipse') {
      p.eclipseStacks = Math.min(35, (p.eclipseStacks || 0) + 1);
      p.eclipseT = 4.8;
      const { isCrit, dmg } = rollCrit(p);
      const mult = 1 + p.eclipseStacks * sp.eclipseStep!;
      spawnBeam(S, {
        x1: gx,
        y1: gy,
        z1: gz,
        x2: p.x,
        y2: p.y,
        z2: pz,
        col: '#b868ff',
        core: '#ffe08a',
        w: 2.2 + Math.min(2.6, p.eclipseStacks * 0.14),
        life: 0.2,
        maxLife: 0.2,
      });
      const drain = Math.min(st.dmg * 3.5, p.maxHp * sp.maxHpDrain! * (p.isBoss ? 0.45 : 1));
      applyDamage(S, p, dmg * mult, g, { isCrit });
      if (!p.dead) applyDamage(S, p, drain, g, { fractional: true, silent: true });
    } else if (sp.id === 'abyssal_judge') {
      p.eclipseStacks = Math.min(40, (p.eclipseStacks || 0) + 2);
      p.eclipseT = 5.2;
      const mult = 1 + p.eclipseStacks * sp.eclipseStep!;
      spawnPillar(S, p.x, p.y, '#b66eff', 1.1, 0.42);
      spawnRing(S, p.x, p.y, '#ff8e70', sp.splashR!, 0.42);
      S.shake = Math.max(S.shake, 4.0);
      Sound.hit('abyssal_judge', false);
      forEachEnemyInRadius(S, p.x, p.y, sp.splashR!, e => {
        addStun(e, sp.stunT!);
        addShred(S, e, sp.shred!, 5.5);
        const crush = e.hp * sp.crushPct! * (e.isBoss ? 0.35 : 1);
        applyDamage(S, e, st.dmg * mult * (e.id === p.id ? 1 : 0.72), g, {
          silent: e.id !== p.id,
          execPct: sp.execPct,
          execBoss: sp.execBoss,
        });
        if (!e.dead) applyDamage(S, e, crush, g, { fractional: true, pure: true, silent: true });
      });
    } else if (sp.id === 'aegis_bastion') {
      const { isCrit, dmg } = rollCrit(p);
      const rad = sp.splashR || 1.6;
      spawnBeam(S, {
        x1: gx,
        y1: gy,
        z1: gz,
        x2: p.x,
        y2: p.y,
        z2: pz,
        col: '#8fd2ff',
        core: '#fff7d6',
        w: 2.8,
        life: 0.22,
        maxLife: 0.22,
      });
      addKnockback(p, sp.kbDist!);
      spawnRing(S, p.x, p.y, '#b8e4ff', rad, 0.28);
      forEachEnemyInRadius(S, p.x, p.y, rad, e => {
        addAmp(e, sp.amp!, 4.0);
        applyDamage(S, e, dmg * (e.id === p.id ? 1 : 0.65), g, {
          isCrit: isCrit && e.id === p.id,
          silent: e.id !== p.id,
        });
      });
    } else if (
      sp.id === 'swarm_hive' ||
      sp.id === 'valkyrie_carrier' ||
      sp.id === 'emperor_aurelia'
    ) {
      const { isCrit, dmg } = rollCrit(p);
      spawnBeam(S, {
        x1: gx,
        y1: gy,
        z1: gz + 0.2,
        x2: p.x,
        y2: p.y,
        z2: pz,
        col: sp.ringCol,
        core: '#ffffff',
        w: sp.tier === 'eternal' ? 3.8 : 2.2,
        life: 0.22,
        maxLife: 0.22,
      });
      if (sp.tier === 'eternal') spawnPillar(S, p.x, p.y, '#ffe48a', 0.9, 0.36);
      if (sp.midasMult) addMidas(S, p, sp.midasMult, 6.5, sp.bossCoin || 0);
      if (sp.shred) addShred(S, p, sp.shred, 5.5);
      if (sp.kbDist) addKnockback(p, sp.kbDist);
      applyDamage(S, p, dmg * (p.fly ? sp.airBonus || 1 : 1), g, { isCrit });
    } else if (sp.id === 'storm_beacon' || sp.id === 'cataclysm_mirror') {
      const isDoom = !!sp.doomCloud;
      spawnBeam(S, {
        x1: gx,
        y1: gy,
        z1: gz + 0.2,
        x2: p.x,
        y2: p.y,
        z2: pz,
        col: isDoom ? '#ff5989' : '#78caff',
        core: '#ffffff',
        w: isDoom ? 3.0 : 2.2,
        life: 0.22,
        maxLife: 0.22,
        jagged: true,
      });
      applyDamage(S, p, st.dmg, g);
      if (sp.mirrorPct) addMirror(p, sp.mirrorPct, sp.mirrorDur!, sp.mirrorRad!, sp.mirrorBase! * st.m, g);
      if (S.zones.filter(z => (z.kind === 'storm' || z.kind === 'doomstorm') && z.tower?.id === g.id).length < 2) {
        S.zones.push({
          kind: isDoom ? 'doomstorm' : 'storm',
          x: p.x,
          y: p.y,
          r: sp.cloudR!,
          life: sp.cloudDur!,
          maxLife: sp.cloudDur!,
          zapT: 0.15,
          zapDmg: sp.cloudZapDmg! * st.m,
          slow: sp.slow,
          stunT: sp.stunT,
          mirrorPct: sp.mirrorPct || 0,
          mirrorDur: sp.mirrorDur || 0,
          mirrorRad: sp.mirrorRad || 0,
          mirrorBase: (sp.mirrorBase || 0) * st.m,
          tower: g,
        });
      }
    } else if (sp.id === 'blood_prism') {
      const { isCrit, dmg } = rollCrit(p);
      spawnBeam(S, {
        x1: gx,
        y1: gy,
        z1: gz,
        x2: p.x,
        y2: p.y,
        z2: pz,
        col: '#ff3b6b',
        core: '#ffd6e2',
        w: 2.8,
        life: 0.24,
        maxLife: 0.24,
      });
      addMirror(p, sp.mirrorPct!, sp.mirrorDur!, sp.mirrorRad!, sp.mirrorBase! * st.m, g);
      applyDamage(S, p, dmg, g, { isCrit });
      spawnRing(S, p.x, p.y, '#ff5c8a', 1.2, 0.26);
    } else if (sp.id === 'ragnarok_monolith') {
      p.eclipseStacks = Math.min(45, (p.eclipseStacks || 0) + 3);
      p.eclipseT = 6.0;
      const mult = 1 + p.eclipseStacks * sp.eclipseStep!;
      spawnPillar(S, p.x, p.y, '#ff4d73', 1.5, 0.52);
      spawnRing(S, p.x, p.y, '#c875ff', Math.min(1.6, sp.splashR!), 0.48);
      S.shake = Math.max(S.shake, 5.5);
      Sound.hit('ragnarok_monolith', false);
      const doExile = g.shotsFired % (sp.exileEvery || 5) === 0;
      if (doExile) spawnRune(S, p.x, p.y, sp.splashR!, '#ff6699', 1.1);
      forEachEnemyInRadius(S, p.x, p.y, sp.splashR!, e => {
        addStun(e, sp.stunT!);
        addShred(S, e, sp.shred!, 6.0);
        addMirror(e, sp.mirrorPct!, sp.mirrorDur!, sp.mirrorRad!, sp.mirrorBase! * st.m, g);
        if (doExile) rewindEnemy(S, e, sp.exileDist!, '⚡ 末日放逐!', '#ff8aa8');
        const crush = e.hp * sp.crushPct! * (e.isBoss ? 0.35 : 1);
        applyDamage(S, e, st.dmg * mult * (e.id === p.id ? 1 : 0.72), g, {
          silent: e.id !== p.id,
          execPct: sp.execPct,
          execBoss: sp.execBoss,
        });
        if (!e.dead) applyDamage(S, e, crush, g, { fractional: true, pure: true, silent: true });
      });
      if (g.shotsFired % 3 === 0) {
        S.zones.push({
          kind: 'doomstorm',
          x: p.x,
          y: p.y,
          r: sp.cloudR!,
          life: sp.cloudDur!,
          maxLife: sp.cloudDur!,
          zapT: 0.12,
          zapDmg: sp.cloudZapDmg! * st.m,
          slow: sp.slow,
          stunT: 0.4,
          mirrorPct: sp.mirrorPct,
          mirrorDur: sp.mirrorDur,
          mirrorRad: sp.mirrorRad,
          mirrorBase: sp.mirrorBase! * st.m,
          tower: g,
        });
      }
    } else if (sp.id === 'celestial_arbiter') {
      const { isCrit, dmg } = rollCrit(p);
      spawnBeam(S, {
        x1: gx,
        y1: gy,
        z1: gz + 0.25,
        x2: p.x,
        y2: p.y,
        z2: pz,
        col: '#ffe58f',
        core: '#ffffff',
        w: isCrit ? 4.4 : 3.0,
        life: 0.28,
        maxLife: 0.28,
      });
      if (isCrit) spawnPillar(S, p.x, p.y, '#ffe89e', 0.9, 0.38);
      addShred(S, p, sp.shred!, 6.0);
      applyDamage(S, p, dmg, g, { isCrit });
      spawnRing(S, p.x, p.y, '#ffe599', isCrit ? 2.2 : 1.2, 0.34);
      const vis = new Set<number>([p.id]);
      let cur = p;
      let cDmg = dmg * 0.65;
      for (let h = 1; h < (sp.chain || 5); h++) {
        const next = findNearestUnvisited(S, cur.x, cur.y, 4.0, vis);
        if (!next) break;
        vis.add(next.id);
        spawnBeam(S, {
          x1: cur.x,
          y1: cur.y,
          z1: cur.fly ? 1.65 : 0.4,
          x2: next.x,
          y2: next.y,
          z2: next.fly ? 1.65 : 0.4,
          col: '#a4d4ff',
          core: '#ffffff',
          w: 2.1,
          life: 0.26,
          maxLife: 0.26,
          jagged: true,
        });
        addShred(S, next, sp.shred!, 6.0);
        applyDamage(S, next, cDmg, g, { silent: true });
        cDmg *= 0.9;
        cur = next;
      }
    } else if (sp.id === 'chrono_weaver') {
      for (const t of targets) {
        S.shots.push({
          x: gx,
          y: gy,
          z: gz,
          target: t,
          tx: t.x,
          ty: t.y,
          tz: t.fly ? 1.65 : 0.4,
          speed: 20,
          col: '#a6fff5',
          trail: '#52e8d6',
          size: 4.4,
          tower: g,
          dmg: st.dmg,
          kind: 'chrono_weaver',
        });
      }
      if (g.shotsFired % 4 === 0) {
        S.zones.push({
          kind: 'timewarp',
          x: p.x,
          y: p.y,
          r: 2.6,
          life: 1.5,
          maxLife: 1.5,
          dps: st.dmg * 0.85,
          slow: 0.55,
          tower: g,
        });
        spawnRune(S, p.x, p.y, 2.6, '#7efce8', 1.1);
        forEachEnemyInRadius(S, p.x, p.y, 2.6, e => {
          rewindEnemy(S, e, sp.rewindDist!);
        });
      }
    } else if (sp.id === 'genesis_omniprism') {
      const { isCrit, dmg } = rollCrit(p);
      const cols = ['#8ff5ff', '#ffe28a', '#ff8fb8', '#a3ffcf'];
      const col = cols[g.shotsFired % 4];
      spawnPillar(S, p.x, p.y, col, isCrit ? 1.45 : 0.95, 0.48);
      spawnBeam(S, {
        x1: gx,
        y1: gy,
        z1: gz + 0.35,
        x2: p.x,
        y2: p.y,
        z2: pz,
        col,
        core: '#ffffff',
        w: isCrit ? 4.8 : 3.4,
        life: 0.3,
        maxLife: 0.3,
      });
      spawnRing(S, p.x, p.y, col, sp.splashR!, 0.42);
      forEachEnemyInRadius(S, p.x, p.y, sp.splashR!, e => {
        addShred(S, e, sp.shred!, 6.5);
        applyDamage(S, e, dmg * (e.id === p.id ? 1 : 0.62), g, {
          isCrit: isCrit && e.id === p.id,
          silent: e.id !== p.id,
        });
      });
      const vis = new Set<number>([p.id]);
      let cur = p;
      let cDmg = dmg * 0.62;
      for (let h = 1; h < (sp.chain || 6); h++) {
        const next = findNearestUnvisited(S, cur.x, cur.y, 4.6, vis);
        if (!next) break;
        vis.add(next.id);
        spawnBeam(S, {
          x1: cur.x,
          y1: cur.y,
          z1: cur.fly ? 1.65 : 0.4,
          x2: next.x,
          y2: next.y,
          z2: next.fly ? 1.65 : 0.4,
          col: cols[(h + g.shotsFired) % 4],
          core: '#ffffff',
          w: 2.3,
          life: 0.28,
          maxLife: 0.28,
          jagged: true,
        });
        addShred(S, next, sp.shred!, 6.5);
        applyDamage(S, next, cDmg, g, { silent: true });
        cDmg *= 0.92;
        cur = next;
      }
      if (g.shotsFired % (sp.rainEvery || 4) === 0) {
        S.enemies
          .filter(e => !e.dead)
          .slice(0, 12)
          .forEach((v, idx) => {
            spawnPillar(S, v.x, v.y, cols[idx % 4], 0.55, 0.34);
            applyDamage(S, v, st.dmg * 0.85, g, { pure: true, silent: true });
          });
      }
    } else if (sp.id === 'emerald_tempest') {
      for (const t of targets) {
        S.shots.push({
          x: gx,
          y: gy,
          z: gz,
          target: t,
          tx: t.x,
          ty: t.y,
          tz: t.fly ? 1.65 : 0.4,
          speed: 19.5,
          col: '#c9ffeb',
          trail: '#30ce94',
          size: 4.2,
          tower: g,
          dmg: st.dmg,
          kind: 'emerald_tempest',
        });
      }
    } else {
      S.shots.push({
        x: gx,
        y: gy,
        z: gz,
        target: p,
        tx: p.x,
        ty: p.y,
        tz: pz,
        speed: sp.solarMeteor ? 13.0 : 15.0,
        col: sp.hi,
        trail: sp.hex,
        size: sp.solarMeteor ? 7.2 : 5.4,
        tower: g,
        dmg: st.dmg,
        kind: sp.id,
      });
    }
    return true;
  }

  // Base Gems (10 elements)
  const E = ELEMENTS[g.elem!];
  const targets = acquireTargets(S, g, st.range, g.elem === 'emerald' ? E.multi![g.q] : 1);
  if (!targets.length) return false;
  g.recoil = 1;

  if (E.instant) {
    const t = targets[0];
    const { isCrit, dmg } = rollCrit(t);
    spawnBeam(S, {
      x1: gx,
      y1: gy,
      z1: gz,
      x2: t.x,
      y2: t.y,
      z2: t.fly ? 1.65 : 0.4,
      col: E.hex,
      core: E.hi,
      w: 1.6 + g.q * 0.35,
      life: 0.17,
      maxLife: 0.17,
    });
    addShred(S, t, E.shred![g.q], E.shredT!);
    applyDamage(S, t, dmg, g, { isCrit });
    spawnShards(S, t.x, t.y, t.fly ? 1.65 : 0.4, E.hi, 3);
    return true;
  }

  if (g.elem === 'pearl') {
    const t = targets[0];
    spawnBeam(S, {
      x1: gx,
      y1: gy,
      z1: gz,
      x2: t.x,
      y2: t.y,
      z2: t.fly ? 1.65 : 0.4,
      col: E.hex,
      core: '#ffffff',
      w: 1.7 + g.q * 0.3,
      life: 0.19,
      maxLife: 0.19,
    });
    doRicochet(S, g, st, t, {
      bounces: E.bounces![g.q],
      bounceGrow: E.bounceGrow,
      col: E.hex,
      lunarCrit: E.lunarCrit,
    });
    return true;
  }

  for (const t of targets) {
    S.shots.push({
      x: gx,
      y: gy,
      z: gz,
      target: t,
      tx: t.x,
      ty: t.y,
      tz: t.fly ? 1.65 : 0.4,
      speed: E.projV,
      col: E.hi,
      trail: E.hex,
      size: 3.1 + g.q * 0.55,
      tower: g,
      dmg: st.dmg,
      kind: g.elem!,
    });
  }
  return true;
}

function onShotImpact(S: GameState, p: ProjectileVfx): void {
  const g = p.tower;
  const st = gemStat(S, g);
  const t = p.target && !p.target.dead ? p.target : null;
  const critChance = Math.min(0.99, st.critC + (t && t.lunarT > 0 ? t.lunarCrit : 0));
  const isCrit = combatRnd(S) < critChance;
  const dmg = isCrit ? p.dmg * st.critX : p.dmg;

  if (
    p.kind === 'amber_guillotine' ||
    p.kind === 'molten_amber_vault' ||
    p.kind === 'solar_amber_dynasty'
  ) {
    const sp = SPECIALS[p.kind];
    spawnRing(S, p.tx, p.ty, sp.ringCol, sp.splashR!, 0.38);
    spawnShards(S, p.tx, p.ty, 0.4, sp.hi, sp.tier === 'mythic' ? 14 : 9);
    if (sp.tier === 'mythic') {
      addDecal(S, p.tx, p.ty, sp.splashR! * 0.78, 'scorch');
      S.shake = Math.max(S.shake, 3.5);
    }
    forEachEnemyInRadius(S, p.tx, p.ty, sp.splashR!, e => {
      if (sp.midasMult) addMidas(S, e, sp.midasMult, 6.5, sp.bossCoin || 0);
      if (sp.shred) addShred(S, e, sp.shred, 5.5);
      if (sp.slow) addSlow(e, sp.slow, 2.5, g);
      if (sp.burnDps) {
        e.burnDps = Math.max(e.burnDps, sp.burnDps * st.m * st.techDot);
        e.burnT = Math.max(e.burnT, 3.8);
        e.burnTower = g;
      }
      const fd = dmg * execMult(e, sp.execScale || 0) * (e === t ? 1 : 0.72);
      applyDamage(S, e, fd, g, {
        isCrit: isCrit && e === t,
        silent: e !== t,
        execPct: sp.execPct || 0,
        execBoss: sp.execBoss,
      });
    });
    return;
  }

  if (p.kind === 'obsidian_hammer') {
    const sp = SPECIALS.obsidian_hammer;
    spawnRing(S, p.tx, p.ty, '#c99cff', sp.splashR!, 0.38);
    spawnShards(S, p.tx, p.ty, 0.4, '#e0c7ff', 12);
    S.shake = Math.max(S.shake, 3.0);
    forEachEnemyInRadius(S, p.tx, p.ty, sp.splashR!, e => {
      addStun(e, sp.stunT!);
      addShred(S, e, sp.shred!, 5.0);
      const crush = e.hp * sp.crushPct! * (e.isBoss ? 0.38 : 1);
      applyDamage(S, e, dmg * (e === t ? 1 : 0.72), g, {
        isCrit: isCrit && e === t,
        silent: e !== t,
      });
      if (!e.dead) applyDamage(S, e, crush, g, { fractional: true, pure: true, silent: true });
    });
    return;
  }

  if (p.kind === 'solar_cataclysm') {
    const sp = SPECIALS.solar_cataclysm;
    spawnPillar(S, p.tx, p.ty, '#ffb84d', 1.35, 0.46);
    spawnRing(S, p.tx, p.ty, '#ff9838', Math.min(1.6, sp.splashR!), 0.48);
    addDecal(S, p.tx, p.ty, sp.splashR! * 0.85, 'scorch');
    spawnShards(S, p.tx, p.ty, 0.5, '#ffe082', 16);
    S.shake = Math.max(S.shake, 4.5);
    S.zones.push({
      kind: 'solar',
      x: p.tx,
      y: p.ty,
      r: sp.splashR! * 0.85,
      life: sp.zoneDur!,
      maxLife: sp.zoneDur!,
      dps: sp.burnDps! * st.m,
      shred: sp.shred,
      tower: g,
    });
    forEachEnemyInRadius(S, p.tx, p.ty, sp.splashR!, e => {
      addShred(S, e, sp.shred!, 5.5);
      applyDamage(S, e, dmg * (e === t ? 1 : 0.72), g, {
        isCrit: isCrit && e === t,
        silent: e !== t,
      });
    });
    return;
  }

  if (p.kind === 'magma_heart') {
    const sp = SPECIALS.magma_heart;
    spawnRing(S, p.tx, p.ty, '#f29555', sp.splashR!, 0.38);
    addDecal(S, p.tx, p.ty, sp.splashR! * 0.72, 'scorch');
    spawnShards(S, p.tx, p.ty, 0.35, '#ffbe78', 10);
    S.shake = Math.max(S.shake, 2.2);
    forEachEnemyInRadius(S, p.tx, p.ty, sp.splashR!, e => {
      e.burnDps = Math.max(e.burnDps, sp.burnDps! * st.m * st.techDot);
      e.burnT = Math.max(e.burnT, 3.5);
      e.burnTower = g;
      applyDamage(S, e, dmg * (e === t ? 1 : 0.72), g, {
        isCrit: isCrit && e === t,
        silent: e !== t,
      });
    });
    return;
  }

  if (p.kind === 'plague_crown') {
    const sp = SPECIALS.plague_crown;
    spawnRing(S, p.tx, p.ty, '#a974eb', sp.splashR!, 0.35);
    addDecal(S, p.tx, p.ty, sp.splashR! * 0.65, 'acid');
    spawnShards(S, p.tx, p.ty, 0.35, '#8ee8be', 8);
    const pm: PlagueMark = {
      dps: sp.poisonDps! * st.m,
      burst: sp.deathBurst! * st.m,
      tower: g,
      col: '#b07ff0',
    };
    forEachEnemyInRadius(S, p.tx, p.ty, sp.splashR!, e => {
      addPoison(S, e, sp.poisonDps! * st.m, 4.8, g, pm);
      applyDamage(S, e, dmg, g, { isCrit: isCrit && e === t, silent: e !== t });
    });
    return;
  }

  if (p.kind === 'emerald_tempest' || p.kind === 'chrono_weaver') {
    const sp = SPECIALS[p.kind];
    if (t) {
      if (sp.slow) addSlow(t, sp.slow, 1.5, g);
      applyDamage(S, t, dmg * (t.fly ? sp.airBonus || 1.85 : 1), g, { isCrit });
    }
    spawnShards(S, p.tx, p.ty, p.tz, sp.hi, 4);
    return;
  }

  const E = ELEMENTS[g.elem!];
  const q = g.q;
  if (p.kind === 'ruby') {
    const rad = E.splashR![q];
    spawnRing(S, p.tx, p.ty, E.hi, rad, 0.28);
    addDecal(S, p.tx, p.ty, rad * 0.6, 'scorch');
    spawnShards(S, p.tx, p.ty, 0.3, E.hi, 5);
    forEachEnemyInRadius(S, p.tx, p.ty, rad, e => {
      applyDamage(S, e, dmg * (e.fly ? 0.8 : 1) * (e === t ? 1 : E.splashK!), g, {
        isCrit: isCrit && e === t,
        silent: e !== t,
      });
    });
  } else if (p.kind === 'sapphire') {
    const rad = E.splashR ? E.splashR[q] : 1.0;
    addDecal(S, p.tx, p.ty, rad * 0.72, 'frost');
    spawnRing(S, p.tx, p.ty, E.hi, rad, 0.24);
    forEachEnemyInRadius(S, p.tx, p.ty, rad, e => {
      addSlow(e, E.slow![q], E.slowT!, g);
      applyDamage(S, e, dmg * (e === t ? 1 : E.splashK || 0.45), g, {
        isCrit: isCrit && e === t,
        silent: e !== t,
      });
    });
  } else if (p.kind === 'emerald') {
    if (t) applyDamage(S, t, dmg * (t.fly ? 1.45 : 1), g, { isCrit });
    spawnShards(S, p.tx, p.ty, p.tz, E.hi, 3);
  } else if (p.kind === 'amethyst') {
    if (t) {
      addPoison(S, t, E.poisonDps![q] * st.m, E.poisonT!, g);
      addDecal(S, p.tx, p.ty, 0.65, 'acid');
      applyDamage(S, t, dmg, g, { isCrit });
    }
    spawnRing(S, p.tx, p.ty, E.hi, 0.52, 0.2);
  } else if (p.kind === 'opal') {
    if (t) applyDamage(S, t, dmg, g, { isCrit });
    spawnRing(S, p.tx, p.ty, E.hi, 0.6, 0.2);
  } else if (p.kind === 'amber') {
    if (t) {
      addMidas(S, t, E.midasMult![q], 5.0);
      applyDamage(S, t, dmg * execMult(t, E.execScale![q]), g, { isCrit });
    }
    spawnRing(S, p.tx, p.ty, E.hi, 0.75, 0.22);
  } else if (p.kind === 'onyx') {
    if (t) {
      const crush = t.hp * E.crushPct![q] * (t.isBoss ? 0.45 : 1);
      applyDamage(S, t, dmg, g, { isCrit });
      if (!t.dead) applyDamage(S, t, crush, g, { fractional: true, pure: true, silent: true });
      if (!t.dead && combatRnd(S) < E.stunC![q]) addStun(t, E.stunT![q]);
    }
    spawnRing(S, p.tx, p.ty, '#b599e6', 0.85, 0.24);
  } else if (p.kind === 'diamond') {
    if (t) {
      applyDamage(S, t, dmg, g, { isCrit });
      if (isCrit) spawnRing(S, p.tx, p.ty, '#ffffff', 0.95, 0.26);
    }
  }
}

export function freezeEndSnapshot(S: GameState, win: boolean): void {
  const top = keptGems(S).sort((a, b) => b.dmg - a.dmg)[0];
  S.endSnapshot = {
    win,
    diffName: ECO.diff[S.diff].name,
    guardianName: GUARDIANS[S.run.guardian].name,
    wave: S.wave,
    maxSteps: S.maxSteps,
    totalDmg: S.totalDmg,
    miners: S.miners,
    minerEffLv: S.minerEffLv,
    legCount: S.legCount,
    mythCount: S.mythCount,
    eternalCount: S.eternalCount,
    immortalCount: S.immortalCount,
    topTowerName: top ? gemStat(S, top).name : '无',
    earnedGold: S.earnedGold,
  };
}

export function stepSim(S: GameState, dt: number): boolean {
  let stateChanged = false;
  S.time += dt;
  if (S.shake > 0) S.shake = Math.max(0, S.shake - dt * 28);
  if (S.flashAlpha > 0) S.flashAlpha = Math.max(0, S.flashAlpha - dt * 1.6);
  if (S.overdriveT > 0) S.overdriveT = Math.max(0, S.overdriveT - dt);
  const cooldown = dt * (1 + 0.25 * (S.field.global.glass || 0));
  S.decreeT = Math.max(0, S.decreeT - dt);
  S.decreeCd = Math.max(0, S.decreeCd - cooldown);
  if (S.phase === 'COMBAT') S.soulCd = Math.max(0, S.soulCd - dt);
  if (S.spellCd.overdrive > 0) S.spellCd.overdrive = Math.max(0, S.spellCd.overdrive - cooldown);
  if (S.spellCd.orbital > 0) S.spellCd.orbital = Math.max(0, S.spellCd.orbital - cooldown);
  if (S.spellCd.singularity > 0) S.spellCd.singularity = Math.max(0, S.spellCd.singularity - cooldown);

  const qSpeedMul = 1 + Math.min(2.2, S.minerEffLv * 0.04);
  for (const d of S.quarryDrones) {
    d.phase = (d.phase + d.speed * qSpeedMul * dt) % 1;
    d.carrying = d.phase > 0.52;
    if (d.phase > 0.44 && d.phase < 0.54) {
      d.sparkT += dt;
      if (d.sparkT > 0.16) {
        d.sparkT = 0;
        spawnShards(S, -4.0, d.lane, 0.3, S.minerEffLv >= 30 ? '#c490ff' : S.minerEffLv >= 10 ? '#8ff5ff' : '#f6d67a', 2);
      }
    }
  }
  stepDrones(S, dt);

  if (S.phase === 'COMBAT') {
    const keptAnim = keptGemsFast(S);
    const spinMul = S.overdriveT > 0 ? 1.8 : 1;
    for (let i = 0; i < keptAnim.length; i++) {
      const c = keptAnim[i];
      if (c.dropAnim > 0) c.dropAnim = Math.max(0, c.dropAnim - dt * 4.5);
      if (c.recoil > 0) c.recoil = Math.max(0, c.recoil - dt * 8);
      if (c.suppressedT && c.suppressedT > 0) c.suppressedT = Math.max(0, c.suppressedT - dt);
      c.spin += dt * (c.specId ? 0.95 : c.q >= 3 ? 0.55 : 0.18) * spinMul;
    }
  } else {
    for (let i = 0; i < CELLS; i++) {
      const c = S.cells[i];
      if (c?.type === 'GEM') {
        if (c.dropAnim > 0) c.dropAnim = Math.max(0, c.dropAnim - dt * 4.5);
        if (c.recoil > 0) c.recoil = Math.max(0, c.recoil - dt * 8);
        c.spin += dt * (c.specId ? 0.95 : c.q >= 3 ? 0.55 : 0.18) * (S.overdriveT > 0 ? 1.8 : 1);
      }
    }
  }

  for (let i = S.beams.length - 1; i >= 0; i--) {
    S.beams[i].life -= dt;
    if (S.beams[i].life <= 0) S.beams.splice(i, 1);
  }
  for (let i = S.pillars.length - 1; i >= 0; i--) {
    S.pillars[i].life -= dt;
    if (S.pillars[i].life <= 0) S.pillars.splice(i, 1);
  }
  for (let i = S.runes.length - 1; i >= 0; i--) {
    S.runes[i].life -= dt;
    if (S.runes[i].life <= 0) S.runes.splice(i, 1);
  }
  for (let i = S.rings.length - 1; i >= 0; i--) {
    S.rings[i].life -= dt;
    if (S.rings[i].life <= 0) S.rings.splice(i, 1);
  }
  for (let i = S.decals.length - 1; i >= 0; i--) {
    S.decals[i].life -= dt;
    if (S.decals[i].life <= 0) S.decals.splice(i, 1);
  }
  for (let i = S.floats.length - 1; i >= 0; i--) {
    const f = S.floats[i];
    f.z += dt * 1.15;
    f.life -= dt;
    if (f.life <= 0) S.floats.splice(i, 1);
  }
  for (let i = S.shards.length - 1; i >= 0; i--) {
    const p = S.shards[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z = Math.max(0, p.z + p.vz * dt);
    p.vz -= 7.5 * dt;
    if (p.z <= 0.02) {
      p.vx *= 0.65;
      p.vy *= 0.65;
      p.vz = Math.abs(p.vz) * 0.25;
    }
    p.life -= dt;
    if (p.life <= 0) S.shards.splice(i, 1);
  }

  if (S.phase !== 'COMBAT') return false;

  rebuildEnemyGrid(S.enemies);

  for (let i = S.zones.length - 1; i >= 0; i--) {
    const z = S.zones[i];
    z.life -= dt;
    if (z.kind === 'storm' || z.kind === 'doomstorm') {
      const isDoom = z.kind === 'doomstorm';
      let near: EnemyUnit | null = null;
      let bdSq = 99 * 99;
      for (let ei = 0; ei < S.enemies.length; ei++) {
        const e = S.enemies[ei];
        if (!e.dead) {
          const dx = e.x - z.x;
          const dy = e.y - z.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < bdSq) {
            bdSq = d2;
            near = e;
          }
        }
      }
      if (near && bdSq > 0.0625) {
        const bd = Math.sqrt(bdSq);
        z.x += ((near.x - z.x) / bd) * Math.min(bd, 2.5 * dt);
        z.y += ((near.y - z.y) / bd) * Math.min(bd, 2.5 * dt);
      }
      z.zapT = (z.zapT || 0) - dt;
      if (z.zapT <= 0) {
        z.zapT = isDoom ? 0.22 : 0.25;
        const victims: EnemyUnit[] = [];
        forEachEnemyInRadius(S, z.x, z.y, z.r, e => {
          victims.push(e);
        });
        if (victims.length) {
          Sound.stormZap();
          for (let k = 0; k < Math.min(isDoom ? 2 : 1, victims.length); k++) {
            const v = victims[(combatRnd(S) * victims.length) | 0];
            spawnBeam(S, {
              x1: z.x + (combatRnd(S) - 0.5) * 0.8,
              y1: z.y + (combatRnd(S) - 0.5) * 0.8,
              z1: 2.35,
              x2: v.x,
              y2: v.y,
              z2: v.fly ? 1.65 : 0.4,
              col: isDoom ? '#ff5989' : '#85d6ff',
              core: '#ffffff',
              w: isDoom ? 2.5 : 2.0,
              life: 0.16,
              maxLife: 0.16,
              jagged: true,
            });
            if (z.slow) addSlow(v, z.slow, 1.4, z.tower);
            if (z.stunT && combatRnd(S) < 0.42) addStun(v, z.stunT);
            if (z.mirrorPct && z.tower) addMirror(v, z.mirrorPct, z.mirrorDur!, z.mirrorRad!, z.mirrorBase!, z.tower);
            applyDamage(S, v, z.zapDmg || 50, z.tower, { pure: isDoom, silent: true });
          }
        }
      }
    } else {
      forEachEnemyInRadius(S, z.x, z.y, z.r, (e) => {
        if (z.slow) addSlow(e, z.slow, 0.35, z.tower);
        if (z.shred) addShred(S, e, z.shred, 1.5);
        if (z.amp) addAmp(e, z.amp, 0.45);
        if (z.pull && !e.isBoss && !e.fly && e.unstoppable <= 0) {
          e.dist = Math.max(0, e.dist - 1.4 * dt);
        }
        if (z.dps) applyDamage(S, e, z.dps * dt, z.tower, { pure: z.kind !== 'solar', silent: true });
      });
    }
    if (z.life <= 0) {
      if (z.implosion) {
        spawnRing(S, z.x, z.y, z.kind === 'oblivion' ? '#d49eff' : '#8fd8ff', z.r * 1.25, 0.45);
        spawnShards(S, z.x, z.y, 0.4, '#d9bdff', 14);
        forEachEnemyInRadius(S, z.x, z.y, z.r * 1.15, e => {
          applyDamage(S, e, z.implosion!, z.tower, { pure: true, silent: true });
        });
      }
      S.zones.splice(i, 1);
    }
  }

  S.combatTime += dt;
  while (S.queue.length && S.queue[0].t <= S.combatTime) spawnEnemy(S, S.queue.shift()!);
  const pathCells = S.route!.cells;

  for (let i = S.enemies.length - 1; i >= 0; i--) {
    const e = S.enemies[i];
    if (e.dead) {
      S.enemies.splice(i, 1);
      continue;
    }
    e.age += dt;
    e.reflectCd = Math.max(0, e.reflectCd - dt);
    e.invulnerable = Math.max(0, e.invulnerable - dt);
    if (e.unstoppable > 0) {
      e.unstoppable -= dt;
      if (e.unstoppable <= 0) e.resolve = 0;
    } else e.resolve = Math.max(0, e.resolve - dt * 0.045);
    const rate = fractionRate(e);
    e.budget = Math.min(e.maxHp * rate * 0.45, e.budget + e.maxHp * rate * dt);
    if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt * 6.5);
    if (e.slowT > 0) {
      e.slowT -= dt;
      if (e.slowT <= 0) e.slow = 0;
    }
    if (e.stunT > 0) e.stunT = Math.max(0, e.stunT - dt);
    if (e.stunImmT > 0) e.stunImmT = Math.max(0, e.stunImmT - dt);
    if (e.shredT > 0) {
      e.shredT -= dt;
      if (e.shredT <= 0) e.shred = 0;
    }
    if (e.ampT > 0) {
      e.ampT -= dt;
      if (e.ampT <= 0) e.amp = 0;
    }
    if (e.lunarT > 0) {
      e.lunarT -= dt;
      if (e.lunarT <= 0) e.lunarCrit = 0;
    }
    if (e.midasT > 0) {
      e.midasT -= dt;
      if (e.midasT <= 0) e.midasMult = 0;
    }
    if (e.bossCoinCd > 0) e.bossCoinCd = Math.max(0, e.bossCoinCd - dt);
    if (e.eclipseT > 0) {
      e.eclipseT -= dt;
      if (e.eclipseT <= 0) e.eclipseStacks = 0;
    }
    if (e.rewindCd > 0) e.rewindCd -= dt;
    if (e.kbCd > 0) e.kbCd -= dt;
    if (e.shatterCd > 0) e.shatterCd = Math.max(0, e.shatterCd - dt);
    if (e.conductCd > 0) e.conductCd = Math.max(0, e.conductCd - dt);
    if (e.pierceCd > 0) e.pierceCd = Math.max(0, e.pierceCd - dt);
    if (e.collapseCd > 0) e.collapseCd = Math.max(0, e.collapseCd - dt);
    if (e.wallTickCd > 0) e.wallTickCd = Math.max(0, e.wallTickCd - dt);
    if (e.tempArmorT > 0) {
      e.tempArmorT -= dt;
      if (e.tempArmorT <= 0) e.tempArmor = 0;
    }
    if (e.hasteT > 0) e.hasteT = Math.max(0, e.hasteT - dt);

    // Phase 2: Differentiated Boss Signature Skills (active combat timer, preserves phase-transition invariants)
    if (e.isBoss && !e.dead && e.invulnerable <= 0) {
      e.bossAbilityCd -= dt;
      if (e.bossAbilityCd <= 0) {
        const sig = bossSignatureForWave(S.wave);
        e.bossAbilityCd = sig.cd;
        if (sig.id === 'colossus') {
          e.tempArmor = 8;
          e.tempArmorT = 3.0;
          const keptList = keptGemsFast(S);
          let nearest: GemCell | null = null;
          let bestD2 = 49;
          for (let ti = 0; ti < keptList.length; ti++) {
            const g = keptList[ti];
            const dx = gxOf(g.c) + 0.5 - e.x;
            const dy = gyOf(g.c) + 0.5 - e.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < bestD2) {
              bestD2 = d2;
              nearest = g;
            }
          }
          if (nearest) {
            nearest.cd = Math.max(nearest.cd, 0.7);
            spawnBeam(S, {
              x1: e.x, y1: e.y, z1: 1.0,
              x2: gxOf(nearest.c) + 0.5, y2: gyOf(nearest.c) + 0.5, z2: 0.9,
              col: '#ffb86b', core: '#ffffff', w: 2.4, life: 0.28, maxLife: 0.28,
            });
          }
          spawnRing(S, e.x, e.y, '#ffb86b', 2.4, 0.42);
        } else if (sig.id === 'arbiter') {
          const maxD = pathCells.length - 1;
          e.dist = Math.min(maxD - 1.5, e.dist + 2.2);
          e.slow = 0;
          e.slowT = 0;
          spawnPillar(S, e.x, e.y, '#c98aff', 1.4, 0.45);
          spawnRing(S, e.x, e.y, '#c98aff', 2.2, 0.4);
        } else if (sig.id === 'starwatcher') {
          e.shield = (e.shield || 0) + Math.round(e.maxHp * 0.06);
          forEachEnemyInRadius(S, e.x, e.y, 3.2, o => {
            if (!o.isBoss) o.hasteT = Math.max(o.hasteT, 1.8);
          });
          spawnRing(S, e.x, e.y, '#6ce8ff', 3.2, 0.45);
        } else {
          // primordial: polarity armor + suppress nearby towers' fire rate by 20% for 2.5s
          e.tempArmor = 10;
          e.tempArmorT = 2.5;
          const keptList = keptGemsFast(S);
          for (let ti = 0; ti < keptList.length; ti++) {
            const g = keptList[ti];
            const dx = gxOf(g.c) + 0.5 - e.x;
            const dy = gyOf(g.c) + 0.5 - e.y;
            if (dx * dx + dy * dy <= 4.5 * 4.5) {
              g.suppressedT = Math.max(g.suppressedT || 0, 2.5);
            }
          }
          spawnRing(S, e.x, e.y, '#ff6e94', 4.5, 0.48);
          spawnRing(S, e.x, e.y, '#c98aff', 2.6, 0.36);
        }
        if (S.floats.length < 48) {
          S.floats.push({
            x: e.x,
            y: e.y,
            z: 1.75,
            text: `${sig.icon} ${sig.name}!`,
            col: sig.col,
            life: 1.0,
            maxLife: 1.0,
            big: true,
          });
        }
      }
    }

    if (e.mirrorMark) {
      e.mirrorMark.t -= dt;
      if (e.mirrorMark.t <= 0) detonateMirror(S, e);
    }
    if (e.dead) {
      S.enemies.splice(i, 1);
      continue;
    }

    // Rule-bending relic: Elemental Walls (废石点睛) apply residual elemental debuffs to adjacent ground enemies
    if (S.run.ranks.elem_wall > 0 && !e.fly && e.wallTickCd <= 0) {
      const ex = Math.max(0, Math.min(N - 1, e.x | 0));
      const ey = Math.max(0, Math.min(N - 1, e.y | 0));
      const rank = S.run.ranks.elem_wall;
      let triggered = false;
      const dirs: [number, number][] = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      for (let d = 0; d < 4; d++) {
        const nx = ex + dirs[d][0];
        const ny = ey + dirs[d][1];
        if (nx < 0 || nx >= N || ny < 0 || ny >= N) continue;
        const cell = S.cells[at(nx, ny)];
        if (cell?.type !== 'WALL' || !cell.elem) continue;
        triggered = true;
        switch (cell.elem) {
          case 'sapphire':
            addSlow(e, Math.min(0.45, 0.22 + 0.08 * (rank - 1)), 1.4, null);
            break;
          case 'amethyst':
            addPoison(S, e, (12 + S.wave * 3.2) * rank, 3.0, null);
            break;
          case 'ruby': {
            const bDps = (14 + S.wave * 3.5) * rank;
            if (bDps >= e.burnDps || e.burnT <= 0) {
              e.burnDps = bDps;
              e.burnT = Math.max(e.burnT, 2.2);
              e.burnTower = null;
            }
            break;
          }
          case 'topaz':
          case 'emerald':
            addShred(S, e, 5 + 3 * rank, 3.0);
            break;
          case 'pearl':
            addLunar(e, 0.14 + 0.06 * (rank - 1), 2.8);
            break;
          case 'onyx':
          case 'diamond':
            addAmp(e, 0.1 + 0.05 * (rank - 1), 2.2);
            break;
          case 'amber':
          case 'opal':
            addMidas(S, e, 0.25 + 0.12 * (rank - 1), 3.0);
            break;
        }
      }
      if (triggered) {
        e.wallTickCd = 1.05;
        if (S.effects > 0 && S.rings.length < 36) {
          spawnRing(S, e.x, e.y, '#9be8ff', 0.72, 0.22);
        }
      }
    }

    if (e.regen && e.hp < e.maxHp) {
      e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.032 * (e.poisons.length > 0 ? 0.2 : 1) * dt);
    }
    if (e.burnT > 0) {
      e.burnT -= dt;
      applyDamage(S, e, e.burnDps * dt, e.burnTower, { pure: true, silent: true });
      if (e.dead) {
        S.enemies.splice(i, 1);
        continue;
      }
    }
    for (let p = e.poisons.length - 1; p >= 0; p--) {
      const po = e.poisons[p];
      applyDamage(S, e, po.dps * dt, po.tower, { pure: true, silent: true });
      po.t -= dt;
      if (po.t <= 0) e.poisons.splice(p, 1);
      if (e.dead) break;
    }
    if (e.dead) {
      S.enemies.splice(i, 1);
      continue;
    }

    if (e.stunT <= 0) {
      const hasteMul = e.hasteT > 0 ? 1.3 : 1;
      e.dist +=
        e.speed *
        (1 - e.slow) *
        dt *
        hasteMul *
        (e.trait === 'rush' && e.age % 5 < 1 ? 2.5 : 1);
    }
    let leaked = false;
    if (e.fly) {
      const air = stateAirSeg(S);
      if (e.dist >= air.len) leaked = true;
      else {
        let seg = 1;
        while (seg < 3 && e.dist > air.cum[seg]) seg++;
        const a = air.pts[seg - 1];
        const b = air.pts[seg];
        const f = (e.dist - air.cum[seg - 1]) / (air.cum[seg] - air.cum[seg - 1]);
        e.x = a[0] + (b[0] - a[0]) * f;
        e.y = a[1] + (b[1] - a[1]) * f;
        e.ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        e.left = air.len - e.dist;
      }
    } else {
      const maxD = pathCells.length - 1;
      if (e.dist >= maxD) leaked = true;
      else {
        const idx = e.dist | 0;
        const frac = e.dist - idx;
        const ca = pathCells[idx];
        const cb = pathCells[idx + 1];
        const ax = gxOf(ca) + 0.5;
        const ay = gyOf(ca) + 0.5;
        const bx = gxOf(cb) + 0.5;
        const by = gyOf(cb) + 0.5;
        e.x = ax + (bx - ax) * frac;
        e.y = ay + (by - ay) * frac;
        e.ang = Math.atan2(by - ay, bx - ax);
        e.left = maxD - e.dist;
      }
    }

    if (leaked) {
      e.dead = true;
      S.enemies.splice(i, 1);
      if (S.field.global.soul && S.soulCd <= 0) {
        S.soulCd = 40 / S.field.global.soul;
        S.report.blocked++;
        spawnRing(S, e.x, e.y, '#ff99ce', 1.2, 0.5);
        pushToast(S, '灵魂圣殿抵消一次漏怪', 'good');
        continue;
      }
      const loss = e.isBoss ? Math.max(1, Math.ceil(e.leak * (e.hp / e.maxHp))) : e.leak;
      S.report.leaked++;
      S.report.lost += Math.min(loss, S.lives);
      S.lives = Math.max(0, S.lives - loss);
      S.shake = Math.max(S.shake, e.isBoss ? 12 : 4);
      Sound.leak();
      const endWp = stateWaypoints(S)[3];
      spawnRing(S, endWp.x + 0.5, endWp.y + 0.5, '#e35d6a', 2.0, 0.45);
      S.floats.push({
        x: endWp.x + 0.5,
        y: endWp.y + 0.5,
        z: 1.0,
        text: `−${loss} 命`,
        col: '#ff8a94',
        life: 1.0,
        maxLife: 1.0,
        big: true,
      });
      if (S.lives <= 0) {
        pendingEchoTowers.clear();
        S.phase = 'DEFEAT';
        S.enemies = [];
        S.queue = [];
        S.shots = [];
        S.zones = [];
        Sound.end(false);
        freezeEndSnapshot(S, false);
        return true;
      }
    }
  }

  // Rebuild 23x23 spatial grid after movement for fast tower targeting & projectile splashes
  rebuildEnemyGrid(S.enemies);

  const keptCombat = keptGemsFast(S);
  const hasEnemies = S.enemies.length > 0;
  for (let i = 0; i < keptCombat.length; i++) {
    const g = keptCombat[i];
    if (g.cd > 0) g.cd -= dt;
    if (g.cd <= 0 && hasEnemies) {
      const st = gemStat(S, g);
      if (fireTowerWithStat(S, g, st)) {
        const interval = 1 / st.rate;
        g.cd = Math.max(g.cd, interval >= dt ? Math.max(0, Math.min(g.cd, 0) + interval) : interval);
        if (pendingEchoTowers.delete(g.id)) {
          g.cd *= 0.65;
        }
      }
    }
  }

  for (let i = S.shots.length - 1; i >= 0; i--) {
    const p = S.shots[i];
    if (p.target && !p.target.dead) {
      p.tx = p.target.x;
      p.ty = p.target.y;
      p.tz = p.target.fly ? 1.65 : 0.4;
    }
    const dx = p.tx - p.x;
    const dy = p.ty - p.y;
    const dz = p.tz - p.z;
    const d = Math.hypot(dx, dy, dz);
    const step = p.speed * dt;
    if (d <= step) {
      p.x = p.tx;
      p.y = p.ty;
      p.z = p.tz;
      onShotImpact(S, p);
      S.shots.splice(i, 1);
    } else {
      p.x += (dx / d) * step;
      p.y += (dy / d) * step;
      p.z += (dz / d) * step;
    }
  }

  if (!S.queue.length && !S.enemies.length && S.phase === 'COMBAT') {
    pendingEchoTowers.clear();
    S.shots = [];
    S.zones = [];
    const totalInc = totalWaveClearIncome(S);
    S.gold += totalInc;
    S.earnedGold += totalInc;
    let prospectorBonus = 0;
    if (S.run.guardian === 'prospector' && S.wave % 4 === 0) {
      prospectorBonus = Math.round(S.miners * ECO.minerYield(S.minerEffLv) * 0.25) + 30;
      S.gold += prospectorBonus;
      S.earnedGold += prospectorBonus;
      S.swapCharges++;
      S.floats.push({
        x: -2.2,
        y: 12.2,
        z: 1.5,
        text: `矿脉红利 +${fmtNum(prospectorBonus)}金 +1换位`,
        col: '#7efce8',
        life: 1.5,
        maxLife: 1.5,
        big: true,
      });
    }
    let healSum = Math.round(2 * (S.field.global.tree || 0));
    for (const t of keptGems(S)) {
      if (t.specId && SPECIALS[t.specId].waveHeal) healSum += SPECIALS[t.specId].waveHeal!;
    }
    if (healSum > 0 && S.lives < lifeCap(S)) {
      const before = S.lives;
      S.lives = Math.min(lifeCap(S), S.lives + healSum);
      S.report.healed += S.lives - before;
      if (S.lives > before) {
        const endWp = stateWaypoints(S)[3];
        S.floats.push({
          x: endWp.x + 0.5,
          y: endWp.y + 0.5,
          z: 1.2,
          text: `+${S.lives - before} 命`,
          col: '#7efce8',
          life: 1.3,
          maxLife: 1.3,
          big: true,
        });
      }
    }
    S.floats.push({
      x: -2.5,
      y: 11.5,
      z: 1.2,
      text: `+${fmtNum(totalInc)} 金`,
      col: '#ffe294',
      life: 1.35,
      maxLife: 1.35,
      big: true,
    });
    let contractSummary = '';
    const activeContract = S.run.contract;
    if (activeContract !== 'none') {
      if (activeContract === 'haste_bounty') {
        const extra = Math.round(totalInc * 0.35);
        S.gold += extra;
        S.earnedGold += extra;
        if (S.lives < lifeCap(S)) {
          S.lives = Math.min(lifeCap(S), S.lives + 1);
          S.report.healed++;
        }
        contractSummary = ` · ⚡疾风赏金+${fmtNum(extra)}金`;
      } else if (activeContract === 'iron_trial') {
        S.swapCharges++;
        contractSummary = ' · 🛡重甲试炼+1换位';
      } else if (activeContract === 'swarm_surge') {
        const keptNow = keptGems(S);
        if (keptNow.length > 0) {
          const target = keptNow[Math.floor(S.rnd() * keptNow.length)];
          target.star = (target.star || 0) + 1;
          contractSummary = ` · 🌊群潮赏赐【${gemStat(S, target).name}】+1★`;
          spawnRing(S, gxOf(target.c) + 0.5, gyOf(target.c) + 0.5, '#ffe082', 2.0, 0.5);
        } else {
          S.gold += 180;
          S.earnedGold += 180;
          contractSummary = ' · 🌊群潮赏金+180金';
        }
      } else if (activeContract === 'elite_hunt') {
        S.run.contractDmgBonus++;
        const bonus = Math.round(150 * (1 + S.wave * 0.15));
        S.gold += bonus;
        S.earnedGold += bonus;
        contractSummary = ` · ☠讨伐战勋+2%伤/+${fmtNum(bonus)}金`;
      }
      S.run.contractWins++;
      S.run.contractCds[activeContract] = CONTRACTS[activeContract].cooldown + 1;
      S.run.contract = 'none';
    }
    for (const cid of PICKABLE_CONTRACT_IDS) {
      if (S.run.contractCds[cid] > 0) S.run.contractCds[cid]--;
    }

    let surgeNote = '';
    if (S.wave === 8 || S.wave === 15 || (S.endless && S.wave % 10 === 0)) {
      S.terraformCharges++;
      surgeNote += ' · ✦获赠地脉令+1';
    }
    if (S.wave % 6 === 0) {
      const surge = triggerTerrainSurge(
        S.terrain,
        S.route?.cells || [],
        c => S.cells[c] !== null,
        S.rnd,
        S.mapId,
      );
      if (surge) {
        const def = TERRAIN_DEFS[surge.kind];
        const sx = gxOf(surge.cell) + 0.5;
        const sy = gyOf(surge.cell) + 0.5;
        spawnRing(S, sx, sy, def.col, 2.6, 0.7);
        S.floats.push({
          x: sx,
          y: sy,
          z: 1.5,
          text: `地脉涌现·${def.name}!`,
          col: def.col,
          life: 1.5,
          maxLife: 1.5,
          big: true,
        });
        surgeNote += ` · 地脉潮汐:${coordLabel(surge.cell)}涌现${def.name}`;
      }
    }

    const mvp = keptGems(S)
      .filter(g => g.waveDmg > 0)
      .sort((a, b) => b.waveDmg - a.waveDmg)[0];
    if (mvp) mvp.mvp = (mvp.mvp || 0) + 1;
    if (invest(S)) syncQuarryDrones(S);
    if (S.wave % 5 === 0) {
      S.swapCharges++;
      offerBlessings(S);
    }
    Sound.clear();
    if (S.wave === 20 && !S.endless) {
      S.phase = 'VICTORY';
      Sound.end(true);
      freezeEndSnapshot(S, true);
    } else {
      pushToast(
        S,
        `第 ${S.wave} 波守住！+${fmtNum(totalInc + prospectorBonus)}金${prospectorBonus ? ' (含矿脉红利)' : ''}${contractSummary}${surgeNote}${S.report.healed ? ` · 回+${S.report.healed}命` : ''}${mvp ? ` · MVP【${gemStat(S, mvp).name}】累计+${mvp.mvp * 10}%` : ''}`,
        'good',
      );
      S.wave++;
      // Keep selected risk mode (稳健/贪婪/赌命) persistent across waves until manually changed
      newRoundSlots(S);
    }
    refreshAuras(S);
    syncCombatDrones(S);
    computeCoachAdvice(S);
    stateChanged = true;
  }

  return stateChanged;
}
