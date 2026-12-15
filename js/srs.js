// 間隔複習（Spaced Repetition）
//
// 每個項目有一個「盒子」b：
//   b=1 → 1 天後再考   b=2 → 3 天   b=3 → 7 天   b=4 → 14 天   b=5 → 30 天 …
// 到期時答對 → 進下一盒；答錯 → 回到 b=1（明天再考）。
// 「長期記住」＝ b ≥ 4：代表隔了 7 天以上還答對（而且那時的題型是要自己拼出來的）。
// 提前練習（還沒到期）答對不加分，答錯會退一盒，避免「當下會」被誤算成學會。
import { state, today, logDay, weekday } from './store.js';
import { ITEMS, BY_ID, READING } from './content.js';

export const INTERVALS = [0, 1, 3, 7, 14, 30, 60, 120];
export const MAX_BOX = INTERVALS.length - 1;
export const LONG_BOX = 4;

export function shuffle(a) {
  a = [...a];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * 記錄一次作答。
 * mode: 'new' 第一次學 | 'check' 低等級快速抽考 | 'review' 到期複習 | 'practice' 自由練習 | 'relearn' 同一輪答錯重來（不計分）
 * result: 'right' | 'close'（拼字差一點）| 'wrong'
 */
export function apply(id, result, mode) {
  const t = today();
  let r = state.items[id];
  const before = r ? r.b : 0;
  if (mode === 'relearn' || mode === 'none') return { before, after: before };
  const lg = logDay(t);
  lg.a++;
  if (result === 'right') lg.c++;
  if (!r) {
    r = state.items[id] = { b: 0, due: t, n: 0, c: 0, l: 0, last: 0, first: t, w: 0 };
    if (mode !== 'check') { mode = 'new'; lg.nw++; }
  }
  const gap = r.last ? t - r.last : 0;
  const isDue = r.b === 0 || r.due <= t;
  r.n++;
  if (result === 'right') r.c++;

  if (mode === 'new') {
    r.b = 1; r.due = t + 1;
    if (result !== 'right') r.l++;
  } else if (mode === 'check') {
    if (result === 'right') { r.b = 2; r.due = t + INTERVALS[2]; }
    else { r.b = 1; r.due = t + 1; r.l++; }
  } else if (isDue) {
    if (gap >= 7) { lg.lr++; if (result === 'right') lg.lc++; }
    if (result === 'right') { r.b = Math.min(MAX_BOX, r.b + 1); r.due = t + INTERVALS[r.b]; }
    else if (result === 'close') { r.due = t + 1; }
    else { r.b = 1; r.due = t + 1; r.l++; }
  } else if (result === 'wrong') {
    r.b = Math.max(1, r.b - 1); r.due = t + 1; r.l++;
  }
  r.last = t;
  r.w = result === 'right' ? 0 : 1;
  return { before, after: r.b };
}

/**
 * 「早就會了／太簡單」：不用再慢慢從第 1 格爬。直接放到第 3 格，一週後考拼字；
 * 拼得出來就升到「長期記住」，拼不出來就回到第 1 格重新學。（還是要證明，不是自己說了算）
 */
export function markKnown(id) {
  const t = today();
  const r = state.items[id] || (state.items[id] = { b: 0, due: t, n: 0, c: 0, l: 0, last: 0, first: t, w: 0 });
  r.b = Math.max(r.b, 3);
  r.due = t + INTERVALS[3];
  r.last = t;
  r.w = 0;
  r.k = 1;
}

export function applyReading(pid, right) {
  const rec = state.reading[pid] || (state.reading[pid] = { n: 0, c: 0, last: 0 });
  rec.n++;
  if (right) rec.c++;
  rec.last = today();
  const lg = logDay();
  lg.a++;
  if (right) lg.c++;
}

const ALL = () => true;

export function dueList(filter = ALL, day = today()) {
  return Object.entries(state.items)
    .filter(([id, r]) => r.due <= day && BY_ID.has(id) && filter(BY_ID.get(id)))
    .sort((a, b) => a[1].due - b[1].due || a[1].b - b[1].b)
    .map(([id]) => id);
}
export const dueOn = (day) => dueList(ALL, day).length;

const FOCUS = {
  balanced: {},
  toeic: { b: 2, g: 2, e: 1.5 },
  travel: { v: 3 },
  mice: { m: 2.5, e: 2 },
};
const weight = (it) => (FOCUS[state.settings.focus] || {})[it.tag] || 1;

function wsample(arr, k) {
  if (k <= 0) return [];
  return arr
    .map((it) => ({ it, key: Math.pow(Math.random(), 1 / weight(it)) }))
    .sort((a, b) => b.key - a.key)
    .slice(0, k)
    .map((x) => x.it);
}

/** 今天還能學幾個新的（複習太多時自動減量，避免越積越多）。 */
export function newAllowance() {
  const per = state.settings.newPerDay;
  let n = per - logDay().nw;
  const due = dueList().length;
  if (due > 60) n = 0;
  else if (due > 35) n = Math.min(n, Math.ceil(per / 2));
  return Math.max(0, n);
}

/**
 * 挑新內容：以目前等級為主；低於目前等級的用「快速抽考」(check)，會的直接跳過。
 * 目前等級學完了就預習下一級。
 */
export function pickNew(nNew, nCheck, filter = ALL) {
  const L = state.level;
  const unseen = ITEMS.filter((it) => !state.items[it.id] && filter(it));
  const lower = unseen.filter((it) => it.lv < L);
  const cur = unseen.filter((it) => it.lv === L);
  const next = unseen.filter((it) => it.lv === L + 1);
  const out = wsample(lower, nCheck).map((it) => ({ id: it.id, mode: 'check' }));
  const fresh = wsample(cur, nNew);
  if (fresh.length < nNew) fresh.push(...wsample(next, nNew - fresh.length));
  // 低等級以外的都學完時，用低等級補
  if (fresh.length < nNew) {
    const left = lower.filter((it) => !out.some((o) => o.id === it.id));
    out.push(...wsample(left, nNew - fresh.length).map((it) => ({ id: it.id, mode: 'check' })));
  }
  out.push(...fresh.map((it) => ({ id: it.id, mode: 'new' })));
  return out;
}

/** 把新內容穿插進複習：教學卡 → 隔幾題才考，逼大腦真的去回想。 */
export function interleave(reviews, news) {
  const out = [...reviews];
  news.forEach((n, i) => {
    const pos = Math.min(out.length, Math.round(((i + 1) * reviews.length) / (news.length + 1)) + i * 2);
    const item = BY_ID.get(n.id);
    if (n.mode === 'check' || item.kind === 'grammar') {
      out.splice(pos, 0, { t: 'q', id: n.id, mode: n.mode });
    } else {
      out.splice(pos, 0, { t: 'teach', id: n.id });
      out.splice(Math.min(out.length, pos + 3), 0, { t: 'q', id: n.id, mode: 'new' });
    }
  });
  return out;
}

export function pickReading(force = false) {
  const t = today();
  const recs = Object.values(state.reading);
  const lastAny = recs.reduce((m, r) => Math.max(m, r.last || 0), 0);
  if (!force && lastAny && t - lastAny < 2) return null;
  const L = state.level;
  const pool = READING.filter((p) => p.lv <= L + (force ? 1 : 0));
  if (!pool.length) return null;
  const score = (p) => {
    const r = state.reading[p.id];
    return (r ? r.n * 10 + (r.last || 0) / 1e5 : 0) - (p.lv === L ? 5 : 0) + Math.random();
  };
  return [...pool].sort((a, b) => score(a) - score(b))[0];
}

/** 每日任務。type: daily 完整 | quick 快速 5 分鐘 | night 睡前 */
export function buildDaily(type) {
  const due = dueList();
  const allow = newAllowance();
  const cfg = {
    daily: { rev: 25, nw: allow, chk: 3, read: true },
    quick: { rev: 8, nw: Math.min(3, allow), chk: 1, read: false },
    night: { rev: 15, nw: 0, chk: 0, read: false },
  }[type];
  let reviews = shuffle(due.slice(0, cfg.rev).map((id) => ({ t: 'q', id, mode: 'review' })));
  if (type === 'night' && !reviews.length) {
    // 沒有到期的：溫習最近學的
    reviews = Object.entries(state.items)
      .filter(([id, r]) => BY_ID.has(id) && r.b < LONG_BOX)
      .sort((a, b) => b[1].last - a[1].last)
      .slice(0, 10)
      .map(([id]) => ({ t: 'q', id, mode: 'practice' }));
  }
  const tasks = interleave(reviews, pickNew(cfg.nw, cfg.chk));
  if (cfg.read && tasks.length) {
    const p = pickReading();
    if (p) tasks.push(...p.qs.map((_, qi) => ({ t: 'read', pid: p.id, qi })));
  }
  return tasks;
}

export const CATS = [
  { id: 'travel', icon: '✈️', name: '旅遊英文', desc: '所有旅遊單字與句子', filter: (it) => it.tag === 'v' },
  { id: 'mice', icon: '🎪', name: '會展英文', desc: '攤位接待・現場溝通', filter: (it) => (it.kind === 'phrase' && it.scene === 'mice') || (it.kind === 'vocab' && it.tag === 'm') },
  { id: 'email', icon: '✉️', name: '商務書信', desc: 'Email 常用句', filter: (it) => it.kind === 'phrase' && it.scene === 'email' },
  { id: 'vocab', icon: '📘', name: '多益單字', desc: '依等級出題', filter: (it) => it.kind === 'vocab' && !it.topic },
  { id: 'grammar', icon: '🧩', name: '文法快問', desc: 'Part 5 題型', filter: (it) => it.kind === 'grammar' },
];

/** 由淺入深挑新內容（不看目前等級）：情境練習用，最基本的救命句先學。 */
export function pickEasy(n, filter = ALL) {
  return shuffle(ITEMS.filter((it) => !state.items[it.id] && filter(it)))
    .sort((a, b) => a.lv - b.lv)
    .slice(0, n)
    // 比目前等級簡單的：先考再說（快速抽考），會的直接跳過，不用看教學卡
    .map((it) => ({ id: it.id, mode: it.lv < state.level ? 'check' : 'new' }));
}

/**
 * 自由練習：先到期的，再新的（最多 5 個），不夠就拿學過的來練。
 * easyFirst：新內容從 L1 開始挑（獨旅情境用）。
 */
export function buildPractice(filter, size = 10, easyFirst = false) {
  const due = dueList(filter).slice(0, size).map((id) => ({ t: 'q', id, mode: 'review' }));
  const room = size - due.length;
  const nNew = Math.min(room, 5);
  const news = room > 0 ? (easyFirst ? pickEasy(nNew, filter) : pickNew(nNew, 0, filter)) : [];
  let tasks = interleave(shuffle(due), news);
  const count = tasks.filter((x) => x.t === 'q').length;
  if (count < size) {
    const used = new Set(tasks.map((x) => x.id));
    const extra = Object.entries(state.items)
      .filter(([id]) => BY_ID.has(id) && !used.has(id) && filter(BY_ID.get(id)))
      .sort((a, b) => a[1].b - b[1].b || b[1].l - a[1].l)
      .slice(0, size - count)
      .map(([id]) => ({ t: 'q', id, mode: 'practice' }));
    tasks = tasks.concat(shuffle(extra));
  }
  return tasks;
}

export function mistakes() {
  return Object.entries(state.items)
    .filter(([id, r]) => BY_ID.has(id) && r.l > 0)
    .sort((a, b) => b[1].w - a[1].w || b[1].l - a[1].l || b[1].last - a[1].last)
    .map(([id]) => id);
}

export function memoryStats(filter = ALL) {
  const s = { short: 0, mid: 0, long: 0, seen: 0, total: 0 };
  for (const it of ITEMS) {
    if (!filter(it)) continue;
    s.total++;
    const r = state.items[it.id];
    if (!r) continue;
    s.seen++;
    if (r.b >= LONG_BOX) s.long++;
    else if (r.b >= 2) s.mid++;
    else s.short++;
  }
  return s;
}

/** 隔週複習答對率：只看「距離上次作答 ≥ 7 天」的到期複習。 */
export function retention(days = 30) {
  const t = today();
  let lr = 0, lc = 0;
  for (let d = t - days + 1; d <= t; d++) {
    const l = state.log[d];
    if (l) { lr += l.lr || 0; lc += l.lc || 0; }
  }
  return { lr, lc, rate: lr ? lc / lr : null };
}

/** 升級準備度：目前等級的單字與句子，有幾成已撐過 3 天以上的間隔（b ≥ 3）。 */
export function levelReadiness(L = state.level) {
  // 獨旅情境另外計算，不影響多益等級的升級進度
  const items = ITEMS.filter((it) => it.lv === L && it.kind !== 'grammar' && !it.topic);
  const ok = items.filter((it) => (state.items[it.id]?.b || 0) >= 3).length;
  return { ok, total: items.length, ratio: items.length ? ok / items.length : 1 };
}

const isActive = (l) => !!l && (l.s >= 1 || l.a >= 10);

export function weekInfo() {
  const t = today();
  const start = t - ((weekday(t) + 6) % 7); // Monday
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = start + i;
    days.push({ d, active: isActive(state.log[d]), today: d === t, future: d > t });
  }
  return { days, count: days.filter((x) => x.active).length, goal: state.settings.weekGoal };
}

function weeksMet() {
  const goal = state.settings.weekGoal;
  const byWeek = {};
  for (const [d, l] of Object.entries(state.log)) {
    if (!isActive(l)) continue;
    const n = Number(d);
    const wk = n - ((weekday(n) + 6) % 7);
    byWeek[wk] = (byWeek[wk] || 0) + 1;
  }
  return Object.values(byWeek).filter((c) => c >= goal).length;
}

export function heatmap(weeks = 12) {
  const t = today();
  const start = t - ((weekday(t) + 6) % 7) - (weeks - 1) * 7;
  const cells = [];
  for (let d = start; d < start + weeks * 7; d++) {
    cells.push({ d, a: state.log[d]?.a || 0, future: d > t });
  }
  return cells;
}

export function totals() {
  let a = 0, c = 0, s = 0, ty = 0, nt = 0, days = 0;
  for (const l of Object.values(state.log)) {
    a += l.a || 0; c += l.c || 0; s += l.s || 0; ty += l.ty || 0; nt += l.nt || 0;
    if (isActive(l)) days++;
  }
  const readCorrect = Object.values(state.reading).reduce((m, r) => m + (r.c || 0), 0);
  return { a, c, s, ty, nt, days, readCorrect };
}

export const STAMPS = [
  { id: 'start', icon: '🛫', name: '出發', desc: '完成第一次練習', test: (c) => c.s >= 1 },
  { id: 'tokyo', icon: '🗼', name: '東京', desc: '長期記住 20 個', test: (c) => c.long >= 20 },
  { id: 'kyoto', icon: '⛩️', name: '京都', desc: '長期記住 50 個', test: (c) => c.long >= 50 },
  { id: 'osaka', icon: '🏯', name: '大阪', desc: '長期記住 100 個', test: (c) => c.long >= 100 },
  { id: 'london', icon: '💂', name: '倫敦', desc: '長期記住 150 個', test: (c) => c.long >= 150 },
  { id: 'paris', icon: '🥐', name: '巴黎', desc: '長期記住 200 個', test: (c) => c.long >= 200 },
  { id: 'rome', icon: '🏛️', name: '羅馬', desc: '長期記住 300 個', test: (c) => c.long >= 300 },
  { id: 'week1', icon: '📅', name: '規律旅人', desc: '達成一次每週目標', test: (c) => c.weeks >= 1 },
  { id: 'week4', icon: '🧭', name: '長途旅人', desc: '累計 4 週達成目標', test: (c) => c.weeks >= 4 },
  { id: 'lv2', icon: '🎫', name: '展場通行證', desc: '到達 L2 進階', test: (c) => c.level >= 2 },
  { id: 'lv3', icon: '🪪', name: '參展商證', desc: '到達 L3 中高', test: (c) => c.level >= 3 },
  { id: 'lv4', icon: '🎤', name: '大會講者', desc: '到達 L4 高級', test: (c) => c.level >= 4 },
  { id: 'typist', icon: '⌨️', name: '打字達人', desc: '拼字題答對 50 次', test: (c) => c.ty >= 50 },
  { id: 'night', icon: '🌙', name: '夜讀者', desc: '完成 7 次睡前複習', test: (c) => c.nt >= 7 },
  { id: 'reader', icon: '📰', name: '讀報人', desc: '閱讀題答對 20 題', test: (c) => c.readCorrect >= 20 },
];

export function checkStamps() {
  const c = { ...totals(), long: memoryStats().long, weeks: weeksMet(), level: state.level };
  const fresh = [];
  for (const st of STAMPS) {
    if (!state.stamps[st.id] && st.test(c)) {
      state.stamps[st.id] = today();
      fresh.push(st);
    }
  }
  return fresh;
}
