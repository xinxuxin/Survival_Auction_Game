// 截图：node tools/screenshots.mjs  → screenshots/<皮肤>-<序号>-<画面>.png，每张 393×852
// 需要能启动的浏览器：先试 Playwright 自带 Chromium，再试本机 Chrome，最后试 WebKit。
// （在 cpool 沙箱里三者都起不来，见 README。）
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, webkit } from 'playwright';
import { WEB } from './lib.mjs';

const SCREENS = ['home', 'day', 'keypad', 'reveal', 'market', 'night', 'out', 'final', 'weather', 'tutorial'];
const out = path.join(WEB, 'screenshots');
fs.mkdirSync(out, { recursive: true });

async function launch() {
  const tries = [
    () => chromium.launch(),
    () => chromium.launch({ channel: 'chrome' }),
    () => webkit.launch(),
  ];
  for (const t of tries) { try { return await t(); } catch (e) { console.log('启动失败：' + e.message.split('\n')[0]); } }
  throw new Error('没有可用的无头浏览器');
}

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 900, height: 960 }, deviceScaleFactor: 1 });
const url = pathToFileURL(path.join(WEB, 'index.html')).href;
for (const skin of ['tide', 'snow']) {
  for (const [i, s] of SCREENS.entries()) {
    await page.goto(`${url}#skin=${skin}&screen=${s}&reduce=1&guides=0`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
    const file = path.join(out, `${skin}-${String(i + 1).padStart(2, '0')}-${s}.png`);
    await page.locator('#phone').screenshot({ path: file });
    console.log(path.relative(WEB, file));
  }
}
await browser.close();
