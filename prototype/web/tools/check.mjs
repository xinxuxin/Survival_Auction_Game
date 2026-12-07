// 无浏览器的自检：node tools/check.mjs
// 1) 美术：每套皮肤 28 色、所有资源尺寸正确、只用本皮肤色位；三类物资剪影互不相同；B 皮肤红色只出现在"缺"上。
// 2) 画面：用 jsdom 加载 index.html，两套皮肤 × 每个调试直达画面都能渲染、没有脚本错误、文字预算和分区都对。
// 3) 整局：从首页按按钮从第 1 天点到出局/终局（四个种子），每一步查文字预算、分区越界/重叠、未公开信息。
// 4) 首局引导：跟着小手走完五步和规则提示；"跳过引导"；"继续"存档；设置里输入种子。
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { JSDOM, VirtualConsole } from 'jsdom';
import { loadSA, WEB } from './lib.mjs';

const require = createRequire(import.meta.url);
const engine = require('../js/engine.js');
const TB = require('../js/table.js');

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('✗ ' + msg); } return cond; };

/* ---------- 美术 ---------- */
const SA = loadSA();
const RED_OK = new Set(['gap']); // 只有"缺口"图标允许用红色位
for (const skinId of ['tide', 'snow']) {
  const skin = SA.skins[skinId];
  const keys = Object.keys(skin.palette);
  ok(keys.length === 28 && new Set(Object.values(skin.palette)).size === 28, `${skinId} 调色板应为 28 个不同颜色`);
  let n = 0;
  for (const id of SA.art.list(skinId)) {
    const g = SA.art.get(skinId, id);
    n++;
    for (const k of g.d) if (k !== null) ok(skin.palette[k], `${skinId}:${id} 用了不存在的色位 ${k}`);
    if (skinId === 'snow' && !RED_OK.has(id)) ok(!g.d.some((k) => k === 'R' || k === 'r'), `snow:${id} 不该用红色（红只给"缺"）`);
  }
  const mask = (id) => SA.art.get(skinId, id).d.map((k) => (k === null ? 0 : 1));
  const [w, f, u] = ['water', 'food', 'fuel'].map(mask);
  const diff = (a, b) => a.reduce((s, v, i) => s + (v !== b[i] ? 1 : 0), 0);
  for (const [a, b, name] of [[w, f, '水/粮'], [w, u, '水/燃料'], [f, u, '粮/燃料']]) {
    const d = diff(a, b);
    ok(d >= 60, `${skinId} ${name} 剪影差异只有 ${d} 像素`);
    console.log(`  ${skinId} 剪影差异 ${name}: ${d} px`);
  }
  console.log(`✓ ${skinId}: ${n} 张图`);
}

/* ---------- jsdom 外壳 ---------- */
function memoryStorage(mem) {
  return { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
}
function makeDom(hash, mem = {}) {
  const errors = [];
  const talkTimers = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(e.message || String(e)));
  vc.on('error', (...a) => errors.push(a.map(String).join(' ')));
  const html = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
  const dom = new JSDOM(html, {
    url: 'file://' + path.join(WEB, 'index.html') + (hash || ''),
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.HTMLCanvasElement.prototype.getContext = () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} });
      win.HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,';
      win.matchMedia = () => ({ matches: false, addEventListener() {} });
      win.__noConfirm = true;
      win.confirm = () => true;
      Object.defineProperty(win, 'localStorage', { value: memoryStorage(mem), configurable: true });
      win.Math.random = () => 0;
      const schedule = win.setTimeout.bind(win), cancel = win.clearTimeout.bind(win);
      win.setTimeout = (fn, ms, ...args) => {
        if (ms !== 2500) return schedule(fn, ms, ...args);
        const id = -(talkTimers.length + 1);
        talkTimers.push({ fn, cancelled: false });
        return id;
      };
      win.clearTimeout = (id) => {
        if (id < 0) talkTimers[-id - 1].cancelled = true;
        else cancel(id);
      };
    },
  });
  return new Promise((res) => dom.window.addEventListener('load', () => res({ dom, w: dom.window, errors, talkTimers, mem })));
}

const TABLE = new Set(['day', 'reveal', 'market', 'night']);
const LABELS = new Set(['生命值', '你现在有', '今晚还缺', '留到明天', '今晚用掉']);
const han = (s) => (s.match(/\p{Script=Han}/gu) || []).length;
const lineLength = (s) => Array.from(s).length;

// Count the actual visible DOM's prose, not a separate list of copy. The only
// fixed labels excluded are the meters/slots requested in the HUD, NPC names and the day plaque.
function budget(w, label, report = false) {
  const d = w.document;
  const visibleText = [];
  for (const region of d.querySelectorAll('.table > :is(.hdr, .body, .ftr)')) {
    const walker = d.createTreeWalker(region, w.NodeFilter.SHOW_TEXT);
    for (let n; (n = walker.nextNode());) {
      const el = n.parentElement, text = n.data.trim();
      if (!text || el.closest('button, .sr, [hidden], .day-plaque')) continue;
      if (el.matches('.bubble')) { ok(lineLength(text) <= 10, `${label} NPC 台词超标：${text}`); continue; }
      if (!han(text)) continue;
      if (el.matches('.hud-label') && LABELS.has(text)) continue;
      if (el.matches('.npc-name') && Object.values(w.SA.text[w.SA.app.st.skin].people).some((p) => p.name === text)) continue;
      visibleText.push({ text, el });
    }
  }
  const copy = visibleText.map((entry) => entry.text).join(' ');
  ok(visibleText.length === 1 && visibleText[0].el.closest('.table-instruction') &&
    !/[\n\r]/.test(copy) && han(copy) <= 14, `${label} 常驻说明必须是一行且不超过 14 个汉字，实为「${copy}」(${han(copy)})`);
  const plaque = d.querySelector('.day-plaque');
  ok(plaque && /^第\d+天$/.test(plaque.textContent) && plaque.textContent === `第${w.SA.app.st.g.t.day}天`, `${label} 左上角应写「第 N 天」，实为「${plaque && plaque.textContent}」`);
  if (report) console.log(`  ${label} 「${copy}」: ${han(copy)} 汉字`);
  return copy;
}

// jsdom does not lay out CSS. Project only the explicitly sized safe areas and
// grid tracks from the loaded stylesheet. Check actual painted geometry in a browser.
function layout(w, label, big = false) {
  const d = w.document;
  const css = (el) => w.getComputedStyle(typeof el === 'string' ? d.querySelector(el) : el);
  const px = (s) => Number(s.replace(/px$/, ''));
  const ints = (s) => s.split(/\s+/).map(px);
  const W = px(css('#phone').width), H = px(css('#phone').height);
  ok(W === 393 && H === 852, `${label}: 393×852 phone`);
  const rect = (el) => {
    const c = css(el), x = px(c.left), y = px(c.top);
    return [x, y, W - px(c.right), y + px(c.height)];
  };
  const [h, b, f] = ['.hdr', '.body', '.ftr'].map(rect);
  const contains = (a, z) => z[0] >= a[0] && z[1] >= a[1] && z[2] <= a[2] && z[3] <= a[3] && z[0] < z[2] && z[1] < z[3];
  for (const z of [h, b, f]) ok(contains([0, 59, W, H - 34], z), `${label}: zone inside safe area: ${z}`);
  ok(h[3] <= b[1] && b[3] <= f[1], `${label}: header, body and fixed dock do not overlap`);
  if (!d.querySelector('.board')) return;
  ok(h[3] - h[1] <= 170, `${label}: compact supply header`);
  const board = css('.board');
  const [rGap, cGap] = ints(board.gap);
  const rows = ints(board.gridTemplateRows);
  const cols = Array.from(board.gridTemplateColumns.matchAll(/(\d+)px/g), (m) => +m[1]);
  const pad = ints(css('.body').padding);
  const [pt, ph, pb] = pad;
  const fitW = b[2] - b[0] - ph * 2;
  const fitH = b[3] - b[1] - pt - pb;
  ok(cols.length === 2 && cols.every((n) => n >= 64 && n <= 76), `${label}: both rails 64–76pt`);
  const sum = (ns) => ns.reduce((x, y) => x + y, 0);
  const widths = [cols[0], fitW - sum(cols) - cGap * 2, cols[1]];
  const boardH = sum(rows) + rGap * 4;
  if (!big) ok(boardH + 48 <= fitH, `${label}: table tracks plus 48pt status budget fit before dock`);
  else ok(css('.body').overflowY === 'auto' && css('.ftr').position === 'absolute', `${label}: large text scroll stays above fixed dock`);
  const cell = (r, c, rend = r + 1, cend = c + 1) => [
    sum(widths.slice(0, c - 1)) + cGap * (c - 1),
    sum(rows.slice(0, r - 1)) + rGap * (r - 1),
    sum(widths.slice(0, cend - 1)) + cGap * (cend - 2),
    sum(rows.slice(0, rend - 1)) + rGap * (rend - 2),
  ];
  const used = [...d.querySelector('.board').children].map((el) => {
    const c = css(el);
    return [el.className, c.gridArea ? cell(...c.gridArea.split(' / ').map(Number)) : cell(+c.gridRow, +c.gridColumn)];
  });
  for (const [i, [name, box]] of used.entries()) {
    ok(contains([0, 0, fitW, boardH], box), `${label}: ${name} has reserved space in the board`);
    for (const [other, z] of used.slice(i + 1)) {
      ok(box[2] <= z[0] || z[2] <= box[0] || box[3] <= z[1] || z[3] <= box[1], `${label}: ${name} overlaps ${other}`);
    }
  }
  ok(d.querySelectorAll('.board > .npc').length <= 3 && d.querySelectorAll('.table-pack').length <= 4, `${label}: at most three rivals and four boxes`);
  for (const row of d.querySelectorAll('.pack-row')) {
    const laneW = (widths[1] - px(css(row).gap)) / 2;
    ok(laneW >= 80 && row.children.length <= 2, `${label}: supply cards fit a two-track row`);
    for (const card of row.children) ok(card.querySelector('.pack-items'), `${label}: supply tray shows its items`);
  }
  if (d.querySelector('.bid-panel')) {
    const room = px(css('.stepper').height) + px(css('.dock-preview').minHeight) + px(css('.bid-panel .btn:last-child').minHeight) +
      2 * px(css('.bid-panel').gap) + 2 * px(css('.bid-panel').paddingTop) + 2 * px(css('.bid-panel').marginTop);
    ok(room <= f[3] - f[1], `${label}: stepper, hint and seal fit the fixed dock`);
  }
  // The three rival cards share one structure: avatar on top, then name, stats and status.
  for (const card of d.querySelectorAll('.board > .npc')) {
    const kids = [...card.children].map((el) => el.className.split(' ')[0]);
    ok(kids.join() === 'npc-face,npc-name,npc-stats,npc-status', `${label}: rival card order ${kids}`);
    const avatar = card.querySelector('.npc-face');
    ok(!ruleValues(w, avatar, 'order').length && ruleValues(w, card, 'flex-direction').every((v) => v === 'column'), `${label}: avatar stays above the name`);
  }
}

// jsdom does not compute `order`; read every stylesheet rule that applies to the element.
function ruleValues(w, el, prop) {
  return [...w.document.styleSheets].flatMap((sheet) => [...sheet.cssRules])
    .filter((r) => r.style && r.style.getPropertyValue(prop) && el.matches(r.selectorText))
    .map((r) => r.style.getPropertyValue(prop)).concat(el.style.getPropertyValue(prop) ? [el.style.getPropertyValue(prop)] : []);
}

// Sealed bids and weather after tomorrow must not reach the DOM or the UI state.
function hidden(w, label) {
  const app = w.SA.app, g = app.st.g, d = w.document;
  if (!g) return;
  const t = g.t;
  ok(Object.keys(t.cards).every((day) => +day <= t.day + 1), `${label}: UI state holds weather beyond tomorrow`);
  for (const el of d.querySelectorAll('[data-wday]')) ok(+el.dataset.wday <= t.day + 1, `${label}: weather card for day ${el.dataset.wday} shown on day ${t.day}`);
  if (t.bids === null && t.phase !== 'finished') {
    for (const bid of d.querySelectorAll('.npc-bid')) {
      ok(!/\d/.test(bid.textContent) && ![...bid.querySelectorAll('img')].some((i) => /\d/.test(i.alt)), `${label}: unrevealed bid visible: ${bid.outerHTML.slice(0, 80)}`);
    }
    ok(![...d.querySelectorAll('[aria-label]')].some((el) => /出价\s*\d/.test(el.getAttribute('aria-label')) && !el.closest('.bid-panel')), `${label}: unrevealed bid in an aria label`);
    ok(![...d.querySelectorAll('.bubble:not(.rule)')].some((b) => /\d/.test(b.textContent)), `${label}: speech quotes a number before the reveal`);
  }
}

function sane(w, label) {
  const text = w.document.getElementById('screen').textContent;
  ok(!/undefined|NaN|\[object|null/.test(text), `${label}: 文本里有 undefined/NaN/null：` + (text.match(/.{0,30}(undefined|NaN|\[object|null).{0,30}/) || [''])[0]);
  const hand = w.document.querySelector('.coach-hand');
  if (hand) {
    ok(w.document.querySelector(hand.dataset.target), `${label}: guide hand points at a missing element ${hand.dataset.target}`);
    const tip = w.document.querySelector('.coach-text, .coach-note span');
    ok(tip && han(tip.textContent) <= 14, `${label}: guide line ≤ 14 Han: ${tip && tip.textContent}`);
  }
}

function stepChecks(w, label) {
  const s = w.SA.app.st.screen;
  if (TABLE.has(s)) budget(w, label);
  layout(w, label);
  hidden(w, label);
  sane(w, label);
}

function clicker(w, label) {
  return (sel) => {
    const el = typeof sel === 'string' ? w.document.querySelector(sel) : sel;
    ok(el && !el.disabled, `${label}: 找不到可点的 ${sel}`);
    if (el) el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
    return el;
  };
}

/* Play by tapping, with a stand-in that reads only the human view. */
function playByClicks(w, label, style, { follow = false, maxSteps = 900 } = {}) {
  const app = w.SA.app, q = (s) => w.document.querySelector(s), click = clicker(w, label);
  const seen = { screens: new Set(), alive: new Set(), late: false, coach: [], tips: new Set(), rules: new Set(), days: 0, keypad: 0, stepper: 0 };
  let last = '';
  for (let i = 0; i < maxSteps; i++) {
    const st = app.st, g = st.g;
    const tag = `${label}#${i}/${st.screen}${g ? '/d' + g.t.day : ''}`;
    stepChecks(w, tag);
    seen.screens.add(st.screen);
    if (st.screen === 'out' || st.screen === 'final') {
      if (g.coach.tip) { seen.tips.add(g.coach.tip); ok(q('.coach-note') && q('.coach-hand'), `${tag}: final tip has a line and a hand`); }
      return seen;
    }
    if (TABLE.has(st.screen)) {
      seen.alive.add(g.t.seatOrder.length);
      seen.days = Math.max(seen.days, g.t.day);
      if (g.t.today && g.t.today.hard && !w.SA.app.st.g.t.players[g.humanSeat].outDay) seen.late = true;
    }
    if (q('.bubble.rule')) seen.rules.add(q('.bubble.rule').textContent);
    const coach = q('.coach-text');
    if (coach && coach.textContent !== last) { seen.coach.push(coach.textContent); last = coach.textContent; }
    if (!coach) last = '';
    if (q('[data-act="skip"]')) { click('[data-act="skip"]'); continue; }
    const hand = q('.coach-hand');
    if (follow && hand) {
      const target = q(hand.dataset.target), act = target && target.closest('[data-act]');
      if (g.coach.tip) seen.tips.add(g.coach.tip);
      if (q('[data-act="coachNext"]') || !act) click('[data-act="coachNext"]'); else click(act);
      continue;
    }
    if (q('[data-act="coachNext"]')) { if (g.coach.tip) seen.tips.add(g.coach.tip); click('[data-act="coachNext"]'); continue; }
    const view = g.session.view;
    const before = g.actions.length;
    const want = g.session.waitingForHuman ? TB.autopilot(view, style) : null;
    if (st.screen === 'day') {
      if (want.type === 'bid') {
        const best = TB.bestLot(view.stock, view.lots.map((l) => l.units), view.availableLots, view.needToday, view.needTomorrow);
        click(`[data-act="previewPack"][data-arg="${best}"]`);
        if (g.t.day % 2) { for (let k = 0; k < want.amount; k++) click('[data-act="step"][data-arg="1"]'); seen.stepper++; }
        else {
          click('[data-act="keypad"]'); click('[data-act="kpKey"][data-arg="C"]');
          for (const ch of String(want.amount)) click(`[data-act="kpKey"][data-arg="${ch}"]`);
          click('[data-act="kpDone"]'); seen.keypad++;
        }
        ok(g.bid === want.amount, `${tag}: draft bid ${g.bid} ≠ ${want.amount}`);
        click('[data-act="seal"]');
      } else {
        click('[data-act="pass"]'); click('[data-act="passDone"]');
      }
    } else if (st.screen === 'reveal') {
      if (q('[data-act="pick"]')) {
        ok(q('[data-act="pick"]').disabled, `${tag}: no default pick`);
        click(`[data-act="pickSel"][data-arg="${want.lot}"]`);
        click('[data-act="pick"]');
      } else if (q('[data-act="goMarket"]')) { click('[data-act="goMarket"]'); continue; }
      else if (q('[data-act="toNight"]')) { click('[data-act="toNight"]'); continue; }
      else { ok(false, `${tag}: stuck on reveal`); return seen; }
    } else if (st.screen === 'market') {
      if (want.type === 'buy') {
        if (q(`[data-act="mkSel"][data-arg="${want.kind}"]`)) click(`[data-act="mkSel"][data-arg="${want.kind}"]`);
        ok(q('[data-act="buy"]').dataset.arg === String(want.kind), `${tag}: market offers the missing kind`);
        click('[data-act="buy"]');
      } else click('[data-act="skipMarket"]');
    } else if (st.screen === 'night') {
      if (q('[data-act="nextDay"]')) click('[data-act="nextDay"]');
      else if (q('[data-act="toOut"]')) click('[data-act="toOut"]');
      else if (q('[data-act="toFinal"]')) click('[data-act="toFinal"]');
      else { ok(false, `${tag}: stuck at night`); return seen; }
      continue;
    } else { ok(false, `${tag}: unexpected screen`); return seen; }
    if (want) ok(g.actions.length === before + 1 && JSON.stringify(g.actions.at(-1)) === JSON.stringify(want), `${tag}: engine got ${JSON.stringify(g.actions.at(-1))}, wanted ${JSON.stringify(want)}`);
  }
  ok(false, `${label}: game did not end in ${maxSteps} steps`);
  return seen;
}

// The app's public log must equal a bare engine replay of its own actions: the UI and guide change nothing.
function sameAsEngine(w, label) {
  const g = w.SA.app.st.g;
  const s = engine.newGame({ seed: g.seed, humanSeat: g.humanSeat });
  for (const a of g.actions) s.submit(a);
  ok(JSON.stringify(s.events) === JSON.stringify(g.session.events), `${label}: event log differs from a bare engine replay`);
  const t = TB.foldAll(g.humanSeat, s.events);
  ok(JSON.stringify(t.result) === JSON.stringify(g.t.result) && t.days.length === g.t.days.length, `${label}: folded result matches`);
}

function startSeed(w, seed, label) {
  const click = clicker(w, label), q = (s) => w.document.querySelector(s);
  click('[data-act="settings"]');
  const input = q('#seedIn');
  input.value = 'abc'; input.dispatchEvent(new w.Event('input', { bubbles: true }));
  click('[data-act="seedGo"]');
  ok(q('.seed-msg') && w.SA.app.st.sheet === 'settings', `${label}: invalid seed is rejected in place`);
  const again = q('#seedIn');
  ok(again.value === 'abc', `${label}: seed draft survives a re-render`);
  again.value = seed; again.dispatchEvent(new w.Event('input', { bubbles: true }));
  click('[data-act="seedGo"]');
  ok(w.SA.app.st.g.seed === seed && w.SA.app.st.screen === 'day' && w.SA.app.st.g.t.day === 1, `${label}: seed ${seed} starts on day 1`);
  click('[data-act="menu"]'); click('.sheet [data-act="settings"]');
  ok(q('.seed-now').textContent === seed, `${label}: settings show the current seed`);
  click('.sheet [data-act="closeSheet"]');
}

const SCREENS = ['home', 'guide', 'day', 'keypad', 'reveal', 'market', 'night', 'three', 'duel', 'late', 'out', 'final', 'replay', 'weather', 'tutorial'];

for (const skin of ['tide', 'snow']) {
  const { w, errors, talkTimers } = await makeDom(`#skin=${skin}&screen=home&reduce=1`);
  const app = w.SA.app, q = (s) => w.document.querySelector(s), count = (s) => w.document.querySelectorAll(s).length;
  const click = clicker(w, skin);

  /* ---- 每个调试直达画面 ---- */
  for (const s of SCREENS) {
    app.setup(s); app.render();
    const text = w.document.getElementById('screen').textContent;
    const expected = ({ home: '开始', guide: '先看今晚还缺什么', keypad: '超过余额', out: '立即看结果', final: '获胜', replay: '回放', weather: '天气牌明细', tutorial: '起点相同' })[s];
    if (expected) ok(text.includes(expected), `${skin}/${s} 应含「${expected}」`);
    stepChecks(w, `${skin}/${s}`);
    if (TABLE.has(app.st.screen) && s !== 'keypad') budget(w, `${skin}/${s}`, true);
  }
  ok(!q('[data-act="newgame"]') && !/看一天示例/.test(w.document.body.innerHTML), `${skin}: no sample-only entry on the phone`);
  app.setup('three'); app.render();
  ok(count('.board > .npc') === 2 && count('.table-pack') === 3, `${skin}/three: two rivals and three boxes`);
  app.setup('duel'); app.render();
  ok(count('.npc.left-mid') === 1 && count('.table-pack') === 2 && app.st.g.t.lots.every((u) => TB.total(u) === 4), `${skin}/duel: one centered rival and two four-unit boxes before day 18`);
  app.setup('late'); app.render();
  ok(app.st.g.t.today.hard && TB.total(app.st.g.t.need) === 5, `${skin}/late: day ${app.st.g.t.day} needs five`);
  app.setup('final'); app.render();
  ok(q('.final-sentence').textContent.includes('同晚全倒') && q('.tb tr.decided'), `${skin}/final: all-down sentence names the deciding rule`);

  /* ---- 出价、键盘、预览、同价说明 ---- */
  app.setup('day'); app.render();
  const g6 = app.st.g, P = g6.t.players[g6.humanSeat];
  ok(q('.ftr [data-act="seal"]').disabled, `${skin}: 未填出价时提交应禁用`);
  click('[data-act="keypad"]');
  for (const ch of String(P.cash + 1)) click(`[data-act="kpKey"][data-arg="${ch}"]`);
  ok(q('[data-act="kpDone"]').disabled && q('.kp-msg').textContent.includes('超过余额'), `${skin}: bid above cash is rejected`);
  click('[data-act="kpKey"][data-arg="C"]'); click('[data-act="kpKey"][data-arg="2"]'); click('[data-act="kpDone"]');
  ok(g6.bid === 2 && count('.coin-pile img') === 2, `${skin}: keypad sets 2 and coins mirror it`);
  const view = g6.session.view, best = TB.bestLot(view.stock, view.lots.map((l) => l.units), view.availableLots, view.needToday, view.needTomorrow);
  const ev = TB.evalLot(P.stock, g6.t.lots[best], g6.t.need, g6.t.needTomorrow);
  const missNow = TB.total(TB.missing(P.stock, g6.t.need));
  click(`[data-act="previewPack"][data-arg="${best}"]`);
  ok(count('.supply .gap-slot.ghost') === missNow - ev.totalShort && count('.life-hud .ghost') === Math.min(P.life, ev.totalShort) &&
    q('.table-top .cash b').textContent === String(P.cash), `${skin}: preview fills ${missNow - ev.totalShort} gaps without charging`);
  const sent = g6.actions.length;
  click('[data-act="pass"]');
  ok(app.st.sheet === 'pass' && g6.actions.length === sent, `${skin}: no-bid confirmation does not submit`);
  click('[data-act="closeSheet"]');

  /* ---- 台词时序 ---- */
  const talk = () => Array.from(w.document.querySelectorAll('.bubble'), (n) => n.textContent).join(' ');
  const morning = talk(), oldMorning = talkTimers.at(-1);
  ok(morning && !/\d/.test(morning), `${skin}: morning line without numbers`);
  const speaker = q('.bubble').closest('.talk-slot').dataset.speaker;
  click(`[data-act="talk"][data-arg="${speaker}"]`);
  oldMorning.fn();
  ok(oldMorning.cancelled && talk() === morning, `${skin}: stale expiry must not clear newer replay`);
  const dock = q('.ftr');
  talkTimers.at(-1).fn();
  ok(!talk() && q('.ftr') === dock, `${skin}: speech expires independently of table/dock`);

  app.setup('reveal'); app.render();
  ok(q('[data-act="pick"]').disabled && app.st.g.pickSel === null && count('.pack-owner') >= 1, `${skin}: reveal has no default pick and shows owners`);
  app.setup('night'); app.render();
  click('[data-act="nightDetails"]');
  ok(q('.night-details .ntab').rows.length === 4, `${skin}: concise per-resource night details`);
  click('.night-details [data-act="closeSheet"]');
  ok(!q('.night-details'), `${skin}: close night details in place`);

  app.st.big = true;
  for (const name of SCREENS) { app.setup(name); app.render(); layout(w, `${skin}/${name}/large`, true); }
  app.st.big = false;

  for (const [id, phases] of Object.entries(w.SA.dialogue[skin])) {
    if (id === 'rules') {
      ok(Object.values(phases).every((s) => lineLength(s) <= 10), `${skin}/rules: guide lines ≤ 10: ${Object.values(phases).join('／')}`);
      continue;
    }
    for (const phase of ['morning', 'seal', 'reveal', 'market', 'night']) {
      const lines = phases[phase];
      const allowed = { morning: [], seal: [], reveal: ['mybid'], market: [], night: ['life'] };
      const rendered = lines.map((s) => w.SA.fmt(s, { life: 5, mybid: 99 }));
      ok(new Set(lines).size >= 4 && rendered.every((s) => lineLength(s) <= 10), `${skin}/${id}/${phase}: NPC alternatives must each render in at most 10 characters: ${rendered.join('／')}`);
      ok(lines.every((s) => Array.from(s.matchAll(/\{(\w+)\}/g), (m) => m[1]).every((k) => allowed[phase].includes(k))), `${skin}/${id}/${phase}: phase-valid public placeholders only`);
    }
  }
  ok(errors.length === 0, `${skin} 脚本错误：\n  ` + errors.join('\n  '));
  console.log(`✓ ${skin}: ${SCREENS.length} 个直达画面 + 出价/台词/大字号`);
  w.close();
}

/* ---------- 首局引导：跟着小手从第 1 天玩到结束 ---------- */
{
  const mem = {};
  const { w, errors } = await makeDom('#skin=tide&reduce=1', mem);
  const app = w.SA.app, q = (s) => w.document.querySelector(s), click = clicker(w, 'guide');
  ok(app.st.screen === 'home' && !q('[data-act="resume"]'), 'guide: first open has no 继续');
  click('[data-act="start"]');
  ok(app.st.g.seed === app.FIRST_SEED && app.st.g.coach.on, 'guide: first 开始 is the guided fixed seed');
  const seen = playByClicks(w, 'guide', 'newcomer', { follow: true });
  const main = ['先看今晚还缺什么', '点箱子看能补什么', '点 + 加到 3 块', '满意就提交出价', '轮到你：点个箱子', '点确认，拿走箱子'];
  ok(JSON.stringify(seen.coach.slice(0, main.length)) === JSON.stringify(main), `guide: first five steps in order: ${seen.coach.join(' → ')}`);
  const night = seen.coach.indexOf('看今晚掉了几点生命');
  ok(night > 0 && seen.coach[night + 1] === '看完了，点这里继续', `guide: night step shows result then continue: ${seen.coach.join(' → ')}`);
  ok(mem[app.COACH_KEY] === '1', 'guide: finishing the five steps marks the guide done');
  ok(seen.tips.has('tie') && seen.tips.has('duel') && seen.tips.has('late'), `guide: rule tips fired once each when first relevant: ${[...seen.tips]}`);
  ok(app.st.screen === 'final' && q('.final-sentence'), `guide: reached the final card (${app.st.screen})`);
  sameAsEngine(w, 'guide');
  ok(!mem[app.SAVE_KEY], 'guide: finished game leaves no 继续 save');
  ok(seen.rules.size >= 3, `guide: rivals mention a rule in passing: ${[...seen.rules]}`);
  // The other two one-time tips need a discard and an all-down night: guided games on those seeds.
  for (const [seed, tip] of [['20', 'discard'], ['129', 'allDown']]) {
    app.newGame(seed, true);
    const more = playByClicks(w, `guide ${seed}`, 'newcomer', { follow: true });
    ok(more.tips.has(tip), `guide ${seed}: ${tip} tip shown once it applies: ${[...more.tips]}`);
    sameAsEngine(w, `guide ${seed}`);
  }
  console.log(`  guide 提示：${seen.coach.join(' → ')}`);
  console.log(`  guide 规则提示：${[...seen.tips].join('、')}；结束于第 ${app.st.g.t.result.day} 晚，${app.st.g.t.result.winner === 0 ? '你赢' : '电脑赢'}`);
  ok(errors.length === 0, 'guide 脚本错误：\n  ' + errors.join('\n  '));
  w.close();
}

/* ---------- 跳过引导 / 继续 / 设置种子 / 三局整局 ---------- */
{
  const mem = {};
  const { w, errors } = await makeDom('#skin=snow&reduce=1', mem);
  const app = w.SA.app, q = (s) => w.document.querySelector(s), click = clicker(w, 'skip');
  click('[data-act="start"]');
  ok(q('.coach-hand') && q('[data-act="coachSkip"]'), 'skip: guide is on in the first game');
  click('[data-act="menu"]');
  ok(q('.sheet [data-act="coachSkip"]'), 'skip: the menu can also turn the guide off at any time');
  click('.sheet [data-act="closeSheet"]');
  click('[data-act="coachSkip"]');
  ok(!q('.coach-hand') && !q('.coach-text') && mem[app.COACH_KEY] === '1', 'skip: 跳过引导 removes hand and line and remembers it');
  budget(w, 'skip/after');
  // Play two days without the guide, then leave and come back.
  for (let i = 0; i < 2; i++) {
    const s = playUntilNextDay(w);
    ok(s, 'skip: day advanced');
  }
  const g = app.st.g, snap = JSON.stringify({ day: g.t.day, me: g.t.players[g.humanSeat], n: g.actions.length, coach: g.coach.on });
  click('[data-act="menu"]'); click('.sheet [data-act="home"]');
  ok(app.st.screen === 'home' && q('[data-act="resume"]'), 'continue: home offers 继续 for an unfinished game');
  w.close();
  const second = await makeDom('#skin=snow&reduce=1', mem);
  const w2 = second.w, app2 = w2.SA.app, click2 = clicker(w2, 'continue');
  click2('[data-act="resume"]');
  const g2 = app2.st.g;
  ok(JSON.stringify({ day: g2.t.day, me: g2.t.players[g2.humanSeat], n: g2.actions.length, coach: g2.coach.on }) === snap && app2.st.screen === 'day',
    `continue: replayed save restores day, cash, life, stock: ${snap}`);
  stepChecks(w2, 'continue');
  click2('[data-act="menu"]'); click2('.sheet [data-act="home"]');
  click2('[data-act="start"]');
  ok(!app2.st.g.coach.on && app2.st.g.seed !== app2.FIRST_SEED, 'skip: next 开始 is a random unguided game');
  // A save that no longer replays hides 继续.
  const bad = JSON.parse(mem[app2.SAVE_KEY]);
  bad.actions.unshift({ type: 'pick', lot: 9 });
  mem[app2.SAVE_KEY] = JSON.stringify(bad);
  w2.close();
  const third = await makeDom('#skin=snow&reduce=1', mem);
  ok(!third.w.document.querySelector('[data-act="resume"]') && !mem[third.w.SA.app.SAVE_KEY], 'continue: unreadable save hides 继续');

  // Three full games from day 1, chosen by seed in the settings sheet.
  const w3 = third.w, app3 = w3.SA.app, q3 = (s) => w3.document.querySelector(s), click3 = clicker(w3, 'games');
  const runs = [
    ['4', 'pass', 'out'], ['129', 'newcomer', 'final'], ['20', 'newcomer', 'final'],
  ];
  for (const [seed, style, end] of runs) {
    const label = `game ${seed}/${style}`;
    if (app3.st.screen !== 'home') { click3('[data-act="home"]'); }
    startSeed(w3, seed, label);
    const seen = playByClicks(w3, label, style);
    ok(app3.st.screen === end, `${label}: ends on ${end}, got ${app3.st.screen}`);
    const g3 = app3.st.g, r = g3.session.result;
    ok(r && seen.screens.has('day') && seen.screens.has('reveal') && seen.screens.has('night'), `${label}: played real days`);
    if (end === 'out') {
      const outDay = g3.t.players[g3.humanSeat].outDay;
      ok(q3('.title').textContent.includes(`第 ${outDay} 晚`), `${label}: out screen names night ${outDay}`);
      click3('[data-act="replay"]');
      ok(app3.st.screen === 'replay' && app3.st.rday === outDay, `${label}: replay opens on the night you left`);
      while (app3.st.rday > 1) click3('[data-act="rday"][data-arg="-1"]');
      for (let d = 1; d <= g3.t.days.length; d++) {
        stepChecks(w3, `${label}/replay ${d}`);
        ok(q3('.title').textContent.includes(`第 ${d} 天`) && w3.document.querySelectorAll('.rp-lot').length === g3.t.days[d - 1].lots.length, `${label}: replay day ${d}`);
        if (d < g3.t.days.length) click3('[data-act="rday"][data-arg="1"]');
      }
      ok(q3('[data-act="rday"][data-arg="1"]').disabled, `${label}: replay stops at the last public day`);
      click3('[data-act="back"]');
      ok(app3.st.screen === 'out', `${label}: back to the three choices`);
      click3('[data-act="resultNow"]');
    }
    ok(app3.st.screen === 'final' && g3.t.result, `${label}: final card`);
    stepChecks(w3, `${label}/final`);
    const sentence = q3('.final-sentence').textContent;
    const who = w3.SA.text.snow.people[app3.idOf(r.winner)].name;
    ok(sentence.includes(who) && sentence.includes('获胜') && (!r.allDown || sentence.includes('同晚全倒')), `${label}: one-line verdict 「${sentence}」`);
    sameAsEngine(w3, label);
    console.log(`  ${label}: ${g3.t.days.length} 天，桌上人数 ${[...seen.alive].sort().join('/')}，键盘出价 ${seen.keypad} 次；${sentence}`);
    if (seed === '20') ok(seen.alive.has(3) && seen.alive.has(2) && seen.late, `${label}: three-seat table, duel and day 18 all appeared while you played`);
    if (seed === '129') ok(r.allDown && r.winner === g3.humanSeat, `${label}: you win an all-down night`);
  }
  click3('[data-act="again"]');
  ok(app3.st.screen === 'day' && app3.st.g.t.day === 1 && !app3.st.g.coach.on, 'again: 再来一局 starts a fresh random game');
  ok(errors.length + second.errors.length + third.errors.length === 0, 'flows 脚本错误：\n  ' + errors.concat(second.errors, third.errors).join('\n  '));
  w3.close();

  function playUntilNextDay(win) {
    const a = win.SA.app, start = a.st.g.t.day, qq = (s) => win.document.querySelector(s), c = clicker(win, 'skip-days');
    for (let i = 0; i < 40 && a.st.g.t.day === start; i++) {
      const v = a.st.g.session.view, want = TB.autopilot(v, 'newcomer');
      if (qq('[data-act="skip"]')) c('[data-act="skip"]');
      else if (a.st.screen === 'day') { if (want.type === 'bid') { for (let k = 0; k < want.amount; k++) c('[data-act="step"][data-arg="1"]'); c('[data-act="seal"]'); } else { c('[data-act="pass"]'); c('[data-act="passDone"]'); } }
      else if (qq('[data-act="pickSel"]') && qq('[data-act="pick"]')) { c(`[data-act="pickSel"][data-arg="${want.lot}"]`); c('[data-act="pick"]'); }
      else if (qq('[data-act="goMarket"]')) c('[data-act="goMarket"]');
      else if (qq('[data-act="toNight"]')) c('[data-act="toNight"]');
      else if (a.st.screen === 'market') c(want.type === 'buy' ? '[data-act="buy"]' : '[data-act="skipMarket"]');
      else if (qq('[data-act="nextDay"]')) c('[data-act="nextDay"]');
      else return false;
      stepChecks(win, `skip-days/${a.st.screen}`);
    }
    return a.st.g.t.day === start + 1;
  }
}

console.log(fails ? `\n${fails} 项未通过` : '\n全部通过');
process.exit(fails ? 1 : 0);
