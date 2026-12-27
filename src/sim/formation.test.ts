import assert from 'node:assert/strict';
import test from 'node:test';
import { ELEM_KEYS, type ElementId } from '../data/elements';
import { ALL_SPEC_IDS, SPECIALS, ETERNAL_IDS } from '../data/specials';
import { relics } from '../data/relics';
import { AIR_SEG, ECO, fmtNum } from '../data/constants';
import { createGemObj, fuseSpecial, initGame, startWave } from './actions';
import { addPoison, addSlow, applyDamage, castDecree, fireTower, spawnEnemy, stepSim } from './combat';
import { lifeCap, sovereign, starPower, stack } from './formation';
import {
  createInitialState,
  gemStat,
  keptGems,
  matchRecipe,
  refreshAuras,
  reroute,
  spawnBeam,
  type GameState,
} from './state';
import { deserializeIntoState, restoreSavedGame, SAVE_KEY, serializeGameState } from './storage';

function board() {
  const S = createInitialState(42);
  initGame(S, 1);
  S.phase = 'READY';
  return S;
}

function place(S: GameState, c: number, id: string) {
  const special = !!SPECIALS[id];
  const g = createGemObj(S, c, special ? null : (id as ElementId), 3, { specId: special ? id : null });
  S.cells[c] = g;
  return g;
}

function enemy(S: GameState, x = 10, y = 10) {
  spawnEnemy(S, {
    kind: 'normal',
    t: 0,
    name: 'test',
    hp: 1e7,
    armor: 0,
    speed: 1,
    bounty: 100,
    leak: 2,
    fly: false,
    isBoss: false,
    regen: false,
  });
  const e = S.enemies.at(-1)!;
  e.x = x;
  e.y = y;
  return e;
}

test('every recipe is reachable from base gems, new relics fuse, restore and fire', () => {
  const unlocked = new Set<string>();
  for (let pass = 0; pass < 5; pass++)
    for (const id of ALL_SPEC_IDS) {
      if (
        SPECIALS[id].need.every((r) =>
          r.kind === 'spec'
            ? unlocked.has(r.specId)
            : r.kind === 'anyEternal'
              ? ETERNAL_IDS.some((e) => unlocked.has(e))
              : r.kind === 'elem'
                ? ELEM_KEYS.includes(r.elem) && r.minQ <= 3
                : true,
        )
      )
        unlocked.add(id);
    }
  assert.equal(unlocked.size, 60);
  for (const sp of Object.values(relics)) {
    const S = board();
    sp.need.forEach((r, i) =>
      place(S, 240 + i, r.kind === 'spec' ? r.specId : r.kind === 'elem' ? r.elem : 'ruby'),
    );
    assert(matchRecipe(S, sp.id), sp.id);
    assert(fuseSpecial(S, sp.id));
    const copy = board();
    assert(deserializeIntoState(copy, serializeGameState(S)));
    const g = keptGems(copy)[0];
    assert.equal(g.specId, sp.id);
    assert.equal(copy.drones.length, sp.drones);
    const target = enemy(copy);
    assert(fireTower(copy, g));
    assert(target.hp < target.maxHp, sp.name);
  }
});

test('legacy consolidation backs up exact bytes, preserves blocking cells and cannot award levels twice', () => {
  const S = board();
  const a = place(S, 240, sovereign),
    b = place(S, 241, sovereign);
  a.star = 1;
  b.star = 40;
  a.mvp = 9;
  a.greedBonus = 8;
  a.locked = true;
  reroute(S);
  const raw = JSON.stringify(serializeGameState(S));
  const storage = new Map([[SAVE_KEY, raw]]);
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (k: string) => storage.get(k) ?? null,
        setItem: (k: string, v: string) => storage.set(k, v),
      },
    },
  });
  try {
    const copy = board();
    assert(restoreSavedGame(copy));
    assert.equal(storage.size, 2);
    assert([...storage.values()].every((v) => v === raw));
    assert.deepEqual(copy.route?.cells, S.route?.cells);
    assert.equal(copy.cells[a.c]?.type, 'WALL');
    const g = copy.field.lord!;
    assert.deepEqual([g.c, g.star, g.mvp, g.greedBonus, g.level, g.locked], [241, 41, 9, 8, 11, true]);
    assert.equal(copy.drones.length, 16);
    assert(deserializeIntoState(copy, serializeGameState(copy)));
    assert.equal(copy.field.lord?.level, 11);
    assert.equal(keptGems(copy).length, 1);
  } finally {
    if (prev) Object.defineProperty(globalThis, 'window', prev);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});

test('six fusions keep one anchor, unlock domain, active and 51 without adding ten stars', () => {
  const S = board();
  const ally = place(S, 239, 'ruby');
  for (let i = 0; i < 6; i++) {
    const start = 240 + 4 * i;
    ETERNAL_IDS.slice(0, 4).forEach((id, index) => place(S, start + index, id));
    assert(
      fuseSpecial(
        S,
        sovereign,
        keptGems(S).find((g) => g.c === start),
      ),
    );
    const lord = S.field.lord!;
    assert.equal(lord.level, 1 + 10 * i);
    assert.equal(lord.c, 240);
    assert.equal(lord.star, 0);
    assert.equal(keptGems(S).length, 2);
    assert.equal(S.drones.length, 16);
    assert.equal(ally.auraDmg, i >= 3 ? 1.38 : 1.2);
    S.phase = 'COMBAT';
    assert.equal(castDecree(S), i >= 4);
    assert.equal(castDecree(S), false);
    S.decreeCd = S.decreeT = 0;
    S.phase = 'READY';
  }
  assert(starPower(60) / starPower(50) < 2);
});

test('stacking uses best three independent of order, range and source family', () => {
  assert(Math.abs(stack([0.1, 1, 1, 1]) - 1.55) < 1e-12);
  const S = board();
  const g = place(S, 240, 'pearl');
  for (let i = 1; i <= 4; i++) place(S, 240 + i, 'relic_compass');
  place(S, 20, 'relic_abyss');
  place(S, 239, sovereign);
  place(S, 238, 'harmonic_spire');
  refreshAuras(S);
  assert.equal(g.gifts?.compass, 1.55);
  assert(!g.gifts?.abyss);
  assert(g.auraSpd > 1.5);
});

test('ward, slow extension, bounty, armor shred and prism support affect actual combat', () => {
  const S = board();
  const g = place(S, 240, 'diamond');
  const e = enemy(S);
  e.trait = 'ward';
  assert.equal(applyDamage(S, e, 100, g, { pure: true }), 0);
  ['eye', 'idol', 'ice', 'abyss', 'lava', 'prism'].forEach((key, i) =>
    place(S, 238 + 23 + i, 'relic_' + key),
  );
  refreshAuras(S);
  assert(g.auraDmg > 0);
  assert.equal(applyDamage(S, e, 100, g, { pure: true }), 62.5);
  assert(e.shred > 0);
  addSlow(e, 0.3, 1, g);
  assert.equal(e.slowT, 1.4);
  applyDamage(S, e, 1e10, g);
  assert.equal(S.report.extraGold, 30);
  assert(S.report.assists > 0);
});

test('global cover blocks one leak, heals at settlement and speeds spell recharge', () => {
  const S = board();
  ['tree', 'soul', 'glass'].forEach((k, i) => place(S, 240 + i, 'relic_' + k));
  refreshAuras(S);
  assert.equal(lifeCap(S), ECO.maxLives + 6);
  assert(startWave(S));
  S.spellCd.orbital = 5;
  S.queue = [];
  const before = S.lives;
  for (let i = 0; i < 2; i++) {
    const e = enemy(S);
    e.fly = true;
    e.dist = AIR_SEG.len + 1;
  }
  stepSim(S, 0.1);
  assert.equal(S.report.blocked, 1);
  assert.equal(S.report.lost, 2);
  assert.equal(S.report.healed, 2);
  assert.equal(S.lives, before);
  assert.equal(S.spellCd.orbital, 4.875);
  assert(S.soulCd > 0);
});

test('all six bonds count kept base gems only and disappear on removal', () => {
  const S = board();
  const g = place(S, 240, 'ruby');
  const initial = gemStat(S, g);
  let c = 60;
  for (const elem of [
    ...ELEM_KEYS,
    'ruby',
    'sapphire',
    'sapphire',
    'sapphire',
    'sapphire',
    'emerald',
    'emerald',
    'amethyst',
    'amethyst',
    'amethyst',
  ])
    place(S, c++, elem);
  refreshAuras(S);
  assert.equal(S.field.types, 10);
  const boosted = gemStat(S, g);
  assert(boosted.dmg > initial.dmg * 1.5 && boosted.range > initial.range && boosted.rate > initial.rate);
  const e = enemy(S),
    other = enemy(S, 11);
  assert.equal(e.controlScale, 0.8);
  addPoison(S, e, 5, 3, g);
  applyDamage(S, e, 1e9, g);
  assert.equal(other.poisons.length, 1);
  for (const t of keptGems(S)) if (t !== g) t.cand = true;
  refreshAuras(S);
  assert.equal(S.field.types, 1);
  assert.equal(gemStat(S, g).dmg, initial.dmg);
});

test('high exponent labels are short, duplicate beams merge', () => {
  assert.equal(fmtNum(8.93193471e39), '8.93×10³⁹');
  const S = board();
  const beam = { x1: 0, y1: 1, z1: 2, x2: 2, y2: 2, z2: 1, w: 1, life: 0.2, maxLife: 0.2, col: '#fff' };
  for (let i = 0; i < 8; i++) spawnBeam(S, { ...beam });
  assert.equal(S.beams.length, 1);
});

test('storm chains, compass bounces, veil detection and cup collateral affect distinct enemies', () => {
  const random = Math.random;
  Math.random = () => 0;
  try {
    for (const key of ['cup', 'compass', 'storm']) {
      const S = board();
      const g = place(S, 240, 'relic_' + key);
      refreshAuras(S);
      const first = enemy(S, 10.5, 10.5);
      first.trait = 'veil';
      assert(!fireTower(S, g));
      place(S, 241, 'relic_eye');
      refreshAuras(S);
      const next = enemy(S, 11.5, 10.5);
      next.left = first.left + 1;
      assert(fireTower(S, g));
      assert(first.hp < first.maxHp && next.hp < next.maxHp, key);
      assert(S.report.support.size > 0);
    }
  } finally {
    Math.random = random;
  }
});

test('the second primary shot activates at eleven, fleet and decree improve damage', () => {
  const S = board();
  const g = place(S, 240, sovereign);
  g.level = 1;
  refreshAuras(S);
  const first = enemy(S);
  first.left = 1;
  const second = enemy(S, 21, 10);
  assert(fireTower(S, g));
  assert.equal(second.hp, second.maxHp);
  g.level = 11;
  first.dead = false;
  first.hp = first.maxHp;
  assert(fireTower(S, g));
  assert(second.hp < second.maxHp);
  g.level = 20;
  const before = gemStat(S, g).dps;
  g.level = 21;
  assert(gemStat(S, g).dps > before * 1.02);
  g.level = 41;
  S.phase = 'COMBAT';
  const base = gemStat(S, g).dmg;
  assert(castDecree(S));
  assert(gemStat(S, g).dmg > base * 1.44);
});

test('failed backup leaves the board and original bytes untouched', () => {
  const S = board();
  place(S, 240, sovereign);
  const raw = JSON.stringify(serializeGameState(S));
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => (key === SAVE_KEY ? raw : null),
        setItem: () => {
          throw new Error('full');
        },
      },
    },
  });
  try {
    const copy = board();
    assert.equal(restoreSavedGame(copy), false);
    assert.equal(keptGems(copy).length, 0);
    assert.equal(window.localStorage.getItem(SAVE_KEY), raw);
  } finally {
    if (prev) Object.defineProperty(globalThis, 'window', prev);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
