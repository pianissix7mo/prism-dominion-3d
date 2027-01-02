import test from 'node:test';
import assert from 'node:assert/strict';
import { N } from '../data/constants';
import { initGame } from './actions';
import { spawnEnemy, stepSim } from './combat';
import { MAPS, MAP_IDS, type MapId } from './maps';
import { simulateRun } from './simulator';
import { createInitialState, previewCell, stateAirSeg, stateWaypoints } from './state';
import { SAVE_KEY, deserializeIntoState, restoreSavedGame, serializeGameState } from './storage';
import { countTerrain } from './terrain';

test('all 5 tactical maps have distinct valid waypoints, balanced routes, and themed terrain', () => {
  const signatures = new Set<string>();

  for (const mapId of MAP_IDS) {
    const def = MAPS[mapId];
    assert.equal(def.waypoints.length, 4);
    for (const wp of def.waypoints) {
      assert.ok(wp.x >= 0 && wp.x < N && wp.y >= 0 && wp.y < N, `Waypoint out of bounds on ${mapId}`);
    }
    const sig = def.waypoints.map(w => `${w.x},${w.y}`).join('|');
    assert.equal(signatures.has(sig), false, `Duplicate waypoint layout on ${mapId}`);
    signatures.add(sig);

    const S = createInitialState(1234);
    S.effects = 0;
    initGame(S, 1, 'none', mapId);
    assert.equal(S.mapId, mapId);
    assert.ok(S.route && S.route.steps >= 74, `Route too short on ${mapId}: ${S.route?.steps}`);
    assert.equal(S.route.cells[0], def.waypoints[0].c);
    assert.equal(S.route.cells[S.route.cells.length - 1], def.waypoints[3].c);
    assert.ok(stateAirSeg(S).len >= 60, `Air route too short on ${mapId}`);

    // Themed terrain counts match exact map definition and never overlap waypoints
    assert.equal(countTerrain(S.terrain, 'highland'), def.terrainCounts.highlands);
    assert.equal(countTerrain(S.terrain, 'leyline'), def.terrainCounts.leylines);
    assert.equal(countTerrain(S.terrain, 'rift'), def.terrainCounts.rifts);
    for (const wp of def.waypoints) {
      assert.equal(S.terrain[wp.c], null);
      assert.equal(previewCell(S, wp.c)?.ok, false);
    }

    // Spawned ground & air enemies originate at map's start waypoint and travel along map's route
    S.phase = 'COMBAT';
    S.queue = [];
    spawnEnemy(S, {
      t: 0,
      kind: 'fly',
      name: '飞羽测试',
      hp: 500,
      armor: 0,
      speed: 2.0,
      bounty: 10,
      leak: 1,
      fly: true,
      isBoss: false,
      regen: false,
    });
    const flier = S.enemies[0];
    assert.equal(flier.x, stateWaypoints(S)[0].x + 0.5);
    assert.equal(flier.y, stateWaypoints(S)[0].y + 0.5);
    stepSim(S, 0.25);
    assert.ok(flier.dist > 0);
  }
});

test('random map selection draws varied maps across seeds and persists cleanly in saves', () => {
  const drawn = new Set<MapId>();
  for (let seed = 1; seed <= 60; seed++) {
    const S = createInitialState(seed * 997);
    S.effects = 0;
    initGame(S, 1, 'none', 'random');
    drawn.add(S.mapId);
  }
  assert.equal(drawn.size, MAP_IDS.length, `Expected all 5 maps drawn, got ${Array.from(drawn).join(',')}`);

  // Save/load round-trip preserves chosen non-classic mapId, while legacy saves without mapId default to citadel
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
    const S = createInitialState(404);
    S.effects = 0;
    initGame(S, 1, 'none', 'spiral_sanctum');
    const snap = serializeGameState(S);
    assert.equal(snap.mapId, 'spiral_sanctum');
    store.set(SAVE_KEY, JSON.stringify(snap));

    const restored = createInitialState(1);
    restored.effects = 0;
    assert.equal(restoreSavedGame(restored), true);
    assert.equal(restored.mapId, 'spiral_sanctum');
    assert.equal(restored.route?.cells[restored.route.cells.length - 1], MAPS.spiral_sanctum.waypoints[3].c);

    // Legacy snapshot without mapId defaults to citadel
    const legacy = { ...snap };
    delete legacy.mapId;
    const legacyState = createInitialState(1);
    legacyState.effects = 0;
    assert.equal(deserializeIntoState(legacyState, legacy), true);
    assert.equal(legacyState.mapId, 'citadel');
  } finally {
    if (prevWin === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWin;
  }
});

test('all 5 tactical maps complete multi-wave headless simulations cleanly without softlocks', () => {
  for (const mapId of MAP_IDS) {
    const r = simulateRun('balanced_classic', 101, { maxWave: 8, mapChoice: mapId });
    assert.ok(r.finalWave >= 8, `Map ${mapId} died early at wave ${r.finalWave}`);
    assert.ok(r.finalLives > 0, `Map ${mapId} had no lives left`);
  }
});
