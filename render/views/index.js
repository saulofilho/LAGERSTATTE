// The extra views, by the id the view buttons use. The map (land, plants)
// lives in render/valley.js; these each draw the whole valley canvas with
// the same shape: draw, cellAt, where, nearest, invalidate.

import { createDiorama } from './diorama.js';
import { createSide } from './side.js';
import { createEngraving } from './engraving.js';
import { createTrails } from './trails.js';
import { createSurvey } from './survey.js';
import { createGlyphs } from './glyphs.js';

/** Button label per view id, in the order the buttons show. */
export const VIEW_NAMES = {
  diorama: 'diorama',
  side: 'side cut',
  engraving: 'engraving',
  trails: 'trails',
  survey: 'survey',
  glyphs: 'characters',
};

const MAKERS = { diorama: createDiorama, side: createSide, engraving: createEngraving, trails: createTrails, survey: createSurvey, glyphs: createGlyphs };

export function createViews() {
  const out = {};
  for (const id of Object.keys(VIEW_NAMES)) out[id] = MAKERS[id]();
  return out;
}
