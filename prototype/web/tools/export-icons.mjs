// 导出给 iOS：node tools/export-icons.mjs
// 每张图出 1x/2x/3x（name.png、name@2x.png、name@3x.png），最近邻整数放大、透明底、sRGB。
// 倍率按"点"算：24×24 图标 = 24pt；48×48 人物 = 48pt；144×72 横幅显示为 288×144pt（原生像素 2 倍）。
// 另写 manifest.json，以及彩色/灰阶总表 _sheet.png、_sheet-gray.png 方便检查。
import fs from 'node:fs';
import path from 'node:path';
import { loadSA, encodePNG, Sheet, WEB } from './lib.mjs';

const SA = loadSA();
const root = path.join(WEB, 'export');
for (const skinId of Object.keys(SA.skins)) {
  const skin = SA.skins[skinId];
  const dir = path.join(root, skinId);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const manifest = { skin: skinId, palette: skin.palette, note: '最近邻整数放大；name.png=1x，@2x/@3x 为 Retina。pt 为在 iOS 上的显示尺寸。', assets: [] };
  for (const id of SA.art.list(skinId)) {
    const g = SA.art.get(skinId, id);
    const m = SA.art.meta(skinId, id);
    for (const s of [1, 2, 3]) {
      const scale = m.pt * s;
      const name = s === 1 ? `${id}.png` : `${id}@${s}x.png`;
      fs.writeFileSync(path.join(dir, name), encodePNG(SA.pixel.toRGBA(g, skin.palette, scale)));
    }
    manifest.assets.push({ id, label: m.label, kind: m.kind, native: [g.w, g.h], pt: [g.w * m.pt, g.h * m.pt], px1x: [g.w * m.pt, g.h * m.pt], px2x: [g.w * m.pt * 2, g.h * m.pt * 2], px3x: [g.w * m.pt * 3, g.h * m.pt * 3] });
  }
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  for (const gray of [false, true]) {
    const scale = 3, pad = 6, W = 1100;
    let x = pad, y = pad, rowH = 0;
    const placed = [];
    for (const id of SA.art.list(skinId)) {
      const img = SA.pixel.toRGBA(SA.art.get(skinId, id), skin.palette, scale, gray);
      if (x + img.w + pad > W) { x = pad; y += rowH + pad; rowH = 0; }
      placed.push([img, x, y]); x += img.w + pad; rowH = Math.max(rowH, img.h);
    }
    const sheet = new Sheet(W, y + rowH + pad, gray ? [128, 128, 128, 255] : [222, 214, 196, 255]);
    for (const [img, px, py] of placed) { sheet.fill(px - 1, py - 1, img.w + 2, img.h + 2, gray ? [150, 150, 150, 255] : [240, 234, 220, 255]); sheet.blit(img, px, py); }
    fs.writeFileSync(path.join(dir, gray ? '_sheet-gray.png' : '_sheet.png'), encodePNG(sheet));
  }
  console.log(`${skinId}: ${manifest.assets.length} 张 × 3 倍率 → ${path.relative(WEB, dir)}/`);
}
