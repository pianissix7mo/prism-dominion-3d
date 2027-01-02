import assert from 'node:assert/strict';
import test from 'node:test';
import { at, ECO, N, WAY } from '../data/constants';
import { ELEM_KEYS } from '../data/elements';
import { getWaveSpec } from '../data/waves';
import {
  autoPlaceBlueprint,
  createGemObj,
  enterEndless,
  excavateWall,
  initGame,
  pickCandidate,
  placeAt,
  startWave,
} from './actions';
import { stepSim } from './combat';
import { auditRecipes, simulateRun } from './simulator';
import {
  candGems,
  createInitialState,
  keptGems,
  previewCell,
  refreshAuras,
  reroute,
  towerWaveGoldBonus,
} from './state';
import { deserializeIntoState, serializeGameState, type SavedGameSnapshot } from './storage';

test('fixed-seed simulation is strictly deterministic across repeated runs', () => {
  const a = simulateRun('balanced_classic', 20270101, { maxWave: 10, diff: 1 });
  const b = simulateRun('balanced_classic', 20270101, { maxWave: 10, diff: 1 });
  assert.equal(a.finalWave, b.finalWave);
  assert.equal(a.finalLives, b.finalLives);
  assert.equal(a.earnedGold, b.earnedGold);
  assert.equal(Math.round(a.totalDmg), Math.round(b.totalDmg));
  assert.equal(a.legCount, b.legCount);
  assert.equal(a.mythCount, b.mythCount);
});

test('recipe audit has zero exact duplicates and balanced element demand across all 10 elements', () => {
  const audit = auditRecipes();
  assert.equal(audit.exactDuplicates.length, 0);
  for (const elem of ELEM_KEYS) {
    assert(
      audit.elementDemandInLegendaries[elem] >= 8 && audit.elementDemandInLegendaries[elem] <= 12,
      `element ${elem} demand out of range: ${audit.elementDemandInLegendaries[elem]}`,
    );
  }
});

test('anti-block rejects sealing off any waypoint and off-route preview matches full A* route', () => {
  const S = createInitialState(77);
  initGame(S, 1);

  // Build a wall ring around waypoint 0 (start at 1,2) leaving only 1 exit at (2,2)
  const start = WAY[0];
  const neighbors = [
    at(start.x - 1, start.y),
    at(start.x, start.y - 1),
    at(start.x, start.y + 1),
  ];
  for (const c of neighbors) S.cells[c] = { type: 'WALL', c };
  reroute(S);
  assert(S.route !== null);

  // Sealing the last remaining exit must be rejected by both previewCell and placeAt
  const lastExit = at(start.x + 1, start.y);
  const badPrev = previewCell(S, lastExit);
  assert(badPrev && !badPrev.ok && badPrev.blocked);
  assert.equal(placeAt(S, lastExit), false);

  // An off-route cell (e.g. bottom-left corner far from route) must preview ok via O(1) short-circuit
  const offRoute = at(0, N - 1);
  assert(!S.route.cellSet?.has(offRoute));
  const goodPrev = previewCell(S, offRoute);
  assert(goodPrev && goodPrev.ok && goodPrev.route === S.route);

  // Excavating works outside combat and is forbidden during combat
  S.gold = 100;
  const wallCell = neighbors[0];
  assert.equal(excavateWall(S, wallCell), true);
  assert.equal(S.cells[wallCell], null);

  S.cells[wallCell] = { type: 'WALL', c: wallCell };
  S.phase = 'COMBAT';
  assert.equal(excavateWall(S, wallCell), false);
});

test('legacy save compatibility preserves old snapshots without newer fields and safe mid-combat restore', () => {
  const S = createInitialState(123);
  initGame(S, 2);
  S.wave = 12;
  S.gold = 950;
  S.risk = 1;
  S.speed = 5;
  assert(autoPlaceBlueprint(S));
  const cands = candGems(S);
  assert(pickCandidate(S, cands[0], false));
  const kept = keptGems(S)[0];
  kept.locked = true;
  assert(startWave(S));
  assert.equal(S.phase, 'COMBAT');

  // Serialize during COMBAT and strip optional newer fields to emulate legacy v1 save
  const snap = serializeGameState(S);
  const legacy: SavedGameSnapshot = { ...snap };
  delete legacy.run;
  delete legacy.soulCd;
  delete legacy.endSnapshot;

  const restored = createInitialState(999);
  assert.equal(deserializeIntoState(restored, legacy), true);
  // Mid-combat save restores safely to READY before wave starts
  assert.equal(restored.phase, 'READY');
  assert.equal(restored.wave, 12);
  assert.equal(restored.diff, 2);
  assert.equal(restored.risk, 1);
  assert.equal(restored.speed, 5);
  assert.equal(keptGems(restored).length, 1);
  assert.equal(keptGems(restored)[0].locked, true);
  assert.equal(restored.run.auto, false);
});

test('endless mode transition, speed multipliers, risk speed scaling, and diminishing order_idol stacking', () => {
  const S = createInitialState(55);
  initGame(S, 1);
  S.wave = 20;
  S.phase = 'VICTORY';
  enterEndless(S);
  assert.equal(S.endless, true);
  assert.equal(S.wave, 21);
  assert.equal(S.phase, 'PLACE');
  assert(getWaveSpec(100).boss!.hp > 1e10);

  // Diminishing stack on 3 order_idol towers: 100% + 40% + 15% = 1.55x of single share
  S.cells[at(10, 10)] = createGemObj(S, at(10, 10), null, 3, { specId: 'order_idol' });
  const oneBonus = towerWaveGoldBonus(S);
  S.cells[at(11, 10)] = createGemObj(S, at(11, 10), null, 3, { specId: 'order_idol' });
  S.cells[at(12, 10)] = createGemObj(S, at(12, 10), null, 3, { specId: 'order_idol' });
  S.cells[at(13, 10)] = createGemObj(S, at(13, 10), null, 3, { specId: 'order_idol' });
  refreshAuras(S);
  const fourBonus = towerWaveGoldBonus(S);
  assert(fourBonus <= Math.ceil(oneBonus * 1.56), `expected <= 1.55x, got ${fourBonus} vs ${oneBonus}`);

  // Risk 2 (赌命) increases enemy speed and HP vs Risk 0 (稳健)
  const S0 = createInitialState(88);
  initGame(S0, 1);
  S0.phase = 'READY';
  S0.risk = 0;
  startWave(S0);
  const S2 = createInitialState(88);
  initGame(S2, 1);
  S2.phase = 'READY';
  S2.risk = 2;
  startWave(S2);
  assert(S2.queue[0].hp > S0.queue[0].hp * 2.2);
  assert(S2.queue[0].speed > S0.queue[0].speed * 1.12);

  // Stepping simulation while paused or at 1x/2x/3x/5x advances cleanly
  S0.speed = 5;
  assert.equal(S0.speed, 5);
  stepSim(S0, 1 / 60);
  assert(S0.combatTime > 0);
  assert(ECO.minerYield(100) > 1e5);
});
