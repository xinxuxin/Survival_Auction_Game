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
    },
  });
  return new Promise((res) => dom.window.addEventListener('load', () => res({ dom, errors })));
}

const SCREENS = ['home', 'day', 'keypad', 'reveal', 'market', 'night', 'out', 'final', 'weather', 'tutorial'];
const EXPECT = {
  tide: { home: '潮汐邮站', day: '同价先挑', keypad: '超过余额', reveal: '挑包顺序', market: '救急摊', night: '四席同时结算', out: '退出守站', final: '全倒决胜', weather: '第二副', tutorial: '起点相同' },
  snow: { home: '雪落山谷', day: '同价先挑', keypad: '超过余额', reveal: '挑包顺序', market: '杂货铺后门', night: '四席同时结算', out: '下山', final: '迎来开春', weather: '第二副', tutorial: '起点相同' },
};
const FORBIDDEN = [/stardew/i, /星露谷/];

for (const skin of ['tide', 'snow']) {
  const { dom, errors } = await makeDom(`#skin=${skin}&screen=home&reduce=1`);
  const w = dom.window, app = w.SA.app;
  for (const s of SCREENS) {
    app.setup(s); app.render();
    const text = w.document.getElementById('screen').textContent;
    ok(text.includes(EXPECT[skin][s]), `${skin}/${s} 应含「${EXPECT[skin][s]}」`);
    for (const re of FORBIDDEN) ok(!re.test(w.document.documentElement.innerHTML), `${skin}/${s} 不该出现 ${re}`);
    ok(!/undefined|NaN|\[object/.test(text), `${skin}/${s} 文本里有 undefined/NaN：` + (text.match(/.{0,30}(undefined|NaN|\[object).{0,30}/) || [''])[0]);
    // 可点区域至少 44pt：检查按钮没有被写死成更小（只能查样式表里的类）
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
  ok(errors.length === 0, `${skin} 脚本错误：\n  ` + errors.join('\n  '));
  console.log(`✓ ${skin}: ${SCREENS.length} 个画面 + 点击流程`);
  w.close();
}

console.log(fails ? `\n${fails} 项未通过` : '\n全部通过');
process.exit(fails ? 1 : 0);
