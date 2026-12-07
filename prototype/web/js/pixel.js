/* 像素画核心：所有美术都在代码里画成像素矩阵（调色板键 → 颜色），
 * 浏览器里画成 canvas 再最近邻放大，导出脚本在 Node 里用同一份矩阵写 PNG。
 * 经典脚本（不是 ES module），这样直接双击 index.html 也能打开。 */
(function (root) {
  'use strict';
  var SA = (root.SA = root.SA || {});
  SA.skins = SA.skins || {};

  /* 28 个语义色位。两套皮肤共用色位名，各自填颜色。
   * K D S I 墨线/深色 · W P T B 纸木 · n b c i 蓝 · o g y l 金黄 ·
   * a m f e 炉灰与火 · G v s h 绿 · R r 缺口红 · F 雾灰 · H 高光 */
  var KEYS = 'KDSIWPTBnbcioglyamfeGvshRrFH'.split('');

  function Painter(w, h) {
    this.w = w; this.h = h;
    this.d = new Array(w * h).fill(null);
  }
  var P = Painter.prototype;
  P.get = function (x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return null;
    return this.d[y * this.w + x];
  };
  P.px = function (x, y, k) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return this;
    this.d[y * this.w + x] = k;
    return this;
  };
  P.pts = function (list, k) {
    for (var i = 0; i < list.length; i++) this.px(list[i][0], list[i][1], k);
    return this;
  };
  P.rect = function (x, y, w, h, k) {
    for (var j = y; j < y + h; j++) for (var i = x; i < x + w; i++) this.px(i, j, k);
    return this;
  };
  P.hline = function (x0, x1, y, k) { return this.rect(Math.min(x0, x1), y, Math.abs(x1 - x0) + 1, 1, k); };
  P.vline = function (x, y0, y1, k) { return this.rect(x, Math.min(y0, y1), 1, Math.abs(y1 - y0) + 1, k); };
  /* 填充椭圆，按像素中心判断，cx/cy 可以是 .5 */
  P.ell = function (cx, cy, rx, ry, k) {
    for (var y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++)
      for (var x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
        var dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1.0) this.px(x, y, k);
      }
    return this;
  };
  P.ring = function (cx, cy, rx, ry, t, k) {
    for (var y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++)
      for (var x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
        var dx = (x + 0.5 - cx) / rx, dy = (y + 0.5 - cy) / ry;
        var ix = (x + 0.5 - cx) / (rx - t), iy = (y + 0.5 - cy) / (ry - t);
        if (dx * dx + dy * dy <= 1.0 && ix * ix + iy * iy > 1.0) this.px(x, y, k);
      }
    return this;
  };
  /* 多边形扫描线填充（像素中心） */
  P.poly = function (pts, k) {
    var minY = Infinity, maxY = -Infinity;
    pts.forEach(function (p) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); });
    for (var y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
      var yc = y + 0.5, xs = [];
      for (var i = 0; i < pts.length; i++) {
        var a = pts[i], b = pts[(i + 1) % pts.length];
        if ((a[1] <= yc && b[1] > yc) || (b[1] <= yc && a[1] > yc)) {
          xs.push(a[0] + (yc - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
        }
      }
      xs.sort(function (p, q) { return p - q; });
      for (var j = 0; j + 1 < xs.length; j += 2)
        for (var x = Math.ceil(xs[j] - 0.5); x + 0.5 <= xs[j + 1]; x++) this.px(x, y, k);
    }
    return this;
  };
  P.line = function (x0, y0, x1, y1, k) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    var dx = Math.abs(x1 - x0), sx = x0 < x1 ? 1 : -1, dy = -Math.abs(y1 - y0), sy = y0 < y1 ? 1 : -1, err = dx + dy;
    for (;;) {
      this.px(x0, y0, k);
      if (x0 === x1 && y0 === y1) break;
      var e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
    return this;
  };
  /* 只在已有像素上作画：fn(x,y,k) 返回新键或 undefined */
  P.map = function (fn) {
    for (var y = 0; y < this.h; y++) for (var x = 0; x < this.w; x++) {
      var k = this.d[y * this.w + x];
      var r = fn(x, y, k);
      if (r !== undefined) this.d[y * this.w + x] = r;
    }
    return this;
  };
  P.recolor = function (from, to) {
    return this.map(function (x, y, k) { return k === from ? to : undefined; });
  };
  /* 外描边：透明且四邻有像素的位置填 k */
  P.outline = function (k, diag) {
    var self = this, add = [];
    for (var y = 0; y < this.h; y++) for (var x = 0; x < this.w; x++) {
      if (this.get(x, y) !== null) continue;
      var n = this.get(x - 1, y) !== null || this.get(x + 1, y) !== null || this.get(x, y - 1) !== null || this.get(x, y + 1) !== null;
      if (!n && diag) n = this.get(x - 1, y - 1) !== null || this.get(x + 1, y - 1) !== null || this.get(x - 1, y + 1) !== null || this.get(x + 1, y + 1) !== null;
      if (n) add.push([x, y]);
    }
    add.forEach(function (p) { self.px(p[0], p[1], k); });
    return this;
  };
  /* 边缘着色：颜色在 sel 里、且 (dx,dy) 方向的邻居不在 sel 里 → 改成 k（做光边或背光） */
  P.edge = function (sel, k, dx, dy) {
    var self = this, hits = [];
    for (var y = 0; y < this.h; y++) for (var x = 0; x < this.w; x++) {
      var c = this.get(x, y);
      if (c === null || sel.indexOf(c) < 0) continue;
      var n = this.get(x + dx, y + dy);
      if (n === null || sel.indexOf(n) < 0) hits.push([x, y]);
    }
    hits.forEach(function (p) { self.px(p[0], p[1], k); });
    return this;
  };
  /* 斜光：同时算好上左亮边与下右暗边再一起改，避免互相影响 */
  P.bevel = function (sel, hi, lo) {
    var self = this, H = [], L = [];
    for (var y = 0; y < this.h; y++) for (var x = 0; x < this.w; x++) {
      var c = this.get(x, y);
      if (c === null || sel.indexOf(c) < 0) continue;
      var out = function (dx, dy) { var n = self.get(x + dx, y + dy); return n === null || sel.indexOf(n) < 0; };
      if (lo && (out(1, 0) || out(0, 1))) L.push([x, y]);
      else if (hi && (out(-1, 0) || out(0, -1))) H.push([x, y]);
    }
    H.forEach(function (p) { self.px(p[0], p[1], hi); });
    L.forEach(function (p) { self.px(p[0], p[1], lo); });
    return this;
  };
  /* 把另一张图盖上来（透明不覆盖） */
  P.stamp = function (g, ox, oy, flipX) {
    for (var y = 0; y < g.h; y++) for (var x = 0; x < g.w; x++) {
      var k = g.d[y * g.w + (flipX ? g.w - 1 - x : x)];
      if (k !== null && k !== undefined) this.px(ox + x, oy + y, k);
    }
    return this;
  };
  /* 字符画：'.' 或空格为透明，其余字符就是色位键 */
  P.art = function (str, ox, oy) {
    var rows = parseArt(str);
    for (var y = 0; y < rows.length; y++) for (var x = 0; x < rows[y].length; x++) {
      var ch = rows[y][x];
      if (ch !== '.' && ch !== ' ') this.px(ox + x, oy + y, ch);
    }
    return this;
  };
  /* 新开一层画完再描边贴回来：layer(function(L){...}, 'K') */
  P.layer = function (fn, outlineKey, diag) {
    var L = new Painter(this.w, this.h);
    fn(L);
    if (outlineKey) L.outline(outlineKey, diag);
    return this.stamp(L, 0, 0);
  };
  P.clear = function (x, y, w, h) { return this.rect(x, y, w, h, null); };
  P.clone = function () { var c = new Painter(this.w, this.h); c.d = this.d.slice(); return c; };
  P.dither = function (x, y, w, h, k, phase) {
    for (var j = y; j < y + h; j++) for (var i = x; i < x + w; i++)
      if (((i + j + (phase || 0)) & 1) === 0) this.px(i, j, k);
    return this;
  };

  function parseArt(str) {
    var rows = str.split('\n').map(function (r) { return r.replace(/\s+$/, ''); });
    while (rows.length && rows[0].trim() === '') rows.shift();
    while (rows.length && rows[rows.length - 1].trim() === '') rows.pop();
    var indent = Math.min.apply(null, rows.filter(function (r) { return r.trim(); }).map(function (r) { return r.match(/^ */)[0].length; }));
    return rows.map(function (r) { return r.slice(indent); });
  }

  function hexToRgb(hex) {
    var n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  /* 矩阵 → RGBA 字节，整数倍最近邻放大 */
  function toRGBA(g, palette, scale, gray) {
    scale = scale || 1;
    var W = g.w * scale, H = g.h * scale, out = new Uint8Array(W * H * 4);
    var cache = {};
    for (var y = 0; y < g.h; y++) for (var x = 0; x < g.w; x++) {
      var k = g.d[y * g.w + x];
      if (k === null || k === undefined) continue;
      var rgb = cache[k];
      if (!rgb) {
        if (!palette[k]) throw new Error('调色板缺色位 ' + k);
        rgb = cache[k] = hexToRgb(palette[k]);
      }
      var r = rgb[0], gg = rgb[1], b = rgb[2];
      if (gray) { var l = Math.round(0.2126 * r + 0.7152 * gg + 0.0722 * b); r = gg = b = l; }
      for (var j = 0; j < scale; j++) for (var i = 0; i < scale; i++) {
        var o = ((y * scale + j) * W + (x * scale + i)) * 4;
        out[o] = r; out[o + 1] = gg; out[o + 2] = b; out[o + 3] = 255;
      }
    }
    return { w: W, h: H, data: out };
  }

  /* 浏览器：矩阵 → dataURL（1:1 原生像素，交给 CSS image-rendering: pixelated 放大） */
  var urlCache = {};
  function toDataURL(skinId, id, g, palette) {
    var key = skinId + ':' + id;
    if (urlCache[key]) return urlCache[key];
    var c = document.createElement('canvas');
    c.width = g.w; c.height = g.h;
    var ctx = c.getContext('2d');
    var img = ctx.createImageData(g.w, g.h);
    img.data.set(toRGBA(g, palette, 1).data);
    ctx.putImageData(img, 0, 0);
    return (urlCache[key] = c.toDataURL('image/png'));
  }

  /* 退场剪影：保留轮廓，按亮度压到冷灰 */
  function silhouette(g, palette) {
    var out = new Painter(g.w, g.h);
    for (var i = 0; i < g.d.length; i++) {
      var k = g.d[i];
      if (k === null) continue;
      var rgb = hexToRgb(palette[k]);
      var l = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
      out.d[i] = l < 60 ? 'K' : l < 110 ? 'S' : l < 170 ? 'I' : 'F';
    }
    return out;
  }

  SA.pixel = {
    KEYS: KEYS,
    Painter: Painter,
    canvas: function (w, h) { return new Painter(w, h); },
    parseArt: parseArt,
    toRGBA: toRGBA,
    toDataURL: toDataURL,
    silhouette: silhouette,
    hexToRgb: hexToRgb
  };
})(typeof window !== 'undefined' ? window : globalThis);
