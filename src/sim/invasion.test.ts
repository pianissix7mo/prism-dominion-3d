import assert from 'node:assert/strict';
import test from 'node:test';
import { initGame, startWave } from './actions';
import { addKnockback, addStun, applyDamage, spawnEnemy, stepSim } from './combat';
import { invasion } from './invasion';
import { createInitialState } from './state';
import { deserializeIntoState, serializeGameState } from './storage';

function ready() {
  const S = createInitialState(3);
  initGame(S, 1);
  S.wave = 200;
  S.endless = true;
  S.phase = 'READY';
  return S;
}

function titan() {
  const S = ready();
  assert(startWave(S));
  const boss = S.queue.find(unit => unit.isBoss)!;
  S.queue = [];
  spawnEnemy(S, boss);
  const e = S.enemies[0];
  assert(e.titan);
  return { S, e };
}

test('invasion draws persist and change on decade boundaries', () => {
  const S = ready(), copy = createInitialState();
  assert(deserializeIntoState(copy, serializeGameState(S)));
  for (let wave = 1; wave <= 210; wave++) {
    S.wave = copy.wave = wave;
    assert.equal(invasion(S), invasion(copy));
    if (wave < 10) assert.equal(invasion(S), null);
    copy.wave--;
    assert.equal(invasion(S) !== invasion(copy), wave % 10 === 0);
  }
});

test('percentage hits and mirror detonations share a single damage allowance', () => {
  const { S, e } = titan();
  const hit = () => applyDamage(S, e, 1e100, null, { pure: true, fractional: true });
  let dmg = hit();
  assert(dmg > 0);
  assert.equal(applyDamage(S, e, 1e100, null, { pure: true, noMirror: true }), 0);
  for (let i = 0; i < 60; i++) {
    stepSim(S, 1 / 60);
    dmg += hit();
  }
  assert(dmg / e.maxHp < .06 && dmg / e.maxHp > .058);
});

test('direct hits can break the shield but cannot skip either titan phase', () => {
  const { S, e } = titan();
  const hit = () => applyDamage(S, e, 1e100, null, { pure: true });
  hit();
  assert.equal(e.hp / e.maxHp, .5);
  assert.equal(hit(), 0);
  for (let i = 0; i < 70; i++) stepSim(S, 1 / 60);
  hit();
  assert(e.lastStand && Math.abs(e.hp / e.maxHp - .22) < 1e-6);
  assert.equal(hit(), 0);
  assert(S.enemies.length > 1);
});

test('chained control grants temporary protection and clears stun', () => {
  const { e } = titan();
  e.dist = 10;
  addStun(e, 1);
  assert(e.stunT > 0);
  addKnockback(e, 4);
  assert.equal(e.unstoppable, 5);
  assert.equal(e.stunT, 0);
  assert.equal(e.dist, 10);
});
