// The extra views (render/views/) draw the valley canvas in six other ways.
// They are browser code, so these tests read their source: every view only
// reads the state, uses no randomness or clock of its own, and is listed.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../render/views/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.js'));
const src = Object.fromEntries(files.map((f) => [f, readFileSync(new URL(f, dir), 'utf8')]));

test('every view module is registered, with a button in the page', () => {
  const index = src['index.js'], page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const f of files) if (f !== 'index.js' && f !== 'common.js') assert.match(index, new RegExp(`from './${f}'`), `${f} is not registered`);
  const ids = [...index.matchAll(/^\s{2}(\w+): '[^']+',$/gm)].map((m) => m[1]);
  assert.equal(ids.length, 6);
  for (const id of ids) assert.match(page, new RegExp(`data-view="${id}"`), `no button for ${id}`);
});

test('views never write the state', () => {
  for (const [f, s] of Object.entries(src)) {
    // an assignment to state.<anything>, or a push/splice/sort on a state array
    assert.ok(!/\bstate\.[\w.[\]]+\s*(=(?!=)|\+=|-=|\+\+|--)/.test(s), `${f} assigns into the state`);
    assert.ok(!/\bstate\.[\w.]+\.(push|splice|pop|shift|unshift|sort|reverse|fill)\(/.test(s), `${f} mutates a state array`);
  }
});

test('views use no randomness or clock of their own', () => {
  for (const [f, s] of Object.entries(src)) {
    assert.ok(!/Math\.random/.test(s), `${f} uses Math.random`);
    assert.ok(!/Date\.now|performance\.now/.test(s), `${f} reads the clock`);
  }
});

test('every view has the shape main.js uses', () => {
  for (const f of ['diorama.js', 'side.js', 'engraving.js', 'trails.js', 'survey.js', 'glyphs.js']) {
    for (const m of ['draw(', 'cellAt(', 'where(', 'nearest:', 'invalidate()']) assert.ok(src[f].includes(m), `${f} lacks ${m}`);
  }
});
