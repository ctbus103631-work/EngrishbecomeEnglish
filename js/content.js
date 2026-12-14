import { VOCAB, PHRASES, GRAMMAR, READING as RAW_READING } from './data.js';

export const LEVELS = {
  1: { name: '基礎', band: '約 300–450 分' },
  2: { name: '進階', band: '約 450–600 分' },
  3: { name: '中高', band: '約 600–750 分' },
  4: { name: '高級', band: '約 750–860+ 分（金色證書）' },
};

export const SCENES = { travel: '旅遊會話', mice: '會展英文', email: '商務書信' };
const SCENE_TAG = { travel: 'v', mice: 'm', email: 'e' };

function hash(s) {
  let h = 5381;
  for (const ch of s) h = ((h << 5) + h + ch.codePointAt(0)) | 0;
  return (h >>> 0).toString(36);
}

/** Remove the {key} markers. */
export const plain = (s) => s.replace(/[{}]/g, '');
/** The text inside {…}. */
export const keyOf = (s) => (s.match(/\{([^}]+)\}/) || [])[1] || '';

export const ITEMS = [];
export const BY_ID = new Map();

function add(item) {
  if (BY_ID.has(item.id)) return; // ignore accidental duplicates
  ITEMS.push(item);
  BY_ID.set(item.id, item);
}

for (const [w, pos, zh, ex, exZh, lv, tag] of VOCAB) {
  add({ id: 'v:' + w, kind: 'vocab', w, pos, zh, ex, exZh, lv, tag });
}
for (const [en, zh, scene, lv] of PHRASES) {
  add({ id: 'p:' + hash(en), kind: 'phrase', en, zh, scene, lv, tag: SCENE_TAG[scene] || 'v' });
}
for (const [q, o, a, zh, lv] of GRAMMAR) {
  add({ id: 'g:' + hash(q), kind: 'grammar', q, o, a, zh, lv, tag: 'g' });
}

export const READING = RAW_READING;
export const READING_BY_ID = new Map(READING.map((p) => [p.id, p]));
