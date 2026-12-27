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
  demolishGem,
  fuseSpecial,
  initGame,
  pickCandidate,
  startWave,
  toggleLockGem,
} from './actions';
import { stepSim } from './combat';
import {
  SAVE_VERSION,
  deserializeIntoState,
  serializeGameState,
  validateSavePayload,
} from './storage';

test('A* pathfinding computes open route and detects full blockage', () => {
  const open = computeRoute(() => false);
  assert.ok(open, 'Open route must exist');
  assert.ok(open.steps >= 70, `Expected >=70 steps on 23x23 board, got ${open.steps}`);
  assert.equal(open.cells[0], WAY[0].c);
  assert.equal(open.cells[open.cells.length - 1], WAY[3].c);

  const blocked = computeRoute(() => true);
  assert.equal(blocked, null, 'Fully blocked board must return null route');
});

test('All 8 blueprints (including 5 diagonal arrays) are valid, exceed 200 steps, and never clip corners', () => {
  assert.equal(BP_LIST.length, 8);
  const diagCount = BP_LIST.filter(bp => bp.isDiag).length;
  assert.equal(diagCount, 5);
  for (const bp of BP_LIST) {
    assert.ok(bp.finalRoute, `Blueprint ${bp.id} must have a valid final route`);
    assert.ok(
      bp.targetSteps > 200,
      `Blueprint ${bp.id} expected >200 steps, got ${bp.targetSteps}`,
    );
    const cells = bp.finalRoute.cells;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      assert.equal(
        bp.cellSet.has(c),
        false,
        `Blueprint ${bp.id} route must not step onto wall cell ${c}`,
      );
      if (i > 0) {
        const prev = cells[i - 1];
        const dx = Math.abs((c % 23) - (prev % 23));
        const dy = Math.abs(Math.floor(c / 23) - Math.floor(prev / 23));
        assert.equal(
          dx + dy,
          1,
          `Blueprint ${bp.id} route step ${i - 1}->${i} must be strictly 4-connected (no diagonal corner clipping)`,
        );
      }
    }
  }
  assert.ok(BLUEPRINTS.diag_blade.targetSteps > 300);
});

test('All 60 special towers exist across 4 tiers and 4 Eternals fuse into Immortal Sovereign', () => {
  assert.equal(LEGEND_IDS.length, 32);
  assert.equal(MYTHIC_IDS.length, 22);
  assert.equal(ETERNAL_IDS.length, 5);
  assert.equal(IMMORTAL_IDS.length, 1);
  assert.equal(ALL_SPEC_IDS.length, 60);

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

test('Economy formatting (万/M/B/T/scientific) and 100-level miner efficiency + endless W100 wave scaling', () => {
  assert.equal(fmtNum(950), '950');
  assert.equal(fmtNum(15_400), '1.54万');
  assert.equal(fmtNum(2_350_000), '2.35M');
  assert.equal(fmtNum(4.2e9), '4.20B');
  assert.equal(fmtNum(7.8e12), '7.80T');
  assert.equal(fmtNum(1.25e15), '1.25×10¹⁵');
  assert.equal(fmtNum(3.5e18), '3.50×10¹⁸');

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

test('Full gameplay loop: auto-place -> pick -> persistent risk across wave clear', () => {
  const S = createInitialState(99);
  initGame(S, 0);
  assert.equal(S.phase, 'PLACE');

  // Enable Greed risk mode (1) before wave 1 and verify it persists into wave 2
  S.risk = 1;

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
  assert.equal(S.risk, 1, 'Selected risk mode must persist across waves');
  assert.ok(S.totalDmg > 0, 'Tower must have dealt damage');
  assert.ok(S.earnedGold > 0, 'Player must have earned gold');
});

test('Tower lock prevents accidental demolish until unlocked', () => {
  const S = createInitialState(123);
  initGame(S, 1);
  const c = 6 * 23 + 6;
  const g = createGemObj(S, c, 'ruby', 3, { cand: false, star: 2 });
  S.cells[c] = g;

  assert.equal(toggleLockGem(S, g), true);
  assert.equal(g.locked, true);
  assert.equal(demolishGem(S, g), false, 'Locked tower must not be demolished');
  assert.ok(S.cells[c]?.type === 'GEM', 'Locked tower must remain on board');

  assert.equal(toggleLockGem(S, g), true);
  assert.equal(g.locked, false);
  assert.equal(demolishGem(S, g), true, 'Unlocked tower can be demolished');
  assert.equal(S.cells[c]?.type, 'WALL', 'Demolished tower turns into maze wall');
});

test('Versioned auto-save serialization round-trips board, locked towers, and risk mode', () => {
  const S = createInitialState(777);
  initGame(S, 2);
  S.wave = 18;
  S.gold = 9876;
  S.lives = 17;
  S.risk = 2;
  S.miners = 5;
  S.minerEffLv = 4;
  S.activeBpId = 'diag_blade';

  const c = 8 * 23 + 8;
  const g = createGemObj(S, c, 'diamond', 3, { cand: false, star: 4, mvp: 2, locked: true });
  S.cells[c] = g;

  const payload = serializeGameState(S);
  assert.equal(payload.version, SAVE_VERSION);
  assert.ok(validateSavePayload(payload), 'Serialized payload must validate');
  assert.equal(
    validateSavePayload({ ...payload, version: SAVE_VERSION + 99 }),
    null,
    'Incompatible version must be rejected',
  );

  const restored = createInitialState(1);
  initGame(restored, 0);
  const ok = deserializeIntoState(restored, payload);
  assert.equal(ok, true);
  assert.equal(restored.wave, 18);
  assert.equal(restored.gold, 9876);
  assert.equal(restored.lives, 17);
  assert.equal(restored.risk, 2);
  assert.equal(restored.miners, 5);
  assert.equal(restored.minerEffLv, 4);
  assert.equal(restored.activeBpId, 'diag_blade');

  const restoredGem = restored.cells[c];
  assert.ok(restoredGem && restoredGem.type === 'GEM');
  assert.equal(restoredGem.locked, true);
  assert.equal(restoredGem.star, 4);
  assert.equal(restoredGem.mvp, 2);
});

