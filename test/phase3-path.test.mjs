import { test } from 'node:test';
import assert from 'node:assert/strict';
import { astar, pathCost } from '../sim/path.js';
import { K } from '../sim/world.js';

// Build a tiny world from rows: '.' ground, '~' river, 'L' lava, '^' slope.
function grid(rows) {
  const h = rows.length, w = rows[0].length, kind = [];
  const map = { '.': K.GROUND, '~': K.WATER, L: K.LAVA, '^': K.SLOPE };
  for (const r of rows) for (const c of r) kind.push(map[c]);
  return { w, h, kind };
}
const at = (world, x, y) => y * world.w + x;
const cells = (world, path) => path.map((i) => [i % world.w, (i / world.w) | 0]);

test('A*: a straight line on open ground', () => {
  const w = grid(['.....', '.....', '.....']);
  const p = astar(w, at(w, 0, 1), at(w, 4, 1));
  assert.deepEqual(cells(w, p), [[1, 1], [2, 1], [3, 1], [4, 1]]);
  assert.equal(pathCost(w, at(w, 0, 1), p), 40);
  assert.deepEqual(astar(w, at(w, 2, 2), at(w, 2, 2)), []);
});

test('A*: diagonals cost 14, and the path is the cheapest', () => {
  const w = grid(['.....', '.....', '.....', '.....', '.....']);
  const p = astar(w, at(w, 0, 0), at(w, 4, 4));
  assert.equal(p.length, 4);
  assert.equal(pathCost(w, at(w, 0, 0), p), 56);
});

test('A*: walks around a lava wall and never cuts its corners', () => {
  const w = grid([
    '.....',
    '.LLL.',
    '.L...',
    '.L.LL',
    '.....',
  ]);
  const p = astar(w, at(w, 2, 2), at(w, 0, 0));
  for (const [x, y] of cells(w, p)) assert.notEqual(w.kind[at(w, x, y)], K.LAVA);
  // out of the pocket and round the wall: 8 straight steps either way, no diagonal is legal
  assert.equal(pathCost(w, at(w, 2, 2), p), 80);
  const blocked = grid(['.L.', 'L..', '...']);
  assert.equal(astar(blocked, at(blocked, 0, 0), at(blocked, 2, 2)), null, 'diagonal squeeze between lava');
});

test('A*: wades a river when the bridge is far, walks round when it is near', () => {
  const far = grid([
    '..~..',
    '..~..',
    '..~..',
    '..~..',
    '..~..',
    '..~..',
    '.....',
  ]);
  const a = astar(far, at(far, 1, 0), at(far, 3, 0));
  assert.ok(cells(far, a).some(([x, y]) => far.kind[at(far, x, y)] === K.WATER), 'should wade');
  const near = grid(['..~..', '.....']);
  const b = astar(near, at(near, 1, 0), at(near, 3, 0));
  assert.ok(cells(near, b).every(([x, y]) => near.kind[at(near, x, y)] !== K.WATER), 'should walk round');
});

test('A*: no way through a ring of slope and lava; never ends on lava', () => {
  const w = grid(['.....', '.^^^.', '.^.^.', '.^L^.', '.....']);
  assert.equal(astar(w, at(w, 0, 0), at(w, 2, 2)), null);
  assert.equal(astar(w, at(w, 0, 0), at(w, 2, 3)), null);
});

test('A*: the same question always gets the same answer', () => {
  const w = grid(['........', '........', '........', '........']);
  const a = astar(w, at(w, 0, 0), at(w, 7, 3)), b = astar(w, at(w, 0, 0), at(w, 7, 3));
  assert.deepEqual(a, b);
});
