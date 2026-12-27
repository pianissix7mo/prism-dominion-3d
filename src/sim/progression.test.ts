import test from 'node:test';
import assert from 'node:assert/strict';
import { ECO } from '../data/constants';
import { createInitialState, gemStat, totalWaveClearIncome } from './state';
import { createGemObj, enterEndless, initGame, startWave } from './actions';
import { applyDamage, spawnEnemy, stepSim } from './combat';
import { serializeGameState, deserializeIntoState } from './storage';
import { chooseBlessing, damageRows, evolve, invest, overflow, ruleFor } from './progression';

function ready(wave: number) {
  const S = createInitialState(3);
  initGame(S, 1);
  S.wave = wave;
  S.endless = wave > 20;
  S.phase = 'READY';
  return S;
}

test('draft survives reload, can be claimed once, including the victory screen', () => {
  for (const wave of [4, 5, 20, 25, 185]) {
    const S = ready(wave);
    assert(startWave(S));
    S.queue = [];
    stepSim(S, 1 / 60);
    const restored = createInitialState();
    assert(deserializeIntoState(restored, serializeGameState(S)));
    assert.deepEqual(restored.run.offers, S.run.offers);
    assert.equal(new Set(S.run.offers).size, wave === 4 ? 0 : 3);
    if (wave === 4) continue;
    const id = restored.run.offers[0];
    assert(chooseBlessing(restored, id));
    assert(!chooseBlessing(restored, id));
    if (wave === 20) {
      assert(restored.endSnapshot?.win);
      enterEndless(restored);
      assert.equal(restored.wave, 21);
    }
    assert.equal(restored.run.ranks[id], 1);
    initGame(restored);
    assert.equal(restored.run.ranks[id], 0);
  }
});

test('automatic investment respects reserve, caps and legacy save defaults', () => {
  const S = ready(1);
  S.gold = 1000;
  assert(!invest(S));
  S.run.auto = true;
  S.run.reserve = 972;
  assert(invest(S));
  assert.equal(S.gold, 972);
  assert.equal(S.miners, 2);
  S.gold = 1e14;
  assert(invest(S));
  assert.equal(S.miners, ECO.minerMax);
  assert.equal(S.minerEffLv, ECO.minerEffMax);
  assert(!invest(S));
  const old = serializeGameState(S);
  delete old.run;
  assert(deserializeIntoState(S, old));
  assert(!S.run.auto);
  S.run.ranks.quarry = 1;
  const withBonus = totalWaveClearIncome(S);
  S.run.ranks.quarry = 0;
  assert(withBonus > totalWaveClearIncome(S));
});

test('auto investment happens only after rewards settle', () => {
  const S = ready(1);
  S.run.auto = true;
  S.run.reserve = 40;
  assert(startWave(S));
  stepSim(S, 1 / 60);
  assert.equal(S.miners, 1);
  S.enemies = [];
  S.queue = [];
  stepSim(S, 1 / 60);
  assert.equal(S.miners, 2);
  assert(S.gold >= 40);
});

test('boss shield breaks before HP, one phase change, two nonrecursive guards', () => {
  for (const wave of [5, 10]) {
    const S = ready(wave);
    startWave(S);
    const boss = S.queue.find(e => e.isBoss)!;
    spawnEnemy(S, boss);
    const e = S.enemies[0];
    const hit = (n: number) => applyDamage(S, e, n, null, { pure: true });
    hit(e.shield!);
    assert.equal(e.hp, e.maxHp);
    hit(e.maxHp * 0.55);
    assert(e.enraged);
    assert.equal(e.speed, boss.speed * 1.25);
    assert.equal(S.enemies.length, wave === 5 ? 3 : 1);
    hit(e.maxHp);
    assert.equal(S.enemies.length, 3);
    for (const g of S.enemies.slice(1)) {
      assert(!g.isBoss);
      applyDamage(S, g, 1e8, null, { pure: true });
    }
    assert.equal(S.enemies.length, 3);
  }
});

test('each evolution changes its own stat only once and persists', () => {
  for (const [path, stat] of [['sun','dmg'], ['tide','rate'], ['sky','range']] as const) {
    const S = ready(2);
    const g = createGemObj(S, 0, 'diamond', 3);
    S.cells[0] = g;
    const initial = gemStat(S, g)[stat];
    assert(evolve(S, g, path));
    assert(gemStat(S, g)[stat] > initial);
    assert(!evolve(S, g, 'sun'));
    assert(deserializeIntoState(S, serializeGameState(S)));
    const restored = S.cells[0];
    assert(restored?.type === 'GEM' && restored.path === path);
  }
  assert.equal(overflow(100, 1.28), 1.28);
});

test('endless rules rotate without stacking', () => {
  assert.equal(ruleFor(ready(24)).name, '常规');
  for (const w of [25, 50, 75, 100]) {
    const S = ready(w);
    const rule = ruleFor(S);
    assert.equal(rule.name, ({25:'疾行',50:'铁壁',75:'长夜',100:'疾行'} as Record<number,string>)[w]);
    assert(startWave(S));
    assert(S.queue[0].armor >= rule.armor);
  }
});

test('rolling damage expires, wave shares exclude overkill and player spells', () => {
  const S = ready(1);
  const g = createGemObj(S, 0, 'diamond', 2);
  const h = createGemObj(S, 1, 'ruby', 2);
  S.cells[0] = g;
  S.cells[1] = h;
  startWave(S);
  spawnEnemy(S, { ...S.queue[0], hp: 110 });
  const e = S.enemies[0];
  S.combatTime = 1;
  applyDamage(S, e, 10, null, { pure:true });
  applyDamage(S, e, 30, g, { pure:true });
  applyDamage(S, e, 500, h, { pure:true });
  assert.deepEqual(damageRows(S).map(r => r.share), [70,30]);
  assert.equal(damageRows(S)[0].dps, 70);
  S.combatTime = 4.1;
  assert.equal(damageRows(S)[0].dps, 0);
  assert.equal(S.report.total, 100);
});
