// 實力測驗（自適應）與升級考
import { ITEMS, READING } from './content.js';
import { state } from './store.js';
import { shuffle } from './srs.js';
import * as Q from './quiz.js';

const avg = (a) => (a.length ? a.reduce((m, x) => m + x, 0) / a.length : 0);
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

/**
 * 實力測驗：20 題。答對 2 題升一級難度、答錯 1 題降一級（收斂在約七成答對的難度）。
 * 用最後 12 題的平均難度與答對率估算多益分數區間。
 */
export function placement() {
  const N = 20;
  let level = 2, streak = 0;
  const hist = [];
  const used = new Set();
  const usedRead = new Set();

  function fromPool(kind, L) {
    for (const d of [0, -1, 1, -2, 2, -3, 3]) {
      const pool = ITEMS.filter((it) => it.kind === kind && it.lv === L + d && !used.has(it.id));
      if (pool.length) { const it = shuffle(pool)[0]; used.add(it.id); return it; }
    }
    return null;
  }
  function readingTask(L) {
    for (const d of [0, -1, 1, -2, 2, -3, 3]) {
      const opts = [];
      READING.filter((p) => p.lv === L + d).forEach((p) => p.qs.forEach((_, qi) => {
        if (!usedRead.has(p.id + qi)) opts.push([p, qi]);
      }));
      if (opts.length) {
        const [p, qi] = shuffle(opts)[0];
        usedRead.add(p.id + qi);
        return Q.readingQ(p, qi);
      }
    }
    return null;
  }

  return {
    total: N,
    count: () => hist.length,
    next() {
      if (hist.length >= N) return null;
      const i = hist.length;
      const cat = i % 5 === 4 ? 'read' : i % 2 === 0 ? 'vocab' : 'grammar';
      let q = null;
      if (cat === 'read') q = readingTask(level);
      else if (cat === 'vocab') { const it = fromPool('vocab', level); if (it) q = Q.make(it, 'test', { kind: 'en-zh', sound: false, typing: false }); }
      else { const it = fromPool('grammar', level); if (it) q = Q.grammarQ(it); }
      if (!q) return null;
      return { t: 'pq', q, level, cat };
    },
    record(right, task) {
      hist.push({ level: task.level, right, cat: task.cat });
      if (right) { if (++streak >= 2) { level = Math.min(4, level + 1); streak = 0; } }
      else { level = Math.max(1, level - 1); streak = 0; }
    },
    result() {
      const tail = hist.slice(-12);
      const meanL = avg(tail.map((h) => h.level));
      const accTail = avg(tail.map((h) => (h.right ? 1 : 0)));
      let score = 350 + (meanL - 1) * 150 + (accTail - 0.6) * 200;
      score = Math.round(clamp(score, 200, 950) / 25) * 25;
      const suggested = score < 450 ? 1 : score < 600 ? 2 : score < 750 ? 3 : 4;
      const parts = {};
      for (const h of hist) {
        const p = parts[h.cat] || (parts[h.cat] = { n: 0, c: 0 });
        p.n++;
        if (h.right) p.c++;
      }
      return { score, suggested, acc: avg(hist.map((h) => (h.right ? 1 : 0))), parts, n: hist.length };
    },
  };
}

/** 升級考：目前等級的單字／句子 8 題（含拼字、排句）＋ 文法 4 題 ＋ 一篇閱讀。答對 80% 過關。 */
export function levelUpTasks(typing) {
  const L = state.level;
  const items = ITEMS.filter((it) => it.lv === L && it.kind !== 'grammar');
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
  const passage = shuffle(READING.filter((p) => p.lv === L))[0];
  const read = passage ? passage.qs.map((_, qi) => ({ t: 'read', pid: passage.id, qi })) : [];
  return [...shuffle([...main, ...gram]), ...read];
}
