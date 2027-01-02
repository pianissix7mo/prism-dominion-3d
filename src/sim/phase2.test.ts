import test from 'node:test';
import assert from 'node:assert/strict';
import { ECO, WAY, WAY_SET, at, gxOf, gyOf } from '../data/constants';
import {
  armTerraform,
  buyTerraformCharge,
  castSingularity,
  createGemObj,
  executeTerraform,
  initGame,
  placeAt,
  selectContract,
  startWave,
} from './actions';
import { bossSignatureForWave } from './bossSkills';
import { addSlow, applyDamage, spawnEnemy, stepSim } from './combat';
import { CONTRACTS } from './contracts';
import {
  MAX_TERRAFORM_HIGHLANDS,
  createInitialState,
  gemStat,
  previewCell,
  refreshAuras,
  reroute,
  terraformBuyCost,
  totalWaveClearIncome,
  type GameState,
} from './state';
import { SAVE_KEY, restoreSavedGame, serializeGameState } from './storage';
import { countTerrain, emptyTerrain, triggerTerrainSurge } from './terrain';

function setupBoard(seed = 101): GameState {
  const S = createInitialState(seed);
  S.effects = 0;
  initGame(S, 1);
  return S;
}

function clearActiveWave(S: GameState): void {
  S.phase = 'COMBAT';
  S.queue = [];
  S.enemies = [];
  stepSim(S, 1 / 60);
}

test('wave bounty contracts modify wave spawns, grant rewards on clear, enforce cooldowns, and round-trip in saves', () => {
  // 1. Compare baseline vs haste_bounty / iron_trial / swarm_surge / elite_hunt spawns
  const base = setupBoard(55);
  base.wave = 3;
  base.phase = 'READY';
  startWave(base);
  const baseCount = base.queue.length;
  const baseSpeed = base.queue[0].speed;
  const baseArmor = base.queue[0].armor;
  const baseHp = base.queue[0].hp;

  // haste_bounty: speed +25%, wave clear gives +35% income & +1 life
  const haste = setupBoard(55);
  haste.wave = 3;
  haste.phase = 'READY';
  haste.lives = 15;
  assert.equal(selectContract(haste, 'haste_bounty'), true);
  assert.equal(haste.run.contract, 'haste_bounty');
  // Cannot switch contract during combat
  startWave(haste);
  assert.ok(haste.queue[0].speed > baseSpeed * 1.2);
  assert.equal(selectContract(haste, 'iron_trial'), false);
  const expectedBaseInc = totalWaveClearIncome(haste);
  const goldBefore = haste.gold;
  clearActiveWave(haste);
  assert.equal(haste.run.contract, 'none');
  assert.equal(haste.run.contractWins, 1);
  assert.equal(haste.lives, 16);
  assert.equal(haste.gold - goldBefore, expectedBaseInc + Math.round(expectedBaseInc * 0.35));
  assert.equal(haste.run.contractCds.haste_bounty, CONTRACTS.haste_bounty.cooldown);
  // Blocked while on cooldown
  assert.equal(selectContract(haste, 'haste_bounty'), false);

  // iron_trial: +14 armor, wave clear gives +1 swapCharge
  const iron = setupBoard(55);
  iron.wave = 3;
  iron.phase = 'READY';
  assert.equal(selectContract(iron, 'iron_trial'), true);
  startWave(iron);
  assert.equal(iron.queue[0].armor, baseArmor + 14);
  const swapsBefore = iron.swapCharges;
  clearActiveWave(iron);
  assert.equal(iron.swapCharges, swapsBefore + 1);

  // swarm_surge: +40% count, -15% hp, wave clear upgrades a kept tower +1 star
  const swarm = setupBoard(55);
  swarm.wave = 3;
  swarm.phase = 'READY';
  const tc = at(10, 10);
  const tower = createGemObj(swarm, tc, 'ruby', 2, { cand: false });
  swarm.cells[tc] = tower;
  assert.equal(selectContract(swarm, 'swarm_surge'), true);
  startWave(swarm);
  assert.ok(swarm.queue.length >= Math.round(baseCount * 1.35));
  assert.ok(swarm.queue[0].hp < baseHp * 0.9);
  const starBefore = tower.star || 0;
  clearActiveWave(swarm);
  assert.equal(tower.star, starBefore + 1);

  // elite_hunt: every 4th enemy becomes a traited elite even on early waves, wave clear adds +1 contractDmgBonus (+2% dmg) + gold
  const hunt = setupBoard(55);
  hunt.wave = 3;
  hunt.phase = 'READY';
  const hc = at(10, 10);
  const hTower = createGemObj(hunt, hc, 'ruby', 2, { cand: false });
  hunt.cells[hc] = hTower;
  refreshAuras(hunt);
  const dmgBefore = gemStat(hunt, hTower).dmg;
  assert.equal(selectContract(hunt, 'elite_hunt'), true);
  startWave(hunt);
  assert.ok(hunt.queue.filter(q => q.trait !== undefined).length >= Math.floor(baseCount / 4));
  clearActiveWave(hunt);
  assert.equal(hunt.run.contractDmgBonus, 1);
  refreshAuras(hunt);
  const dmgAfter = gemStat(hunt, hTower).dmg;
  assert.ok(dmgAfter > dmgBefore * 1.015);

  // Cooldown decrements on subsequent wave clear
  const cdBefore = hunt.run.contractCds.elite_hunt;
  assert.ok(cdBefore > 0);
  clearActiveWave(hunt);
  assert.equal(hunt.run.contractCds.elite_hunt, cdBefore - 1);

  // Save/load round-trip preserves contract state
  const store = new Map<string, string>();
  const prevWin = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    },
  };
  try {
    assert.equal(selectContract(hunt, 'iron_trial'), true);
    store.set(SAVE_KEY, JSON.stringify(serializeGameState(hunt)));
    const restored = createInitialState(1);
    restored.effects = 0;
    assert.equal(restoreSavedGame(restored), true);
    assert.equal(restored.run.contract, 'iron_trial');
    assert.equal(restored.run.contractWins, hunt.run.contractWins);
    assert.equal(restored.run.contractDmgBonus, 1);
    assert.equal(restored.run.contractCds.elite_hunt, hunt.run.contractCds.elite_hunt);
  } finally {
    if (prevWin === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWin;
  }
});

test('active terraforming raises highlands under towers, seals rifts into leylines, respects caps, and persists across saves', () => {
  const S = setupBoard(77);
  S.gold = 5000;

  // Buy terraform charges and check escalating price
  const c0 = terraformBuyCost(0);
  const c1 = terraformBuyCost(1);
  assert.ok(c1 > c0);
  assert.equal(buyTerraformCharge(S), true);
  assert.equal(buyTerraformCharge(S), true);
  assert.equal(buyTerraformCharge(S), true);
  assert.equal(buyTerraformCharge(S), true);
  assert.equal(S.terraformCharges, 4);
  assert.equal(S.terraformBuys, 4);

  // Place a kept tower on a plain cell, then raise highland directly underneath it
  const plainC = S.terrain.findIndex((t, i) => t === null && !WAY_SET.has(i) && S.cells[i] === null);
  assert.ok(plainC >= 0);
  const tower = createGemObj(S, plainC, 'ruby', 2, { cand: false });
  S.cells[plainC] = tower;
  refreshAuras(S);
  const before = gemStat(S, tower);

  assert.equal(armTerraform(S, 'raise_highland'), true);
  assert.equal(executeTerraform(S, plainC), true);
  assert.equal(S.terrain[plainC], 'highland');
  assert.equal(S.terraformHighlandsUsed, 1);
  assert.equal(S.terraformCharges, 3);
  const after = gemStat(S, tower);
  assert.ok(Math.abs(after.range - (before.range + 1.5)) < 0.05);
  assert.ok(after.dmg > before.dmg * 1.18);

  // Enforce MAX_TERRAFORM_HIGHLANDS cap (3)
  const extraPlains: number[] = [];
  for (let i = 0; i < S.terrain.length && extraPlains.length < 3; i++) {
    if (S.terrain[i] === null && !WAY_SET.has(i) && S.cells[i] === null) extraPlains.push(i);
  }
  assert.equal(armTerraform(S, 'raise_highland'), true);
  assert.equal(executeTerraform(S, extraPlains[0]), true);
  assert.equal(armTerraform(S, 'raise_highland'), true);
  assert.equal(executeTerraform(S, extraPlains[1]), true);
  assert.equal(S.terraformHighlandsUsed, MAX_TERRAFORM_HIGHLANDS);
  assert.equal(armTerraform(S, 'raise_highland'), false);

  // Seal a Void Rift into a Leyline Kill Zone (pre-combat only)
  const riftC = S.terrain.findIndex(t => t === 'rift');
  assert.ok(riftC >= 0);
  assert.equal(previewCell(S, riftC)?.ok, false);
  // Blocked during combat
  S.phase = 'COMBAT';
  assert.equal(armTerraform(S, 'seal_rift'), false);
  S.phase = 'PLACE';
  assert.equal(armTerraform(S, 'seal_rift'), true);
  assert.equal(executeTerraform(S, riftC), true);
  assert.equal(S.terrain[riftC], 'leyline');
  assert.equal(S.terraformCharges, 0);
  assert.equal(previewCell(S, riftC)?.ok, true);
  assert.equal(placeAt(S, riftC, true), true);

  // Free terraform charges at W8 & W15 and deterministic Terrain Surge at W6
  const surgeBoard = setupBoard(88);
  const leylinesBefore = countTerrain(surgeBoard.terrain, 'leyline');
  const highlandsBefore = countTerrain(surgeBoard.terrain, 'highland');
  const riftsBefore = countTerrain(surgeBoard.terrain, 'rift');
  surgeBoard.wave = 6;
  clearActiveWave(surgeBoard);
  assert.equal(countTerrain(surgeBoard.terrain, 'rift'), riftsBefore); // Surge never creates rifts
  assert.equal(
    countTerrain(surgeBoard.terrain, 'leyline') + countTerrain(surgeBoard.terrain, 'highland'),
    leylinesBefore + highlandsBefore + 1,
  );
  assert.ok(surgeBoard.route && surgeBoard.route.steps >= 74);

  surgeBoard.wave = 8;
  const chargesBeforeW8 = surgeBoard.terraformCharges;
  clearActiveWave(surgeBoard);
  assert.equal(surgeBoard.terraformCharges, chargesBeforeW8 + 1);

  surgeBoard.wave = 15;
  const chargesBeforeW15 = surgeBoard.terraformCharges;
  clearActiveWave(surgeBoard);
  assert.equal(surgeBoard.terraformCharges, chargesBeforeW15 + 1);

  // triggerTerrainSurge respects caps and stays deterministic
  const mapA = emptyTerrain();
  const mapB = emptyTerrain();
  const resA = triggerTerrainSurge(mapA, surgeBoard.route!.cells, () => false, () => 0.25);
  const resB = triggerTerrainSurge(mapB, surgeBoard.route!.cells, () => false, () => 0.25);
  assert.deepEqual(resA, resB);
  assert.ok(resA && resA.kind === 'leyline');

  // Save/load round-trip preserves terraform state
  const store = new Map<string, string>();
  const prevWin = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    },
  };
  try {
    store.set(SAVE_KEY, JSON.stringify(serializeGameState(S)));
    const restored = createInitialState(1);
    restored.effects = 0;
    assert.equal(restoreSavedGame(restored), true);
    assert.equal(restored.terraformCharges, S.terraformCharges);
    assert.equal(restored.terraformBuys, S.terraformBuys);
    assert.equal(restored.terraformHighlandsUsed, MAX_TERRAFORM_HIGHLANDS);
  } finally {
    if (prevWin === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWin;
  }
});

test('all 4 differentiated Boss Signature Skills trigger on timer with distinct counterplay effects', () => {
  assert.equal(bossSignatureForWave(5).id, 'colossus');
  assert.equal(bossSignatureForWave(10).id, 'arbiter');
  assert.equal(bossSignatureForWave(15).id, 'starwatcher');
  assert.equal(bossSignatureForWave(20).id, 'primordial');

  const mkBossSim = (wave: number) => {
    const S = setupBoard(202 + wave);
    S.terrain = emptyTerrain();
    reroute(S);
    S.wave = wave;
    S.phase = 'COMBAT';
    S.queue = [];
    spawnEnemy(S, {
      t: 0,
      kind: 'boss',
      name: `Boss W${wave}`,
      hp: 50000,
      armor: 10,
      speed: 1.0,
      bounty: 500,
      leak: 5,
      fly: false,
      isBoss: true,
      regen: false,
    });
    const boss = S.enemies[0];
    boss.x = WAY[0].x + 2.5;
    boss.y = WAY[0].y + 0.5;
    boss.dist = 2.0;
    boss.bossAbilityCd = 0.05;
    return { S, boss };
  };

  // 1. W5 Colossus: +8 tempArmor & stuns nearest tower (cd >= 0.7)
  {
    const { S, boss } = mkBossSim(5);
    const tc = at(WAY[0].x + 2, WAY[0].y + 2);
    const tower = createGemObj(S, tc, 'ruby', 2, { cand: false });
    tower.cd = 0;
    S.cells[tc] = tower;
    refreshAuras(S);
    stepSim(S, 0.1);
    assert.equal(boss.tempArmor, 8);
    assert.ok(boss.tempArmorT > 2.5);
    assert.ok(tower.cd >= 0.55);
    // Verify tempArmor actually reduces non-pure damage
    const hpBefore = boss.hp;
    const shBefore = boss.shield || 0;
    applyDamage(S, boss, 100, tower);
    const dealtWithTemp = (hpBefore + shBefore) - (boss.hp + (boss.shield || 0));
    boss.tempArmor = 0;
    boss.tempArmorT = 0;
    const hp2 = boss.hp;
    const sh2 = boss.shield || 0;
    applyDamage(S, boss, 100, tower);
    const dealtWithoutTemp = (hp2 + sh2) - (boss.hp + (boss.shield || 0));
    assert.ok(dealtWithTemp < dealtWithoutTemp);
  }

  // 2. W10 Arbiter: blinks +2.2 tiles forward and clears slow
  {
    const { S, boss } = mkBossSim(10);
    addSlow(boss, 0.4, 3.0);
    assert.ok(boss.slow > 0);
    const distBefore = boss.dist;
    stepSim(S, 0.1);
    assert.equal(boss.slow, 0);
    assert.equal(boss.slowT, 0);
    assert.ok(boss.dist > distBefore + 1.8);
  }

  // 3. W15 Starwatcher: restores 6% maxHp shield and hastes nearby minions
  {
    const { S, boss } = mkBossSim(15);
    boss.shield = 0;
    spawnEnemy(S, {
      t: 0,
      kind: 'normal',
      name: '小兵',
      hp: 1000,
      armor: 0,
      speed: 1.0,
      bounty: 10,
      leak: 1,
      fly: false,
      isBoss: false,
      regen: false,
    });
    const minion = S.enemies[1];
    minion.x = boss.x + 1.0;
    minion.y = boss.y;
    minion.dist = 2.0;
    stepSim(S, 0.1);
    assert.ok(boss.shield >= Math.round(boss.maxHp * 0.06));
    assert.ok(minion.hasteT > 1.0);
  }

  // 4. W20 Primordial: +10 tempArmor and suppresses nearby towers (-20% attack rate)
  {
    const { S, boss } = mkBossSim(20);
    const tc = at(WAY[0].x + 2, WAY[0].y + 2);
    const tower = createGemObj(S, tc, 'ruby', 2, { cand: false });
    S.cells[tc] = tower;
    refreshAuras(S);
    const rateBefore = gemStat(S, tower).rate;
    stepSim(S, 0.1);
    assert.equal(boss.tempArmor, 10);
    assert.ok((tower.suppressedT || 0) > 2.0);
    const rateAfter = gemStat(S, tower).rate;
    assert.ok(Math.abs(rateAfter - rateBefore * 0.8) < 0.05);
  }
});

test('Spatiotemporal Singularity (3rd active spell) pulls ground enemies, amplifies damage, and echoes elemental reactions', () => {
  const S = setupBoard(303);
  S.terrain = emptyTerrain();
  reroute(S);
  S.phase = 'COMBAT';
  S.gold = 500;
  S.queue = [];

  // Spawn a ground minion ahead on the route
  spawnEnemy(S, {
    t: 0,
    kind: 'normal',
    name: '目标兵',
    hp: 20000,
    armor: 0,
    speed: 0.6,
    bounty: 20,
    leak: 1,
    fly: false,
    isBoss: false,
    regen: false,
  });
  const e = S.enemies[0];
  e.dist = 8.0;
  const p = S.route!.cells[8];
  e.x = gxOf(p) + 0.5;
  e.y = gyOf(p) + 0.5;

  assert.equal(castSingularity(S), true);
  assert.equal(S.gold, 500 - ECO.spells.singularity.cost);
  assert.ok(S.spellCd.singularity > 20);
  const z = S.zones.find(zone => zone.kind === 'oblivion' && zone.reactionEcho);
  assert.ok(z);
  assert.equal(z.pull, true);
  assert.ok((z.amp || 0) >= 0.25);

  // Step simulation: slow + pull pulls slow ground enemy backward and applies amp
  const distBefore = e.dist;
  stepSim(S, 0.1);
  assert.ok(e.dist < distBefore);
  assert.ok(e.amp >= 0.25);
  assert.ok(e.slow > 0);

  // Elemental reaction inside Singularity deals +30% reaction aftershock compared to outside
  const ruby = createGemObj(S, at(10, 10), 'ruby', 2, { cand: false });
  S.cells[at(10, 10)] = ruby;
  refreshAuras(S);

  // Inside Singularity: trigger Shatter (ruby hit on slowed enemy)
  e.shatterCd = 0;
  e.amp = 0;
  e.ampT = 0;
  e.shred = 0;
  e.shredT = 0;
  addSlow(e, 0.35, 3.0);
  const hpInsideBefore = e.hp;
  applyDamage(S, e, 200, ruby);
  const dmgInside = hpInsideBefore - e.hp;

  // Outside Singularity: remove zone and trigger identical Shatter
  S.zones = [];
  e.shatterCd = 0;
  e.amp = 0;
  e.ampT = 0;
  e.shred = 0;
  e.shredT = 0;
  addSlow(e, 0.35, 3.0);
  const hpOutsideBefore = e.hp;
  applyDamage(S, e, 200, ruby);
  const dmgOutside = hpOutsideBefore - e.hp;

  assert.ok(dmgInside > dmgOutside * 1.15, `Expected singularity echo dmg (${dmgInside}) > outside (${dmgOutside})`);

  // Save/load preserves singularity cooldown
  const store = new Map<string, string>();
  const prevWin = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    },
  };
  try {
    S.phase = 'READY';
    store.set(SAVE_KEY, JSON.stringify(serializeGameState(S)));
    const restored = createInitialState(1);
    restored.effects = 0;
    assert.equal(restoreSavedGame(restored), true);
    assert.ok(Math.abs(restored.spellCd.singularity - S.spellCd.singularity) < 0.01);
  } finally {
    if (prevWin === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWin;
  }
});
