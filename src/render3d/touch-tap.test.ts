import assert from 'node:assert/strict';
import test from 'node:test';
import { at } from '../data/constants';
import { armDirectForge, initGame, placeAt } from '../sim/actions';
import { candGems, createInitialState, keptGems } from '../sim/state';
import { TouchTapTracker } from './touch-tap';

const pt = (pointerId: number, clientX = 100, clientY = 80) => ({ pointerId, clientX, clientY });

test('pinch/pan and cancelled touch never become a paid forge or a board placement', () => {
  const S = createInitialState(7);
  initGame(S);
  S.gold = 1000;
  const cell = at(10, 10);
  const tracker = new TouchTapTracker();
  const release = (p: ReturnType<typeof pt>) => {
    if (tracker.up(p)) placeAt(S, cell);
  };
  const pinch = () => {
    tracker.down(pt(1));
    tracker.down(pt(2, 200));
    tracker.move(pt(1, 130));
    release(pt(2, 200)); // stationary pivot lifted first
    release(pt(1, 130));
  };

  pinch();
  assert.equal(candGems(S).length, 0);
  assert.equal(S.cells[cell], null);
  assert(armDirectForge(S, 'diamond', 2));
  const cost = S.forgeMode!.cost;
  const before = S.gold;
  pinch();
  assert.equal(S.gold, before);
  assert.equal(S.cells[cell], null);

  tracker.down(pt(1));
  tracker.down(pt(2));
  tracker.cancel(pt(1));
  release(pt(2));
  release(pt(1));
  assert.equal(S.gold, before);

  tracker.down(pt(3));
  release(pt(3, 103, 82)); // normal single tap still works
  assert.equal(S.gold, before - cost);
  assert(keptGems(S).some(g => g.c === cell));
});

test('both lift orders, extra fingers, drag back to origin and pointer cancellation are not taps', () => {
  const t = new TouchTapTracker();
  t.down(pt(1));
  t.down(pt(2));
  assert(!t.up(pt(1)));
  t.down(pt(3)); // a new finger joins before the final finger is lifted
  assert(!t.up(pt(2)));
  assert(!t.up(pt(3)));
  t.down(pt(4));
  t.move(pt(4, 160));
  assert(!t.up(pt(4)));
  t.down(pt(5));
  t.cancel(pt(5));
  assert(!t.up(pt(5)));
  t.down(pt(6));
  assert(t.up(pt(6)));
});
