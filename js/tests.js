// 實力測驗（自適應）與升級考
import { ITEMS, READING } from './content.js';
import { state } from './store.js';
import { shuffle } from './srs.js';
import * as Q from './quiz.js';

const avg = (a) => (a.length ? a.reduce((m, x) => m + x, 0) / a.length : 0);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// ── 實力測驗（自適應，IRT 估分）─────────────────────────
// 每一級題目的難度，用多益分數表示：分數剛好等於難度的人，「真的會」這級題目的機率是 50%。
export const DIFF = { 1: 400, 2: 535, 3: 665, 4: 795, 5: 910 };
const SLOPE = 70; // 能力每差 70 分，會的機率變化約一個 logit
const GRID = [];
for (let x = 10; x <= 990; x += 5) GRID.push(x);
// 猜對機率：四選一 25%，自己拼字 0%（不能用猜的，最能反映真實程度）
const GUESS = { cloze: 0.25, grammar: 0.25, typed: 0, recall: 0.25, listen: 1 / 3, read: 0.25 };

const pRight = (theta, lv, c) => c + (1 - c) / (1 + Math.exp(-(theta - DIFF[lv]) / SLOPE));
const round5 = (x) => Math.round(x / 5) * 5;

/**
 * 實力測驗：30 題（單字填空、文法、拼字、聽力、閱讀）。
 * - 每題都挑在目前估計程度附近的難度（資訊量最大）。
 * - 優先出「還沒在 App 裡學過」的題目，測的是真實程度，不是背過幾題。
 * - 估分時扣掉「用猜的也會對」的機率，不美化。
 * opts: { sound, typing }
 */
export function placement(opts = {}) {
  const sound = opts.sound !== false;
  const typing = opts.typing !== false;
  const N = 30;
  const PATTERN = ['cloze', 'grammar', typing ? 'typed' : 'recall', 'grammar', sound ? 'listen' : 'cloze', 'read'];
  let post = GRID.map((x) => Math.exp(-((x - 550) ** 2) / (2 * 400 ** 2))); // 很寬的起始猜測，避免把高分的人往中間拉
  const hist = [];
  const used = new Set();
  const usedRead = new Set();

  function stats() {
    const z = post.reduce((a, b) => a + b, 0);
    const mean = GRID.reduce((m, x, i) => m + x * post[i], 0) / z;
    const sd = Math.sqrt(GRID.reduce((m, x, i) => m + (x - mean) ** 2 * post[i], 0) / z);
    return { mean, sd };
  }
  function targetLevel() {
    const { mean } = stats();
    let best = 1;
    for (const L of [1, 2, 3, 4, 5]) if (Math.abs(DIFF[L] - mean) < Math.abs(DIFF[best] - mean)) best = L;
    return best;
  }
  function fromPool(filter, L) {
    for (const d of [0, -1, 1, -2, 2, -3, 3, -4, 4]) {
      const pool = ITEMS.filter((it) => filter(it) && it.lv === L + d && !used.has(it.id));
      if (!pool.length) continue;
      const fresh = pool.filter((it) => !state.items[it.id]);
      const it = shuffle(fresh.length ? fresh : pool)[0];
      used.add(it.id);
      return it;
    }
    return null;
  }
  function readingTask(L) {
    for (const d of [0, -1, 1, -2, 2, -3, 3, -4, 4]) {
      const opts = [];
      READING.filter((p) => p.lv === L + d).forEach((p) => p.qs.forEach((_, qi) => {
        if (!usedRead.has(p.id + qi)) opts.push([p, qi, !state.reading[p.id]]);
      }));
      if (!opts.length) continue;
      const fresh = opts.filter((o) => o[2]);
      const [p, qi] = shuffle(fresh.length ? fresh : opts)[0];
      usedRead.add(p.id + qi);
      return { q: Q.readingQ(p, qi), lv: p.lv };
    }
    return null;
  }
  const isVocab = (it) => it.kind === 'vocab' && !it.topic && !it.city;
  const isListening = (it) => it.kind === 'listening';
  const isGrammar = (it) => it.kind === 'grammar';

  return {
    total: N,
    count: () => hist.length,
    next() {
      if (hist.length >= N) return null;
      const cat = PATTERN[hist.length % PATTERN.length];
      const L = targetLevel();
      let q = null, lv = L;
      if (cat === 'read') {
        const r = readingTask(L);
        if (r) ({ q, lv } = r);
      } else {
        const it = fromPool(cat === 'grammar' ? isGrammar : cat === 'listen' ? isListening : isVocab, L);
        if (it) {
          lv = it.lv;
          const kind = { cloze: 'cloze-mc', typed: 'type-word', recall: 'zh-en', listen: 'p2-text' }[cat];
          q = cat === 'grammar' ? Q.grammarQ(it) : Q.make(it, 'test', { kind, sound, typing });
          if (cat === 'cloze') q = { ...q, hint: null }; // 測驗不給中文提示
        }
      }
      if (!q) return null;
      return { t: 'pq', q, level: lv, cat };
    },
    /** result：'right' | 'close' | 'wrong'（拼字差一個字母算對） */
    record(result, task) {
      const right = result === 'right' || result === 'close';
      hist.push({ level: task.level, right, cat: task.cat });
      const c = GUESS[task.cat] ?? 0.25;
      post = post.map((w, i) => w * (right ? pRight(GRID[i], task.level, c) : 1 - pRight(GRID[i], task.level, c)));
      const m = Math.max(...post);
      post = post.map((w) => w / m);
    },
    result() {
      const { mean, sd } = stats();
      const score = round5(clamp(mean, 10, 990));
      // 區間刻意放寬：題目難度是人工分級的，不是官方校準，所以至少 ±50
      const half = Math.max(50, 1.5 * sd);
      const lo = round5(clamp(mean - half, 10, 990));
      const hi = round5(clamp(mean + half, 10, 990));
      // 對齊證書顏色：綠色 470、（綠色中段 600）、藍色 730、金色 860
      const suggested = mean < 470 ? 1 : mean < 600 ? 2 : mean < 730 ? 3 : mean < 860 ? 4 : 5;
      const parts = {};
      for (const h of hist) {
        const p = parts[h.cat] || (parts[h.cat] = { n: 0, c: 0 });
        p.n++;
        if (h.right) p.c++;
      }
      return { score, lo, hi, sd: Math.round(sd), suggested, acc: avg(hist.map((h) => (h.right ? 1 : 0))), parts, n: hist.length };
    },
  };
}

/** 升級考：目前等級的單字／句子 8 題（含拼字、排句）＋ 文法 4 題 ＋ 聽力 3 題 ＋ 一篇閱讀。答對 80% 過關。 */
export function levelUpTasks(typing, sound = true) {
  const L = state.level;
  const items = ITEMS.filter((it) => it.lv === L && (it.kind === 'vocab' || it.kind === 'phrase') && !it.topic && !it.city);
  const seen = items.filter((it) => state.items[it.id]);
  const pool = seen.length >= 8 ? seen : items;
  const vocKinds = ['cloze-mc', 'zh-en', typing ? 'type-word' : 'cloze-mc'];
  const phKinds = ['ph-zh-en', 'order', typing ? 'ph-type' : 'order'];
  let vi = 0, pi = 0;
  const main = shuffle(pool).slice(0, 8).map((it) => ({
    t: 'q', id: it.id, mode: 'practice',
    kind: it.kind === 'vocab' ? vocKinds[vi++ % 3] : phKinds[pi++ % 3],
  }));
  const gram = shuffle(ITEMS.filter((it) => it.kind === 'grammar' && it.lv === L)).slice(0, 4)
    .map((it) => ({ t: 'q', id: it.id, mode: 'practice' }));
  const p2 = shuffle(ITEMS.filter((it) => it.kind === 'listening' && it.lv === L)).slice(0, 3)
    .map((it) => ({ t: 'q', id: it.id, mode: 'practice', kind: sound ? 'p2-audio' : 'p2-read' }));
  const passage = shuffle(READING.filter((p) => p.lv === L))[0];
  const read = passage ? passage.qs.map((_, qi) => ({ t: 'read', pid: passage.id, qi })) : [];
  return [...shuffle([...main, ...gram, ...p2]), ...read];
}
