/* 美术登记处：按皮肤取像素矩阵、缓存、给浏览器出 <img>。
 * 皮肤文件里每个资源是 {kind, label, draw}；kind 决定原生尺寸与导出倍率。 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var C = SA.pixel.canvas;

  /* 两套皮肤共用造型的界面图标（颜色走各自色表） */
  SA.shared = {
    /* 缺口空框：虚线空格，数字由界面另写 */
    gap: function () {
      var p = C(24, 24);
      for (var i = 3; i <= 20; i++) {
        if ((i - 3) % 4 < 2) {
          p.rect(i, 3, 1, 2, 'R'); p.rect(i, 19, 1, 2, 'R');
          p.rect(3, i, 2, 1, 'R'); p.rect(19, i, 2, 1, 'R');
        }
      }
      p.rect(3, 3, 2, 2, 'R'); p.rect(19, 3, 2, 2, 'R'); p.rect(3, 19, 2, 2, 'R'); p.rect(19, 19, 2, 2, 'R');
      p.rect(11, 8, 2, 6, 'R'); p.rect(11, 15, 2, 2, 'R');
      return p;
    },
    /* 补齐：圆形对号贴纸 */
    check: function () {
      var p = C(24, 24);
      p.layer(function (L) {
        L.ell(12, 12, 9.5, 9.5, 'v');
        L.bevel(['v'], 's', 'G');
        var m = [[6, 12], [7, 13], [8, 14], [9, 15], [10, 16], [11, 15], [12, 14], [13, 13], [14, 12], [15, 11], [16, 10], [17, 9]];
        m.forEach(function (q) { L.rect(q[0], q[1] - 1, 1, 3, 'H'); });
      }, 'K');
      return p;
    },
    /* 过夜弃置：仓线下两格，第三份越线滚出 */
    discard: function (crate, line) {
      var p = C(24, 24);
      for (var x = 1; x <= 22; x++) if (x % 3 !== 0) p.px(x, 10, line);
      p.layer(function (L) {
        L.rect(3, 12, 7, 4, crate.a); L.rect(3, 17, 7, 4, crate.a);
        L.bevel([crate.a], crate.hi, crate.lo);
      }, 'K');
      p.layer(function (L) {
        L.poly([[13, 5], [17, 2], [21, 6], [17, 9]], crate.a);
        L.bevel([crate.a], crate.hi, crate.lo);
      }, 'K');
      p.layer(function (L) {
        L.rect(15, 14, 4, 2, line); L.rect(19, 13, 1, 4, line); L.rect(20, 14, 1, 2, line);
        L.rect(15, 18, 2, 1, line); L.rect(12, 18, 2, 1, line);
      });
      return p;
    },
    /* 放弃：空手掌 + 0 由界面写；这里只画摊开的空手 */
    pass: function (skin, sk, sh) {
      var p = C(24, 24);
      p.layer(function (L) {
        L.rect(6, 11, 12, 8, sk);
        L.rect(6, 5, 2, 7, sk); L.rect(9, 3, 2, 9, sk); L.rect(12, 3, 2, 9, sk); L.rect(15, 5, 2, 7, sk);
        L.rect(18, 10, 2, 4, sk); L.rect(19, 9, 2, 3, sk);
        L.rect(8, 19, 8, 2, sk);
        L.vline(8, 6, 11, sh); L.vline(11, 4, 11, sh); L.vline(14, 6, 11, sh);
        L.hline(7, 16, 18, sh);
      }, 'K');
      return p;
    }
  };

  function purse(open) {
    var p = C(24, 24);
    p.layer(function (L) {
      L.poly([[8, 8], [16, 8], [21, 16], [18, 21], [6, 21], [3, 16]], 'B');
      L.bevel(['B'], 'T', 'a');
      L.rect(8, 8, 8, 2, 'g');
      if (open) {
        L.ell(12, 7, 5, 3, 'g'); L.hline(8, 15, 5, 'l'); L.hline(7, 16, 9, 'o');
      } else {
        L.poly([[6, 4], [18, 4], [15, 8], [9, 8]], 'T');
        L.hline(7, 16, 9, 'y'); L.rect(11, 10, 2, 3, 'o');
      }
    }, 'K');
    return p;
  }
  Object.values(SA.skins).forEach(function (skin) {
    skin.assets.purse_open = { kind: 'icon', label: '钱袋', draw: function () { return purse(true); } };
    skin.assets.purse_closed = { kind: 'icon', label: '已提交', draw: function () { return purse(false); } };
    /* 首局引导的小手：食指朝上，界面按需要上下翻转 */
    skin.assets.hand = { kind: 'icon', label: '引导小手', draw: function () {
      var p = C(24, 24);
      p.layer(function (L) {
        L.rect(8, 2, 4, 10, 'H'); L.px(8, 2, null); L.px(11, 2, null);
        L.rect(12, 8, 3, 5, 'H'); L.rect(15, 9, 3, 4, 'H'); L.rect(18, 10, 2, 4, 'H');
        L.rect(6, 11, 14, 8, 'H'); L.rect(3, 12, 4, 4, 'H'); L.rect(4, 16, 3, 2, 'H');
        L.rect(9, 3, 2, 2, 'W');
        L.vline(12, 9, 12, 'P'); L.vline(15, 10, 12, 'P'); L.vline(18, 11, 13, 'P');
        L.hline(7, 19, 18, 'P'); L.vline(11, 6, 11, 'P');
        L.rect(7, 19, 12, 4, 'f'); L.hline(7, 18, 22, 'a'); L.rect(8, 20, 2, 1, 'e');
      }, 'K');
      return p;
    } };
    skin.assets.thinking = { kind: 'icon', label: '思考中', draw: function () {
      var p = C(24, 24);
      p.layer(function (L) {
        L.rect(2, 5, 20, 10, 'W'); L.rect(5, 15, 4, 3, 'W');
        [6, 11, 16].forEach(function (x) { L.rect(x, 9, 2, 2, 'K'); });
      }, 'K');
      return p;
    } };
  });

  var KIND = {
    icon: { w: 24, h: 24, pt: 1 },
    mini: { w: 11, h: 11, pt: 1 },
    portrait: { w: 48, h: 48, pt: 1 },
    banner: { w: 144, h: 72, pt: 2 },
    scene: { w: 96, h: 48, pt: 2 }
  };

  var cache = {};
  function get(skinId, id) {
    var key = skinId + ':' + id;
    if (cache[key]) return cache[key];
    var skin = SA.skins[skinId];
    var a = skin.assets[id];
    var g;
    if (!a && /_out$/.test(id) && skin.assets[id.replace(/_out$/, '')]) {
      g = SA.pixel.silhouette(get(skinId, id.replace(/_out$/, '')), skin.palette);
    } else if (!a) {
      throw new Error('没有这张图：' + key);
    } else {
      g = a.draw(skin);
    }
    var k = KIND[meta(skinId, id).kind];
    if (g.w !== k.w || g.h !== k.h) throw new Error(key + ' 尺寸应为 ' + k.w + '×' + k.h + '，实为 ' + g.w + '×' + g.h);
    return (cache[key] = g);
  }
  function meta(skinId, id) {
    var skin = SA.skins[skinId];
    var a = skin.assets[id];
    if (!a && /_out$/.test(id)) {
      var base = skin.assets[id.replace(/_out$/, '')];
      return { kind: base.kind, label: base.label + '（退场剪影）', pt: KIND[base.kind].pt };
    }
    return { kind: a.kind, label: a.label, pt: KIND[a.kind].pt };
  }
  function list(skinId) {
    var skin = SA.skins[skinId], ids = [];
    Object.keys(skin.assets).forEach(function (id) {
      ids.push(id);
      if (skin.assets[id].kind === 'portrait') ids.push(id + '_out');
    });
    return ids;
  }
  /* 浏览器：<img> 标签。scale 为 CSS 像素对原生像素的整数倍 */
  function img(skinId, id, scale, cls, alt) {
    var g = get(skinId, id);
    var url = SA.pixel.toDataURL(skinId, id, g, SA.skins[skinId].palette);
    scale = scale || 1;
    return '<img class="px ' + (cls || '') + '" src="' + url + '" width="' + g.w * scale + '" height="' + g.h * scale +
      '" alt="' + (alt === undefined ? meta(skinId, id).label : alt) + '" draggable="false">';
  }

  SA.art = { get: get, meta: meta, list: list, img: img, KIND: KIND };
})(typeof window !== 'undefined' ? window : globalThis);
