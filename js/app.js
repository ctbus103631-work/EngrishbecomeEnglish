import { BY_ID, ITEMS, READING, READING_BY_ID, LEVELS, MAX_LEVEL, SCENES, TOPICS, TOPIC_BY_ID, CITIES, CITY_BY_ID, HOME, LAND, plain } from './content.js';
import { state, save, today, logDay, dayLabel, exportJSON, importJSON, resetAll, DEFAULT_SETTINGS } from './store.js';
import * as srs from './srs.js';
import * as Q from './quiz.js';
import * as T from './tests.js';
import { speak as rawSpeak, speakSeq as rawSpeakSeq, configure, englishVoices, onVoices, canSpeak } from './speech.js';

const app = document.getElementById('app');
const nav = document.getElementById('tabs');
const root = document.documentElement;

let view = state.onboarded ? 'home' : 'welcome';
let wordsFilter = { lv: 0, kind: 'vocab' };
let tripTopic = 'flight';
let worldCity = CITIES[0].id;
let S = null; // 進行中的練習／測驗

// ───────── helpers ─────────
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hl = (s) => esc(s).replace(/\{([^}]+)\}/g, '<b class="key">$1</b>');
const pct = (x) => Math.round(x * 100) + '%';
const spk = (text, cls = '') => `<button class="spk ${cls}" data-act="say" data-text="${esc(text)}" aria-label="朗讀">🔊</button>`;

function speak(text) {
  if (!state.settings.sound) return;
  configure(state.settings.voice, state.settings.rate);
  rawSpeak(text);
}
function sayForced(text) { configure(state.settings.voice, state.settings.rate); rawSpeak(text); }
function speakSeq(list) { configure(state.settings.voice, state.settings.rate); rawSpeakSeq(list); }

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.append(el);
  setTimeout(() => el.remove(), 2600);
}

function fmtDate() {
  const d = new Date();
  const w = '日一二三四五六'[d.getDay()];
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 星期${w}`;
}

function applyTheme() {
  const th = state.settings.theme;
  if (th === 'auto') delete root.dataset.theme; else root.dataset.theme = th;
}

const isStandalone = () => window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;

// ───────── render ─────────
function render() {
  applyTheme();
  if (S) return;
  nav.hidden = view === 'welcome';
  const parent = { words: 'practice', trip: 'world', topic: 'world', city: 'world' }[view] || view;
  nav.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === parent));
  const fn = { welcome: vWelcome, home: vHome, practice: vPractice, words: vWords, trip: vTrip, topic: vTopic, world: vWorld, city: vCity, tests: vTests, me: vMe }[view] || vHome;
  app.innerHTML = fn();
  window.scrollTo(0, 0);
}

function vWelcome() {
  return `
  <section class="welcome">
    <div class="hero-emoji">🧳</div>
    <h1>英文再出發</h1>
    <p class="lead">每天 10 分鐘，把英文一點一點找回來。</p>
    <ol class="steps">
      <li><b>先測程度</b><span>30 題自適應測驗，扣掉猜對的機率，估出你現在的多益分數區間與起點等級。</span></li>
      <li><b>照你的進度學</b><span>系統每天安排「要複習的」＋「新的」，複習太多時自動少給新的。</span></li>
      <li><b>真的記住才算數</b><span>同一個字會在 1、3、7、14、30 天後回來考你，而且越來越難。隔一週還拼得出來，才算「長期記住」。</span></li>
    </ol>
    <button class="btn big" data-act="placement">開始實力測驗（約 12 分鐘）</button>
    <button class="btn ghost wide" data-act="skip-onboard">先跳過，從 L1 基礎開始</button>
    <p class="muted small center">學習紀錄只存在這支手機裡，可以在「我的」匯出備份。</p>
  </section>`;
}

function dailyPhrase() {
  const pool = ITEMS.filter((it) => it.kind === 'phrase' && it.lv <= state.level);
  return pool[today() % pool.length];
}

function installTip() {
  if (isStandalone() || state.settings.tipHidden) return '';
  return `<div class="tip"><span>📲 在 Safari（或 Chrome）點 <b>分享</b> → <b>加入主畫面</b>，就能像 App 一樣全螢幕、離線使用。之後都從主畫面圖示打開，進度才會在同一個地方。</span><button class="x" data-act="hide-tip" aria-label="關閉">✕</button></div>`;
}

function vHome() {
  const t = today();
  const due = srs.dueList().length;
  const allow = srs.newAllowance();
  const mem = srs.memoryStats();
  const ret = srs.retention(30);
  const wk = srs.weekInfo();
  const ready = srs.levelReadiness();
  const L = state.level;
  const revN = Math.min(due, 25);
  const mins = Math.max(2, Math.round((revN * 15 + allow * 40 + 60) / 60));
  const done = due === 0 && allow === 0;
  const lastTest = state.tests.filter((x) => x.kind === 'placement').slice(-1)[0];
  const since = lastTest ? t - lastTest.day : null;
  const ph = dailyPhrase();
  const memTotal = Math.max(1, mem.seen);

  return `
  <header class="top">
    <div><div class="eyebrow">${fmtDate()}</div><h1>今天也來一點英文</h1></div>
    <button class="lvl" data-act="tab" data-v="tests" style="--lv:${LEVELS[L].color}">L${L} ${LEVELS[L].name}${state.estimate ? `<small>約 ${state.estimate} 分</small>` : ''}</button>
  </header>
  ${installTip()}
  <section class="card hero">
    ${done ? `
      <h2>今天的份量完成了 🎉</h2>
      <p class="muted">明天預計複習 ${srs.dueOn(t + 1)} 個。想多學一點也可以：</p>
      <div class="row"><button class="btn" data-act="extra">再學 5 個新的</button><button class="btn ghost" data-act="tab" data-v="practice">自由練習</button></div>
      <button class="btn ghost wide" data-act="daily" data-type="night">🌙 睡前溫習一下</button>`
    : `
      <h2>今日任務</h2>
      <div class="stats3">
        <div><b>${due}</b><span>要複習</span></div>
        <div><b>${allow}</b><span>新內容</span></div>
        <div><b>~${mins}</b><span>分鐘</span></div>
      </div>
      <button class="btn big" data-act="daily" data-type="daily">開始</button>
      <div class="row">
        <button class="btn ghost" data-act="daily" data-type="quick">⚡ 快速 5 分鐘</button>
        <button class="btn ghost" data-act="daily" data-type="night">🌙 睡前複習</button>
      </div>`}
  </section>

  ${journeyCard()}

  <section class="card">
    <div class="card-h"><h3>本週</h3><span class="muted small">目標 ${wk.goal} 天 · 已達成 <b>${wk.count}</b> 天${wk.count >= wk.goal ? ' ✅' : ''}</span></div>
    <div class="week">${wk.days.map((d, i) => `<div class="wd ${d.active ? 'on' : ''} ${d.today ? 'today' : ''} ${d.future ? 'future' : ''}"><i></i><span>${'一二三四五六日'[i]}</span></div>`).join('')}</div>
    <p class="muted small">漏掉一天沒關係，不會歸零。一週做到 ${wk.goal} 天就很棒。</p>
  </section>

  <section class="card">
    <div class="card-h"><h3>記憶狀況</h3><span class="muted small">學過 ${mem.seen} / ${mem.total}</span></div>
    <div class="membar">
      <i class="m1" style="flex:${mem.short}"></i><i class="m2" style="flex:${mem.mid}"></i><i class="m3" style="flex:${mem.long}"></i>
      ${mem.seen ? '' : '<i class="m0" style="flex:1"></i>'}
    </div>
    <div class="legend">
      <span><i class="m1"></i>短期 ${mem.short}</span>
      <span><i class="m2"></i>鞏固中 ${mem.mid}</span>
      <span><i class="m3"></i>長期記住 ${mem.long}</span>
    </div>
    <p class="muted small">「長期記住」＝隔了一週以上，還能自己拼出來或選對。${ret.rate !== null ? `<br>近 30 天隔週複習答對率：<b>${pct(ret.rate)}</b>（${ret.lc}/${ret.lr}）` : ''}</p>
  </section>

  ${ph ? `
  <section class="card phrase">
    <div class="card-h"><h3>今日一句</h3><span class="chip">${SCENES[ph.scene]}</span></div>
    <p class="en big-en">${hl(ph.en)} ${spk(plain(ph.en))}</p>
    <p class="muted">${esc(ph.zh)}</p>
  </section>` : ''}

  <section class="card">
    <div class="card-h"><h3>${L < MAX_LEVEL ? `升級進度 L${L} → L${L + 1}` : `L${L} ${LEVELS[L].name}`}</h3><span class="muted small">${ready.ok}/${ready.target}</span></div>
    <div class="bar"><i style="width:${pct(ready.ratio)}"></i></div>
    <p class="muted small">${L < MAX_LEVEL ? (ready.ratio >= 1 ? '準備好了！可以去「檢測」挑戰升級考。' : `這一級有 ${ready.target} 個內容撐過 3 天以上的間隔，就建議挑戰升級考。`) : '已經是最高等級，持續複習維持手感。'}</p>
    ${since === null || since >= 30 ? `<button class="btn ghost wide" data-act="placement">${since === null ? '📏 做一次實力測驗' : `📏 距上次實力測驗 ${since} 天，再測一次`}</button>` : ''}
  </section>`;
}

function vPractice() {
  const mis = srs.mistakes().length;
  const seenTyping = Object.keys(state.items).filter((id) => BY_ID.get(id)?.kind !== 'grammar' && BY_ID.has(id)).length;
  return `
  <header class="top"><div><h1>自由練習</h1><p class="muted">想加強哪一塊就點哪一塊，每次約 10 題。</p></div></header>
  <button class="tripbar" data-act="tab" data-v="trip">
    <span class="ic">🧳</span><span><b>獨旅情境</b><small>機場、海關、轉機、住宿、餐廳、購物…10 個情境・附「給對方看」小抄</small></span><span class="go">›</span>
  </button>
  <div class="grid">
    ${srs.CATS.map((c) => {
      const m = srs.memoryStats(c.filter);
      const d = srs.dueList(c.filter).length;
      return `<button class="tcard" data-act="practice" data-c="${c.id}">
        <span class="ic">${c.icon}</span><b>${c.name}</b><small>${c.desc}</small>
        <small class="meta">學過 ${m.seen}/${m.total}${d ? ` · <em>${d} 待複習</em>` : ''}</small></button>`;
    }).join('')}
    <button class="tcard" data-act="practice-read"><span class="ic">📰</span><b>短文閱讀</b><small>Part 7 題型</small>
      <small class="meta">${Object.keys(state.reading).length}/${READING.length} 篇讀過</small></button>
    <button class="tcard" data-act="mistakes" ${mis ? '' : 'disabled'}><span class="ic">📕</span><b>錯題本</b><small>答錯過的再練一次</small>
      <small class="meta">${mis} 個</small></button>
    <button class="tcard" data-act="typing" ${seenTyping >= 4 ? '' : 'disabled'}><span class="ic">⌨️</span><b>打字挑戰</b><small>學過的字全部拼一次</small>
      <small class="meta">${seenTyping >= 4 ? '10 題' : '先學幾個字再來'}</small></button>
  </div>
  <button class="btn ghost wide" data-act="tab" data-v="words">📖 詞庫瀏覽（看全部內容與記憶狀態）</button>`;
}

const topicFilter = (t) => (it) => it.topic === t;

function vTrip() {
  const all = srs.memoryStats((it) => !!it.topic);
  return `
  <header class="top"><div><button class="back" data-act="tab" data-v="practice">‹ 練習</button><h1>獨旅情境</h1>
    <p class="muted">一個人出國會遇到的場面。從最基本、最救命的句子開始學，不受目前等級限制。</p></div></header>
  <p class="muted small">共 ${all.total} 個單字和句子，學過 ${all.seen}，長期記住 ${all.long}</p>
  <div class="grid">
    ${TOPICS.map((t) => {
      const f = topicFilter(t.id);
      const m = srs.memoryStats(f);
      const d = srs.dueList(f).length;
      return `<button class="tcard" data-act="topic" data-t="${t.id}">
        <span class="ic">${t.icon}</span><b>${t.name}</b><small>${t.desc}</small>
        <small class="meta">學過 ${m.seen}/${m.total}${d ? ` · <em>${d} 待複習</em>` : ''}</small></button>`;
    }).join('')}
  </div>`;
}

function vTopic() {
  const t = TOPIC_BY_ID[tripTopic] || TOPICS[0];
  const f = topicFilter(t.id);
  const list = ITEMS.filter(f).sort((a, b) => (a.kind === b.kind ? a.lv - b.lv : a.kind === 'phrase' ? -1 : 1));
  const row = (it) => {
    const [cls, label] = statusOf(it.id);
    const en = it.kind === 'phrase' ? plain(it.en) : it.w;
    const main = it.kind === 'phrase' ? `<span class="en">${hl(it.en)}</span>` : `<b class="en">${esc(it.w)}</b> <small class="muted">${esc(it.pos)}</small>`;
    return `<li><span class="dot ${cls}" title="${label}"></span>
      <button class="wl showbtn" data-act="show" data-id="${esc(it.id)}">${main}<div class="muted small">${esc(it.zh)}</div></button>${spk(en, 'sm')}</li>`;
  };
  const phr = list.filter((it) => it.kind === 'phrase');
  const voc = list.filter((it) => it.kind === 'vocab');
  return `
  <header class="top"><div><button class="back" data-act="tab" data-v="trip">‹ 獨旅情境</button><h1>${t.icon} ${t.name}</h1></div></header>
  <button class="btn big" data-act="topic-practice">開始練習（約 10 題）</button>
  <p class="muted small">📒 小抄：點句子會放大顯示，可以直接把手機拿給對方看；按 🔊 讓手機唸給對方聽。</p>
  <h3 class="sec">句子 <small class="muted">${phr.length}</small></h3>
  <ul class="wlist">${phr.map(row).join('')}</ul>
  <h3 class="sec">單字 <small class="muted">${voc.length}</small></h3>
  <ul class="wlist">${voc.map(row).join('')}</ul>`;
}

function showCard(it) {
  document.querySelector('.showcard')?.remove();
  const en = it.kind === 'phrase' ? plain(it.en) : it.w;
  const el = document.createElement('div');
  el.className = 'showcard';
  el.dataset.act = 'close-show'; // 點任何地方關閉（🔊 按鈕除外）
  el.innerHTML = `
    <div class="show-en">${esc(en)}</div>
    <div class="show-zh">${esc(it.zh)}</div>
    <div class="show-btns">
      <button class="btn" data-act="say" data-text="${esc(en)}">🔊 唸給對方聽</button>
      <button class="btn ghost" data-act="close-show">關閉</button>
    </div>`;
  document.body.append(el);
}

// ───────── 世界旅程 ─────────
const starsHTML = (n) => `<span class="stars" aria-label="${n} 顆星">${'★'.repeat(n)}${'☆'.repeat(3 - n)}</span>`;

function journeyCard() {
  const done = CITIES.filter((c) => state.world[c.id]?.cleared).length;
  const nx = srs.nextCity();
  return `
  <button class="card journey" data-act="tab" data-v="world">
    <span class="ic">🗺️</span>
    <span><b>世界旅程</b><small>已通關 ${done}/${CITIES.length} 個城市${nx ? ` · 下一站 ${nx.flag} ${nx.name}` : ' · 全部通關！'}</small></span>
    <span class="go">›</span>
  </button>`;
}

function worldMapSVG() {
  const { lon0, lat1, step, cols, rows, bits } = LAND;
  const raw = atob(bits);
  let dots = '';
  for (let i = 0; i < cols * rows; i++) {
    if (raw.charCodeAt(i >> 3) & (1 << (i & 7))) {
      dots += `M${((i % cols) + 0.5) * step} ${(Math.floor(i / cols) + 0.5) * step}h0`;
    }
  }
  const P = (c) => [c.lon - lon0, lat1 - c.lat];
  const route = [HOME, ...srs.clearedRoute()];
  let arcs = '';
  for (let i = 1; i < route.length; i++) {
    const [x1, y1] = P(route[i - 1]);
    const [x2, y2] = P(route[i]);
    const lift = Math.hypot(x2 - x1, y2 - y1) * 0.25;
    arcs += `<path class="arc" d="M${x1} ${y1}Q${(x1 + x2) / 2} ${(y1 + y2) / 2 - lift} ${x2} ${y2}"/>`;
  }
  const nx = srs.nextCity();
  const pins = CITIES.map((c) => {
    const st = srs.cityStatus(c.id);
    const [x, y] = P(c);
    const cls = st.cleared ? 'done' : st.seen ? 'going' : '';
    return `<circle class="pin ${cls} ${c === nx ? 'next' : ''}" cx="${x}" cy="${y}" r="${c === nx ? 3.4 : 2.6}"><title>${c.name}</title></circle>`;
  }).join('');
  const [hx, hy] = P(HOME);
  return `<svg class="worldmap" viewBox="0 0 ${cols * step} ${rows * step}" role="img" aria-label="世界旅程地圖：已通關的城市會用航線連起來">
    <path class="land" d="${dots}" stroke-width="${step * 0.55}"/>${arcs}
    <circle class="home" cx="${hx}" cy="${hy}" r="2.8"><title>${HOME.name}</title></circle>${pins}</svg>`;
}

function vWorld() {
  const sts = CITIES.map((c) => [c, srs.cityStatus(c.id)]);
  const cleared = sts.filter(([, st]) => st.cleared).length;
  const stars = sts.reduce((m, [, st]) => m + st.stars, 0);
  const nx = srs.nextCity();
  return `
  <header class="top"><div><h1>世界旅程</h1><p class="muted">從台北出發，每座城市是一關。通關的城市會在地圖上連成你的航線。</p></div></header>
  <section class="card mapcard">
    ${worldMapSVG()}
    <div class="legend"><span><i class="lg-home"></i>台北</span><span><i class="lg-next"></i>下一站</span><span><i class="lg-going"></i>進行中</span><span><i class="lg-done"></i>已通關</span></div>
    <p class="muted small">通關 <b>${cleared}</b>/${CITIES.length} 城市 · 星星 <b>${stars}</b>/${CITIES.length * 3}</p>
  </section>
  <ul class="citylist">${sts.map(([c, st]) => `
    <li><button class="cityrow ${c === nx ? 'isnext' : ''}" data-act="city" data-c="${c.id}">
      <span class="flag">${c.flag}</span>
      <span class="cmain"><b>${c.name}</b> <small class="muted">${c.en}</small><small>${c.theme}</small>
        <small class="muted">學過 ${st.seen}/${st.total}${st.best ? ` · 最佳 ${pct(st.best)}` : ''}</small></span>
      <span class="cside">${c === nx && !st.cleared ? '<span class="chip">下一站</span>' : ''}${starsHTML(st.stars)}</span>
    </button></li>`).join('')}
  </ul>
  <p class="muted small">⭐ 規則：★ 城市挑戰答對 80% 通關 · ★★ 這站內容全部撐過 3 天 · ★★★ 全部「長期記住」（隔一週還會）。第三顆星只能靠時間和複習拿到。</p>
  <button class="tripbar" data-act="tab" data-v="trip">
    <span class="ic">🧳</span><span><b>依場合練習</b><small>機場、海關、轉機、住宿、餐廳、購物…10 個場合・附「給對方看」小抄</small></span><span class="go">›</span>
  </button>`;
}

function vCity() {
  const c = CITY_BY_ID[worldCity] || CITIES[0];
  const st = srs.cityStatus(c.id);
  const list = ITEMS.filter(srs.cityFilter(c.id)).sort((a, b) => (a.kind === b.kind ? a.lv - b.lv : a.kind === 'phrase' ? -1 : 1));
  const row = (it) => {
    const [cls, label] = statusOf(it.id);
    const en = it.kind === 'phrase' ? plain(it.en) : it.w;
    const main = it.kind === 'phrase' ? `<span class="en">${hl(it.en)}</span>` : `<b class="en">${esc(it.w)}</b> <small class="muted">${esc(it.pos)}</small>`;
    return `<li><span class="dot ${cls}" title="${label}"></span>
      <button class="wl showbtn" data-act="show" data-id="${esc(it.id)}">${main}<div class="muted small">${esc(it.zh)}</div></button>${spk(en, 'sm')}</li>`;
  };
  const ready = st.seen === st.total;
  return `
  <header class="top"><div><button class="back" data-act="tab" data-v="world">‹ 世界旅程</button><h1>${c.flag} ${c.name}</h1><p class="muted">${c.en} · ${c.theme}</p></div></header>
  <section class="card">
    <p>${c.intro}</p>
    <div class="citystars">${starsHTML(st.stars)}</div>
    <div class="bar"><i style="width:${pct(st.total ? st.seen / st.total : 0)}"></i></div>
    <p class="muted small">學過 ${st.seen}/${st.total} · 長期記住 ${st.long}${st.best ? ` · 挑戰最佳 ${pct(st.best)}` : ''}</p>
    <button class="btn big" data-act="city-learn">${st.seen ? '繼續學這一站' : '開始學這一站'}（約 10 題）</button>
    <button class="btn wide ${ready ? '' : 'ghost'}" data-act="city-exam">🎫 城市挑戰（10 題，80% 通關）</button>
    <p class="muted small">${ready ? '這站都學過了，去挑戰吧！' : '覺得自己會的話，也可以直接挑戰。'}</p>
  </section>
  <p class="muted small">📒 小抄：點句子會放大顯示，可以直接拿給對方看；按 🔊 讓手機唸出來。</p>
  <ul class="wlist">${list.map(row).join('')}</ul>`;
}

function startCityExam(c) {
  startSession({
    title: `🎫 ${c.name}挑戰`, exam: true, tasks: srs.cityExamTasks(c.id, state.settings.typing),
    onFinish: (s) => {
      const acc = s.n ? s.right / s.n : 0;
      const before = srs.cityStatus(c.id).stars;
      const first = s.n >= 8 && srs.recordCity(c.id, acc);
      const st = srs.cityStatus(c.id);
      const fresh = srs.checkStamps();
      save();
      const nx = srs.nextCity();
      return `
      <section class="card center summary">
        <div class="hero-emoji">${st.cleared ? c.flag : '💪'}</div>
        <h2>${first ? `${c.name}通關！` : st.cleared ? `${c.name}挑戰完成` : '還差一點'}</h2>
        <div class="citystars big">${starsHTML(st.stars)}</div>
        <p>答對 ${s.right}/${s.n}（${pct(acc)}）${acc >= 0.8 ? '' : '，需要 80%'}</p>
        ${st.stars > before && !first ? '<p>⭐ 拿到新的星星！</p>' : ''}
        ${st.cleared && st.stars < 3 ? `<p class="muted small">${st.stars === 1 ? '下一顆星：這站內容全部撐過 3 天。' : '最後一顆星：這站內容全部「長期記住」（隔一週還會）。'}每天的複習會幫你累積。</p>` : ''}
        ${!st.cleared ? '<p class="muted">先「學這一站」，答錯的會排進複習，幾天後再來挑戰。</p>' : ''}
        ${stampsHTML(fresh)}
        ${first && nx ? `<button class="btn big" data-act="city" data-c="${nx.id}">✈️ 下一站：${nx.flag} ${nx.name}</button>` : ''}
        <button class="btn ${first && nx ? 'ghost wide' : 'big'}" data-act="tab" data-v="world">回世界地圖</button>
      </section>`;
    },
  });
}

function statusOf(id) {
  const r = state.items[id];
  if (!r) return ['s0', '未學'];
  if (r.b >= srs.LONG_BOX) return ['s3', '長期'];
  if (r.b >= 2) return ['s2', '鞏固'];
  return ['s1', '短期'];
}

function vWords() {
  const { lv, kind } = wordsFilter;
  const list = ITEMS.filter((it) => it.kind === kind && (!lv || it.lv === lv));
  const chips = (arr, key, cur) => arr.map(([v, label]) => `<button class="chip ${cur === v ? 'on' : ''}" data-act="wf" data-k="${key}" data-v="${v}">${label}</button>`).join('');
  const rows = list.map((it) => {
    const [cls, label] = statusOf(it.id);
    if (it.kind === 'vocab') {
      return `<li><span class="dot ${cls}" title="${label}"></span><div class="wl"><b class="en">${esc(it.w)}</b> <small class="muted">${esc(it.pos)}</small><div class="muted small">${esc(it.zh)}</div></div>${spk(it.w, 'sm')}</li>`;
    }
    if (it.kind === 'phrase') {
      return `<li><span class="dot ${cls}" title="${label}"></span><div class="wl"><span class="en">${hl(it.en)}</span><div class="muted small">${esc(it.zh)} · ${it.topic ? TOPIC_BY_ID[it.topic].name : it.city ? CITY_BY_ID[it.city].name : SCENES[it.scene]}</div></div>${spk(plain(it.en), 'sm')}</li>`;
    }
    if (it.kind === 'listening') {
      return `<li><span class="dot ${cls}" title="${label}"></span><div class="wl"><span class="en">${esc(it.q)}</span><div class="en small">→ ${esc(it.o[it.a])}</div></div>${spk(it.q, 'sm')}</li>`;
    }
    return `<li><span class="dot ${cls}" title="${label}"></span><div class="wl"><span class="en">${esc(it.q.replace('___', it.o[it.a]))}</span><div class="muted small">${esc(it.zh)}</div></div></li>`;
  }).join('');
  return `
  <header class="top"><div><button class="back" data-act="tab" data-v="practice">‹ 練習</button><h1>詞庫</h1></div></header>
  <div class="chips">${chips([['vocab', '單字'], ['phrase', '句子'], ['grammar', '文法'], ['listening', '聽力']], 'kind', kind)}</div>
  <div class="chips">${chips([[0, '全部'], [1, 'L1'], [2, 'L2'], [3, 'L3'], [4, 'L4'], [5, 'L5']], 'lv', lv)}</div>
  <div class="legend"><span><i class="s0"></i>未學</span><span><i class="s1"></i>短期</span><span><i class="s2"></i>鞏固中</span><span><i class="s3"></i>長期記住</span></div>
  <ul class="wlist">${rows || '<li class="muted">沒有項目</li>'}</ul>`;
}

function vTests() {
  const L = state.level;
  const ready = srs.levelReadiness();
  const tests = state.tests.slice().reverse();
  const last = state.tests.filter((x) => x.kind === 'placement').slice(-1)[0];
  const since = last ? today() - last.day : null;
  return `
  <header class="top"><div><h1>能力檢測</h1><p class="muted">知道自己在哪裡，才知道往哪裡走。</p></div></header>
  <section class="card">
    <div class="card-h"><h3>📏 實力測驗</h3>${last ? `<span class="muted small">上次 ${dayLabel(last.day)}</span>` : ''}</div>
    <p>30 題（單字、文法、拼字、聽力、閱讀），難度會跟著你的表現調整。估分會扣掉猜對的機率，題目優先挑你沒學過的，<b>不灌水</b>。建議<b>每個月</b>測一次。</p>
    ${last ? `<p class="score">${last.lo ? `${last.lo}–${last.hi}` : `約 ${last.score}`} 分 <span class="muted small">L${last.level} ${LEVELS[last.level].name}${since !== null ? ` · ${since} 天前` : ''}</span></p>` : ''}
    <button class="btn wide" data-act="placement">開始測驗（約 12 分鐘）</button>
  </section>
  <section class="card">
    <div class="card-h"><h3>🎓 升級考 ${L < MAX_LEVEL ? `L${L} → L${L + 1}` : ''}</h3></div>
    ${L < MAX_LEVEL ? `
      <p>考這一級學過的內容（含拼字、排句子）＋文法＋聽力＋一篇閱讀，<b>答對 80%</b> 升級。</p>
      <div class="bar"><i style="width:${pct(ready.ratio)}"></i></div>
      <p class="muted small">準備度：L${L} 有 ${ready.ok}/${ready.target} 個內容撐過 3 天以上（L${L} 共 ${ready.total} 個；達到目標就建議挑戰，也可以先試試看）。</p>
      <button class="btn wide ${ready.ratio >= 1 ? '' : 'ghost'}" data-act="levelup">挑戰升級考（15 題左右）</button>`
    : '<p>你已經在最高等級了。持續每天複習，並用實力測驗追蹤分數。</p>'}
  </section>
  <section class="card">
    <h3>🧠 怎麼確認「真的學會」？</h3>
    <div class="ladder">
      ${['當天', '1 天後', '3 天後', '7 天後', '14 天後', '30 天後'].map((d, i) => `<div class="rung r${i}"><b>${d}</b><small>${['看英文選中文', '看中文選英文／聽音選意思', '句子填空', '自己拼出來', '拼字／聽寫', '拼字／聽寫'][i]}</small></div>`).join('')}
    </div>
    <p class="muted small">每次到期都會回來考，答對才往下一格，答錯就回到「明天再考」。同一天提前練習答對不加分，所以「長期記住」的數字是騙不了人的。</p>
  </section>
  ${tests.length ? `
  <section class="card">
    <h3>紀錄</h3>
    <ul class="hist">${tests.map((x, i) => {
      if (x.kind === 'placement') {
        const prev = tests.slice(i + 1).find((y) => y.kind === 'placement');
        const same = prev && (prev.v || 1) === (x.v || 1); // 舊版測驗比較寬鬆，不跟新版比
        const diff = same ? x.score - prev.score : null;
        const range = x.lo ? `${x.lo}–${x.hi}` : `${x.score}`;
        return `<li><span>${dayLabel(x.day)}</span><span>實力測驗${x.v ? '' : '<small class="muted">（舊版）</small>'}</span><b>${range} 分${diff ? ` <small class="${diff > 0 ? 'up' : 'down'}">${diff > 0 ? '+' : ''}${diff}</small>` : ''}</b></li>`;
      }
      return `<li><span>${dayLabel(x.day)}</span><span>升級考 L${x.from}</span><b>${x.passed ? '✅ 通過' : '再加油'} <small class="muted">${pct(x.acc)}</small></b></li>`;
    }).join('')}</ul>
  </section>` : ''}`;
}

function vMe() {
  const tot = srs.totals();
  const s = state.settings;
  const voices = englishVoices();
  const cells = srs.heatmap(12);
  const lvl = (a) => (a === 0 ? 0 : a < 20 ? 1 : a < 50 ? 2 : 3);
  const sel = (key, opts, num = true) => `<select data-setting="${key}" ${num ? 'data-num' : ''}>${opts.map(([v, l]) => `<option value="${v}" ${String(s[key]) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const tog = (key) => `<input type="checkbox" class="switch" data-setting="${key}" ${s[key] ? 'checked' : ''}>`;
  return `
  <header class="top"><div><h1>我的</h1></div></header>
  <section class="card">
    <h3>🛂 旅程護照</h3>
    <div class="stamps">${srs.STAMPS.map((st) => {
      const got = state.stamps[st.id];
      return `<div class="stamp ${got ? 'got' : ''}"><span>${st.icon}</span><b>${st.name}</b><small>${got ? dayLabel(got) : st.desc}</small></div>`;
    }).join('')}</div>
  </section>
  <section class="card">
    <div class="card-h"><h3>🌏 世界旅程</h3><span class="muted small">通關 ${CITIES.filter((c) => state.world[c.id]?.cleared).length}/${CITIES.length}</span></div>
    <div class="stamps">${CITIES.map((c) => {
      const st = srs.cityStatus(c.id);
      return `<button class="stamp ${st.cleared ? 'got' : ''}" data-act="city" data-c="${c.id}"><span>${c.flag}</span><b>${c.name}</b><small>${st.cleared ? starsHTML(st.stars) : '未通關'}</small></button>`;
    }).join('')}</div>
  </section>
  <section class="card">
    <div class="card-h"><h3>最近 12 週</h3><span class="muted small">學習 ${tot.days} 天 · 作答 ${tot.a} 題</span></div>
    <div class="heat">${cells.map((c) => `<i class="h${c.future ? 'f' : lvl(c.a)}" title="${dayLabel(c.d)}：${c.a} 題"></i>`).join('')}</div>
    <p class="muted small">累計答對率 ${tot.a ? pct(tot.c / tot.a) : '—'} · 完成 ${tot.s} 次練習</p>
  </section>
  <section class="card settings">
    <h3>⚙️ 設定</h3>
    <label><span>每天新內容</span>${sel('newPerDay', [[4, '4 個（輕鬆）'], [6, '6 個'], [8, '8 個（建議）'], [10, '10 個'], [12, '12 個'], [15, '15 個（衝刺）']])}</label>
    <label><span>學習重點</span>${sel('focus', [['balanced', '平均'], ['toeic', '多益優先'], ['travel', '旅遊優先'], ['mice', '會展優先']], false)}</label>
    <label><span>每週目標</span>${sel('weekGoal', [[3, '3 天'], [4, '4 天'], [5, '5 天'], [6, '6 天'], [7, '7 天']])}</label>
    <label><span>聽力題<small>搭車沒戴耳機可先關掉</small></span>${tog('sound')}</label>
    <label><span>自動朗讀</span>${tog('autoSpeak')}</label>
    <label><span>拼字題<small>關掉會用選擇題代替（睡前模式一律不考拼字）</small></span>${tog('typing')}</label>
    <label><span>語速</span>${sel('rate', [[0.7, '慢'], [0.8, '稍慢'], [0.9, '標準'], [1, '正常語速']])}</label>
    <label><span>聲音</span><select data-setting="voice"><option value="">自動</option>${voices.map((v) => `<option value="${esc(v.name)}" ${s.voice === v.name ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('')}</select></label>
    <button class="btn ghost wide" data-act="test-voice">🔊 試聽：Welcome to our booth!</button>
    <label><span>外觀</span>${sel('theme', [['auto', '跟隨系統'], ['light', '淺色'], ['dark', '深色']], false)}</label>
    ${canSpeak() ? '' : '<p class="muted small">這個瀏覽器不支援朗讀，聽力題已自動略過。</p>'}
  </section>
  <section class="card">
    <h3>💾 備份</h3>
    <p class="muted small">紀錄只存在這支手機的瀏覽器裡。建議每隔幾週匯出一次，存到「檔案」或傳給自己，換手機時可匯入。</p>
    <div class="row"><button class="btn ghost" data-act="export">匯出備份</button><button class="btn ghost" data-act="import">匯入備份</button></div>
    <input type="file" id="importFile" accept="application/json,.json" hidden>
    <button class="btn danger wide" data-act="reset">清除所有紀錄</button>
  </section>
  <p class="muted small center">英文再出發 · 內容 ${ITEMS.length} 項 · 閱讀 ${READING.length} 篇</p>`;
}

// ───────── session ─────────
function ctx() {
  return { typing: state.settings.typing && !(S && S.night), sound: state.settings.sound && canSpeak() };
}

function startSession(cfg) {
  if (!cfg.gen && (!cfg.tasks || !cfg.tasks.length)) { toast(cfg.empty || '目前沒有可以練習的內容'); return; }
  S = { ...cfg, queue: cfg.tasks ? [...cfg.tasks] : [], pos: 0, n: 0, right: 0, seen: new Set(), promoted: 0, newCount: 0, answered: false, cur: null };
  if (cfg.night) root.dataset.mode = 'night';
  nav.hidden = true;
  nextTask();
}

function buildQ(task) {
  if (task.t === 'read') return Q.readingQ(READING_BY_ID.get(task.pid), task.qi);
  const item = BY_ID.get(task.id);
  const r = state.items[task.id];
  return Q.make(item, task.mode, { ...ctx(), box: r ? r.b : 0, kind: task.kind });
}

function nextTask() {
  const task = S.gen ? S.gen.next() : S.queue[S.pos++];
  if (!task) return finishSession();
  S.cur = task;
  S.answered = false;
  if (task.t !== 'teach' && !task.q) task.q = buildQ(task);
  renderSession();
  if (task.t === 'teach') {
    const it = BY_ID.get(task.id);
    if (state.settings.autoSpeak) speak(it.kind === 'vocab' ? it.w : plain(it.en));
  } else if (task.q.autoSpeak && (state.settings.autoSpeak || task.q.listen)) {
    if (task.q.seq) { if (state.settings.sound) speakSeq(task.q.seq); } else speak(task.q.speak);
  }
}

function progress() {
  if (S.gen) return S.gen.count() / S.gen.total;
  return Math.max(0, S.pos - 1) / S.queue.length;
}

function renderSession() {
  const task = S.cur;
  const head = `<div class="sbar"><button class="x" data-act="quit" aria-label="離開">✕</button><div class="prog"><i style="width:${pct(progress())}"></i></div><span class="stitle">${esc(S.title)}</span></div>`;
  app.innerHTML = `<div class="session">${head}${task.t === 'teach' ? teachHTML(BY_ID.get(task.id)) : qHTML(task.q)}</div>`;
  window.scrollTo(0, 0);
  const inp = app.querySelector('input.type');
  if (inp) inp.focus();
}

const KNOWN_TIP = '一週後考拼字確認';
function teachHTML(it) {
  const knownBtn = `<button class="btn ghost wide" data-act="known">😎 早就會了，跳過（${KNOWN_TIP}）</button>`;
  if (it.kind === 'vocab') {
    return `<div class="card teach">
      <div class="chip">新單字 · L${it.lv}</div>
      <div class="word en">${esc(it.w)} ${spk(it.w)}</div>
      <div class="muted">${esc(it.pos)}</div>
      <div class="zh">${esc(it.zh)}</div>
      <div class="ex en">${hl(it.ex)} ${spk(plain(it.ex), 'sm')}</div>
      <div class="muted">${esc(it.exZh)}</div>
    </div>
    <div class="foot"><button class="btn big" data-act="next">記住了，繼續</button>${knownBtn}</div>`;
  }
  return `<div class="card teach">
    <div class="chip">新句子 · ${SCENES[it.scene]}</div>
    <div class="sent en">${hl(it.en)} ${spk(plain(it.en))}</div>
    <div class="zh">${esc(it.zh)}</div>
    <p class="muted small">先唸一遍：點 🔊 跟著說，嘴巴動起來比較記得住。</p>
  </div>
  <div class="foot"><button class="btn big" data-act="next">記住了，繼續</button>${knownBtn}</div>`;
}

function orderHTML(q) {
  const lane = q.picked.length
    ? q.picked.map((ti, k) => `<button class="tile on" data-act="untile" data-k="${k}">${esc(q.tokens[ti])}</button>`).join('')
    : '<span class="muted small">依序點下面的字</span>';
  return `<div class="olane en">${lane}</div>
  <div class="tiles en">${q.tokens.map((tk, i) => `<button class="tile" data-act="tile" data-i="${i}" ${q.picked.includes(i) ? 'disabled' : ''}>${esc(tk)}</button>`).join('')}</div>
  <div class="row"><button class="btn" data-act="check-order" ${q.picked.length === q.tokens.length ? '' : 'disabled'}>確認</button><button class="btn ghost" data-act="giveup">不會，看答案</button></div>`;
}

function qHTML(q) {
  let h = `<div class="qlabel">${esc(q.label)}</div>`;
  if (q.passage) h += `<details class="passage" open><summary>${esc(q.title)}</summary><div class="ptext en">${esc(q.passage)}</div></details>`;
  if (q.seq) {
    h += `<button class="listen" data-act="say-seq">🔊<span>全部再聽一次</span></button>`;
    h += `<div class="p2play">${q.seq.map((t, i) => `<button class="chip" data-act="say" data-text="${esc(t)}">${i ? '▶ ' + 'ABC'[i - 1] : '▶ 問句'}</button>`).join('')}</div>`;
  } else if (q.listen) h += `<button class="listen" data-act="say" data-text="${esc(q.speak)}" data-force="1">🔊<span>再聽一次</span></button>`;
  else if (q.main) h += `<div class="qmain ${q.mainEn ? 'en' : ''} ${q.passage ? 'qread' : ''}">${esc(q.main)} ${q.mainEn && q.speak ? spk(q.speak) : ''}</div>`;
  if (q.sub) h += `<div class="muted center">${esc(q.sub)}</div>`;
  if (q.sentence) h += `<div class="sentence en">${esc(q.sentence)}</div>`;
  if (q.hint) h += `<details class="hint"><summary>中文提示</summary>${esc(q.hint)}</details>`;
  if (q.type === 'mc') {
    h += `<div class="choices ${q.choicesEn ? 'en' : ''} ${q.audioOnly ? 'abc' : ''}">${q.choices.map((c, i) => `<button class="choice" data-act="choose" data-i="${i}"><kbd>${i + 1}</kbd>${esc(c)}</button>`).join('')}</div>`;
  } else if (q.type === 'type') {
    h += `<form class="typeform" data-form="type">
      <input class="type en" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done" placeholder="輸入英文">
      <div class="row"><button class="btn" type="submit">確認</button><button class="btn ghost" type="button" data-act="giveup">不會，看答案</button></div>
    </form>`;
  } else if (q.type === 'order') {
    h += `<div id="order">${orderHTML(q)}</div>`;
  }
  h += '<div id="fb"></div>';
  return `<div class="qcard">${h}</div>`;
}

function explainHTML(task) {
  const q = task.q;
  if (q.kind === 'reading') return `<p class="muted">${esc(q.explain)}</p>`;
  const it = q.item;
  if (!it) return '';
  if (it.kind === 'vocab') {
    return `<div class="mini"><div><b class="en">${esc(it.w)}</b> ${spk(it.w, 'sm')} <small class="muted">${esc(it.pos)}</small> ${esc(it.zh)}</div>
      <div class="en">${hl(it.ex)} ${spk(plain(it.ex), 'sm')}</div><div class="muted small">${esc(it.exZh)}</div></div>`;
  }
  if (it.kind === 'listening') {
    return `<div class="mini"><div class="en"><b>Q：</b>${esc(it.q)} ${spk(it.q, 'sm')}</div>
      ${q.opts.map((o, i) => `<div class="en p2opt ${i === q.answer ? 'ok' : ''}">${'ABC'[i]}. ${esc(o)}${i === q.answer ? ' ✓' : ''}</div>`).join('')}
      <div class="muted small">${esc(it.zh)}</div></div>`;
  }
  if (it.kind === 'phrase') {
    return `<div class="mini"><div class="en">${hl(it.en)} ${spk(plain(it.en), 'sm')}</div><div class="muted small">${esc(it.zh)}</div></div>`;
  }
  return `<div class="mini"><div class="en">${esc(q.full)} ${spk(q.full, 'sm')}</div><div class="muted small">${esc(q.explain)}</div></div>`;
}

function answer(result, given = {}) {
  if (S.answered) return;
  S.answered = true;
  const task = S.cur;
  const q = task.q;
  const counted = task.mode !== 'relearn';

  if (S.gen) {
    S.gen.record(result, task);
  } else if (task.t === 'read') {
    srs.applyReading(task.pid, result === 'right');
  } else if (task.t === 'q') {
    const first = !S.seen.has(task.id);
    S.seen.add(task.id);
    const wasNew = !state.items[task.id];
    if (!(S.exam && wasNew)) {
      const mode = first ? task.mode : 'relearn';
      if (first && wasNew && task.mode !== 'check') S.newCount++;
      const { before, after } = srs.apply(task.id, result, mode);
      if (before < srs.LONG_BOX && after >= srs.LONG_BOX) S.promoted++;
    }
    if (q.type === 'type' && result === 'right' && counted) logDay().ty++;
    if (result !== 'right' && !S.exam) {
      S.queue.splice(Math.min(S.queue.length, S.pos + 3), 0, { t: 'q', id: task.id, mode: 'relearn' });
    }
  }
  if (counted) { S.n++; if (result === 'right') S.right++; }
  save();
  showFeedback(result, given);
}

function showFeedback(result, given) {
  const task = S.cur;
  const q = task.q;
  if (q.type === 'mc') {
    app.querySelectorAll('.choice').forEach((b, i) => {
      b.disabled = true;
      if (i === q.answer) b.classList.add('correct');
      else if (i === given.i) b.classList.add('wrong');
    });
  }
  app.querySelectorAll('.typeform input, .typeform button, .tile, #order .btn').forEach((el) => { el.disabled = true; });
  const title = result === 'right' ? '✅ 答對了' : result === 'close' ? '🟡 差一點！拼字再注意' : '❌ 沒關係，再記一次';
  let ans = '';
  if (q.type === 'type' && result !== 'right') {
    ans = `<p>正確答案：<b class="en">${esc(q.answer)}</b>${given.text ? `　你寫的是 <s class="en">${esc(given.text)}</s>` : ''}</p>`;
  } else if (q.type === 'order' && result !== 'right') {
    ans = `<p>正確句子：<b class="en">${esc(q.answerText)}</b></p>`;
  }
  const again = result !== 'right' && !S.exam && !S.gen && task.t === 'q' ? '<p class="muted small">等一下會再考一次這題。</p>' : '';
  const r = task.t === 'q' ? state.items[task.id] : null;
  const easy = result === 'right' && !S.exam && !S.gen && r && r.b < 3
    ? `<button class="btn ghost wide" data-act="known">😎 太簡單，近期別再考（${KNOWN_TIP}）</button>` : '';
  app.querySelector('#fb').innerHTML = `
    <div class="fb ${result}"><div class="fbt">${title}</div>${ans}${explainHTML(task)}${again}</div>
    <div class="foot"><button class="btn big" data-act="next" id="nextBtn">繼續</button>${easy}</div>`;
  if (q.speakAfter && state.settings.autoSpeak) speak(q.speakAfter);
  const nb = app.querySelector('#nextBtn');
  nb.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function finishSession() {
  const s = S;
  S = null;
  delete root.dataset.mode;
  nav.hidden = false;
  if (s.onFinish) { app.innerHTML = s.onFinish(s); window.scrollTo(0, 0); return; }
  if (s.n > 0) { const lg = logDay(); lg.s++; if (s.night) lg.nt++; }
  const fresh = srs.checkStamps();
  save();
  const rate = s.n ? s.right / s.n : 0;
  app.innerHTML = `
  <section class="card center summary">
    <div class="hero-emoji">${rate >= 0.8 ? '🌟' : rate >= 0.5 ? '👍' : '💪'}</div>
    <h2>完成！</h2>
    <div class="stats3">
      <div><b>${s.n}</b><span>題</span></div>
      <div><b>${pct(rate)}</b><span>答對率</span></div>
      <div><b>${s.newCount}</b><span>新學</span></div>
    </div>
    ${s.promoted ? `<p>🎉 有 <b>${s.promoted}</b> 個進入「長期記住」</p>` : ''}
    <p class="muted">明天預計複習 ${srs.dueOn(today() + 1)} 個。答錯的明天會再出現，不用硬背。</p>
    ${stampsHTML(fresh)}
    <button class="btn big" data-act="tab" data-v="home">回首頁</button>
  </section>`;
  window.scrollTo(0, 0);
}

function stampsHTML(list) {
  if (!list.length) return '';
  return `<div class="newstamps"><p><b>護照新印章！</b></p>${list.map((st) => `<div class="stamp got"><span>${st.icon}</span><b>${st.name}</b><small>${st.desc}</small></div>`).join('')}</div>`;
}

// ───────── tests ─────────
function startPlacement() {
  const gen = T.placement({ sound: state.settings.sound && canSpeak(), typing: state.settings.typing });
  startSession({
    title: '實力測驗', gen, exam: true,
    onFinish: () => {
      const res = gen.result();
      if (res.n < 5) { render(); return app.innerHTML; }
      const first = !state.tests.some((x) => x.kind === 'placement');
      state.tests.push({ day: today(), kind: 'placement', v: 2, score: res.score, lo: res.lo, hi: res.hi, level: res.suggested, acc: res.acc });
      state.estimate = res.score;
      if (first || !state.onboarded) state.level = res.suggested;
      state.onboarded = true;
      const fresh = srs.checkStamps();
      save();
      const names = { cloze: '單字填空', grammar: '文法', typed: '拼字', recall: '單字', listen: '聽力', read: '閱讀' };
      const parts = Object.entries(res.parts).map(([k, p]) => `<div><b>${p.c}/${p.n}</b><span>${names[k]}</span></div>`).join('');
      const diff = res.suggested !== state.level;
      return `
      <section class="card center summary">
        <div class="hero-emoji">📏</div>
        <h2>推估多益 ${res.lo}–${res.hi} 分</h2>
        <p class="muted">最可能落在 <b>${res.score}</b> 分左右（答對 ${res.n} 題中的 ${Math.round(res.acc * res.n)} 題）</p>
        <p class="muted small">已扣掉「用猜的也會對」的機率，題目也盡量挑你還沒在 App 學過的，所以分數不會因為背過題目而灌水。這不是正式成績：真正的多益有一半是聽力，這裡只測了幾題。</p>
        <div class="stats3">${parts}</div>
        <p>建議等級：<b>L${res.suggested} ${LEVELS[res.suggested].name}</b>（${LEVELS[res.suggested].band}，相當於${LEVELS[res.suggested].cert}）</p>
        ${first ? `<p class="muted">已從 L${state.level} 開始。比這級簡單的內容會用「快速抽考」帶過，會的就跳過。</p>` : ''}
        ${!first && diff ? `<p class="muted">你目前在 L${state.level}。</p><button class="btn ghost wide" data-act="setlevel" data-l="${res.suggested}">改到 L${res.suggested}</button>` : ''}
        ${stampsHTML(fresh)}
        <button class="btn big" data-act="tab" data-v="home">開始學習</button>
      </section>`;
    },
  });
}

function startLevelUp() {
  const from = state.level;
  startSession({
    title: `升級考 L${from}`, exam: true, tasks: T.levelUpTasks(state.settings.typing, state.settings.sound && canSpeak()),
    onFinish: (s) => {
      const acc = s.n ? s.right / s.n : 0;
      const passed = acc >= 0.8 && s.n >= 8;
      state.tests.push({ day: today(), kind: 'levelup', from, passed, acc });
      if (passed && state.level < MAX_LEVEL) state.level = from + 1;
      const fresh = srs.checkStamps();
      save();
      return `
      <section class="card center summary">
        <div class="hero-emoji">${passed ? '🎉' : '💪'}</div>
        <h2>${passed ? `升級成功！現在是 L${state.level} ${LEVELS[state.level].name}` : '還差一點'}</h2>
        <p>答對 ${s.right}/${s.n}（${pct(acc)}）${passed ? '' : '，需要 80%'}</p>
        <p class="muted">${passed ? '新的等級內容會從明天的每日任務開始出現。' : '答錯的已經排進明天的複習。繼續每天練習，幾天後再來挑戰。'}</p>
        ${stampsHTML(fresh)}
        <button class="btn big" data-act="tab" data-v="home">回首頁</button>
      </section>`;
    },
  });
}

// ───────── actions ─────────
const actions = {
  tab(el) { view = el.dataset.v; render(); },
  placement() { startPlacement(); },
  'skip-onboard'() { state.onboarded = true; state.level = 1; save(); view = 'home'; render(); },
  'hide-tip'() { state.settings.tipHidden = true; save(); render(); },
  daily(el) {
    const type = el.dataset.type;
    const titles = { daily: '今日任務', quick: '快速 5 分鐘', night: '睡前複習' };
    startSession({
      title: titles[type], tasks: srs.buildDaily(type), night: type === 'night',
      empty: type === 'night' ? '還沒有學過的內容，先做今日任務吧 🌙' : '今天沒有要做的了，可以去自由練習！',
    });
  },
  extra() {
    startSession({ title: '加碼學習', tasks: srs.interleave([], srs.pickNew(5, 0)), empty: '目前等級的新內容都學過了！' });
  },
  topic(el) { tripTopic = el.dataset.t; view = 'topic'; render(); },
  'say-seq'() { if (S?.cur?.q?.seq) speakSeq(S.cur.q.seq); },
  city(el) { worldCity = el.dataset.c; view = 'city'; render(); },
  'city-learn'() {
    const c = CITY_BY_ID[worldCity];
    startSession({ title: `${c.flag} ${c.name}`, tasks: srs.buildPractice(srs.cityFilter(c.id), 10, true) });
  },
  'city-exam'() { startCityExam(CITY_BY_ID[worldCity]); },
  'topic-practice'() {
    const t = TOPIC_BY_ID[tripTopic];
    startSession({ title: `${t.icon} ${t.name}`, tasks: srs.buildPractice(topicFilter(t.id), 10, true) });
  },
  known() {
    const id = S.cur.id;
    srs.markKnown(id);
    // 拿掉這一輪後面同一個項目的題目
    S.queue = S.queue.filter((x, i) => i < S.pos || x.id !== id);
    save();
    toast('好，一週後考拼字確認 👍');
    nextTask();
  },
  show(el) { const it = BY_ID.get(el.dataset.id); if (it) showCard(it); },
  'close-show'() { document.querySelector('.showcard')?.remove(); },
  practice(el) {
    const c = srs.CATS.find((x) => x.id === el.dataset.c);
    startSession({ title: c.name, tasks: srs.buildPractice(c.filter) });
  },
  'practice-read'() {
    const p = srs.pickReading(true);
    startSession({ title: '短文閱讀', tasks: p ? p.qs.map((_, qi) => ({ t: 'read', pid: p.id, qi })) : [] });
  },
  mistakes() {
    const ids = srs.mistakes().slice(0, 12);
    startSession({ title: '錯題本', tasks: srs.shuffle(ids.map((id) => ({ t: 'q', id, mode: 'practice' }))), empty: '目前沒有錯題 👍' });
  },
  typing() {
    if (!state.settings.typing) { toast('拼字題目前是關閉的，可以到「我的 → 設定」打開'); return; }
    const ids = srs.shuffle(Object.keys(state.items).filter((id) => BY_ID.has(id) && BY_ID.get(id).kind !== 'grammar')).slice(0, 10);
    startSession({
      title: '打字挑戰',
      tasks: ids.map((id) => ({ t: 'q', id, mode: 'practice', kind: BY_ID.get(id).kind === 'vocab' ? 'type-word' : 'ph-type' })),
    });
  },
  levelup() { startLevelUp(); },
  setlevel(el) { state.level = Number(el.dataset.l); save(); view = 'home'; render(); toast(`已改到 L${state.level}`); },
  wf(el) { const k = el.dataset.k; wordsFilter[k] = k === 'lv' ? Number(el.dataset.v) : el.dataset.v; render(); },
  say(el) { sayForced(el.dataset.text); },
  'test-voice'() { sayForced('Welcome to our booth! Is there anything I can help you with?'); },
  next() {
    if (!S) return;
    if (S.cur.t !== 'teach' && !S.answered) return;
    nextTask();
  },
  quit() {
    if ((S.exam || S.gen) && !confirm('離開會放棄這次測驗，確定嗎？')) return;
    const s = S;
    S = null;
    delete root.dataset.mode;
    if (!s.exam && s.n >= 5) { logDay().s++; srs.checkStamps(); save(); }
    render();
  },
  choose(el) {
    if (!S || S.answered) return;
    const i = Number(el.dataset.i);
    answer(i === S.cur.q.answer ? 'right' : 'wrong', { i });
  },
  giveup() {
    if (!S || S.answered) return;
    answer('wrong', { text: '' });
  },
  tile(el) {
    const q = S.cur.q;
    if (S.answered) return;
    q.picked.push(Number(el.dataset.i));
    app.querySelector('#order').innerHTML = orderHTML(q);
  },
  untile(el) {
    const q = S.cur.q;
    if (S.answered) return;
    q.picked.splice(Number(el.dataset.k), 1);
    app.querySelector('#order').innerHTML = orderHTML(q);
  },
  'check-order'() {
    const q = S.cur.q;
    if (S.answered) return;
    const said = q.picked.map((i) => q.tokens[i]).join(' ');
    answer(said === q.answerText ? 'right' : 'wrong', { text: said });
  },
  async export() {
    const text = exportJSON();
    const name = `english-backup-${new Date().toISOString().slice(0, 10)}.json`;
    try {
      const file = new File([text], name, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: '英文學習備份' });
        return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
  import() { document.getElementById('importFile').click(); },
  reset() {
    if (!confirm('確定要清除所有學習紀錄嗎？建議先匯出備份。')) return;
    if (!confirm('真的確定？這個動作無法復原。')) return;
    resetAll();
    view = 'welcome';
    render();
  },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el, e); }
});

document.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-form="type"]');
  if (!form) return;
  e.preventDefault();
  if (!S || S.answered) return;
  const val = form.querySelector('input').value;
  if (!val.trim()) return;
  answer(Q.checkTyped(val, S.cur.q), { text: val });
});

document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.id === 'importFile' && el.files[0]) {
    try {
      importJSON(await el.files[0].text());
      toast('匯入完成');
      view = 'home';
      render();
    } catch (err) {
      toast('匯入失敗：' + err.message);
    }
    return;
  }
  const key = el.dataset.setting;
  if (!key || !(key in DEFAULT_SETTINGS)) return;
  state.settings[key] = el.type === 'checkbox' ? el.checked : 'num' in el.dataset ? Number(el.value) : el.value;
  save();
  if (key === 'theme') applyTheme();
});

document.addEventListener('keydown', (e) => {
  if (!S) return;
  if (e.key === 'Enter' && (S.answered || S.cur.t === 'teach') && !e.isComposing) {
    e.preventDefault();
    nextTask();
    return;
  }
  if (!S.answered && S.cur.q && S.cur.q.type === 'mc' && /^[1-4]$/.test(e.key) && document.activeElement?.tagName !== 'INPUT') {
    const i = Number(e.key) - 1;
    if (i < S.cur.q.choices.length) answer(i === S.cur.q.answer ? 'right' : 'wrong', { i });
    // keep the UI in sync with keyboard answers
  }
});

onVoices(() => { if (!S && view === 'me') render(); });

// ───────── boot ─────────
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

render();
