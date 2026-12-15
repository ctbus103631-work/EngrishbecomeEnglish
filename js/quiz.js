// 出題：同一個項目，熟練度越高，題型越難（認得 → 想得起來 → 自己拼出來）。
import { ITEMS, plain, keyOf } from './content.js';
import { shuffle } from './srs.js';

const VOC = ITEMS.filter((i) => i.kind === 'vocab');
const PHR = ITEMS.filter((i) => i.kind === 'phrase');
const pick = (a) => a[Math.floor(Math.random() * a.length)];

export const tokens = (item) => plain(item.en).split(/\s+/).filter(Boolean);
const canOrder = (item) => { const n = tokens(item).length; return n >= 4 && n <= 12; };

// 中文意思的核心詞（去掉括號說明，用；、分開）。意思有重疊的不拿來當干擾選項，避免兩個都對。
const zhTerms = (zh) => zh.replace(/（[^）]*）/g, '').split(/[；;、，]/).map((t) => t.trim()).filter(Boolean);
const overlaps = (a, b) => { const A = zhTerms(a.zh); return zhTerms(b.zh).some((t) => A.includes(t)); };

/** prefer 可以是一個條件，或由嚴到寬的多個條件（陣列）。 */
function others(item, pool, keyFn, n, prefer) {
  const used = new Set([keyFn(item)]);
  const sh = shuffle(pool.filter((p) => p !== item && !overlaps(p, item)));
  const tiers = Array.isArray(prefer) ? prefer : [prefer];
  const ordered = [];
  const taken = new Set();
  for (const f of [...tiers, () => true]) for (const p of sh) if (!taken.has(p) && f(p)) { taken.add(p); ordered.push(p); }
  const out = [];
  for (const p of ordered) {
    const k = keyFn(p);
    if (!k || used.has(k)) continue;
    used.add(k);
    out.push(k);
    if (out.length >= n) break;
  }
  return out;
}
function mcFrom(correct, wrongs) {
  const choices = shuffle([correct, ...wrongs]);
  return { choices, answer: choices.indexOf(correct) };
}
/** 例句裡的形式：原形、-ed、-ing、-s、其他。 */
function formClass(it) {
  const f = keyOf(it.ex).toLowerCase();
  const w = it.w.toLowerCase();
  if (f === w) return 'base';
  if (/ing$/.test(f) && !/ing$/.test(w)) return 'ing';
  if (/ed$/.test(f) && !/ed$/.test(w)) return 'ed';
  if (/s$/.test(f) && !/s$/.test(w)) return 's';
  return 'other';
}
const near = (it) => (p) => p.pos === it.pos && Math.abs(p.lv - it.lv) <= 1;
const sameScene = (it) => (p) => p.scene === it.scene && Math.abs(p.lv - it.lv) <= 1;
const blank = (s) => s.replace(/\{[^}]+\}/, '_____');
const blankHint = (s) => s.replace(/\{([^}]+)\}/, (_, k) => k[0] + [...k.slice(1)].map((c) => (c === ' ' ? '   ' : ' _')).join(''));
const matchCase = (form) => (w) => /^[A-Z]/.test(form) ? w[0].toUpperCase() + w.slice(1) : w[0].toLowerCase() + w.slice(1);

// ── 多益 Part 2：聽問句，選回應 ──
export const P2_KINDS = ['p2-text', 'p2-audio', 'p2-read'];
function listenKind(box, mode, ctx) {
  if (!ctx.sound) return 'p2-read'; // 沒開聲音：改成看文字選回應
  if (mode === 'new' || mode === 'check' || mode === 'relearn' || box <= 2) return 'p2-text';
  return 'p2-audio'; // 熟了以後跟正式考試一樣，回應也只用聽的
}
const ABC = ['A', 'B', 'C'];
function listeningQ(it, kind) {
  const order = shuffle([0, 1, 2]);
  const opts = order.map((i) => it.o[i]);
  const base = { kind, item: it, type: 'mc', answer: order.indexOf(it.a), opts, choicesEn: true };
  if (kind === 'p2-read') {
    return { ...base, label: '選出最適合的回應（聲音關閉中，改用看的）', main: it.q, mainEn: true, choices: opts };
  }
  if (kind === 'p2-text') {
    return { ...base, label: '聽問句，選出最適合的回應', listen: true, speak: it.q, autoSpeak: true, choices: opts };
  }
  return {
    ...base, label: '跟正式考試一樣：問句和三個回應都只用聽的', listen: true, speak: it.q, autoSpeak: true, audioOnly: true,
    seq: [it.q, ...opts.map((o, i) => `${ABC[i]}. ${o}`)], choices: ABC.map((l) => `(${l})`),
  };
}

const VOCAB_KINDS = ['en-zh', 'listen', 'zh-en', 'cloze-mc', 'type-word', 'dictation'];
const PHRASE_KINDS = ['ph-en-zh', 'ph-listen', 'ph-zh-en', 'order', 'ph-type'];

function pickKind(item, box, mode, ctx) {
  const T = ctx.typing, A = ctx.sound;
  if (item.kind === 'vocab') {
    if (mode === 'new') return 'en-zh';
    if (mode === 'check' || mode === 'relearn') return 'zh-en';
    if (box <= 1) return pick(A ? ['zh-en', 'listen'] : ['zh-en']);
    if (box === 2) return 'cloze-mc';
    if (box === 3) return T ? 'type-word' : 'cloze-mc';
    return pick([T ? 'type-word' : 'cloze-mc', T && A ? 'dictation' : 'zh-en', 'cloze-mc']);
  }
  const ord = canOrder(item);
  if (mode === 'new') return 'ph-en-zh';
  if (mode === 'check' || mode === 'relearn') return 'ph-zh-en';
  if (box <= 1) return pick(A ? ['ph-zh-en', 'ph-listen'] : ['ph-zh-en']);
  if (box === 2) return ord ? 'order' : 'ph-zh-en';
  if (box === 3) return T ? 'ph-type' : ord ? 'order' : 'ph-zh-en';
  return pick([T ? 'ph-type' : 'ph-zh-en', ord ? 'order' : 'ph-zh-en', A ? 'ph-listen' : 'ph-en-zh']);
}

function validKind(item, kind, ctx) {
  if (!kind) return false;
  if (item.kind === 'vocab') {
    if (!VOCAB_KINDS.includes(kind)) return false;
    if (kind === 'listen' || kind === 'dictation') return ctx.sound;
    if (kind === 'type-word') return ctx.typing;
    return true;
  }
  if (!PHRASE_KINDS.includes(kind)) return false;
  if (kind === 'order') return canOrder(item);
  if (kind === 'ph-listen') return ctx.sound;
  if (kind === 'ph-type') return ctx.typing;
  return true;
}

/** ctx: { typing, sound, box, kind? } */
export function make(item, mode, ctx = {}) {
  if (item.kind === 'grammar') return grammarQ(item);
  if (item.kind === 'listening') {
    const ok = P2_KINDS.includes(ctx.kind) && (ctx.kind === 'p2-read' || ctx.sound);
    return listeningQ(item, ok ? ctx.kind : listenKind(ctx.box || 0, mode, ctx));
  }
  const kind = validKind(item, ctx.kind, ctx) ? ctx.kind : pickKind(item, ctx.box || 0, mode, ctx);
  return item.kind === 'vocab' ? vocabQ(item, kind) : phraseQ(item, kind);
}

function vocabQ(it, kind) {
  const base = { kind, item: it };
  switch (kind) {
    case 'en-zh':
    case 'listen': {
      const m = mcFrom(it.zh, others(it, VOC, (x) => x.zh, 3, near(it)));
      return kind === 'en-zh'
        ? { ...base, type: 'mc', label: '這個字是什麼意思？', main: it.w, mainEn: true, sub: it.pos, speak: it.w, autoSpeak: true, ...m }
        : { ...base, type: 'mc', label: '聽發音，選出意思', listen: true, speak: it.w, autoSpeak: true, ...m };
    }
    case 'zh-en': {
      const m = mcFrom(it.w, others(it, VOC, (x) => x.w, 3, near(it)));
      return { ...base, type: 'mc', label: '哪一個是這個意思？', main: it.zh, sub: it.pos, choicesEn: true, speakAfter: it.w, ...m };
    }
    case 'cloze-mc': {
      // 干擾選項要和答案「同一種變化」（都加 -ed、都加 -s…），不能只靠文法就猜出答案
      const form = keyOf(it.ex);
      const fc = formClass(it);
      const same = (p) => formClass(p) === fc && !p.w.includes(' ') === !it.w.includes(' ');
      const wrongs = others(it, VOC, (x) => keyOf(x.ex).toLowerCase(), 3, [(p) => near(it)(p) && same(p), (p) => p.pos === it.pos && same(p), same, near(it)]).map(matchCase(form));
      return { ...base, type: 'mc', label: '選出最適合填入空格的字', sentence: blank(it.ex), hint: it.exZh, choicesEn: true, speakAfter: plain(it.ex), ...mcFrom(form, wrongs) };
    }
    case 'type-word':
      return { ...base, type: 'type', label: '拼出空格裡的字', main: it.zh, sub: it.pos, sentence: blankHint(it.ex), answer: keyOf(it.ex), alts: [it.w], speakAfter: plain(it.ex) };
    case 'dictation':
    default:
      return { ...base, kind: 'dictation', type: 'type', label: '聽寫：聽發音，拼出單字', listen: true, speak: it.w, autoSpeak: true, sub: it.pos, answer: it.w, alts: [], speakAfter: null };
  }
}

function phraseQ(it, kind) {
  const base = { kind, item: it };
  const en = plain(it.en);
  switch (kind) {
    case 'ph-en-zh':
    case 'ph-listen': {
      const m = mcFrom(it.zh, others(it, PHR, (x) => x.zh, 3, sameScene(it)));
      return kind === 'ph-en-zh'
        ? { ...base, type: 'mc', label: '這句是什麼意思？', main: en, mainEn: true, speak: en, autoSpeak: true, ...m }
        : { ...base, type: 'mc', label: '聽句子，選出意思', listen: true, speak: en, autoSpeak: true, ...m };
    }
    case 'order': {
      const tk = tokens(it);
      let sh = shuffle(tk);
      for (let i = 0; i < 5 && sh.join(' ') === tk.join(' '); i++) sh = shuffle(tk);
      return { ...base, type: 'order', label: '把字排成正確的句子', main: it.zh, tokens: sh, answerText: tk.join(' '), picked: [], speakAfter: en };
    }
    case 'ph-type':
      return { ...base, type: 'type', label: '填入空格', main: it.zh, sentence: blankHint(it.en), answer: keyOf(it.en), alts: [], speakAfter: en };
    case 'ph-zh-en':
    default: {
      const m = mcFrom(en, others(it, PHR, (x) => plain(x.en), 3, sameScene(it)));
      return { ...base, kind: 'ph-zh-en', type: 'mc', label: '英文怎麼說？', main: it.zh, choicesEn: true, speakAfter: en, ...m };
    }
  }
}

export function grammarQ(it) {
  const correct = it.o[it.a];
  const choices = shuffle(it.o);
  return {
    kind: 'grammar', item: it, type: 'mc', label: '文法：選出正確答案',
    sentence: it.q, choices, answer: choices.indexOf(correct), choicesEn: true,
    full: it.q.replace('___', correct), explain: it.zh, speakAfter: it.q.replace('___', correct),
  };
}

export function readingQ(p, qi) {
  const [q, o, a, zh] = p.qs[qi];
  const choices = shuffle(o);
  return {
    kind: 'reading', type: 'mc', label: `閱讀 ${qi + 1}/${p.qs.length}`, title: p.title, passage: p.text,
    main: q, mainEn: true, choicesEn: true, choices, answer: choices.indexOf(o[a]), explain: zh,
  };
}

const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’‘`]/g, "'").replace(/[^a-z0-9'\- ]/g, '').replace(/\s+/g, ' ').trim();

function lev(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

/** 'right' | 'close'（差一個字母，或拼出原形但句子要變化）| 'wrong' */
export function checkTyped(val, q) {
  const v = norm(val);
  if (!v) return 'wrong';
  const a = norm(q.answer);
  if (v === a) return 'right';
  if ((q.alts || []).some((x) => norm(x) === v)) return 'close';
  if (a.length >= 5 && lev(v, a) <= 1) return 'close';
  return 'wrong';
}
