// The paleontologist's notebook: chronicle sentences and the field card of
// a tagged animal. Pure functions of the state, no DOM, so they can be
// tested; main.js puts the strings on the page.

import { RULES } from '../sim/rules.js';
import { SPECIES } from '../sim/species.js';

export const NAMES = { ...Object.fromEntries(Object.entries(SPECIES).map(([k, v]) => [k, v.name])), mudgar: 'Mudgar' };
const plural = (n, word, many = word + 's') => `${n} ${n === 1 ? word : many}`;
const kind = (sp, n = 2) => (n === 1 ? NAMES[sp] : NAMES[sp] + 's');

export const CAUSES = {
  starved: 'starved', thirst: 'died of thirst', old: 'died of old age', young: 'died young', misfortune: 'died by misfortune',
  killed: 'was killed by hunters', hurt: 'died of a wound taken hunting', drowned: 'drowned in the river',
  flood: 'drowned in a flood', ash: 'was buried by the ash',
};
const MOST = {
  starved: 'hunger', thirst: 'thirst', old: 'old age', young: 'losses among the young', misfortune: 'misfortune',
  killed: 'the hunters', hurt: 'wounds', drowned: 'the river', flood: 'the flood', ash: 'the ash',
};

/** One chronicle record as a sentence. */
export function sentence(c) {
  switch (c.kind) {
    case 'founding': return 'The valley at its first dawn: ' + Object.entries(c.n).map(([sp, n]) => `${n} ${kind(sp, n)}`).join(', ') + '.';
    case 'arrival': return `${c.n} ${kind(c.sp, c.n)} came down into the valley from outside.`;
    case 'flood': return `The river flooded on day ${c.day + 1}: ${plural(c.drowned, 'animal')} drowned, ${plural(c.nests, 'nest')} lost, ${c.fish} fish stranded on the mud.`;
    case 'eruption': return `The volcano erupted on day ${c.day + 1}. Ash fell on ${c.cells} cells and buried ${plural(c.killed, 'animal')} alive; ${c.fish} fish died in the river.`;
    case 'gone': return `The last ${NAMES[c.sp]} in the valley died.`;
    case 'hard': return `A hard year for the ${kind(c.sp)}: ${c.died} of ${c.of} died, most of them to ${MOST[c.cause] || c.cause}.`;
    case 'elder': return `${NAMES[c.sp]} #${c.id} is ${c.age} years old, the oldest ${NAMES[c.sp]} yet.`;
    case 'line': return `Every living ${NAMES[c.sp]} (${c.n}) now descends from founder #${c.line}.`;
    case 'trait': {
      const up = c.mean > c.base, word = c.trait === 'speed' ? (up ? 'faster' : 'slower') : up ? 'bigger' : 'smaller';
      return `The ${kind(c.sp)} are ${word}: their mean ${c.trait} is ${c.mean.toFixed(2)}, ${Math.round(Math.abs(c.mean / c.base - 1) * 100)}% from where they started.`;
    }
    default: return '';
  }
}

const D = (rules) => rules.time.daysPerYear;
const ageYears = (born, state, rules) => Math.floor((state.time.year * D(rules) + state.time.day - born) / D(rules));
const bornAt = (born, rules) => `year ${Math.floor(born / D(rules))}, day ${(((born % D(rules)) + D(rules)) % D(rules)) + 1}`;

/**
 * The field card of a tagged animal, alive or dead, as a list of lines.
 * Returns null if nothing is known of it.
 */
export function card(state, id, rules = RULES) {
  const live = state.animals.find((x) => x.id === id);
  const dead = state.notebook.dead[id];
  const a = live || dead;
  if (!a) return null;
  const sp = a.sp, name = NAMES[sp], he = a.sex === 'f' ? 'She' : 'He', his = a.sex === 'f' ? 'her' : 'his';
  const f = state.chronicle.find((c) => c.kind === 'founding');
  const founders = f ? Object.values(f.n).reduce((x, y) => x + y, 0) : 0;
  const origin = a.mother !== null ? `hatched in ${bornAt(a.born, rules)}` : id <= founders ? 'one of the founders' : 'a wanderer from outside the valley';
  const lines = [`${name} #${id}, ${a.sex === 'f' ? 'female' : 'male'}, ${origin}.`];
  lines.push(a.mother !== null ? `Mother #${a.mother}; of the line of founder #${a.line}.` : `The founder of line #${a.line}.`);
  const g = a.genes;
  lines.push(`Size ${g.size.toFixed(2)}, speed ${g.speed.toFixed(2)}, colour ${g.colour.toFixed(2)}, aggression ${g.aggression.toFixed(2)}.`);
  const young = state.animals.filter((x) => x.mother === id).length;
  const kin = state.animals.filter((x) => x.line === a.line && x.sp === sp && x.id !== id).length;
  if (live) {
    lines.push(`Now ${plural(ageYears(a.born, state, rules), 'year')} old. Energy ${a.energy.toFixed(2)}, thirst ${a.thirst.toFixed(2)}.` +
      (a.herd !== null ? ` In herd #${a.herd} of ${state.animals.filter((x) => x.herd === a.herd).length}.` : ''));
    const eggs = state.nests.filter((n) => n.mother === id).reduce((s, n) => s + n.eggs, 0);
    if (eggs) lines.push(`${plural(eggs, 'egg')} in ${his} nest on the bank.`);
  } else {
    const age = Math.floor((dead.year * D(rules) + dead.day - a.born) / D(rules));
    lines.push(`${he} ${CAUSES[dead.cause] || dead.cause} in year ${dead.year}, day ${dead.day + 1}, at ${dead.x},${dead.y}, ${plural(age, 'year')} old.`);
    lines.push(dead.fossil ? `${his[0].toUpperCase() + his.slice(1)} bones are in the year ${dead.year} layer, column ${dead.x}.` : `Nothing of ${a.sex === 'f' ? 'her' : 'him'} was preserved.`);
  }
  lines.push((a.sex === 'f' ? `${plural(young, 'young one')} alive; ` : '') + `${plural(kin, 'other ' + name, 'others')} of ${his} line alive.`);
  return { sp, alive: !!live, lines, dig: dead && dead.fossil ? { x: dead.x, year: dead.year } : null };
}
