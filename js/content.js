import { VOCAB as V1, PHRASES, GRAMMAR as G1, READING as R1 } from './data.js';
import { VOCAB_MORE, GRAMMAR_MORE, READING_MORE } from './data-toeic.js';
import { WORDS } from './words/index.js';
import { PART2 } from './data-listening.js';
import { CITIES as RAW_CITIES, HOME, LAND } from './data-world.js';

const VOCAB = [...V1, ...VOCAB_MORE, ...WORDS];
const GRAMMAR = [...G1, ...GRAMMAR_MORE];
const RAW_READING = [...R1, ...READING_MORE];

// 多益沒有 L1–L5 這種官方分級，官方證書是依分數分成 5 種顏色（橘 10–215、棕 220–465、綠 470–725、藍 730–855、金 860–990）。
// App 的等級邊界對齊證書顏色，綠色證書範圍很寬，所以拆成兩級。
export const LEVELS = {
  1: { name: '基礎', band: '約 465 分以下', cert: '棕色證書', color: '#a1887f' },
  2: { name: '進階', band: '約 470–595 分', cert: '綠色證書（前段）', color: '#43a047' },
  3: { name: '中高', band: '約 600–725 分', cert: '綠色證書（後段）', color: '#2e7d32' },
  4: { name: '高級', band: '約 730–855 分', cert: '藍色證書', color: '#1e88e5' },
  5: { name: '金色', band: '約 860 分以上', cert: '金色證書', color: '#d4a017' },
};
export const MAX_LEVEL = 5;

export const SCENES = { travel: '旅遊會話', mice: '會展英文', email: '商務書信' };
const SCENE_TAG = { travel: 'v', mice: 'm', email: 'e' };

/** 獨旅情境（旅遊類單字第 8 欄、旅遊句第 5 欄）。 */
export const TOPICS = [
  { id: 'flight', icon: '✈️', name: '機場・飛機', desc: '報到、安檢、機上' },
  { id: 'customs', icon: '🛂', name: '入境・海關', desc: '回答入境問題' },
  { id: 'transfer', icon: '🔁', name: '轉機', desc: '轉機、延誤、改票' },
  { id: 'hotel', icon: '🏨', name: '住宿', desc: '入住、房間問題' },
  { id: 'food', icon: '🍽️', name: '餐廳', desc: '一個人點餐、買單' },
  { id: 'shop', icon: '🛍️', name: '購物・付款', desc: '試穿、刷卡、退稅' },
  { id: 'transport', icon: '🚋', name: '交通', desc: '火車、電車、計程車' },
  { id: 'around', icon: '🗺️', name: '問路・觀光', desc: '找路、景點、門票' },
  { id: 'trouble', icon: '🆘', name: '求助・急用', desc: '生病、失竊、搭錯車' },
  { id: 'talk', icon: '💬', name: '簡單聊天', desc: '不擅長聊天也能應付' },
];
export const TOPIC_BY_ID = Object.fromEntries(TOPICS.map((t) => [t.id, t]));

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

for (const [w, pos, zh, ex, exZh, lv, tag, topic] of VOCAB) {
  add({ id: 'v:' + w, kind: 'vocab', w, pos, zh, ex, exZh, lv, tag, topic });
}
for (const [en, zh, scene, lv, topic] of PHRASES) {
  add({ id: 'p:' + hash(en), kind: 'phrase', en, zh, scene, lv, tag: SCENE_TAG[scene] || 'v', topic });
}
for (const [q, o, a, zh, lv] of GRAMMAR) {
  add({ id: 'g:' + hash(q), kind: 'grammar', q, o, a, zh, lv, tag: 'g' });
}
// 多益 Part 2：聽問句，選回應（三選一）
for (const [q, o, a, zh, lv] of PART2) {
  add({ id: 'l:' + hash(q), kind: 'listening', q, o, a, zh, lv, tag: 'l' });
}
// 世界旅程：每個城市一關
export const CITIES = RAW_CITIES;
export const CITY_BY_ID = Object.fromEntries(CITIES.map((c) => [c.id, c]));
export { HOME, LAND };
for (const c of CITIES) {
  for (const [en, zh, lv] of c.phrases) add({ id: 'p:' + hash(en), kind: 'phrase', en, zh, scene: 'travel', lv, tag: 'v', city: c.id });
  for (const [w, pos, zh, ex, exZh, lv] of c.words) add({ id: 'v:' + w, kind: 'vocab', w, pos, zh, ex, exZh, lv, tag: 'v', city: c.id });
}

export const READING = RAW_READING;
export const READING_BY_ID = new Map(READING.map((p) => [p.id, p]));
