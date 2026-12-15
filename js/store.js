// 學習紀錄存在手機瀏覽器的 localStorage（只在這支手機上）。
const KEY = 'eng-pwa-v1';

export const DEFAULT_SETTINGS = {
  newPerDay: 8,      // 每天新內容數
  focus: 'balanced', // balanced | toeic | travel | mice
  voice: '',         // 語音名稱（空白＝自動）
  rate: 0.9,         // 語速
  autoSpeak: true,   // 自動朗讀
  sound: true,       // 聽力題（沒戴耳機可關）
  typing: true,      // 拼字題
  theme: 'auto',     // auto | light | dark
  weekGoal: 5,       // 每週目標天數
  tipHidden: false,  // 不再顯示「加入主畫面」提示
};

/** 學習日編號。凌晨 4 點前算前一天（睡前過了午夜還是算當天）。 */
export function today(d = new Date()) {
  const t = new Date(d.getTime() - 4 * 3600e3);
  return Math.floor(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) / 864e5);
}
export function dayDate(n) { return new Date(n * 864e5); }
export function dayLabel(n) { const d = dayDate(n); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; }
/** 0 = Sunday */
export function weekday(n) { return dayDate(n).getUTCDay(); }

function fresh() {
  return {
    v: 1,
    created: today(),
    onboarded: false,
    level: 1,
    estimate: null,
    tests: [],
    items: {},
    world: {},
    reading: {},
    log: {},
    stamps: {},
    settings: { ...DEFAULT_SETTINGS },
  };
}

function normalize(s) {
  const out = { ...fresh(), ...s };
  out.settings = { ...DEFAULT_SETTINGS, ...(s.settings || {}) };
  for (const k of ['items', 'reading', 'log', 'stamps', 'world']) {
    out[k] = s[k] && typeof s[k] === 'object' && !Array.isArray(s[k]) ? s[k] : {};
  }
  if (!Array.isArray(out.tests)) out.tests = [];
  out.level = Math.min(5, Math.max(1, Number(out.level) || 1));
  return out;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch (e) { /* storage unavailable or corrupt: start fresh */ }
  return fresh();
}

export let state = load();

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; } catch (e) { return false; }
}

export function logDay(d = today()) {
  if (!state.log[d]) state.log[d] = { a: 0, c: 0, nw: 0, s: 0, lr: 0, lc: 0, ty: 0, nt: 0 };
  return state.log[d];
}

export function exportJSON() {
  return JSON.stringify({ app: 'eng-pwa', exported: new Date().toISOString(), state });
}

export function importJSON(text) {
  const o = JSON.parse(text);
  const s = o && o.state ? o.state : o;
  if (!s || typeof s !== 'object' || typeof s.items !== 'object') throw new Error('檔案格式不符');
  state = normalize(s);
  save();
}

export function resetAll() {
  state = fresh();
  save();
}
