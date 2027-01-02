import assert from 'node:assert/strict';
import test from 'node:test';
import { at } from '../data/constants';
import { armDirectForge, buyHealLives, buyTech, castOverdrive, createGemObj, initGame, placeAt, startWave } from './actions';
import { applyDamage, spawnEnemy, stepSim } from './combat';
import { createInitialState, keptGems, refreshAuras, reroute, syncCombatDrones } from './state';
import { SAVE_KEY, deserializeIntoState, restoreSavedGame, saveGame, serializeGameState } from './storage';

test('mid-wave reload rolls back all rewards, purchases, board, lives, cooldowns and RNG', () => {
  const S = createInitialState(90210);
  initGame(S);
  S.wave = 6;
  S.phase = 'READY';
  S.gold = 5000;
  S.lives = 12;
  S.totalKills = 22;
  S.totalDmg = 12345;
  S.earnedGold = 600;
  S.run.ranks.power = 2;
  const carrier = createGemObj(S, at(10, 10), null, 3, { specId: 'swarm_hive', locked: true });
  S.cells[carrier.c] = carrier;
  const forgeCell = at(10, 12);
  S.cells[forgeCell] = { type: 'WALL', c: forgeCell };
  reroute(S);
  refreshAuras(S);
  syncCombatDrones(S);
  carrier.cd = 0.6;
  S.soulCd = 2;
  S.spellCd.orbital = 6;
  S.decreeCd = 3;
  S.decreeT = 1;
  S.time = 40;
  S.drones[0].cd = 0.3;
  S.drones[0].x += 1;
  const before = serializeGameState(S);

  const data = new Map<string, string>();
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => data.set(key, value),
    } },
  });

  try {
    assert(startWave(S));
    const queue = structuredClone(S.queue);
    // Even if the browser is killed before beforeunload, the exact checkpoint exists.
    assert.equal(JSON.parse(data.get(SAVE_KEY)!).gold, before.gold);

    spawnEnemy(S, S.queue.shift()!);
    applyDamage(S, S.enemies[0], 1e8, carrier, { pure: true });
    assert(S.gold > before.gold);
    assert(S.totalKills > before.totalKills);
    assert(carrier.kills > 0);
    assert(armDirectForge(S, 'diamond', 2));
    assert(placeAt(S, forgeCell));
    assert(castOverdrive(S));
    assert(buyHealLives(S));
    assert(buyTech(S, 'dmg'));
    S.lives--;
    S.rnd();
    S.drones[0].x += 2;
    S.spellCd.orbital = 0;
    assert(saveGame(S)); // beforeunload path
    const saved = JSON.parse(data.get(SAVE_KEY)!);
    assert.equal(saved.waveStart, true);
    assert.equal(saved.phase, 'READY');
    assert.equal(saved.gold, before.gold);
    assert.equal(saved.earnedGold, before.earnedGold);
    assert.equal(saved.totalKills, before.totalKills);
    assert.equal(saved.totalDmg, before.totalDmg);
    assert.equal(saved.lives, before.lives);
    assert.equal(saved.nextId, before.nextId);
    assert.deepEqual(saved.cells, JSON.parse(JSON.stringify(before.cells)));
    assert.deepEqual(saved.directForgeBuys, before.directForgeBuys);
    assert.deepEqual(saved.tech, before.tech);
    assert.equal(saved.rngState, before.rngState);
    assert.deepEqual(saved.combatState, before.combatState);

    const restored = createInitialState(5);
    assert(restoreSavedGame(restored));
    assert.equal(restored.phase, 'READY');
    assert.equal(restored.cells[forgeCell]?.type, 'WALL');
    assert.equal(keptGems(restored)[0].kills, 0);
    assert.equal(keptGems(restored)[0].cd, 0.6);
    assert.equal(restored.rnd.snapshot(), before.rngState);
    assert.deepEqual(restored.drones, before.combatState!.drones);
    assert.equal(restored.soulCd, 2);
    assert.equal(restored.decreeT, 1);
    assert.equal(restored.spellCd.orbital, 6);
    assert.equal(restored.overdriveT, 0);

    // A second autosave while READY and another reload must not drop cooldown or RNG.
    assert(saveGame(restored));
    const second = createInitialState(6);
    assert(restoreSavedGame(second));
    assert.equal(second.rnd.snapshot(), before.rngState);
    assert.equal(second.spellCd.orbital, 6);
    assert(startWave(second));
    assert.deepEqual(second.queue, queue);
    spawnEnemy(second, second.queue.shift()!);
    applyDamage(second, second.enemies[0], 1e8, keptGems(second)[0], { pure: true });
    assert(saveGame(second));
    assert.equal(JSON.parse(data.get(SAVE_KEY)!).gold, before.gold);
    assert.equal(JSON.parse(data.get(SAVE_KEY)!).totalKills, before.totalKills);
  } finally {
    if (prev) Object.defineProperty(globalThis, 'window', prev);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('completed wave keeps settlement and legacy v1 saves still load', () => {
  const S = createInitialState(18);
  initGame(S);
  S.phase = 'READY';
  const gold = S.gold;
  assert(startWave(S));
  S.queue = [];
  stepSim(S, 1 / 60);
  const saved = serializeGameState(S);
  assert.equal(saved.wave, 2);
  assert.equal(saved.phase, 'PLACE');
  assert(saved.gold > gold);
  assert.equal(saved.waveStart, undefined);
  delete saved.rngState;
  delete saved.combatState;
  const restored = createInitialState();
  assert(deserializeIntoState(restored, saved));
  assert.equal(restored.gold, S.gold);
  assert.equal(restored.wave, 2);
});
