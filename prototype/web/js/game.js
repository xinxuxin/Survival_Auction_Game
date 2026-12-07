/* 示例牌局：写死的一局（配置 52 规则），第 6 天可以真的点：出价、揭晓挑包、集市、夜结都按规则现算。
 * 不接 Swift 引擎；这里只是够样稿用的最小结算。出局与终局两页是同一局后面写死的结果。 */
(function (root) {
  'use strict';
  var SA = root.SA;
  var RES = ['water', 'food', 'fuel'];
  var CAP = 2, SHOP = 5;

  /* 席序：今天（第 6 天）同价先挑的顺序，每天轮换一格 */
  var SEAT = ['careful', 'you', 'future', 'bold'];

  /* 天气：坏天气每累计三次重排一次水粮炭的顺序。第一组 水→粮→炭，第二组 粮→水→炭 */
  var WEATHER = { 1: 'water', 2: 'food', 3: 'sunny', 4: 'fuel', 5: 'food', 6: 'water', 7: 'fuel' };

  var DAY6 = {
    day: 6,
    today: 'water', tomorrow: 'fuel',
    need: { water: 2, food: 1, fuel: 1 },
    needTomorrow: { water: 1, food: 1, fuel: 2 },
    packs: {
      A: { water: 1, food: 1 },
      B: { water: 1, fuel: 1 },
      C: { water: 2, fuel: 1 },
      D: { food: 1, fuel: 1 }
    },
    players: {
      you: { life: 4, money: 22, stock: { water: 0, food: 2, fuel: 0 } },
      careful: { life: 5, money: 7, stock: { water: 0, food: 1, fuel: 1 }, bid: 4, pref: ['C', 'B', 'A', 'D'] },
      future: { life: 4, money: 15, stock: { water: 2, food: 0, fuel: 1 }, bid: 6, pref: ['D', 'A', 'B', 'C'] },
      bold: { life: 3, money: 9, stock: { water: 1, food: 1, fuel: 0 }, bid: 7, pref: ['C', 'B', 'A', 'D'] }
    },
    /* 开局公布：第一副 8 张（7 坏），第二副 9 张（坏牌数开局抽出并公布：5） */
    decks: [
      { name: '第一副', days: '第 1–8 天', cards: 8, bad: 7, usedCards: 6, usedBad: 5 },
      { name: '第二副', days: '第 9–17 天', cards: 9, bad: 5, usedCards: 0, usedBad: 0 }
    ],
    history: [
      { day: 4, w: 'fuel', you: { bid: 5, pack: 'B', got: { water: 1, fuel: 1 }, paid: 5, market: null, lost: 0 }, out: [] },
      { day: 5, w: 'food', you: { bid: 0, pack: null, got: null, paid: 0, market: 'food', lost: 1 }, out: [] }
    ]
  };

  DAY6.seats = SEAT;
  /* Alternate day-six fixture for exercising the same table with two seats. */
  var DUEL = Object.assign({}, DAY6, {
    seats: ['you', 'bold'],
    packs: { A: { water: 2, food: 2 }, B: { water: 2, fuel: 2 } },
    players: { you: DAY6.players.you, bold: Object.assign({}, DAY6.players.bold, { pref: ['B', 'A'] }) }
  });

  function add(a, b) { var o = {}; RES.forEach(function (k) { o[k] = (a[k] || 0) + (b && b[k] || 0); }); return o; }
  function units(p) { return RES.reduce(function (s, k) { return s + (p[k] || 0); }, 0); }

  /* 拿某包后今晚与明晚的后果（给出价页的"若拿到"） */
  function evalPack(stock, pack, need, needT) {
    var have = add(stock, pack || {});
    var short = {}, keep = {}, totalShort = 0, eff = 0, discard = 0;
    RES.forEach(function (k) {
      short[k] = Math.max(0, need[k] - have[k]);
      totalShort += short[k];
      var left = Math.max(0, have[k] - need[k]);
      keep[k] = Math.min(CAP, left);
      discard += Math.max(0, left - CAP);
      eff += Math.min(keep[k], needT[k]);
    });
    return { have: have, short: short, totalShort: totalShort, keep: keep, tomorrowEff: eff, discard: discard };
  }

  /* 揭晓：出价从高到低，同价按席序；0 不进队 */
  function pickQueue(bids, seats) {
    return seats.filter(function (id) { return bids[id] > 0; })
      .sort(function (a, b) { return bids[b] - bids[a] || seats.indexOf(a) - seats.indexOf(b); });
  }
  function tiesIn(bids, seats) {
    var notes = [];
    var q = pickQueue(bids, seats);
    for (var i = 1; i < q.length; i++) if (bids[q[i]] === bids[q[i - 1]]) notes.push([q[i - 1], q[i], bids[q[i]]]);
    return notes;
  }

  function newRound(table) {
    return {
      table: table || DAY6,
      bid: null,          // 草稿：null 表示未填
      sealed: false,
      bids: null,         // 揭晓后四人报价
      queue: [],
      cursor: 0,          // 挑包队列走到第几个
      taken: {},          // 包 → {by, paid}
      recalled: [],       // 无人挑而收回的包
      previewPack: null,   // Optional conditional preview, never a pick
      pickSel: null,      // 挑包阶段你点选的包
      market: {},         // id → {buy: 'water'|null, reason}
      stage: {}           // 动画进度标记
    };
  }

  function seal(r, amount) {
    r.sealed = true;
    r.bids = { you: amount };
    r.table.seats.forEach(function (id) { if (id !== 'you') r.bids[id] = r.table.players[id].bid; });
    r.queue = pickQueue(r.bids, r.table.seats);
    return r;
  }
  function available(r) { return Object.keys(r.table.packs).filter(function (k) { return !r.taken[k]; }); }
  function whoseTurn(r) { return r.queue[r.cursor] || null; }
  function botPick(r, id) {
    var avail = available(r);
    var pk = r.table.players[id].pref.filter(function (k) { return avail.indexOf(k) >= 0; })[0];
    r.taken[pk] = { by: id, paid: r.bids[id] };
    r.cursor++;
    return pk;
  }
  function youPick(r, pk) {
    r.taken[pk] = { by: 'you', paid: r.bids.you };
    r.cursor++;
  }
  function packOf(r, id) {
    for (var k in r.taken) if (r.taken[k].by === id) return k;
    return null;
  }
  function moneyAfterAuction(r, id) {
    var pk = packOf(r, id);
    return r.table.players[id].money - (pk ? r.taken[pk].paid : 0);
  }
  function afterAuction(r, id) {
    var pk = packOf(r, id);
    return evalPack(r.table.players[id].stock, pk ? r.table.packs[pk] : null, r.table.need, r.table.needTomorrow);
  }
  /* 集市资格：今晚还缺且余额 ≥ 5 */
  function marketInfo(r, id) {
    var ev = afterAuction(r, id), money = moneyAfterAuction(r, id);
    var reason = ev.totalShort === 0 ? '已满足' : money < SHOP ? '余额不足' : null;
    return { ev: ev, money: money, can: !reason, reason: reason };
  }
  function botMarket(r, id) {
    var m = marketInfo(r, id);
    if (!m.can) { r.market[id] = { buy: null, reason: m.reason, auto: true }; return; }
    var best = RES.slice().sort(function (a, b) { return m.ev.short[b] - m.ev.short[a]; })[0];
    r.market[id] = { buy: best, reason: null };
  }

  /* 夜里同时结算 */
  function night(r) {
    var out = {};
    r.table.seats.forEach(function (id) {
      var P = r.table.players[id], pk = packOf(r, id);
      var mk = r.market[id] || { buy: null };
      var have = add(add(P.stock, pk ? r.table.packs[pk] : null), mk.buy ? (function () { var o = {}; o[mk.buy] = 1; return o; })() : null);
      var rows = {}, short = 0, sat = 0, disc = 0, eff = 0, keep = {};
      RES.forEach(function (k) {
        var used = Math.min(have[k], r.table.need[k]);
        var s = r.table.need[k] - used;
        var left = have[k] - used;
        var d = Math.max(0, left - CAP);
        keep[k] = left - d;
        rows[k] = { need: r.table.need[k], have: have[k], used: used, short: s, discard: d, keep: keep[k] };
        short += s; sat += used; disc += d; eff += Math.min(keep[k], r.table.needTomorrow[k]);
      });
      var paid = pk ? r.taken[pk].paid : 0;
      out[id] = {
        id: id, bid: r.bids[id], pack: pk, paid: paid, market: mk,
        rows: rows, short: short, satisfied: sat, discard: disc, tomorrowEff: eff,
        lifeBefore: P.life, lifeAfter: P.life - short,
        moneyAfter: P.money - paid - (mk.buy ? SHOP : 0),
        out: P.life - short <= 0
      };
    });
    return out;
  }

  /* 写死的后续：你在第 11 晚出局；芮芽/栗伯第 14 晚出局；第 15–19 天两人对决，第 19 晚同晚全倒 */
  var LATER = {
    youOut: { night: 11, need: { water: 1, food: 2, fuel: 1 }, short: { water: 1, food: 0, fuel: 1 }, lifeBefore: 2, lifeAfter: 0, bid: 0, pack: null, reason: '为了攒钱出价 0，没拿包；集市只补了 1 份粮，仍缺水 1、缺{fuel} 1。' },
    final: {
      night: 19, duelFrom: 15, duelDays: 5,
      winner: 'future',
      timeline: [
        { n: 11, out: ['you'] },
        { n: 14, out: ['careful'] },
        { n: 19, out: ['future', 'bold'], allDown: true }
      ],
      tiebreak: [
        { key: '不截断的剩余体力', future: -1, bold: -2, decided: true },
        { key: '当晚满足的份数', future: 3, bold: 2 },
        { key: '明晚的有效库存', future: 0, bold: 0 },
        { key: '当天的席序', future: '第 2 位', bold: '第 1 位' }
      ]
    }
  };

  SA.game = {
    RES: RES, SEAT: SEAT, CAP: CAP, SHOP: SHOP,
    WEATHER: WEATHER, DAY6: DAY6, DUEL: DUEL, LATER: LATER,
    evalPack: evalPack, pickQueue: pickQueue, tiesIn: tiesIn, units: units,
    newRound: newRound, seal: seal, available: available, whoseTurn: whoseTurn,
    botPick: botPick, youPick: youPick, packOf: packOf,
    moneyAfterAuction: moneyAfterAuction, afterAuction: afterAuction,
    marketInfo: marketInfo, botMarket: botMarket, night: night
  };
})(typeof window !== 'undefined' ? window : globalThis);
