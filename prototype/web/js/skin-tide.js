/* 皮肤 A「潮汐邮站」：断潮后的群岛邮站。调色板 28 色取自附录 A 第 5 节。 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var C = SA.pixel.canvas;

  var palette = {
    K: '#172830', D: '#203943', S: '#2D4851', I: '#536873', // 墨线、深海、背阴、铁件
    W: '#F7EBD1', P: '#E7CCA0', T: '#C3935E', B: '#8A583D', // 纸面、纸边、木台、暖影
    n: '#174D62', b: '#256D83', c: '#539FAD', i: '#A6D9D7', // 海水与玻璃
    o: '#6B451E', g: '#AC7028', y: '#DCAB4B', l: '#FFE292', // 燕麦与站币
    a: '#493C48', m: '#6E5866', f: '#BC5A36', e: '#F79E61', // 炉灰与火光
    G: '#234C42', v: '#397461', s: '#75A98B', h: '#CDE3BC', // 海草与可用态
    R: '#742F3E', r: '#D06F70', F: '#B4ABB9', H: '#FFF9EB'  // 缺口、潮警、雾与高光
  };

  /* ---------- 物资 ---------- */
  function water() {
    var p = C(24, 24);
    p.layer(function (L) { // 壶把，偏左露出
      L.rect(3, 9, 2, 7, 'n'); L.rect(4, 8, 4, 2, 'n'); L.rect(4, 15, 4, 2, 'n');
    }, 'K');
    p.layer(function (L) {
      L.ell(12.5, 14.5, 7.5, 6.5, 'b');
      L.rect(10, 4, 6, 6, 'b');
      L.rect(9, 3, 8, 2, 'n');
      L.rect(7, 19, 11, 2, 'b');
      L.map(function (x, y, k) { return k === 'b' && y >= 15 ? 'n' : undefined; });
      L.map(function (x, y, k) { return k && y === 14 && x > 5 && x < 20 ? 'i' : undefined; });
      L.edge(['b'], 'c', -1, 0);
      L.pts([[8, 11], [9, 10], [8, 12]], 'i');
      L.edge(['n'], 'D', 1, 0);
    }, 'K');
    p.pts([[11, 2], [12, 2], [13, 2], [14, 2]], null);
    return p;
  }
  function food() {
    var p = C(24, 24);
    p.layer(function (L) {
      L.rect(3, 5, 12, 10, 'y');
      L.bevel(['y'], 'l', 'g');
      L.pts([[5, 8], [7, 11], [5, 12]], 'o');
    }, 'K');
    p.layer(function (L) {
      L.rect(8, 10, 13, 10, 'y');
      L.bevel(['y'], 'l', 'g');
      L.pts([[18, 12], [19, 16], [16, 18]], 'o');
    }, 'K');
    p.layer(function (L) { // 纸腰带
      L.rect(11, 4, 2, 17, 'W');
      L.vline(12, 4, 20, 'P');
    }, 'K');
    p.pts([[6, 7], [9, 6], [16, 13], [9, 13], [17, 17]], 'g');
    return p;
  }
  function fuel() {
    var p = C(24, 24);
    p.layer(function (L) {
      L.poly([[3, 21], [3, 16], [6, 13], [10, 13], [12, 16], [12, 21]], 'a');
      L.hline(5, 8, 14, 'm'); L.pts([[4, 15], [4, 16]], 'm');
    }, 'K');
    p.layer(function (L) {
      L.poly([[12, 21], [12, 15], [15, 12], [19, 13], [21, 16], [21, 21]], 'a');
      L.hline(14, 17, 13, 'm'); L.pts([[13, 15], [13, 16]], 'm');
      L.rect(16, 16, 3, 2, 'f'); L.px(17, 16, 'e'); L.px(17, 18, 'f'); // 一处火星
    }, 'K');
    p.layer(function (L) {
      L.poly([[7, 15], [7, 9], [11, 5], [15, 6], [17, 10], [16, 15]], 'a');
      L.hline(10, 13, 6, 'm'); L.vline(8, 9, 11, 'm'); L.px(9, 8, 'm');
      L.pts([[13, 12], [14, 11]], 'S');
    }, 'K');
    return p;
  }
  /* 11×11 小物资，贴在坏天气角上 */
  function miniWater() {
    var p = C(11, 11);
    p.layer(function (L) {
      L.px(1, 4, 'n'); L.px(1, 5, 'n'); L.px(2, 3, 'n'); L.px(2, 6, 'n');
      L.ell(5.5, 6, 3.5, 3.5, 'b'); L.rect(4, 1, 3, 3, 'b');
      L.map(function (x, y, k) { return k === 'b' && y >= 7 ? 'n' : k === 'b' && y === 6 ? 'i' : undefined; });
    }, 'K');
    return p;
  }
  function miniFood() {
    var p = C(11, 11);
    p.layer(function (L) { L.rect(1, 2, 6, 5, 'y'); L.bevel(['y'], 'l', 'g'); }, 'K');
    p.layer(function (L) { L.rect(4, 5, 6, 5, 'y'); L.bevel(['y'], 'l', 'g'); L.vline(6, 5, 9, 'W'); }, 'K');
    return p;
  }
  function miniFuel() {
    var p = C(11, 11);
    p.layer(function (L) { L.poly([[1, 10], [1, 7], [3, 5], [6, 6], [6, 10]], 'a'); L.px(2, 7, 'm'); }, 'K');
    p.layer(function (L) { L.poly([[5, 10], [5, 6], [7, 4], [10, 6], [10, 10]], 'a'); L.px(8, 8, 'f'); L.px(6, 6, 'm'); }, 'K');
    p.layer(function (L) { L.poly([[3, 6], [4, 2], [7, 1], [8, 4], [7, 6]], 'a'); L.px(5, 2, 'm'); }, 'K');
    return p;
  }

  /* ---------- 钱与体力 ---------- */
  function coin() {
    var p = C(24, 24);
    p.layer(function (L) {
      L.poly([[12, 2], [21, 7], [21, 17], [12, 22], [3, 17], [3, 7]], 'y');
      L.clear(10, 9, 4, 4);
      L.bevel(['y'], 'l', 'g');
      L.pts([[6, 17], [7, 16], [8, 16], [9, 17], [10, 17], [11, 16], [12, 16], [13, 17], [14, 17], [15, 16], [16, 16], [17, 17], [18, 17]], 'g');
    }, 'K');
    p.clear(11, 10, 2, 2);
    return p;
  }
  function lamp(lit) {
    var p = C(24, 24);
    p.layer(function (L) {
      L.ring(12, 4, 3, 2.5, 1, 'I');
      L.rect(8, 5, 8, 2, 'S'); L.rect(7, 7, 10, 1, 'I');
      L.rect(7, 8, 10, 10, lit ? 'y' : 'D');
      L.vline(7, 8, 17, 'S'); L.vline(16, 8, 17, 'S');
      L.rect(6, 18, 12, 3, 'S'); L.hline(6, 17, 18, 'I');
    }, 'K');
    if (lit) {
      p.rect(9, 9, 6, 8, 'l');
      p.pts([[12, 10], [11, 11], [12, 11], [11, 12], [12, 12], [13, 12], [11, 13], [12, 13], [13, 13], [11, 14], [12, 14], [13, 14], [12, 15]], 'e');
      p.pts([[12, 12], [12, 13], [12, 14]], 'H');
      p.px(12, 16, 'B');
    } else {
      p.rect(8, 9, 8, 8, 'S');
      p.pts([[9, 15], [10, 14], [11, 13], [9, 14], [10, 13]], 'I');
      p.px(12, 16, 'a'); p.px(12, 15, 'a');
      p.pts([[19, 3], [20, 2], [20, 1], [19, 5], [18, 4]], 'F');
    }
    return p;
  }

  /* ---------- 补给篓 ---------- */
  function parcel(L, x, y, w, h) {
    L.rect(x, y, w, h, 'W');
    L.bevel(['W'], 'H', 'P');
    L.vline(x + (w >> 1), y, y + h - 1, 'g');
    L.hline(x, x + w - 1, y + (h >> 1), 'g');
  }
  function basket(p, empty) {
    p.layer(function (L) {
      L.poly([[2, 14], [22, 14], [20, 22], [4, 22]], 'T');
      for (var y = 15; y < 22; y++) for (var x = 2; x < 22; x++) {
        var band = Math.floor((y - 15) / 2);
        if (L.get(x, y) === 'T' && ((x + band * 2) % 4 === 0)) L.px(x, y, 'B');
      }
      L.hline(3, 21, 17, 'B'); L.hline(4, 20, 20, 'B');
      L.rect(1, 12, 22, 2, 'B');
      L.hline(1, 22, 12, 'T');
      if (empty) { L.rect(3, 10, 18, 2, 'o'); L.hline(4, 19, 10, 'a'); }
    }, 'K');
  }
  function pack(n) {
    return function () {
      var p = C(24, 24);
      var spots = {
        0: [],
        2: [[3, 5, 8, 7], [12, 4, 9, 8]],
        3: [[2, 6, 7, 6], [9, 4, 7, 8], [16, 6, 6, 6]],
        4: [[2, 6, 7, 6], [9, 5, 7, 7], [16, 6, 6, 6], [6, 0, 10, 6]]
      }[n];
      spots.forEach(function (s) { p.layer(function (L) { parcel(L, s[0], s[1], s[2], s[3]); }, 'K'); });
      basket(p, n === 0);
      return p;
    };
  }

  /* ---------- 天气 ---------- */
  function sea(L, y0) {
    L.rect(2, y0, 20, 21 - y0, 'b');
    for (var x = 2; x < 22; x++) if (x % 4 < 2) L.px(x, y0, 'i');
    for (var x2 = 3; x2 < 21; x2++) if ((x2 + 2) % 5 < 2) L.px(x2, y0 + 3, 'c');
  }
  function sunny() {
    var p = C(24, 24);
    p.layer(function (L) {
      L.ell(12, 15, 7, 7, 'l');
      L.clear(0, 15, 24, 9);
      L.rect(11, 3, 2, 3, 'l');
      L.pts([[5, 7], [6, 8], [7, 9], [18, 7], [17, 8], [16, 9]], 'l');
      L.rect(2, 13, 3, 1, 'l'); L.rect(19, 13, 3, 1, 'l');
      L.map(function (x, y, k) { return k === 'l' && y >= 13 && L.get(x, y - 1) === 'l' && (x === 6 || x === 17) ? 'y' : undefined; });
      L.edge(['l'], 'y', 1, 0);
    }, 'K');
    p.layer(function (L) {
      sea(L, 15);
      L.pts([[10, 17], [11, 17], [12, 17], [13, 17], [11, 19], [12, 19]], 'l');
    }, 'K');
    return p;
  }
  function withMini(p, mini) { p.layer(function (L) { L.stamp(mini(), 13, 13); }); return p; }
  function windSalt() {
    var p = C(24, 24);
    p.layer(function (L) {
      L.rect(2, 5, 13, 2, 'H'); L.rect(15, 3, 2, 3, 'H'); L.rect(13, 2, 3, 2, 'H');
      L.rect(5, 10, 14, 2, 'F'); L.rect(19, 8, 2, 3, 'F'); L.rect(17, 7, 3, 2, 'F');
      L.hline(2, 9, 6, 'F');
    }, 'K');
    p.layer(function (L) { L.rect(4, 15, 4, 4, 'H'); L.hline(4, 7, 18, 'F'); L.vline(7, 15, 18, 'F'); }, 'K');
    return withMini(p, miniWater);
  }
  function bigWave() {
    var p = C(24, 24);
    p.layer(function (L) {
      L.poly([[2, 19], [2, 12], [4, 7], [8, 3.5], [13, 2.5], [17, 4], [19.5, 7.5], [17, 9], [14, 7.5], [11.5, 9], [10.5, 12], [11.5, 16], [13, 19]], 'b');
      L.edge(['b'], 'n', 1, 0);
      L.edge(['b'], 'i', 0, -1);
      L.pts([[5, 9], [4, 11], [6, 7]], 'c');
      L.rect(2, 17, 10, 3, 'n');
      L.pts([[18, 6], [17, 5]], 'H');
    }, 'K');
    p.layer(function (L) { L.pts([[20, 10], [21, 11], [19, 12]], 'H'); }, 'K');
    return withMini(p, miniFood);
  }
  function coldFog() {
    var p = C(24, 24);
    p.layer(function (L) {
      L.rect(5, 4, 6, 13, 'T'); L.rect(4, 2, 8, 2, 'B');
      [6, 9, 12, 15].forEach(function (y) { L.hline(5, 10, y, 'B'); });
      L.pts([[7, 5], [9, 8], [7, 11], [9, 14]], 'B');
      L.rect(2, 16, 12, 2, 'S');
    }, 'K');
    p.layer(function (L) {
      L.rect(1, 8, 19, 3, 'F'); L.hline(2, 18, 8, 'H');
      L.rect(3, 13, 19, 3, 'F'); L.hline(4, 20, 13, 'H');
    }, 'I');
    return withMini(p, miniFuel);
  }
  function doubleAlert() {
    var p = C(24, 24);
    p.layer(function (L) {
      L.rect(5, 2, 2, 19, 'I'); L.vline(6, 2, 20, 'S');
      L.rect(3, 20, 6, 2, 'S');
    }, 'K');
    p.layer(function (L) {
      L.poly([[7, 3], [19, 6], [7, 9]], 'r'); L.edge(['r'], 'R', 0, 1);
      L.poly([[7, 11], [19, 14], [7, 17]], 'r'); L.edge(['r'], 'R', 0, 1);
    }, 'K');
    p.pts([[10, 5], [11, 6], [10, 13], [11, 14]], 'H');
    return p;
  }

  /* ---------- 集市、出价、出局、获胜 ---------- */
  function market() {
    var p = C(24, 24);
    p.layer(function (L) {
      L.vline(3, 9, 21, 'B'); L.vline(20, 9, 21, 'B');
      L.rect(2, 15, 20, 3, 'T'); L.hline(2, 21, 15, 'P');
      L.rect(3, 18, 18, 3, 'B'); L.hline(3, 20, 19, 'o');
    }, 'K');
    p.layer(function (L) { // 珐琅棚顶
      L.rect(1, 4, 22, 4, 'v');
      for (var x = 1; x < 23; x++) if (Math.floor((x - 1) / 3) % 2 === 1) L.vline(x, 4, 7, 'H');
      for (var x2 = 1; x2 < 23; x2 += 3) { L.px(x2 + 1, 8, L.get(x2 + 1, 7)); }
      L.hline(1, 22, 4, 'h');
    }, 'K');
    p.layer(function (L) { // 筐
      L.poly([[7, 11], [17, 11], [16, 15], [8, 15]], 'g'); L.hline(7, 16, 11, 'y');
      L.px(9, 10, 'b'); L.px(10, 10, 'b'); L.px(12, 10, 'y'); L.px(13, 10, 'y'); L.px(15, 10, 'a');
    }, 'K');
    p.layer(function (L) { L.rect(8, 0, 8, 3, 'G'); L.pts([[10, 1], [11, 1], [13, 1]], 'H'); }, 'K');
    return p;
  }
  function seal() {
    var p = C(24, 24);
    p.layer(function (L) {
      L.poly([[3, 5], [17, 5], [21, 9], [21, 20], [3, 20]], 'W');
      L.bevel(['W'], 'H', 'P');
      L.ring(17.5, 9.5, 1.8, 1.8, 0.9, 'P');
      L.hline(6, 14, 9, 'P'); L.hline(6, 12, 11, 'P');
    }, 'K');
    p.layer(function (L) { L.line(18, 8, 22, 2, 'T'); });
    p.layer(function (L) {
      L.rect(6, 13, 7, 7, 'f'); L.bevel(['f'], 'e', 'o');
      L.pts([[9, 15], [8, 16], [9, 16], [10, 16], [9, 17]], 'o');
    }, 'K');
    return p;
  }
  function outBoat() {
    var p = C(24, 24);
    p.layer(function (L) {
      L.rect(1, 17, 22, 5, 'b');
      for (var x = 1; x < 23; x++) if (x % 5 < 2) L.px(x, 17, 'i');
      L.hline(2, 6, 19, 'i'); L.hline(3, 5, 20, 'c');
    }, 'K');
    p.layer(function (L) {
      L.poly([[6, 14], [21, 14], [18, 18.5], [8, 18.5]], 'B'); L.hline(6, 20, 14, 'T');
      L.rect(10, 10, 3, 4, 'n'); L.ell(11.5, 8.5, 1.6, 1.6, 'P');
      L.vline(17, 6, 13, 'I'); L.rect(16, 4, 3, 3, 'y'); L.px(17, 5, 'l');
    }, 'K');
    return p;
  }
  function key() {
    var p = C(24, 24);
    p.layer(function (L) { // 深青系绳
      L.line(3, 16, 2, 21, 'n'); L.line(4, 16, 6, 22, 'n'); L.px(3, 21, 'b');
    });
    p.layer(function (L) {
      L.ring(6.5, 11.5, 4.5, 4.5, 1.6, 'y');
      L.rect(11, 10, 11, 3, 'y');
      L.rect(16, 13, 2, 3, 'y'); L.rect(19, 13, 2, 5, 'y');
      L.bevel(['y'], 'l', 'g');
    }, 'K');
    return p;
  }
  function moon() {
    var p = C(24, 24);
    p.layer(function (L) {
      L.ell(11, 12, 8, 8, 'l');
      L.ell(15, 9.5, 7, 7, null);
      L.edge(['l'], 'y', 1, 1);
    }, 'K');
    p.layer(function (L) { L.pts([[18, 16], [17, 17], [18, 17], [19, 17], [18, 18]], 'H'); L.pts([[20, 4], [16, 2]], 'H'); }, 'D');
    return p;
  }
  function deck() {
    var p = C(24, 24);
    p.layer(function (L) {
      L.rect(4, 4, 13, 17, 'P');
      L.rect(7, 2, 13, 17, 'W'); L.bevel(['W'], 'H', 'P');
      L.poly([[16, 2], [20, 2], [20, 6]], 'T');
      for (var x = 8; x < 19; x++) L.px(x, 10 + ((x >> 1) % 2), 'c');
      for (var x2 = 8; x2 < 19; x2++) L.px(x2, 13 + ((x2 >> 1) % 2), 'b');
    }, 'K');
    return p;
  }


  /* ---------- 人物 48×48 ---------- */
  function head(p, o) {
    p.layer(function (L) { // 身体
      L.poly([[5, 48], [7, 39], [14, 34.5], [34, 34.5], [41, 39], [43, 48]], o.cloth);
      L.bevel([o.cloth], o.clothHi, o.clothLo);
      if (o.arms) { L.rect(5, 40, 5, 8, 'P'); L.rect(38, 40, 5, 8, 'P'); L.vline(9, 40, 47, 'T'); L.vline(42, 40, 47, 'T'); }
    }, 'K');
    p.layer(function (L) { // 脖子与头
      L.rect(20, 29, 8, 7, 'T');
      L.ell(13.5, 23, 2.2, 3, 'P'); L.ell(34.5, 23, 2.2, 3, 'P');
      L.ell(24, 21, 10.5, 11.5, 'P');
      L.edge(['P'], 'T', 1, 0);
      L.pts([[18, 24], [30, 24]], 'e');
      L.rect(19, 21, 2, 2, 'K'); L.rect(28, 21, 2, 2, 'K'); L.px(19, 21, 'D'); L.px(28, 21, 'D');
      L.px(24, 25, 'T'); L.px(24, 26, 'T');
      if (o.mouth) o.mouth(L); else L.hline(22, 26, 28, 'B');
    }, 'K');
  }
  function portraitYou() {
    var p = C(48, 48);
    head(p, { cloth: 'b', clothHi: 'c', clothLo: 'n' });
    p.layer(function (L) { L.poly([[17, 34], [24, 41], [31, 34]], 'n'); L.pts([[24, 43], [24, 46]], 'y'); }, null);
    p.layer(function (L) { // 空白站务帽
      L.ell(24, 11, 12, 7, 'n'); L.clear(0, 15, 48, 33);
      L.rect(12, 12, 24, 4, 'D'); L.hline(12, 35, 12, 'S');
      L.poly([[11, 16], [37, 16], [39, 19], [9, 19]], 'K'); L.hline(12, 36, 17, 'S');
      L.rect(21, 6, 6, 5, 'P'); L.bevel(['P'], 'W', 'T');
      L.pts([[16, 7], [17, 6], [18, 6]], 'b');
    }, 'K');
    p.layer(function (L) { L.rect(14, 19, 3, 5, 'B'); L.rect(31, 19, 3, 5, 'B'); });
    return p;
  }
  function portraitCareful() { // 芮芽：宽沿油布帽、合起的伞、旧补丁
    var p = C(48, 48);
    head(p, { cloth: 'G', clothHi: 'v', clothLo: 'D', mouth: function (L) { L.hline(22, 25, 28, 'B'); L.px(26, 27, 'B'); } });
    p.layer(function (L) { L.rect(13, 17, 4, 12, 'B'); L.rect(31, 17, 4, 12, 'B'); L.pts([[13, 28], [34, 28]], 'o'); });
    p.layer(function (L) { L.rect(30, 39, 6, 5, 'P'); L.bevel(['P'], 'W', 'T'); L.pts([[30, 39], [32, 39], [34, 39], [35, 41], [35, 43], [31, 43]], 'B'); }, 'K');
    p.layer(function (L) { // 油布帽
      L.ell(24, 16, 19, 4, 'g');
      L.ell(24, 11, 10, 7.5, 'y'); L.rect(14, 11, 20, 5, 'y');
      L.edge(['y'], 'l', 0, -1); L.hline(14, 33, 14, 'o');
      L.edge(['g'], 'o', 0, 1);
    }, 'K');
    p.layer(function (L) { // 合起的伞
      for (var t = 0; t < 22; t++) { var x = 37 - t, y = 23 + t; L.rect(x - 1, y, 3, 1, t > 3 && t < 17 ? 'v' : 'G'); }
      L.line(37, 23, 39, 19, 'I');
      L.pts([[15, 45], [14, 46], [13, 46], [12, 45], [12, 44]], 'B');
      L.edge(['v'], 's', -1, 0);
    }, 'K');
    return p;
  }
  function portraitFuture() { // 岚尺：深蓝高领衣、三折潮表
    var p = C(48, 48);
    head(p, { cloth: 'n', clothHi: 'b', clothLo: 'D', mouth: function (L) { L.hline(23, 25, 28, 'B'); } });
    p.layer(function (L) { L.rect(17, 30, 14, 6, 'n'); L.hline(17, 30, 30, 'b'); L.hline(17, 30, 33, 'D'); }, 'K');
    p.layer(function (L) { // 短发，侧分
      L.ell(24, 13, 11.5, 7.5, 'D'); L.clear(0, 16, 48, 32);
      L.rect(13, 13, 3, 8, 'D'); L.rect(32, 13, 3, 6, 'D');
      L.rect(14, 15, 8, 2, 'D'); L.pts([[22, 15], [23, 15]], 'D');
      L.hline(18, 28, 7, 'S'); L.px(21, 8, 'S');
    }, 'K');
    p.layer(function (L) { L.hline(18, 21, 19, 'D'); L.hline(27, 30, 19, 'D'); L.px(19, 21, 'K'); });
    p.layer(function (L) { // 潮表
      L.rect(25, 35, 18, 12, 'W'); L.vline(31, 35, 46, 'P'); L.vline(37, 35, 46, 'P');
      for (var x = 26; x < 43; x++) { L.px(x, 39 + ((x >> 1) % 2), 'c'); L.px(x, 43 - ((x >> 1) % 2), 'b'); }
      L.hline(26, 42, 36, 'H');
    }, 'K');
    p.layer(function (L) { L.rect(22, 41, 4, 5, 'P'); L.rect(42, 40, 3, 5, 'P'); }, 'K');
    return p;
  }
  function portraitBold() { // 石响：短袖、珊瑚色救生背心、半截船桨
    var p = C(48, 48);
    head(p, { cloth: 'e', clothHi: 'l', clothLo: 'f', arms: true, mouth: function (L) { L.hline(21, 27, 27, 'K'); L.hline(22, 26, 28, 'H'); L.pts([[21, 26], [27, 26]], 'B'); } });
    p.layer(function (L) { L.rect(19, 34, 10, 14, 'W'); L.vline(24, 35, 47, 'P'); L.rect(10, 41, 30, 2, 'H'); L.rect(10, 43, 30, 1, 'F'); }, null);
    p.layer(function (L) { // 乱发 + 头巾
      L.ell(24, 12, 11.5, 7, 'B'); L.clear(0, 16, 48, 32);
      L.pts([[14, 7], [16, 4], [19, 5], [22, 2], [25, 4], [28, 2], [31, 5], [34, 6]], 'B');
      L.poly([[14, 6], [16, 3], [18, 6]], 'B'); L.poly([[21, 4], [23, 1], [25, 4]], 'B'); L.poly([[28, 4], [30, 1], [32, 5]], 'B');
      L.rect(13, 13, 22, 3, 'f'); L.hline(13, 34, 13, 'e');
      L.pts([[16, 8], [20, 6], [27, 7], [31, 9]], 'o');
    }, 'K');
    p.layer(function (L) { // 半截船桨
      L.rect(40, 16, 3, 31, 'T'); L.vline(42, 16, 46, 'B');
      L.ell(41.5, 8, 4, 8, 'T'); L.edge(['T'], 'B', 1, 0); L.vline(41, 3, 13, 'P');
      L.rect(38, 37, 6, 5, 'P');
    }, 'K');
    return p;
  }

  /* ---------- 首页横幅 144×72：邮站山墙、半开卷帘、错位防波堤、两根斜缆绳 ---------- */
  function banner() {
    var p = C(144, 72);
    p.rect(0, 0, 144, 40, 'i');
    p.dither(0, 26, 144, 14, 'H', 0);
    p.rect(0, 36, 144, 4, 'H');
    p.layer(function (L) { L.ell(30, 12, 12, 4, 'H'); L.ell(40, 9, 8, 4, 'H'); L.ell(112, 18, 10, 3, 'H'); }, null);
    p.layer(function (L) { L.ell(14, 41, 14, 5, 's'); L.ell(132, 41, 16, 4, 's'); L.clear(0, 41, 144, 31); }, null);
    p.rect(0, 40, 144, 32, 'b');
    p.rect(0, 58, 144, 14, 'n');
    for (var x = 0; x < 144; x++) {
      if (x % 9 < 3) p.px(x, 44 + (x % 2), 'c');
      if ((x + 4) % 13 < 4) p.px(x, 51, 'i');
      if ((x + 7) % 11 < 3) p.px(x, 62, 'b');
    }
    // 错位防波堤
    [[2, 50, 14], [14, 54, 14], [26, 58, 16], [40, 62, 16], [8, 46, 10]].forEach(function (b) {
      p.layer(function (L) { L.rect(b[0], b[1], b[2], 6, 'I'); L.hline(b[0], b[0] + b[2] - 1, b[1], 'F'); L.hline(b[0], b[0] + b[2] - 1, b[1] + 5, 'S'); L.vline(b[0] + (b[2] >> 1), b[1] + 1, b[1] + 4, 'S'); }, 'K');
    });
    // 木栈台
    p.layer(function (L) {
      L.rect(62, 46, 80, 4, 'T'); L.hline(62, 141, 46, 'P'); L.hline(62, 141, 49, 'B');
      [66, 80, 96, 112, 128, 138].forEach(function (x) { L.rect(x, 50, 3, 14, 'B'); L.vline(x, 50, 63, 'o'); });
    }, 'K');
    // 邮站山墙
    p.layer(function (L) {
      L.rect(78, 20, 50, 26, 'W');
      L.bevel(['W'], 'H', 'P');
      for (var y = 24; y < 46; y += 4) L.hline(79, 126, y, 'P');
    }, 'K');
    p.layer(function (L) {
      L.poly([[74, 21], [103, 5], [132, 21]], 'G');
      L.edge(['G'], 'v', 0, -1);
      L.hline(74, 131, 21, 'D');
    }, 'K');
    p.layer(function (L) { L.ell(103, 14, 4, 4, 'W'); L.ring(103, 14, 4, 4, 1, 'y'); L.vline(103, 12, 14, 'K'); L.hline(103, 104, 14, 'K'); }, 'K');
    // 半开卷帘
    p.layer(function (L) {
      L.rect(84, 28, 24, 18, 'D');
      L.rect(84, 28, 24, 9, 'I');
      for (var y = 29; y < 37; y += 2) L.hline(84, 107, y, 'S');
      L.hline(84, 107, 37, 'K');
      L.rect(88, 40, 6, 6, 'T'); L.rect(97, 41, 5, 5, 'y'); L.hline(88, 93, 40, 'P');
    }, 'K');
    // 珐琅站牌
    p.layer(function (L) { L.rect(111, 26, 14, 8, 'G'); L.hline(112, 123, 27, 'v'); L.pts([[114, 30], [115, 30], [117, 30], [118, 30], [120, 30], [121, 30]], 'H'); L.px(112, 27, 'y'); L.px(123, 32, 'y'); }, 'K');
    p.layer(function (L) { L.rect(113, 37, 8, 7, 'i'); L.rect(116, 37, 1, 7, 'K'); L.hline(113, 120, 40, 'K'); L.px(114, 38, 'H'); }, 'K');
    // 小船与两根斜缆绳
    p.layer(function (L) {
      L.poly([[34, 44], [58, 44], [55, 49], [38, 49]], 'B'); L.hline(34, 57, 44, 'T'); L.hline(37, 55, 47, 'o');
      L.rect(44, 40, 5, 4, 'y'); L.hline(44, 48, 40, 'l');
    }, 'K');
    p.line(56, 44, 66, 46, 'P'); p.line(57, 45, 67, 47, 'B');
    p.line(36, 44, 26, 38, 'P'); p.line(26, 38, 24, 50, 'P');
    p.layer(function (L) { L.rect(64, 43, 3, 3, 'S'); L.rect(23, 48, 3, 3, 'S'); }, 'K');
    // 海鸥
    p.pts([[50, 14], [51, 13], [52, 14], [53, 13], [54, 14], [60, 22], [61, 21], [62, 22], [63, 21], [64, 22]], 'S');
    // 纸面毛边
    for (var i = 0; i < 144; i++) { if (i % 7 === 0 || i % 11 === 3) { p.px(i, 0, null); p.px(i, 71, null); } }
    for (var j = 0; j < 72; j++) { if (j % 5 === 1 || j % 9 === 4) { p.px(0, j, null); p.px(143, j, null); } }
    return p;
  }

  SA.skins.tide = {
    id: 'tide',
    palette: palette,
    assets: {
      water: { kind: 'icon', label: '水·净水壶', draw: water },
      food: { kind: 'icon', label: '粮·燕麦饼', draw: food },
      fuel: { kind: 'icon', label: '炭·炉芯炭', draw: fuel },
      coin: { kind: 'icon', label: '站币', draw: coin },
      life_on: { kind: 'icon', label: '值夜灯（亮）', draw: function () { return lamp(true); } },
      life_off: { kind: 'icon', label: '值夜灯（熄）', draw: function () { return lamp(false); } },
      pack_0: { kind: 'icon', label: '空补给篓', draw: pack(0) },
      pack_2: { kind: 'icon', label: '补给篓·2 份', draw: pack(2) },
      pack_3: { kind: 'icon', label: '补给篓·3 份', draw: pack(3) },
      pack_4: { kind: 'icon', label: '补给篓·4 份', draw: pack(4) },
      w_sunny: { kind: 'icon', label: '晴', draw: sunny },
      w_water: { kind: 'icon', label: '干咸风（水 +1）', draw: windSalt },
      w_food: { kind: 'icon', label: '大浪（粮 +1）', draw: bigWave },
      w_fuel: { kind: 'icon', label: '冷雾（炭 +1）', draw: coldFog },
      w_late: { kind: 'icon', label: '双重潮警（第 18 天起）', draw: doubleAlert },
      market: { kind: 'icon', label: '救急摊', draw: market },
      seal: { kind: 'icon', label: '出价封签', draw: seal },
      gap: { kind: 'icon', label: '缺口空框', draw: function () { return SA.shared.gap(); } },
      discard: { kind: 'icon', label: '过夜弃置', draw: function () { return SA.shared.discard({ a: 'T', hi: 'P', lo: 'B' }, 'I'); } },
      check: { kind: 'icon', label: '补齐', draw: function () { return SA.shared.check(); } },
      pass: { kind: 'icon', label: '放弃出价', draw: function () { return SA.shared.pass(null, 'P', 'T'); } },
      out: { kind: 'icon', label: '出局·小船接走', draw: outBoat },
      win: { kind: 'icon', label: '获胜·黄铜钥匙', draw: key },
      night: { kind: 'icon', label: '夜里结算', draw: moon },
      deck: { kind: 'icon', label: '潮报牌堆', draw: deck },
      face_you: { kind: 'portrait', label: '你·空白站务帽', draw: portraitYou },
      face_careful: { kind: 'portrait', label: '芮芽·谨慎（修伞匠）', draw: portraitCareful },
      face_future: { kind: 'portrait', label: '岚尺·远见（测潮员）', draw: portraitFuture },
      face_bold: { kind: 'portrait', label: '石响·争先（摇橹手）', draw: portraitBold },
      banner: { kind: 'banner', label: '首页横幅·海堤邮站', draw: banner },
      mini_water: { kind: 'mini', label: '小·净水壶', draw: miniWater },
      mini_food: { kind: 'mini', label: '小·燕麦饼', draw: miniFood },
      mini_fuel: { kind: 'mini', label: '小·炉芯炭', draw: miniFuel }
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
