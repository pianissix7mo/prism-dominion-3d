import test from 'node:test';
import assert from 'node:assert/strict';
import { WAY_SET, at, gxOf, gyOf } from '../data/constants';
import { BLUEPRINTS } from '../data/blueprints';
import {
  armDirectForge,
  armSwap,
  buySwapCharge,
  createGemObj,
  demolishGem,
  discardAllCandidates,
  excavateWall,
  executeSwap,
  fuseSpecial,
  initGame,
  pickCandidate,
  placeAt,
  startWave,
} from './actions';
import { applyDamage, addLunar, addPoison, addShred, addSlow, killEnemy, spawnEnemy, stepSim } from './combat';
import { SOVEREIGN_TOWER_CAP, type GuardianId } from './guardians';
import { chooseBlessing, evolve, isRelicBlessing, offerBlessings } from './progression';
import { simulateRun } from './simulator';
import {
  createInitialState,
  effectiveExcavateCost,
  effectiveRerollCost,
  gemStat,
  interestPreview,
  keptGems,
  matchRecipe,
  previewCell,
  refreshAuras,
  reroute,
  swapBuyCost,
  totalWaveClearIncome,
  type GameState,
} from './state';
import { SAVE_KEY, restoreSavedGame, serializeGameState } from './storage';
import { emptyTerrain, isNearLeyline } from './terrain';

function setupCleanBoard(seed = 42, guardian: GuardianId = 'none'): GameState {
  const S = createInitialState(seed);
  S.effects = 0;
  initGame(S, 1, guardian);
  S.terrain = emptyTerrain();
  reroute(S);
  return S;
}

test('dynamic special terrain generates deterministically, enforces rifts, buffs highlands, and awards leyline bonus gold', () => {
  const A = createInitialState(777);
  const B = createInitialState(777);
  initGame(A, 1);
  initGame(B, 1);
  assert.deepEqual(A.terrain, B.terrain);

  const highlands: number[] = [];
  const leylines: number[] = [];
  const rifts: number[] = [];
  for (let c = 0; c < A.terrain.length; c++) {
    if (A.terrain[c] === 'highland') highlands.push(c);
    else if (A.terrain[c] === 'leyline') leylines.push(c);
    else if (A.terrain[c] === 'rift') rifts.push(c);
  }
  assert.equal(highlands.length, 4);
  assert.equal(leylines.length, 3);
  assert.equal(rifts.length, 3);
  for (const c of [...highlands, ...leylines, ...rifts]) {
    assert.equal(WAY_SET.has(c), false);
  }
  assert.ok(A.route && A.route.steps >= 74);

  // Rift cannot be built on and is excluded from route
  const riftC = rifts[0];
  assert.equal(previewCell(A, riftC)?.ok, false);
  assert.equal(placeAt(A, riftC, true), false);
  assert.equal(A.route.cells.includes(riftC), false);

  // Highland boosts range by +1.5 and damage by +22%
  const highC = highlands[0];
  const plainC = A.terrain.findIndex((t, idx) => t === null && !WAY_SET.has(idx) && A.cells[idx] === null);
  const gPlain = createGemObj(A, plainC, 'ruby', 2, { cand: false });
  const gHigh = createGemObj(A, highC, 'ruby', 2, { cand: false });
  A.cells[plainC] = gPlain;
  A.cells[highC] = gHigh;
  refreshAuras(A);
  const stPlain = gemStat(A, gPlain);
  const stHigh = gemStat(A, gHigh);
  assert.ok(Math.abs(stHigh.range - (stPlain.range + 1.5)) < 0.05);
  assert.ok(stHigh.dmg > stPlain.dmg * 1.18);

  // Leyline awards +45% extra gold on kills within 2.4 tiles
  const leyC = leylines[0];
  const lx = gxOf(leyC) + 0.5;
  const ly = gyOf(leyC) + 0.5;
  assert.equal(isNearLeyline(A.terrain, lx + 0.5, ly), true);
  spawnEnemy(A, {
    t: 0, kind: 'normal', name: '测试兵', hp: 10, armor: 0, speed: 1, bounty: 100,
    leak: 1, fly: false, isBoss: false, regen: false,
  });
  const enemy = A.enemies[0];
  enemy.x = lx + 0.4;
  enemy.y = ly;
  const goldBefore = A.gold;
  killEnemy(A, enemy, gHigh);
  assert.equal(A.gold - goldBefore, 145);
  assert.equal(A.report.extraGold, 45);
});

test('all 4 starting guardians enforce distinct perks and tradeoffs', () => {
  // 1. Architect: 3 swap charges, free wall excavation, >=180-step route dmg/range bonus
  const arch = setupCleanBoard(10, 'architect');
  assert.equal(arch.swapCharges, 3);
  assert.equal(effectiveExcavateCost(arch), 0);
  const wc = at(10, 10);
  arch.cells[wc] = { type: 'WALL', c: wc };
  const goldBeforeExc = arch.gold;
  assert.equal(excavateWall(arch, wc), true);
  assert.equal(arch.gold, goldBeforeExc);
  const gArch = createGemObj(arch, at(11, 11), 'diamond', 2, { cand: false });
  arch.cells[at(11, 11)] = gArch;
  const stShort = gemStat(arch, gArch);
  // Build easy_snake (>200 steps) to trigger Architect mastery
  for (const c of BLUEPRINTS.easy_snake.order) {
    if (c !== at(11, 11)) arch.cells[c] = { type: 'WALL', c };
  }
  reroute(arch);
  assert.ok((arch.route?.steps ?? 0) >= 180);
  const stLong = gemStat(arch, gArch);
  assert.ok(stLong.dmg > stShort.dmg * 1.15);
  assert.ok(stLong.range >= stShort.range + 0.35);

  // 2. Alchemist: 6 hand slots, half-price reroll, direct forge disabled, combo pick grants +1★
  const alch = setupCleanBoard(11, 'alchemist');
  assert.equal(alch.slots.length, 6);
  assert.equal(effectiveRerollCost(alch), 13);
  alch.gold = 9999;
  assert.equal(armDirectForge(alch, 'ruby', 2), false);
  // Create two identical ruby Q1 candidates to trigger combo
  const c1 = at(8, 8);
  const c2 = at(8, 9);
  const g1 = createGemObj(alch, c1, 'ruby', 1, { cand: true, slot: 0 });
  const g2 = createGemObj(alch, c2, 'ruby', 1, { cand: true, slot: 1 });
  alch.cells[c1] = g1;
  alch.cells[c2] = g2;
  alch.phase = 'PICK';
  assert.equal(pickCandidate(alch, g1, true), true);
  assert.equal(g1.q, 2);
  assert.equal(g1.star, 1);

  // 3. Prospector: 2 starting miners, +35% miner income, +30% interest cap, +15% enemy HP
  const base = setupCleanBoard(12, 'none');
  const pros = setupCleanBoard(12, 'prospector');
  assert.equal(pros.miners, 2);
  base.miners = 2;
  base.gold = 5000;
  pros.gold = 5000;
  assert.ok(interestPreview(pros) > interestPreview(base));
  assert.ok(totalWaveClearIncome(pros) > totalWaveClearIncome(base));
  base.phase = 'READY';
  pros.phase = 'READY';
  startWave(base);
  startWave(pros);
  assert.ok(pros.queue[0].hp > base.queue[0].hp * 1.12);

  // 4. Sovereign: -1 recipe quality discount, +12% fused dmg, 16-tower cap + discardAllCandidates
  const sov = setupCleanBoard(13, 'sovereign');
  // astral_prism normally requires diamond Q1, ruby Q1, emerald Q0 -> Sovereign allows Q0, Q0, Q0!
  const s1 = createGemObj(sov, at(6, 6), 'diamond', 0, { cand: false });
  const s2 = createGemObj(sov, at(6, 7), 'ruby', 0, { cand: false });
  const s3 = createGemObj(sov, at(6, 8), 'emerald', 0, { cand: false });
  sov.cells[s1.c] = s1;
  sov.cells[s2.c] = s2;
  sov.cells[s3.c] = s3;
  assert.ok(matchRecipe(sov, 'astral_prism'));
  assert.equal(fuseSpecial(sov, 'astral_prism'), true);
  const fused = keptGems(sov)[0];
  const stdRef = setupCleanBoard(13, 'none');
  const refGem = createGemObj(stdRef, fused.c, null, 3, { specId: 'astral_prism', cand: false });
  stdRef.cells[refGem.c] = refGem;
  assert.ok(gemStat(sov, fused).dmg > gemStat(stdRef, refGem).dmg * 1.1);

  // Fill up to 16 kept towers -> pickCandidate is blocked, discardAllCandidates turns them to walls
  let x = 3;
  while (keptGems(sov).length < SOVEREIGN_TOWER_CAP) {
    const c = at(x, 15);
    if (!sov.cells[c] && !WAY_SET.has(c)) {
      sov.cells[c] = createGemObj(sov, c, 'ruby', 0, { cand: false });
    }
    x++;
  }
  const candC = at(12, 12);
  const candG = createGemObj(sov, candC, 'emerald', 0, { cand: true, slot: 0 });
  sov.cells[candC] = candG;
  sov.phase = 'PICK';
  assert.equal(pickCandidate(sov, candG, false), false);
  assert.equal(discardAllCandidates(sov), true);
  assert.equal(sov.cells[candC]?.type, 'WALL');
  assert.equal(sov.phase, 'READY');
});

test('phase swap moves towers onto highlands mid-combat without changing route and round-trips through save/load', () => {
  const S = setupCleanBoard(25, 'none');
  const highC = at(10, 10);
  const lowC = at(12, 10);
  S.terrain[highC] = 'highland';
  const g = createGemObj(S, lowC, 'diamond', 2, { cand: false });
  S.cells[lowC] = g;
  S.cells[highC] = { type: 'WALL', c: highC };
  reroute(S);
  const stepsBefore = S.route!.steps;
  const dmgBefore = gemStat(S, g).dmg;

  // Buy an extra swap charge and verify cost escalation
  S.gold = 1000;
  const cost0 = swapBuyCost(S.swapBuys);
  assert.equal(buySwapCharge(S), true);
  assert.equal(S.swapCharges, 2);
  assert.ok(swapBuyCost(S.swapBuys) > cost0);

  // Mid-combat swap works without altering pathing
  S.phase = 'COMBAT';
  assert.equal(armSwap(S, lowC), true);
  assert.equal(executeSwap(S, lowC, highC), true);
  assert.equal(S.cells[highC], g);
  assert.equal(g.c, highC);
  assert.equal(S.cells[lowC]?.type, 'WALL');
  assert.equal(S.route!.steps, stepsBefore);
  assert.ok(gemStat(S, g).dmg > dmgBefore * 1.18);

  // Round-trip save/load preserves terrain, guardian, swapCharges, swapBuys
  S.phase = 'READY';
  const raw = JSON.stringify(serializeGameState(S));
  const restored = createInitialState(1);
  initGame(restored, 1);
  const mem = new Map<string, string>([[SAVE_KEY, raw]]);
  const prevWin = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (k: string) => mem.get(k) ?? null,
        setItem: (k: string, v: string) => mem.set(k, v),
        removeItem: (k: string) => mem.delete(k),
      },
    },
  });
  try {
    assert.equal(restoreSavedGame(restored), true);
    assert.equal(restored.terrain[highC], 'highland');
    assert.equal(restored.swapCharges, S.swapCharges);
    assert.equal(restored.swapBuys, S.swapBuys);
  } finally {
    if (prevWin) Object.defineProperty(globalThis, 'window', prevWin);
    else delete (globalThis as { window?: unknown }).window;
  }
});

test('rule-bending relics draft guarantee, ascetic/labyrinth/salvage/elem_wall, and mechanical evolutions', () => {
  const S = setupCleanBoard(99, 'none');
  for (let i = 0; i < 15; i++) {
    S.run.offers = [];
    offerBlessings(S);
    assert.equal(S.run.offers.length, 3);
    assert.ok(S.run.offers.some(id => isRelicBlessing(id)), 'every draft must offer at least 1 rule-bending relic');
  }

  // Ascetic relic: +25% crit chance and +65% crit damage when gold < 200
  const g = createGemObj(S, at(10, 10), 'ruby', 2, { cand: false });
  S.cells[g.c] = g;
  S.gold = 500;
  const baseStat = gemStat(S, g);
  S.run.offers = ['ascetic', 'power', 'haste'];
  assert.equal(chooseBlessing(S, 'ascetic'), true);
  assert.equal(gemStat(S, g).critC, baseStat.critC);
  S.gold = 100;
  const lowGoldStat = gemStat(S, g);
  assert.ok(lowGoldStat.critC >= baseStat.critC + 0.24);
  assert.ok(lowGoldStat.critX >= baseStat.critX + 0.64);
  assert.ok(lowGoldStat.dps > baseStat.dps * 1.25);

  // Salvage relic: demolishing a veteran tower banks souls and boosts remaining towers
  S.run.ranks.salvage = 1;
  const fodder = createGemObj(S, at(10, 11), 'emerald', 1, { cand: false });
  fodder.kills = 100;
  S.cells[fodder.c] = fodder;
  const beforeSalvage = gemStat(S, g).dmg;
  assert.equal(demolishGem(S, fodder), true);
  assert.equal(S.run.salvageSouls, 15);
  assert.ok(gemStat(S, g).dmg > beforeSalvage);
  assert.equal(S.cells[fodder.c]?.type, 'WALL');
  assert.equal((S.cells[fodder.c] as { elem?: string }).elem, 'emerald');

  // Elemental Walls relic: enemy walking adjacent to sapphire wall gets slowed
  S.run.ranks.elem_wall = 1;
  const pathC = S.route!.cells[10];
  const px = gxOf(pathC);
  const py = gyOf(pathC);
  const adjC = at(px, Math.min(21, py + 1));
  S.cells[adjC] = { type: 'WALL', c: adjC, elem: 'sapphire' };
  S.phase = 'COMBAT';
  spawnEnemy(S, {
    t: 0, kind: 'normal', name: '过路兵', hp: 500, armor: 0, speed: 1, bounty: 10,
    leak: 1, fly: false, isBoss: false, regen: false,
  });
  const en = S.enemies[0];
  en.dist = 10;
  en.x = px + 0.5;
  en.y = py + 0.5;
  stepSim(S, 1 / 30);
  assert.ok(en.slowT > 0 && en.slow > 0);

  // Sun Focus evolution ramps consecutive hits on same target
  S.phase = 'READY';
  const sniper = createGemObj(S, at(12, 12), 'diamond', 2, { cand: false });
  S.cells[sniper.c] = sniper;
  assert.equal(evolve(S, sniper, 'sun'), true);
  S.enemies = [];
  spawnEnemy(S, {
    t: 0, kind: 'normal', name: '木桩', hp: 50000, armor: 0, speed: 0, bounty: 10,
    leak: 1, fly: false, isBoss: false, regen: false,
  });
  const dummy = S.enemies[0];
  const hit1 = applyDamage(S, dummy, 100, sniper, { pure: true });
  const hit2 = applyDamage(S, dummy, 100, sniper, { pure: true });
  const hit3 = applyDamage(S, dummy, 100, sniper, { pure: true });
  assert.ok(hit2 > hit1 && hit3 > hit2);
});

test('all 4 elemental reactions trigger cleanly without recursion and report telemetry', () => {
  const S = setupCleanBoard(123, 'none');
  S.phase = 'COMBAT';

  const makeTarget = (x: number, y: number, armor = 10) => {
    spawnEnemy(S, {
      t: 0, kind: 'normal', name: '靶标', hp: 50000, armor, speed: 0, bounty: 10,
      leak: 1, fly: false, isBoss: false, regen: false,
    });
    const e = S.enemies[S.enemies.length - 1];
    e.x = x;
    e.y = y;
    e.dist = 12;
    return e;
  };

  // 1. Thermal Shatter (Fire on Slowed)
  const fireTower = createGemObj(S, at(8, 8), 'ruby', 2, { cand: false });
  S.cells[fireTower.c] = fireTower;
  const e1 = makeTarget(10, 10);
  addSlow(e1, 0.3, 3.0);
  applyDamage(S, e1, 200, fireTower);
  assert.equal(S.report.reactionCounts.shatter, 1);
  assert.ok(e1.shredT > 0);

  // 2. Plague Conduct (Shock on Poisoned)
  const shockTower = createGemObj(S, at(8, 9), 'topaz', 2, { cand: false });
  S.cells[shockTower.c] = shockTower;
  const e2 = makeTarget(12, 10);
  const e2Near = makeTarget(13, 10);
  addPoison(S, e2, 50, 4.0, null);
  applyDamage(S, e2, 200, shockTower);
  assert.equal(S.report.reactionCounts.conduct, 1);
  assert.ok(e2Near.poisons.length > 0);

  // 3. Shatter Pierce (Crit on low effective armor shredded target)
  const critTower = createGemObj(S, at(8, 10), 'diamond', 2, { cand: false });
  S.cells[critTower.c] = critTower;
  const e3 = makeTarget(15, 10, 6);
  const e3Near = makeTarget(16, 10, 0);
  const hpBefore = e3Near.hp;
  addShred(S, e3, 6, 4.0);
  applyDamage(S, e3, 250, critTower, { isCrit: true });
  assert.equal(S.report.reactionCounts.pierce, 1);
  assert.ok(e3Near.hp < hpBefore);

  // 4. Eclipse Collapse (Void/Onyx on Lunar-marked target)
  const voidTower = createGemObj(S, at(8, 11), 'onyx', 2, { cand: false });
  S.cells[voidTower.c] = voidTower;
  const e4 = makeTarget(18, 10);
  const e4Near = makeTarget(19, 10);
  e4.dist = 15;
  e4Near.dist = 19;
  addLunar(e4, 0.25, 4.0);
  applyDamage(S, e4, 200, voidTower);
  assert.equal(S.report.reactionCounts.collapse, 1);
  assert.ok(e4Near.dist < 19, 'nearby enemy should be pulled toward collapse center');
  assert.equal(S.report.reactions, 4);
  assert.ok(S.report.reactionDmg > 0);
});

test('all 4 guardians complete headless multi-wave simulations cleanly without softlocks', () => {
  const guardians: GuardianId[] = ['architect', 'alchemist', 'prospector', 'sovereign'];
  for (const guardian of guardians) {
    const res = simulateRun('balanced_classic', 20270102, { guardian, maxWave: 10 });
    assert.ok(res.finalWave >= 6, `${guardian} should progress smoothly without softlocking (got W${res.finalWave})`);
    assert.ok(res.totalDmg > 0, `${guardian} should deal combat damage`);
  }
});
