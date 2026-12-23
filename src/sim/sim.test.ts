import test from 'node:test';
import assert from 'node:assert/strict';
import { BLUEPRINTS, BP_LIST } from '../data/blueprints';
import { ECO, WAY, fmtNum } from '../data/constants';
import {
  ALL_SPEC_IDS,
  ETERNAL_IDS,
  IMMORTAL_IDS,
  LEGEND_IDS,
  MYTHIC_IDS,
  SPECIALS,
} from '../data/specials';
import { getWaveSpec } from '../data/waves';
import { computeRoute } from './pathfinding';
import { createInitialState, keptGems, matchRecipe } from './state';
import {
  autoPlaceBlueprint,
  buyMiner,
  buyMinerEff,
  createGemObj,
  fuseSpecial,
  initGame,
  pickCandidate,
  startWave,
} from './actions';
import { stepSim } from './combat';

test('A* pathfinding computes open route and detects full blockage', () => {
  const open = computeRoute(() => false);
  assert.ok(open, 'Open route must exist');
  assert.ok(open.steps >= 70, `Expected >=70 steps on 23x23 board, got ${open.steps}`);
  assert.equal(open.cells[0], WAY[0].c);
  assert.equal(open.cells[open.cells.length - 1], WAY[3].c);

  const blocked = computeRoute(() => true);
  assert.equal(blocked, null, 'Fully blocked board must return null route');
});

test('All 8 blueprints (including 5 diagonal arrays) are valid and exceed 200 steps', () => {
  assert.equal(BP_LIST.length, 8);
  const diagCount = BP_LIST.filter(bp => bp.isDiag).length;
  assert.equal(diagCount, 5);
  for (const bp of BP_LIST) {
    assert.ok(bp.finalRoute, `Blueprint ${bp.id} must have a valid final route`);
    assert.ok(
      bp.targetSteps > 200,
      `Blueprint ${bp.id} expected >200 steps, got ${bp.targetSteps}`,
    );
  }
  assert.ok(BLUEPRINTS.diag_blade.targetSteps > 300);
});

test('All 36 special towers exist across 4 tiers and 4 Eternals fuse into Immortal Sovereign', () => {
  assert.equal(LEGEND_IDS.length, 20);
  assert.equal(MYTHIC_IDS.length, 10);
  assert.equal(ETERNAL_IDS.length, 5);
  assert.equal(IMMORTAL_IDS.length, 1);
  assert.equal(ALL_SPEC_IDS.length, 36);

  const S = createInitialState(42);
  initGame(S, 1);
  const coords = [5 * 23 + 5, 5 * 23 + 7, 7 * 23 + 5, 7 * 23 + 7];
  const etIds = ETERNAL_IDS.slice(0, 4);
  etIds.forEach((eid, idx) => {
    S.cells[coords[idx]] = createGemObj(S, coords[idx], null, 3, {
      specId: eid,
      star: idx === 0 ? 3 : 1,
      mvp: 2,
      cand: false,
    });
  });

  const m = matchRecipe(S, 'immortal_sovereign');
  assert.ok(m, '4 Eternals must satisfy immortal_sovereign recipe');

  const ok = fuseSpecial(S, 'immortal_sovereign');
  assert.equal(ok, true);
  assert.equal(S.immortalCount, 1);
  assert.ok(S.cameraFocusEvent, 'Immortal fusion must trigger cameraFocusEvent');
  assert.ok(S.cameraFocusEvent.duration >= 1.2);

  const sov = keptGems(S).find(g => g.specId === 'immortal_sovereign');
  assert.ok(sov, 'Immortal Sovereign must be on board');
  assert.equal(sov.star, 3, 'Must inherit max star');
  assert.equal(sov.mvp, 8, 'Must sum MVP stacks across all 4 Eternals');
  assert.equal(
    S.drones.length,
    SPECIALS.immortal_sovereign.drones,
    'Must spawn 16 starfighter drones',
  );
});

test('Economy formatting (万/M/B/T/Qa/Qi) and 100-level miner efficiency + endless W100 wave scaling', () => {
  assert.equal(fmtNum(950), '950');
  assert.equal(fmtNum(15_400), '1.54万');
  assert.equal(fmtNum(2_350_000), '2.35M');
  assert.equal(fmtNum(4.2e9), '4.20B');
  assert.equal(fmtNum(7.8e12), '7.80T');
  assert.equal(fmtNum(1.25e15), '1.25Qa');
  assert.equal(fmtNum(3.5e18), '3.50Qi');

  assert.ok(ECO.minerYield(100) > 1e5, 'Lv.100 miner yield must scale massively for endless waves');
  const w100 = getWaveSpec(100);
  assert.ok(w100.boss, 'Wave 100 must include an endless titan boss');
  assert.ok(w100.boss.hp > 1e10);

  const S = createInitialState(7);
  initGame(S, 1);
  S.gold = 1e6;
  assert.equal(buyMiner(S, 5), true);
  assert.equal(S.miners, 6);
  assert.equal(buyMinerEff(S, 3), true);
  assert.equal(S.minerEffLv, 3);
});

test('Full gameplay loop: auto-place blueprint -> pick -> start wave 1 -> clear wave', () => {
  const S = createInitialState(99);
  initGame(S, 0);
  assert.equal(S.phase, 'PLACE');

  const placed = autoPlaceBlueprint(S);
  assert.equal(placed, true);
  assert.equal(S.phase, 'PICK');

  const chosen = S.cells[S.selectedCell];
  assert.ok(chosen && chosen.type === 'GEM' && chosen.cand);
  assert.equal(pickCandidate(S, chosen, true), true);
  assert.equal(S.phase, 'READY');
  assert.equal(keptGems(S).length, 1);

  assert.equal(startWave(S), true);
  assert.equal(S.phase, 'COMBAT');

  for (let i = 0; i < 2400 && S.phase === 'COMBAT'; i++) {
    stepSim(S, 0.05);
  }
  assert.equal(S.phase, 'PLACE', 'Wave 1 should finish and advance to Wave 2 PLACE');
  assert.equal(S.wave, 2);
  assert.ok(S.totalDmg > 0, 'Tower must have dealt damage');
  assert.ok(S.earnedGold > 0, 'Player must have earned gold');
});
