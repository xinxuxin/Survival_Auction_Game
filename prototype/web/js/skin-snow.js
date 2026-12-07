/* 皮肤 B「雪落山谷」：雪封的山谷小镇。原创 28 色：冷灰蓝雪景底 + 木头暖棕 + 炉火橙强调，红只用于"缺"。 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var C = SA.pixel.canvas;

  var palette = {
    K: '#1C2230', D: '#2B3546', S: '#475468', I: '#7A8799', // 夜墨、深影、石灰蓝、铁灰
    W: '#EDF1F4', P: '#C7D1DB', T: '#A86F45', B: '#6A4330', // 雪纸、雪影、木、深木
    n: '#2C4A6E', b: '#4B78A6', c: '#8FB6D6', i: '#D2E4F1', // 井水与冰
    o: '#5A3A22', g: '#8F5A33', y: '#C9844A', l: '#EBC891', // 黑麦、铜币、面包心
    a: '#3A3236', m: '#6B6066', f: '#E2672B', e: '#FFB255', // 炭灰与炉火
    G: '#233F3A', v: '#3D6656', s: '#7C9C8C', h: '#C3D6CB', // 松林
    R: '#9A2B2F', r: '#D2615A', F: '#A7B1C4', H: '#FFFFFF'  // 只给"缺"用的红、霜灰、雪光
  };

  /* ---------- 物资 ---------- */
  function water() { // 一桶井水
    var p = C(24, 24);
    p.layer(function (L) { L.ring(12, 10, 8.5, 7.5, 1.3, 'I'); L.clear(0, 10, 24, 14); }, 'K');
    p.layer(function (L) {
      L.poly([[4, 9], [20, 9], [18, 21.5], [6, 21.5]], 'T');
      L.map(function (x, y, k) { return k === 'T' && (x === 8 || x === 12 || x === 16) ? 'B' : undefined; });
      L.edge(['T'], 'y', -1, 0);
      L.hline(4, 19, 12, 'I'); L.hline(5, 18, 19, 'I');
      L.map(function (x, y, k) { return k === 'I' && x < 8 ? 'F' : undefined; });
      L.ell(12, 9.5, 7.5, 1.8, 'b'); L.hline(8, 11, 9, 'c'); L.px(15, 10, 'c');
    }, 'K');
    p.pts([[3, 10], [20, 10]], 'S');
    return p;
  }
  function food() { // 黑麦面包
    var p = C(24, 24);
    p.layer(function (L) {
      L.ell(12, 15.5, 10, 8, 'g');
      L.clear(0, 20, 24, 4);
      L.hline(3, 20, 19, 'o'); L.edge(['g'], 'o', 1, 0);
      L.ell(9, 11, 3.5, 2, 'y');
      L.edge(['g', 'y'], 'y', 0, -1);
      [[6, 15], [10, 14], [14, 14], [18, 15]].slice(0, 3).forEach(function (q, i) {
        var x = q[0] + i * 1, y = q[1];
        L.line(x, y, x + 3, y - 3, 'l'); L.line(x + 1, y, x + 4, y - 3, 'o');
      });
      L.pts([[8, 9], [15, 8], [13, 17], [6, 17]], 'W');
    }, 'K');
    return p;
  }
  function stick(L, x0, y0, len) {
    for (var t = 0; t < len; t++) L.rect(x0 + t, y0 - t, 2, 3, 'T');
    L.map(function () {});
  }
  function fuel() { // 一捆柴
    var p = C(24, 24);
    var starts = [[3, 17, 15], [5, 20, 15], [2, 14, 14], [6, 22, 13]];
    starts.forEach(function (s) {
      p.layer(function (L) {
        stick(L, s[0], s[1], s[2]);
        L.edge(['T'], 'B', 1, 1);
        var ex = s[0] + s[2], ey = s[1] - s[2];
        L.rect(ex, ey + 1, 2, 2, 'l'); L.px(ex, ey + 1, 'y');
      }, 'K');
    });
    p.layer(function (L) { L.line(7, 9, 14, 16, 'l'); L.line(8, 9, 15, 16, 'y'); L.line(7, 10, 13, 16, 'l'); }, 'K');
    return p;
  }
  function miniWater() {
    var p = C(11, 11);
    p.layer(function (L) { L.ring(5.5, 4.5, 4, 3.5, 1, 'I'); L.clear(0, 4, 11, 7); }, 'K');
    p.layer(function (L) { L.poly([[1, 4], [10, 4], [9, 10], [2, 10]], 'T'); L.hline(2, 8, 4, 'b'); L.hline(2, 8, 7, 'I'); L.vline(5, 5, 9, 'B'); }, 'K');
    return p;
  }
  function miniFood() {
    var p = C(11, 11);
    p.layer(function (L) { L.ell(5.5, 7, 5, 4.5, 'g'); L.clear(0, 9, 11, 2); L.hline(1, 9, 8, 'o'); L.line(3, 6, 5, 4, 'l'); L.line(6, 6, 8, 4, 'l'); }, 'K');
    return p;
  }
  function miniFuel() {
    var p = C(11, 11);
    [[1, 8, 7], [3, 10, 7]].forEach(function (s) {
      p.layer(function (L) { for (var t = 0; t < s[2]; t++) L.rect(s[0] + t, s[1] - t, 1, 2, 'T'); L.px(s[0] + s[2], s[1] - s[2] + 1, 'l'); }, 'K');
    });
    p.layer(function (L) { L.line(3, 4, 6, 7, 'l'); }, null);
    return p;
  }

  /* ---------- 钱与体力 ---------- */
  function coin() { // 铜币
    var p = C(24, 24);
    p.layer(function (L) {
      L.ell(12, 12, 9.5, 9.5, 'y');
      L.bevel(['y'], 'l', 'g');
      L.ring(12, 12, 6.5, 6.5, 1, 'g');
      L.clear(10, 10, 4, 4);
      L.pts([[12, 7], [12, 16], [7, 12], [16, 12]], 'l');
    }, 'K');
    p.clear(11, 11, 2, 2);
    return p;
  }
  function flame(lit) { // 小火苗
    var p = C(24, 24);
    if (lit) {
      p.layer(function (L) {
        L.poly([[13, 1.5], [17, 7], [19, 12], [18.5, 17], [15, 21], [9, 21], [5.5, 17], [5, 12], [8, 8], [9.5, 11], [11, 5]], 'f');
        L.poly([[12.5, 7], [15.5, 12], [16, 16], [14, 19], [10, 19], [8, 16], [9, 13], [10.5, 14]], 'e');
        L.poly([[12, 13], [13.5, 16], [12.5, 18.5], [11, 18.5], [10, 16.5]], 'l');
        L.px(11, 17, 'H');
      }, 'K');
    } else {
      p.layer(function (L) {
        L.ell(12, 19.5, 7, 3, 'a'); L.clear(0, 20, 24, 4); L.hline(5, 18, 20, 'a');
        L.pts([[9, 18], [10, 17], [14, 18]], 'm');
        L.px(12, 19, 'g');
      }, 'K');
      p.pts([[12, 15], [11, 14], [11, 13], [12, 12], [13, 11], [13, 10], [12, 9], [11, 8], [11, 7], [12, 6], [14, 4]], 'F');
      p.pts([[14, 13], [15, 12], [15, 11]], 'P');
    }
    return p;
  }

  /* ---------- 货箱 ---------- */
  function sack(L, x, y, w, h) {
    L.ell(x + w / 2, y + h / 2 + 1, w / 2, h / 2 + 1, 'l');
    L.clear(x - 1, y + h, w + 2, 4);
    L.bevel(['l'], 'W', 'y');
    L.hline(x + (w >> 1) - 1, x + (w >> 1) + 1, y + 1, 'B');
    L.px(x + (w >> 1), y, 'B');
  }
  function crate(p, empty) {
    p.layer(function (L) {
      L.rect(2, 12, 20, 10, 'T');
      L.hline(2, 21, 16, 'B'); L.hline(2, 21, 19, 'g');
      L.rect(2, 12, 2, 10, 'B'); L.rect(20, 12, 2, 10, 'B');
      L.line(5, 20, 18, 13, 'g');
      L.pts([[3, 13], [20, 13], [3, 20], [20, 20]], 'I');
      if (empty) { L.rect(4, 10, 16, 2, 'o'); L.hline(4, 19, 10, 'a'); }
      L.hline(2, 21, 12, 'y');
    }, 'K');
    p.pts([[3, 11], [4, 11], [5, 11], [18, 11], [19, 11], [20, 11], [21, 11]], 'W');
  }
  function pack(n) {
    return function () {
      var p = C(24, 24);
      var spots = {
        0: [],
        2: [[3, 5, 8, 7], [12, 4, 9, 8]],
        3: [[2, 6, 7, 6], [9, 4, 7, 8], [16, 6, 6, 6]],
        4: [[2, 6, 7, 6], [9, 5, 7, 7], [16, 6, 6, 6], [7, 0, 9, 6]]
      }[n];
      spots.forEach(function (s) { p.layer(function (L) { sack(L, s[0], s[1], s[2], s[3]); }, 'K'); });
      crate(p, n === 0);
      return p;
    };
  }

  /* ---------- 天气 ---------- */
  function withMini(p, mini) { p.layer(function (L) { L.stamp(mini(), 13, 13); }); return p; }
  function sunny() {
    var p = C(24, 24);
    p.layer(function (L) {
      L.ell(14, 10, 5, 5, 'l'); L.edge(['l'], 'e', 1, 1);
      L.rect(13, 1, 2, 2, 'l'); L.rect(21, 9, 2, 2, 'l'); L.rect(5, 9, 2, 2, 'l');
      L.pts([[8, 4], [20, 4], [20, 16]], 'l');
    }, 'K');
    p.layer(function (L) {
      L.ell(9, 23, 12, 8, 'W'); L.ell(20, 24, 8, 6, 'W'); L.clear(0, 22, 24, 2);
      L.edge(['W'], 'P', 1, 0); L.pts([[6, 18], [7, 18], [8, 17]], 'H');
    }, 'K');
    return p;
  }
  function dryCold() { // 干冷：冰溜子挂在横梁下
    var p = C(24, 24);
    p.layer(function (L) {
      L.rect(1, 2, 22, 3, 'B'); L.hline(1, 22, 2, 'T');
      L.rect(1, 1, 22, 1, 'W');
    }, 'K');
    p.layer(function (L) {
      [[3, 10], [7, 14], [11, 8], [15, 12], [19, 7]].forEach(function (c) {
        L.poly([[c[0] - 1.5, 5], [c[0] + 1.5, 5], [c[0], 5 + c[1]]], 'i');
        L.vline(c[0], 5, 3 + c[1], 'c');
      });
    }, 'K');
    p.pts([[1, 16], [2, 16], [3, 16], [4, 16], [2, 19], [3, 19], [4, 19], [5, 19], [6, 19], [7, 19]], 'F');
    return withMini(p, miniWater);
  }
  function blizzard() { // 暴雪
    var p = C(24, 24);
    p.layer(function (L) {
      L.ell(8, 8, 6, 4.5, 'P'); L.ell(15, 7, 7, 5.5, 'P'); L.ell(11, 10, 9, 3.5, 'P');
      L.clear(0, 12, 24, 12);
      L.edge(['P'], 'W', 0, -1); L.hline(3, 20, 11, 'I');
    }, 'K');
    p.layer(function (L) {
      [[3, 14], [7, 16], [5, 19], [10, 14], [9, 20], [2, 21], [12, 18], [17, 13], [21, 13]].forEach(function (q) { L.px(q[0], q[1], 'H'); });
    }, 'S');
    return withMini(p, miniFood);
  }
  function coldWave() { // 寒潮：温度计低位 + 冷风
    var p = C(24, 24);
    p.layer(function (L) {
      L.rect(4, 2, 4, 15, 'W'); L.ell(6, 18, 3.5, 3.5, 'b');
      L.rect(5, 12, 2, 6, 'b'); L.vline(4, 3, 15, 'H');
      [5, 8, 11].forEach(function (y) { L.px(7, y, 'S'); });
    }, 'K');
    p.layer(function (L) {
      L.rect(11, 3, 10, 2, 'c'); L.rect(20, 1, 2, 3, 'c');
      L.rect(10, 7, 8, 2, 'i'); L.rect(17, 9, 2, 2, 'i');
    }, 'K');
    return withMini(p, miniFuel);
  }
  function deepWinter() { // 深冬：压雪的松树 + 月
    var p = C(24, 24);
    p.layer(function (L) { L.ell(6, 5, 3.5, 3.5, 'l'); L.ell(7.5, 3.8, 3, 3, null); }, 'K');
    p.layer(function (L) {
      L.poly([[14, 2], [19, 9], [9, 9]], 'v'); L.poly([[14, 6], [21, 14], [7, 14]], 'v'); L.poly([[14, 11], [22.5, 20], [5.5, 20]], 'v');
      L.edge(['v'], 'G', 1, 0);
      L.rect(13, 20, 3, 2, 'B');
      L.hline(10, 16, 9, 'W'); L.hline(9, 17, 14, 'W'); L.hline(7, 19, 20, 'W'); L.hline(13, 15, 3, 'W');
      L.pts([[11, 8], [12, 13], [17, 13], [9, 19], [18, 19]], 'W');
    }, 'K');
    p.pts([[2, 12], [4, 17], [21, 4], [1, 20]], 'H');
    return p;
  }

  /* ---------- 集市、出价、出局、获胜 ---------- */
  function market() { // 杂货铺后门
    var p = C(24, 24);
    p.layer(function (L) {
      L.rect(4, 4, 15, 18, 'B');
      L.rect(6, 7, 11, 15, 'T');
      [9, 12, 15].forEach(function (x) { L.vline(x, 7, 21, 'g'); });
      L.rect(8, 9, 7, 4, 'e'); L.vline(11, 9, 12, 'B'); L.hline(8, 14, 11, 'B');
      L.px(15, 16, 'y');
      L.rect(3, 3, 17, 2, 'W'); L.hline(3, 19, 5, 'P');
    }, 'K');
    p.layer(function (L) { L.vline(21, 4, 6, 'I'); L.rect(20, 7, 3, 4, 'e'); L.px(21, 8, 'l'); L.hline(20, 22, 11, 'S'); }, 'K');
    p.layer(function (L) { L.rect(0, 16, 5, 6, 'T'); L.hline(0, 4, 18, 'B'); L.hline(0, 4, 16, 'W'); }, 'K');
    return p;
  }
  function seal() { // 折起的出价条 + 圆形炉火蜡印
    var p = C(24, 24);
    p.layer(function (L) {
      L.rect(4, 4, 16, 17, 'W');
      L.poly([[4, 4], [20, 4], [12, 11]], 'P');
      L.bevel(['W'], 'H', 'P');
      L.hline(6, 17, 15, 'P'); L.hline(6, 14, 17, 'P');
    }, 'K');
    p.layer(function (L) {
      L.ell(12, 11, 3.5, 3.5, 'f'); L.edge(['f'], 'g', 1, 1);
      L.pts([[12, 9], [11, 10], [12, 10], [11, 11], [12, 11], [13, 11]], 'e');
    }, 'K');
    return p;
  }
  function sledOut() { // 坐最后一班雪橇下山
    var p = C(24, 24);
    p.layer(function (L) { L.poly([[0, 9], [24, 21], [24, 24], [0, 24]], 'W'); L.edge(['W'], 'P', 0, 1); L.line(0, 13, 14, 20, 'P'); }, null);
    p.layer(function (L) {
      L.poly([[5, 10], [16, 15.5], [15, 17.5], [4, 12]], 'T');
      L.line(3, 13, 16, 19.5, 'B'); L.pts([[2, 12], [2, 11], [17, 19], [18, 18]], 'B');
      L.rect(8, 7, 4, 5, 'n'); L.ell(10, 5.5, 1.8, 1.8, 'l'); L.rect(8, 3, 4, 2, 'I');
      L.rect(12, 10, 3, 3, 'l'); L.hline(12, 14, 10, 'y');
    }, 'K');
    p.pts([[1, 5], [2, 5], [3, 5], [0, 7], [1, 7], [5, 3], [6, 3]], 'P');
    return p;
  }
  function spring() { // 迎来开春：融雪里冒出的雪滴花
    var p = C(24, 24);
    p.layer(function (L) {
      L.ell(12, 22, 11, 5, 'W'); L.clear(0, 22, 24, 2); L.hline(1, 22, 21, 'P');
      L.ell(12, 20, 5, 2, 'B'); L.hline(9, 15, 20, 'o');
    }, 'K');
    p.layer(function (L) {
      L.vline(12, 9, 19, 'v'); L.pts([[13, 8], [14, 7], [15, 7]], 'v');
      L.poly([[11, 19], [7, 13], [9, 12], [12, 17]], 's'); L.poly([[13, 19], [18, 14], [16, 13], [12, 17]], 'v');
    }, 'K');
    p.layer(function (L) {
      L.poly([[15, 7], [18, 8], [19, 13], [17, 12], [16, 14], [14, 12], [13, 13], [13, 9]], 'H');
      L.pts([[16, 12], [17, 11], [15, 11]], 'h'); L.px(16, 13, 'v');
    }, 'K');
    p.pts([[4, 6], [7, 3], [20, 3], [22, 7]], 'e');
    return p;
  }
  function nightWindow() { // 夜结：雪夜里亮着的窗
    var p = C(24, 24);
    p.layer(function (L) {
      L.rect(3, 4, 18, 16, 'B');
      L.rect(5, 6, 14, 12, 'e'); L.rect(5, 6, 14, 12, 'e');
      L.vline(11, 6, 17, 'B'); L.vline(12, 6, 17, 'B'); L.hline(5, 18, 11, 'B');
      L.pts([[6, 7], [7, 7], [6, 8], [13, 7], [14, 7], [13, 8]], 'l');
      L.rect(2, 19, 20, 2, 'T'); L.rect(2, 18, 20, 1, 'W'); L.rect(3, 3, 18, 1, 'W');
    }, 'K');
    p.pts([[1, 1], [22, 2], [0, 12], [23, 14]], 'H');
    return p;
  }
  function deck() {
    var p = C(24, 24);
    p.layer(function (L) {
      L.rect(4, 4, 13, 17, 'P');
      L.rect(7, 2, 13, 17, 'W'); L.bevel(['W'], 'H', 'P');
      L.poly([[16, 2], [20, 2], [20, 6]], 'c');
      L.vline(13, 6, 14, 'b'); L.hline(9, 17, 10, 'b');
      L.pts([[11, 8], [15, 12], [15, 8], [11, 12], [13, 5], [13, 15], [8, 10], [18, 10]], 'c');
    }, 'K');
    return p;
  }

  /* ---------- 人物 48×48 ---------- */
  function head(p, o) {
    p.layer(function (L) {
      L.poly([[5, 48], [7, 39], [14, 34.5], [34, 34.5], [41, 39], [43, 48]], o.cloth);
      L.bevel([o.cloth], o.clothHi, o.clothLo);
      if (o.arms) { L.rect(5, 40, 5, 8, 'l'); L.rect(38, 40, 5, 8, 'l'); L.vline(9, 40, 47, 'y'); L.vline(42, 40, 47, 'y'); }
    }, 'K');
    p.layer(function (L) {
      L.rect(20, 29, 8, 7, 'y');
      L.ell(13.5, 23, 2.2, 3, 'l'); L.ell(34.5, 23, 2.2, 3, 'l');
      L.ell(24, 21, 10.5, 11.5, 'l');
      L.edge(['l'], 'y', 1, 0);
      L.rect(19, 21, 2, 2, 'K'); L.rect(28, 21, 2, 2, 'K');
      L.px(24, 25, 'y'); L.px(24, 26, 'y');
      L.pts([[18, 25], [30, 25]], 'e');
      if (o.mouth) o.mouth(L); else L.hline(22, 26, 28, 'g');
    }, 'K');
  }
  function portraitYou() { // 你：素色毛线帽 + 围巾
    var p = C(48, 48);
    head(p, { cloth: 'n', clothHi: 'b', clothLo: 'D' });
    p.layer(function (L) { L.rect(15, 31, 18, 5, 'b'); L.hline(15, 32, 31, 'c'); L.rect(28, 35, 4, 8, 'b'); L.pts([[29, 43], [31, 43]], 'c'); }, 'K');
    p.layer(function (L) {
      L.ell(24, 13, 12, 9, 'I'); L.clear(0, 16, 48, 32);
      L.rect(12, 13, 24, 4, 'S'); for (var x = 13; x < 36; x += 2) L.vline(x, 13, 16, 'I');
      L.pts([[18, 7], [19, 6], [20, 6]], 'F');
    }, 'K');
    return p;
  }
  function portraitCareful() { // 栗伯：毛线帽、灰胡子的老农夫
    var p = C(48, 48);
    head(p, { cloth: 'T', clothHi: 'y', clothLo: 'B', mouth: function () {} });
    p.layer(function (L) { L.rect(29, 40, 6, 5, 'g'); L.pts([[29, 40], [31, 40], [33, 40], [34, 42], [34, 44]], 'o'); }, 'K');
    p.layer(function (L) { // 胡子
      L.ell(24, 28, 9, 6.5, 'P'); L.clear(0, 0, 48, 25); L.rect(17, 25, 14, 1, 'P');
      L.edge(['P'], 'F', 0, 1); L.pts([[20, 27], [24, 28], [28, 27]], 'W');
      L.hline(22, 26, 26, 'o');
    }, 'K');
    p.layer(function (L) { L.rect(17, 18, 5, 2, 'W'); L.rect(26, 18, 5, 2, 'W'); L.hline(17, 21, 19, 'P'); L.hline(26, 30, 19, 'P'); });
    p.layer(function (L) { // 毛线帽 + 绒球
      L.ell(24, 13, 12, 9.5, 'v'); L.clear(0, 16, 48, 32);
      L.rect(12, 12, 24, 5, 'G'); for (var x = 13; x < 36; x += 2) L.vline(x, 12, 16, 'v');
      L.edge(['v'], 's', -1, -1);
      L.ell(24, 3.5, 3.5, 3, 'W'); L.pts([[23, 2], [25, 4]], 'P');
    }, 'K');
    return p;
  }
  function portraitFuture() { // 温秤：戴眼镜记账的磨坊主
    var p = C(48, 48);
    head(p, { cloth: 'W', clothHi: 'H', clothLo: 'P', mouth: function (L) { L.hline(23, 25, 28, 'g'); } });
    p.layer(function (L) { L.rect(12, 36, 4, 12, 'S'); L.rect(32, 36, 4, 12, 'S'); L.pts([[20, 40], [27, 44], [23, 46]], 'P'); }, null);
    p.layer(function (L) { // 发髻
      L.ell(24, 13, 11.5, 8, 'o'); L.clear(0, 16, 48, 32);
      L.rect(13, 13, 3, 9, 'o'); L.rect(32, 13, 3, 9, 'o');
      L.ell(24, 4, 4.5, 3.5, 'o'); L.hline(21, 27, 3, 'g');
      L.hline(17, 30, 8, 'g'); L.pts([[20, 10], [28, 10]], 'g');
    }, 'K');
    p.layer(function (L) { // 圆眼镜
      L.ring(19.5, 22, 3.2, 3, 1, 'K'); L.ring(28.5, 22, 3.2, 3, 1, 'K'); L.hline(23, 25, 21, 'K');
      L.pts([[18, 20], [27, 20]], 'i');
    });
    p.layer(function (L) { // 账本
      L.rect(26, 36, 17, 11, 'B'); L.rect(27, 37, 15, 9, 'W'); L.vline(34, 37, 45, 'P');
      [39, 41, 43].forEach(function (y) { L.hline(28, 32, y, 'S'); L.hline(36, 40, y, 'S'); });
      L.line(40, 33, 45, 38, 'y'); L.px(40, 33, 'K');
    }, 'K');
    p.layer(function (L) { L.rect(22, 41, 4, 5, 'l'); }, 'K');
    return p;
  }
  function portraitBold() { // 阿钳：年轻冲动的铁匠学徒
    var p = C(48, 48);
    head(p, { cloth: 'S', clothHi: 'I', clothLo: 'D', arms: true, mouth: function (L) { L.hline(21, 27, 27, 'K'); L.hline(22, 26, 28, 'H'); } });
    p.layer(function (L) { L.poly([[15, 36], [33, 36], [35, 48], [13, 48]], 'B'); L.hline(15, 32, 36, 'g'); L.rect(22, 40, 4, 3, 'o'); }, 'K');
    p.layer(function (L) { L.pts([[31, 25], [32, 25], [31, 26]], 'm'); });
    p.layer(function (L) { // 乱发
      L.ell(24, 12, 11.5, 7.5, 'a'); L.clear(0, 17, 48, 31);
      L.poly([[13, 9], [14, 3], [18, 7]], 'a'); L.poly([[19, 6], [22, 0.5], [25, 5]], 'a'); L.poly([[26, 5], [31, 1], [31, 7]], 'a'); L.poly([[31, 8], [36, 5], [35, 12]], 'a');
      L.rect(13, 13, 5, 6, 'a'); L.rect(30, 13, 5, 4, 'a'); L.rect(18, 14, 6, 2, 'a');
      L.pts([[17, 8], [21, 6], [27, 7], [30, 9]], 'm');
    }, 'K');
    p.layer(function (L) { // 举起的锤子 + 火星
      L.line(40, 44, 40, 14, 'T'); L.line(41, 44, 41, 14, 'B');
      L.rect(35, 8, 11, 6, 'I'); L.hline(35, 45, 8, 'F'); L.hline(35, 45, 13, 'S');
      L.rect(38, 38, 6, 5, 'l');
    }, 'K');
    p.pts([[33, 4], [31, 6], [46, 3], [44, 1]], 'e'); p.pts([[32, 5], [45, 2]], 'l');
    return p;
  }

  /* ---------- 首页横幅：雪封山谷 ---------- */
  function banner() {
    var p = C(144, 72);
    p.rect(0, 0, 144, 72, 'c');
    p.dither(0, 14, 144, 10, 'i', 0);
    p.rect(0, 24, 144, 30, 'i');
    // 远山
    p.layer(function (L) {
      L.poly([[-4, 40], [22, 12], [40, 26], [62, 8], [88, 30], [108, 14], [148, 40]], 'F');
      L.clear(0, 40, 144, 32);
    }, null);
    p.layer(function (L) {
      L.poly([[22, 12], [29, 19], [25, 18], [20, 21], [16, 18]], 'W');
      L.poly([[62, 8], [70, 16], [66, 15], [62, 18], [57, 14]], 'W');
      L.poly([[108, 14], [115, 20], [110, 19], [105, 22], [102, 19]], 'W');
    }, null);
    // 松林
    function pine(L, x, y, s) {
      for (var t = 0; t < 3; t++) {
        var top = y + t * s, w = s + t * s * 0.7;
        L.poly([[x, top], [x + w, top + s * 1.3], [x - w, top + s * 1.3]], t === 0 ? 'v' : 'G');
        L.hline(Math.round(x - w + 1), Math.round(x + w - 1), Math.round(top + s * 1.3) - 1, 'W');
      }
      L.rect(x - 1, y + s * 3 + s * 0.9, 2, 3, 'B');
    }
    p.layer(function (L) { [[6, 26, 4], [16, 22, 5], [128, 24, 5], [138, 28, 4], [118, 30, 3]].forEach(function (q) { pine(L, q[0], q[1], q[2]); }); }, 'K');
    // 雪地
    p.layer(function (L) { L.ell(72, 78, 100, 30, 'W'); L.rect(0, 52, 144, 20, 'W'); }, null);
    p.rect(0, 50, 144, 2, 'W');
    for (var x = 0; x < 144; x++) { if ((x * 7) % 23 < 3) p.px(x, 56 + (x % 3), 'P'); }
    // 杂货铺
    p.layer(function (L) {
      L.rect(44, 30, 46, 22, 'T');
      for (var y = 33; y < 52; y += 3) L.hline(44, 89, y, 'g');
      L.poly([[40, 31], [67, 15], [94, 31]], 'B');
      L.poly([[40, 30], [67, 14], [94, 30], [94, 33], [67, 18], [40, 33]], 'W');
      L.rect(76, 8, 6, 12, 'S'); L.rect(75, 7, 8, 2, 'W');
    }, 'K');
    p.layer(function (L) {
      L.rect(49, 36, 12, 9, 'e'); L.vline(55, 36, 44, 'B'); L.hline(49, 60, 40, 'B'); L.rect(50, 37, 2, 2, 'l');
      L.rect(66, 34, 10, 18, 'B'); L.rect(67, 35, 8, 17, 'o'); L.px(73, 44, 'y');
      L.rect(80, 36, 8, 8, 'e'); L.vline(84, 36, 43, 'B'); L.hline(80, 87, 39, 'B');
      L.rect(56, 23, 22, 5, 'g'); L.hline(56, 77, 23, 'y');
      L.pts([[59, 25], [60, 25], [62, 25], [64, 25], [65, 25], [67, 25], [69, 25], [70, 25], [72, 25], [74, 25]], 'W');
    }, 'K');
    // 烟
    p.pts([[79, 5], [80, 4], [80, 3], [79, 2], [81, 1], [82, 0], [83, 2], [84, 1]], 'P');
    // 小屋
    p.layer(function (L) {
      L.rect(100, 38, 18, 13, 'B'); L.poly([[97, 39], [109, 30], [121, 39]], 'W'); L.edge(['W'], 'P', 0, 1);
      L.rect(104, 42, 5, 4, 'e'); L.rect(112, 43, 4, 8, 'o');
      L.rect(22, 40, 14, 11, 'T'); L.poly([[19, 41], [29, 33], [39, 41]], 'W'); L.edge(['W'], 'P', 0, 1); L.rect(26, 44, 4, 4, 'e');
    }, 'K');
    // 雪橇与车辙
    p.line(0, 66, 56, 56, 'P'); p.line(0, 69, 60, 58, 'P');
    p.layer(function (L) { L.poly([[30, 58], [44, 56], [44, 58], [31, 61]], 'T'); L.line(28, 62, 45, 59, 'B'); L.px(27, 61, 'B'); L.rect(35, 54, 5, 3, 'f'); }, 'K');
    // 篱笆
    p.layer(function (L) { [96, 102, 108, 114, 120, 126, 132].forEach(function (x) { L.rect(x, 50, 2, 9, 'B'); L.px(x, 49, 'W'); }); L.hline(95, 134, 53, 'T'); }, 'K');
    // 落雪
    for (var i = 0; i < 70; i++) { var sx = (i * 37) % 144, sy = (i * 23) % 50; if (p.get(sx, sy) === 'c' || p.get(sx, sy) === 'i') p.px(sx, sy, 'H'); }
    for (var k = 0; k < 144; k++) { if (k % 7 === 0 || k % 11 === 3) { p.px(k, 0, null); p.px(k, 71, null); } }
    for (var j = 0; j < 72; j++) { if (j % 5 === 1 || j % 9 === 4) { p.px(0, j, null); p.px(143, j, null); } }
    return p;
  }

  SA.skins.snow = {
    id: 'snow',
    palette: palette,
    assets: {
      water: { kind: 'icon', label: '水·一桶井水', draw: water },
      food: { kind: 'icon', label: '粮·黑麦面包', draw: food },
      fuel: { kind: 'icon', label: '柴·一捆柴', draw: fuel },
      coin: { kind: 'icon', label: '铜币', draw: coin },
      life_on: { kind: 'icon', label: '小火苗（亮）', draw: function () { return flame(true); } },
      life_off: { kind: 'icon', label: '小火苗（熄）', draw: function () { return flame(false); } },
      pack_0: { kind: 'icon', label: '空货箱', draw: pack(0) },
      pack_2: { kind: 'icon', label: '货箱·2 份', draw: pack(2) },
      pack_3: { kind: 'icon', label: '货箱·3 份', draw: pack(3) },
      pack_4: { kind: 'icon', label: '货箱·4 份', draw: pack(4) },
      w_sunny: { kind: 'icon', label: '晴', draw: sunny },
      w_water: { kind: 'icon', label: '干冷（水 +1）', draw: dryCold },
      w_food: { kind: 'icon', label: '暴雪（粮 +1）', draw: blizzard },
      w_fuel: { kind: 'icon', label: '寒潮（柴 +1）', draw: coldWave },
      w_late: { kind: 'icon', label: '深冬（第 18 天起）', draw: deepWinter },
      market: { kind: 'icon', label: '杂货铺后门', draw: market },
      seal: { kind: 'icon', label: '出价封签', draw: seal },
      gap: { kind: 'icon', label: '缺口空框', draw: function () { return SA.shared.gap(); } },
      discard: { kind: 'icon', label: '过夜弃置', draw: function () { return SA.shared.discard({ a: 'T', hi: 'l', lo: 'B' }, 'I'); } },
      check: { kind: 'icon', label: '补齐', draw: function () { return SA.shared.check(); } },
      pass: { kind: 'icon', label: '放弃出价', draw: function () { return SA.shared.pass(null, 'l', 'y'); } },
      out: { kind: 'icon', label: '出局·雪橇下山', draw: sledOut },
      win: { kind: 'icon', label: '获胜·迎来开春', draw: spring },
      night: { kind: 'icon', label: '夜里结算', draw: nightWindow },
      deck: { kind: 'icon', label: '天气牌堆', draw: deck },
      face_you: { kind: 'portrait', label: '你·素色毛线帽', draw: portraitYou },
      face_careful: { kind: 'portrait', label: '栗伯·谨慎（老农夫）', draw: portraitCareful },
      face_future: { kind: 'portrait', label: '温秤·远见（磨坊主）', draw: portraitFuture },
      face_bold: { kind: 'portrait', label: '阿钳·争先（铁匠学徒）', draw: portraitBold },
      banner: { kind: 'banner', label: '首页横幅·雪封山谷', draw: banner },
      mini_water: { kind: 'mini', label: '小·井水桶', draw: miniWater },
      mini_food: { kind: 'mini', label: '小·黑麦面包', draw: miniFood },
      mini_fuel: { kind: 'mini', label: '小·柴', draw: miniFuel }
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
