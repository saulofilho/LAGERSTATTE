// The chronicle: notable events as plain records (ids and numbers, never
// sentences; render/notebook.js writes those). Floods, eruptions and
// wanderers are recorded where they happen; this module adds what can only
// be seen at the end of a year: a kind gone from the valley, a hard year,
// the oldest animal yet, one line left, a trait that moved.

import { RULES } from './rules.js';
import { TRAITS } from './genes.js';

const D = (rules) => rules.time.daysPerYear;

export function freshRecords() {
  return { elder: {}, lines: {}, trait: {} };
}

const note = (state, year, kind, o) => state.chronicle.push({ year, day: state.time.day, kind, ...o });

/** The valley at its first dawn. */
export function founding(state) {
  const n = {};
  for (const a of state.animals) n[a.sp] = (n[a.sp] || 0) + 1;
  note(state, 0, 'founding', { n });
}

/**
 * Close a year's chronicle. `y` is the year's stats record, just closed;
 * `prev` the year before it (or null).
 */
export function yearChronicle(state, y, prev, rules = RULES) {
  const C = rules.chronicle, rec = state.records, year = y.year;
  const now = state.time.year * D(rules) + state.time.day;
  const bySp = {};
  for (const a of state.animals) (bySp[a.sp] ||= []).push(a);
  for (const sp of Object.keys(rules.species)) {
    const live = bySp[sp] || [], R = rules.species[sp];
    // gone from the valley
    if (prev && prev.popEnd[sp] > 0 && y.popEnd[sp] === 0) note(state, year, 'gone', { sp });
    // a hard year: many of a kind died
    const died = Object.values(y.deaths[sp] || {}).reduce((a, b) => a + b, 0), most = y.pop[sp][1];
    const drop = prev && prev.popEnd[sp] > 0 ? 1 - y.popEnd[sp] / prev.popEnd[sp] : 0;
    if (died >= C.hardMin && most > 0 && died >= C.hardShare * most && drop >= C.hardDrop) {
      const top = Object.entries(y.deaths[sp]).sort((p, q) => q[1] - p[1])[0][0];
      note(state, year, 'hard', { sp, died, of: most, cause: top });
    }
    // the oldest yet
    let old = null;
    for (const a of live) if (!old || a.born < old.born) old = a;
    if (old) {
      const age = Math.floor((now - old.born) / D(rules)), best = rec.elder[sp];
      if (age >= R.oldYears + C.elderEvery && (!best || age > best[0])) {
        // a new record, said once for each animal, and again only every 5 years it adds
        if (!best || best[1] !== old.id || age >= best[2] + C.elderEvery) { note(state, year, 'elder', { sp, id: old.id, age }); rec.elder[sp] = [age, old.id, age]; }
        else rec.elder[sp] = [age, old.id, best[2]];
      }
    }
    // one line left: every living animal of the kind descends from one founder
    if (live.length >= C.lineMin) {
      const line = live[0].line;
      if (live.every((a) => a.line === line) && rec.lines[sp] !== line) { note(state, year, 'line', { sp, line, n: live.length }); rec.lines[sp] = line; }
    }
    // a trait that moved: every further `step` of change from the kind's base
    const t = y.traits && y.traits[sp];
    if (t && live.length >= C.traitMin) {
      rec.trait[sp] ||= {};
      for (const tr of C.traits) {
        const base = rules.genes.base[sp][tr], steps = Math.trunc((t[tr][0] - base) / C.step);
        const was = rec.trait[sp][tr] || 0;
        if (Math.abs(steps) > Math.abs(was) || Math.sign(steps) !== Math.sign(was) && steps !== 0) {
          note(state, year, 'trait', { sp, trait: tr, mean: t[tr][0], base });
          rec.trait[sp][tr] = steps;
        }
      }
    }
  }
}

/** For the notebook: how a tagged animal died. The world never reads it. */
export function obituary(state, a, cause, fossil) {
  const nb = state.notebook;
  if (!nb.tagged.includes(a.id)) return;
  nb.dead[a.id] = {
    sp: a.sp, sex: a.sex, born: a.born, mother: a.mother, line: a.line, genes: { ...a.genes },
    cause, year: state.time.year, day: state.time.day, x: Math.floor(a.x), y: Math.floor(a.y), fossil,
  };
}

export const CHRONICLE_KINDS = Object.freeze(['founding', 'arrival', 'flood', 'eruption', 'gone', 'hard', 'elder', 'line', 'trait']);
export { TRAITS };
