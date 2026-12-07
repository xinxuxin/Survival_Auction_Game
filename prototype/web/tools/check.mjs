// 无浏览器的自检：node tools/check.mjs
// 1) 美术：每套皮肤 28 色、所有资源尺寸正确、只用本皮肤色位；三类物资剪影互不相同；B 皮肤红色只出现在"缺"上。
// 2) 页面：用 jsdom 加载 index.html，两套皮肤 × 每个画面都能渲染且没有脚本错误；再按按钮从首页一路点到终局。
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { loadSA, WEB } from './lib.mjs';

let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('✗ ' + msg); } };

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
  // 三类物资剪影：两两不透明区域的差异要足够大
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

/* ---------- 页面 ---------- */
function makeDom(hash) {
  const errors = [];
  const talkTimers = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(e.message || String(e)));
  vc.on('error', (e) => errors.push(String(e)));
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
      win.Math.random = () => 0; // first line; bold mentions the amount after reveal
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
  return new Promise((res) => dom.window.addEventListener('load', () => res({ dom, errors, talkTimers })));
}

const SCREENS = ['home', 'day', 'keypad', 'reveal', 'market', 'night', 'out', 'final', 'weather', 'tutorial'];
const EXPECT = {
  tide: { home: '潮汐邮站', day: '同价先挑', keypad: '超过余额', reveal: '挑包顺序', market: '救急摊', night: '四席同时结算', out: '退出守站', final: '全倒决胜', weather: '第二副', tutorial: '起点相同' },
  snow: { home: '雪落山谷', day: '同价先挑', keypad: '超过余额', reveal: '挑包顺序', market: '杂货铺后门', night: '四席同时结算', out: '下山', final: '迎来开春', weather: '第二副', tutorial: '起点相同' },
};
const FORBIDDEN = [/stardew/i, /星露谷/];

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
  for (const row of d.querySelectorAll('.pack-row')) {
    const laneW = (widths[1] - px(css(row).gap)) / 2;
    ok(laneW >= 80 && row.children.length <= 2, `${label}: supply cards fit a two-track row`);
    for (const card of row.children) {
      ok(card.querySelector('.pack-items').nextElementSibling.matches('.pack-note'), `${label}: winner label must follow (not cover) supplies`);
      ok(css(card.querySelector('.pack-note')).position !== 'absolute', `${label}: winner label remains in the flow`);
    }
  }
  if (d.querySelector('.bid-panel')) {
    const budget = px(css('.stepper').height) + px(css('.dock-hint').minHeight) + px(css('.bid-panel .btn:last-child').minHeight) +
      2 * px(css('.bid-panel').gap) + 2 * px(css('.bid-panel').paddingTop) + 2 * px(css('.bid-panel').marginTop);
    ok(budget <= f[3] - f[1], `${label}: stepper, hint and seal fit the fixed dock`);
  }
}

for (const skin of ['tide', 'snow']) {
  const { dom, errors, talkTimers } = await makeDom(`#skin=${skin}&screen=home&reduce=1`);
  const w = dom.window, app = w.SA.app;
  for (const s of SCREENS) {
    app.setup(s); app.render();
    const text = w.document.getElementById('screen').textContent;
    ok(text.includes(EXPECT[skin][s]), `${skin}/${s} 应含「${EXPECT[skin][s]}」`);
    for (const re of FORBIDDEN) ok(!re.test(w.document.documentElement.innerHTML), `${skin}/${s} 不该出现 ${re}`);
    ok(!/undefined|NaN|\[object/.test(text), `${skin}/${s} 文本里有 undefined/NaN：` + (text.match(/.{0,30}(undefined|NaN|\[object).{0,30}/) || [''])[0]);
    layout(w, `${skin}/${s}`);
  }
  // 按钮一路点下去
  const click = (sel) => {
    const el = w.document.querySelector(sel);
    ok(el && !el.disabled, `${skin} 找不到可点的 ${sel}`);
    if (el) el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  };
  app.setup('home'); app.render();
  click('[data-act="go"][data-arg="day"]');
  ok(w.document.querySelector('.ftr .btn[disabled]'), `${skin} 未填出价时提交应禁用`);
  click('[data-act="step"][data-arg="1"]');
  for (let i = 0; i < 5; i++) click('[data-act="step"][data-arg="1"]');
  ok(app.st.r.bid === 6, `${skin} 步进到 6，实为 ${app.st.r.bid}`);
  click('[data-act="keypad"]');
  click('[data-act="kpKey"][data-arg="C"]');
  click('[data-act="kpKey"][data-arg="9"]'); click('[data-act="kpKey"][data-arg="9"]');
  ok(w.document.querySelector('[data-act="kpDone"]').disabled, `${skin} 99 超过余额，填入应禁用`);
  click('[data-act="kpKey"][data-arg="⌫"]');
  click('[data-act="kpDone"]');
  ok(app.st.r.bid === 9, `${skin} 键盘填入 9，实为 ${app.st.r.bid}`);
  click('[data-act="step"][data-arg="-1"]'); click('[data-act="step"][data-arg="-1"]'); click('[data-act="step"][data-arg="-1"]');
  click('[data-act="compare"][data-arg="D"]');
  click('[data-act="seal"]');
  ok(app.st.screen === 'reveal', `${skin} 封存后应进入揭晓`);
  click('[data-act="skip"]');
  ok(app.st.r.queue.join(',') === 'bold,you,future,careful', `${skin} 挑包顺序应为 石响/你/岚尺/芮芽，实为 ${app.st.r.queue}`);
  ok(app.st.r.taken.C && app.st.r.taken.C.by === 'bold', `${skin} 争先型应先拿走 C`);
  click('[data-act="pickSel"][data-arg="B"]');
  click('[data-act="pick"]');
  click('[data-act="skip"]');
  ok(app.st.r.stage.done, `${skin} 挑包应结束`);
  click('[data-act="go"][data-arg="market"]');
  ok(app.st.screen === 'market', `${skin} 应进入集市`);
  click('[data-act="buy"]');
  click('[data-act="skip"]');
  const nr = app.st.nightRes;
  ok(nr.you.short === 0 && nr.you.lifeAfter === 4, `${skin} 你买水后应全部满足`);
  ok(nr.careful.short === 1 && nr.careful.market.reason === '余额不足', `${skin} 谨慎型应缺 1 且因余额不足自动跳过集市`);
  ok(nr.future.short === 0 && nr.bold.short === 0, `${skin} 远见、争先应满足`);
  click('[data-act="toOut"]');
  click('[data-act="go"][data-arg="final"]');
  ok(app.st.screen === 'final', `${skin} 应到终局`);
  // 出价 0：不进队，最后有一只包被收回
  app.setup('home'); app.render();
  click('[data-act="go"][data-arg="day"]');
  click('[data-act="pass"]');
  click('[data-act="seal"]');
  click('[data-act="skip"]');
  ok(app.st.r.recalled.length === 1, `${skin} 你出 0 时应收回 1 只包`);
  ok(w.document.querySelector('[data-act="go"][data-arg="market"]'), `${skin} 没拿包、余额 22：应能去集市`);
  // Speech lifecycle, public-state gates, and no stale expiry after replays.
  app.setup('day'); app.render();
  const q = (sel) => w.document.querySelector(sel);
  const count = (sel) => w.document.querySelectorAll(sel).length;
  const talk = () => Array.from(w.document.querySelectorAll('.bubble'), (node) => node.textContent).join(' ');
  const morning = talk();
  const oldMorning = talkTimers.at(-1);
  ok(morning && count('.npc-bid') === 3 && !q('.npc-bid').textContent.includes('出 '), `${skin}: morning line and no visible bid`);
  click('[data-act="talk"][data-arg="careful"]');
  oldMorning.fn(); // model a timeout callback arriving after replay
  ok(oldMorning.cancelled && talk() === morning, `${skin}: stale expiry must not clear newer replay`);
  const dock = q('.ftr');
  talkTimers.at(-1).fn();
  ok(!talk() && q('.ftr') === dock, `${skin}: speech expires independently of table/dock`);
  click('[data-act="seal"]');
  ok(count('.bubble') === 1 && !talk().includes('7') && Array.from(w.document.querySelectorAll('.npc-bid')).every((n) => n.textContent === '已封价'), `${skin}: sealed phase never publishes amounts`);
  click('[data-act="skip"]');
  ok(count('.bubble') === 2 && talk().includes('7') && q('[data-npc="bold"] .npc-bid').textContent === '出 7', `${skin}: reveal speech uses newly public bid`);
  click('[data-act="talk"][data-arg="careful"]');
  ok(count('.bubble') === 2 && talk().includes(morning), `${skin}: replay preserves latest line and two-bubble cap`);
  layout(w, `${skin}/reveal with two bubbles`);
  const fromOldRound = talkTimers.at(-1);
  app.setup('night'); app.render();
  fromOldRound.fn();
  ok(count('.bubble') === 1 && q('[data-npc="careful"] .npc-loss').textContent === '体力 −1', `${skin}: night speech survives callback from earlier round`);
  click('[data-act="nightDetails"]');
  click('[data-act="nightOpen"][data-arg="careful"]');
  ok(q('.night-details .ntab').rows.length === 4 && q('.night-details td.short').textContent === '1', `${skin}: concise per-resource night details`);
  click('.night-details [data-act="closeSheet"]');
  ok(!q('.night-details'), `${skin}: close night details in place`);

  app.st.big = true;
  for (const name of SCREENS) {
    app.setup(name); app.render();
    layout(w, `${skin}/${name}/large`, true);
  }
  app.st.big = false;
  for (const name of ['day', 'reveal', 'market', 'night']) {
    app.setup(name, true); app.render();
    ok(count('.npc.left-mid') === 1 && count('.table-pack') === 2, `${skin}/${name}: duel has exactly two packs and a centered opponent`);
    layout(w, `${skin}/${name}/duel`);
  }
  app.setup('duel'); app.render();
  click('[data-act="seal"]'); click('[data-act="skip"]');
  ok(app.st.r.queue.join(',') === 'bold,you', `${skin}: duel queue excludes absent seats`);
  click('[data-act="pickSel"][data-arg="A"]'); click('[data-act="pick"]'); click('[data-act="skip"]');
  click('[data-act="go"][data-arg="market"]'); click('[data-act="buy"]'); click('[data-act="skip"]');
  ok(Object.keys(app.st.nightRes).join(',') === 'you,bold' && app.st.nightRes.you.short === 0, `${skin}: duel market and settlement use only active seats`);

  for (const [id, phases] of Object.entries(w.SA.dialogue[skin])) {
    for (const phase of ['morning', 'seal', 'reveal', 'night']) {
      const lines = phases[phase];
      ok(new Set(lines).size >= 4 && lines.every((s) => Array.from(s.replace(/\{\w+\}/g, '甲乙丙')).length <= 24), `${skin}/${id}/${phase}: at least four short lines`);
      const allowed = { morning: ['life', 'weather'], seal: [], reveal: ['mybid'], night: ['life'] };
      ok(lines.every((s) => Array.from(s.matchAll(/\{(\w+)\}/g), (m) => m[1]).every((k) => allowed[phase].includes(k))), `${skin}/${id}/${phase}: phase-valid public placeholders only`);
    }
  }
  ok(errors.length === 0, `${skin} 脚本错误：\n  ` + errors.join('\n  '));
  console.log(`✓ ${skin}: ${SCREENS.length} 个画面 + 点击流程`);
  w.close();
}

console.log(fails ? `\n${fails} 项未通过` : '\n全部通过');
process.exit(fails ? 1 : 0);
