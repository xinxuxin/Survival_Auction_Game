/* 样稿主程序：画面、点击串联、逐拍动画。纯静态，不需要构建。
 * 牌桌由 engine.js 的对局会话驱动：界面只读会话的公开视图和公开事件（table.js 折叠），
 * 不碰封存出价和后天以后的天气。 */
(function () {
  'use strict';
  var SA = window.SA, E = SA.engine, TB = SA.table, RES = TB.RES, SHOP = TB.SHOP;
  var HOLD = 420;            // 两拍之间的停顿（只为看清；每拍本身的动画时长见 CSS）
  var HOLD_REDUCED = 140;
  /* 首局固定种子，挑选方法见 tools/first-seed.mjs：第 1 天缺 1 份、第一个箱子就能补上、
   * 第 1 天没人同价；照提示玩前 4 天不掉生命，第 2 天真的用到集市和同价，第一个出局在第 8 天。 */
  var FIRST_SEED = '12453';
  var DEMO_SEED = '20';      // 调试面板：照新手打法能活到三人桌、对决和第 18 天
  var SAVE_KEY = 'sa.mock.save.v1', COACH_KEY = 'sa.mock.coachDone.v1';
  var NPCS = ['careful', 'future', 'bold'];
  var SLOT = { careful: 'left-top', future: 'right-mid', bold: 'left-bottom' };
  var LETTERS = 'ABCD';

  var mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var st = {
    skin: 'tide', screen: 'home',
    reduceUser: false, guides: true, big: false,
    g: null, fx: null, busy: false, skipping: false, timer: null, hint: null,
    talkActive: {}, talkRecent: {}, talkShown: {},
    tut: 0, tutAns: {}, tutBell: false, tutBuy: false,
    sheet: null, kp: null, back: null, mkSel: null, nightOpen: null, rday: 1,
    resume: false, seedDraft: '', seedMsg: '', debug: null
  };
  function reduced() { return st.reduceUser || mqReduce.matches; }

  /* ---------- 小工具 ---------- */
  function T() { return SA.text[st.skin]; }
  function ic(id, scale, cls, alt) { return SA.art.img(st.skin, id, scale || 1, cls, alt); }
  function rs(k) { return T().res[RES[k]].s; }
  function nm(id) { return T().people[id].name; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function total(xs) { return TB.total(xs); }
  function face(id, size, out) {
    return '<span class="face c' + size + ' p-' + id + '" title="' + esc(nm(id)) + '">' + ic('face_' + id + (out ? '_out' : ''), 1, '', '') + '</span>';
  }
  function lamps(n, max, cls) {
    var h = '<span class="lamps ' + (cls || '') + '" role="img" aria-label="' + T().life + ' ' + Math.max(n, 0) + ' / ' + max + '">';
    for (var i = 0; i < max; i++) h += ic(i < n ? 'life_on' : 'life_off', 1, '', '');
    return h + '</span>';
  }
  function resList(arr, sep) {
    return [0, 1, 2].filter(function (k) { return arr[k] > 0; }).map(function (k) { return rs(k) + ' ' + arr[k]; }).join(sep || '、');
  }
  function shortText(short) { var s = resList(short); return s ? '缺' + s : ''; }
  function statusBar() { return '<div class="status"><span>9:41</span><span>●●●● <span class="bat"></span></span></div>'; }
  function wKey(card) { return card.hazard === null ? 'sunny' : card.hard ? 'late' : RES[card.hazard]; }
  function weatherName(card) { return T().weather[wKey(card)]; }

  /* ---------- 存档：种子 + 你的动作序列，读回时重放 ---------- */
  function store() { try { return window.localStorage || null; } catch (e) { return null; } }
  function readJSON(key) { var s = store(); try { return s ? JSON.parse(s.getItem(key)) : null; } catch (e) { return null; } }
  function writeJSON(key, v) {
    var s = store();
    try { if (s) { if (v === null) s.removeItem(key); else s.setItem(key, JSON.stringify(v)); } } catch (e) { /* 存不了就算了 */ }
  }
  function validSave() {
    var sv = readJSON(SAVE_KEY);
    if (!sv || sv.v !== 1 || !Array.isArray(sv.actions) || typeof sv.seed !== 'string') return null;
    try {
      var s = E.newGame({ seed: sv.seed, humanSeat: sv.humanSeat || 0 });
      sv.actions.forEach(function (a) { s.submit(a); });
      if (s.result || !s.waitingForHuman) throw new Error('finished');
      return sv;
    } catch (e) {
      writeJSON(SAVE_KEY, null);
      return null;
    }
  }
  function save() {
    var g = st.g;
    if (!g || g.ephemeral) return;
    if (g.session.result) { writeJSON(SAVE_KEY, null); st.resume = false; return; }
    var c = g.coach;
    writeJSON(SAVE_KEY, { v: 1, seed: g.seed, humanSeat: g.humanSeat, actions: g.actions,
      coach: { on: c.on, step: c.step, tips: c.tips, said: c.said, seen: c.seen, tip: null } });
    st.resume = true;
  }
  function randomSeed() {
    var a = new Uint32Array(1);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(a);
    else a[0] = Math.floor(Math.random() * 4294967296);
    return String(a[0] % 99999999 + 1);
  }

  /* ---------- 对局：会话 + 公开事件队列 ---------- */
  var STEPS = ['need', 'bid', 'pick', 'market', 'night'];
  function startGame(o) {
    clearTimeout(st.timer); st.busy = false; st.fx = null;
    st.sheet = null; st.kp = null; st.mkSel = null; st.nightOpen = null; resetTalk();
    var c = o.coach && typeof o.coach === 'object' ? o.coach : null;
    var g = st.g = {
      seed: String(o.seed), humanSeat: o.humanSeat || 0, actions: [], q: [],
      bid: null, preview: null, pickSel: null, lastPick: null, nightStage: 0,
      pause: null, allow: null, auto: false, ephemeral: !!o.ephemeral,
      coach: c ? { on: !!c.on, step: c.step | 0, tips: c.tips || {}, said: c.said || {}, seen: !!c.seen, tip: null } :
        { on: !!o.coach, step: o.coach ? 0 : STEPS.length, tips: {}, said: {}, seen: false, tip: null }
    };
    g.session = E.newGame({ seed: g.seed, humanSeat: g.humanSeat });
    g.t = TB.initial(g.humanSeat);
    (o.actions || []).forEach(function (a) { g.session.submit(a); g.actions.push(a); });
    g.q = g.session.events;
    st.screen = 'day';
    g.allow = 'all'; st.skipping = true;
    pump();
    st.skipping = false; g.allow = null;
    save();
  }
  function me() { return st.g.t.players[st.g.humanSeat]; }
  function humanOut() { return me().outDay !== null; }
  function idOf(seat) {
    var h = st.g.humanSeat;
    if (seat === h) return 'you';
    return NPCS[[0, 1, 2, 3].filter(function (s) { return s !== h; }).indexOf(seat)];
  }
  function oppSeats() {
    var h = st.g.humanSeat;
    return st.g.t.seatOrder.filter(function (s) { return s !== h; }).sort(function (a, b) { return a - b; });
  }
  function waiting(phase) {
    var g = st.g;
    return !!g && !st.busy && !g.q.length && g.session.waitingForHuman && g.session.view.phase === phase;
  }
  function picking() { return st.screen === 'reveal' && waiting('picking'); }
  function marketOpen() { return waiting('market'); }
  function revealDone() { return st.screen === 'reveal' && !st.busy && (marketOpen() || st.g.pause === 'toNight'); }

  /* 在哪些事件前停下等你点：夜里结算前（你没在集市操作时）、新的一天前、终局前。 */
  function pauseBefore(e) {
    var g = st.g;
    if (g.allow === 'all') return null;
    var out = humanOut();
    if (e.type === 'dayStarted' && e.day > 1) return (g.allow === 'day' || g.auto) && !out ? null : 'nextDay';
    if (e.type === 'nightSettled' && st.screen !== 'night') return g.allow === 'night' || g.auto ? null : 'toNight';
    if ((e.type === 'allDownWinner' || e.type === 'gameEnded') && st.screen === 'night') return g.allow === 'final' ? null : 'end';
    return null;
  }

  /* 一条公开事件 → 折叠进公开牌桌；需要让人看清的返回一拍 {fx, ms} */
  function apply(e) {
    var g = st.g, t = g.t, h = g.humanSeat;
    if (e.synthetic) return e.run();
    switch (e.type) {
      case 'dayStarted':
        TB.fold(t, e);
        if (g.allow === 'day') g.allow = null;
        g.pause = null; g.bid = null; g.preview = null; g.pickSel = null; g.lastPick = null; g.nightStage = 0;
        st.mkSel = null; st.sheet = null; clearTalk(); st.talkShown = {};
        st.screen = 'day';
        return null;
      case 'bidSealed':
        TB.fold(t, e);
        if (e.seat !== h) return null;
        st.screen = 'reveal'; say('seal');
        return { fx: 'seal', ms: 100 };
      case 'bidsRevealed':
        TB.fold(t, e); st.screen = 'reveal'; say('reveal');
        return { fx: 'reveal', ms: 200 };
      case 'lotPicked':
        TB.fold(t, e); g.lastPick = e.lot;
        if (e.seat === h) g.pickSel = null;
        return { fx: 'pick', ms: 160 };
      case 'lotsDiscarded':
        TB.fold(t, e);
        return { fx: 'recall', ms: 120 };
      case 'nightSettled': {
        // 四人同时结算：先翻到夜景，下一拍再一起亮出结果
        var batch = [e];
        while (g.q.length && g.q[0].type === 'nightSettled') batch.push(g.q.shift());
        if (g.allow === 'night') g.allow = null;
        g.pause = null; clearTalk(); st.sheet = null; st.screen = 'night'; g.nightStage = 1; st.nightOpen = null;
        var steps = [{ synthetic: true, run: function () {
          batch.forEach(function (x) { TB.fold(t, x); });
          g.nightStage = 2;
          return { fx: 'nuse', ms: 320 };
        } }];
        if (batch.some(function (x) { return x.report.discarded > 0; })) {
          steps.push({ synthetic: true, run: function () { g.nightStage = 3; return { fx: 'ndisc', ms: 200 }; } });
        }
        g.q = steps.concat(g.q);
        return { fx: 'nopen', ms: 120 };
      }
      case 'playerEliminated':
        TB.fold(t, e); g.nightStage = 4;
        return { fx: 'nout', ms: 250 };
      case 'gameEnded':
        TB.fold(t, e); g.allow = null; g.pause = null; st.screen = 'final';
        return null;
      default:
        TB.fold(t, e);
        return null;
    }
  }

  function pump() {
    clearTimeout(st.timer); st.timer = null;
    var g = st.g;
    if (!g) return;
    while (g.q.length) {
      var e = g.q[0];
      var why = e.synthetic ? null : pauseBefore(e);
      if (why) { g.pause = why; break; }
      g.q.shift();
      var beat = apply(e);
      if (beat && !st.skipping) {
        st.busy = true; st.fx = beat.fx;
        render();
        st.timer = setTimeout(pump, reduced() ? Math.min(beat.ms, 100) + HOLD_REDUCED : beat.ms + HOLD);
        return;
      }
    }
    st.busy = false; st.fx = null;
    settle();
    if (!st.skipping) render();
  }
  function skip() { st.skipping = true; pump(); st.skipping = false; render(); }
  function settle() {
    var g = st.g, s = g.session;
    if (g.pause === 'nextDay' || g.pause === 'end') { g.nightStage = 4; say('night'); }
    if (!g.q.length && s.waitingForHuman) {
      g.pause = null;
      var v = s.view;
      verify(v);
      if (v.phase === 'bidding') { st.screen = 'day'; say('morning'); }
      else if (v.phase === 'picking') st.screen = 'reveal';
      else if (v.phase === 'market' && st.screen !== 'market') st.screen = 'reveal';
    }
    save();
  }
  /* 折叠出来的公开状态必须和会话给你的视图一致 */
  function verify(v) {
    var p = me();
    if (v.day !== st.g.t.day || v.cash !== p.cash || v.life !== p.life || v.stock.join() !== p.stock.join()) {
      console.error('公开事件折叠与视图不一致', JSON.stringify({ day: v.day, cash: v.cash, life: v.life, stock: v.stock }), JSON.stringify(p));
    }
  }
  function submit(action) {
    var g = st.g;
    if (!g || st.busy || g.q.length || !g.session.waitingForHuman) return false;
    var delta;
    try { delta = g.session.submit(action, g.session.eventCount); } catch (err) { console.error('引擎拒绝了这个动作：' + (err.code || err.message)); return false; }
    g.actions.push(action);
    g.q = g.q.concat(delta);
    save();
    pump();
    return true;
  }

  /* ---------- 首局引导：一只小手 + 一行提示 ---------- */
  var TIP_TEXT = {
    tie: '同价按今天座次先挑',
    discard: '每类过夜最多留 2 份',
    late: '第 18 天起每晚要 5 份',
    allDown: '同晚全倒先比生命值'
  };
  function tiedSeats() {
    var t = st.g.t;
    if (!t.bids) return [];
    return t.pickOrder.filter(function (s) {
      return t.pickOrder.some(function (o) { return o !== s && t.bids[o] === t.bids[s]; });
    });
  }
  function discarders() {
    var t = st.g.t;
    return t.seatOrder.filter(function (s) { return t.reports[s] && t.reports[s].discarded > 0; });
  }
  function coachTick() {
    var g = st.g, c = g && g.coach;
    if (!c || !c.on || st.busy) return;
    var t = g.t;
    if (STEPS[c.step] === 'pick' && revealDone()) c.step++;          // 今天没出价，没得挑
    if (STEPS[c.step] === 'market' && revealDone() && g.pause === 'toNight') c.step++; // 不缺或钱不够：跳过集市这步
    if (st.screen === 'night' && c.step >= 2 && c.step < 4) c.step = 4;
    if (c.tip) return;
    var tip = null;
    if (!c.tips.tie && st.screen === 'reveal' && tiedSeats().length) tip = 'tie';
    else if (!c.tips.discard && st.screen === 'night' && g.nightStage >= 2 && discarders().length) tip = 'discard';
    else if (!c.tips.duel && st.screen === 'day' && oppSeats().length === 1) tip = 'duel';
    else if (!c.tips.late && st.screen === 'day' && t.today && t.today.hard) tip = 'late';
    else if (!c.tips.allDown && st.screen === 'final' && t.result && t.result.allDown) tip = 'allDown';
    if (tip) { c.tips[tip] = true; c.tip = tip; }
  }
  function bestFor(candidates) {
    var t = st.g.t;
    return TB.bestLot(me().stock, t.lots, candidates, t.need, t.needTomorrow);
  }
  function tipHint(key) {
    var g = st.g, t = g.t, h = g.humanSeat;
    if (key === 'tie') {
      var mine = tiedSeats().indexOf(h) >= 0 && picking();
      return { text: TIP_TEXT.tie, target: mine ? '[data-act="ties"]' : '.npc-bid.tied', look: true };
    }
    if (key === 'discard') {
      var d = discarders();
      return { text: TIP_TEXT.discard, target: d.indexOf(h) >= 0 ? '.supply-row.keep .stock-slots' : '[data-npc="' + idOf(d[0]) + '"] .npc-stats', look: true };
    }
    if (key === 'duel') return { text: t.day < 18 ? '只剩两人：箱子更大' : '只剩两人：只摆两箱', target: '.pack-row', look: true };
    if (key === 'late') return { text: TIP_TEXT.late, target: '.supply-row.need .gap-slots', look: true };
    return { text: TIP_TEXT.allDown, target: '.final-card', look: true };
  }
  function coachHint() {
    var g = st.g, c = g && g.coach;
    if (!c || !c.on || st.busy || st.sheet || st.kp !== null) return null;
    if (c.tip) return tipHint(c.tip);
    var t = g.t;
    switch (STEPS[c.step]) {
      case 'need':
        return st.screen === 'day' ? { text: '先看今晚还缺什么', target: '.supply-row.need .gap-slots', look: true } : null;
      case 'bid':
        if (st.screen !== 'day') return null;
        if (g.preview === null) return { text: '点箱子看能补什么', target: '[data-act="previewPack"][data-arg="' + bestFor(t.lots.map(function (_, i) { return i; })) + '"]' };
        var aim = Math.min(me().cash, 3);
        if (!aim) return { text: '没钱出价，点不出价', target: '[data-act="pass"]' };
        if (!g.bid || g.bid < aim) return { text: '点 + 加到 ' + aim + ' 块', target: '[data-act="step"][data-arg="1"]' };
        return { text: '满意就提交出价', target: '[data-act="seal"]' };
      case 'pick':
        if (!picking()) return null;
        if (g.pickSel === null) return { text: '轮到你：点个箱子', target: '[data-act="pickSel"][data-arg="' + bestFor(g.session.view.availableLots) + '"]' };
        return { text: '点确认，拿走箱子', target: '[data-act="pick"]' };
      case 'market':
        if (st.screen === 'reveal' && marketOpen()) return { text: '钱够，去集市补缺', target: '[data-act="goMarket"]' };
        if (st.screen === 'market') return { text: '花 5 块补 1 份', target: '[data-act="buy"]' };
        return null;
      case 'night':
        if (st.screen !== 'night' || g.nightStage < 4) return null;
        if (!c.seen) return { text: '看今晚掉了几点生命', target: '.night-scene', look: true };
        return { text: '看完了，点这里继续', target: '[data-act="nextDay"], [data-act="toOut"], [data-act="toFinal"]' };
    }
    return null;
  }
  function coachDone() { writeJSON(COACH_KEY, 1); }
  function coachAdvance(from) {
    var c = st.g && st.g.coach;
    if (!c || !c.on || STEPS[c.step] !== from) return;
    c.step++;
    if (c.step >= STEPS.length) coachDone();
  }
  function placeHand() {
    var old = scr.querySelector('.coach-hand');
    if (old) old.remove();
    var hint = st.hint;
    if (!hint) return;
    var el = scr.querySelector(hint.target);
    if (!el) return;
    el.classList.add('coach-target');
    var hand = document.createElement('div');
    hand.setAttribute('aria-hidden', 'true');
    hand.dataset.target = hint.target;
    hand.innerHTML = ic('hand', 2, '', '');
    scr.appendChild(hand);
    positionHand(hand, el);
  }
  function positionHand(hand, el) {
    var r = el.getBoundingClientRect(), s = scr.getBoundingClientRect();
    var cx = r.left - s.left + r.width / 2, cy = r.top - s.top + r.height / 2;
    var dir = el.closest('.hdr') ? 'left' : cy < s.height * 0.42 ? 'up' : 'down';
    hand.className = 'coach-hand ' + dir;
    var x = dir === 'left' ? r.right - s.left - 4 : cx - 20;
    var y = dir === 'left' ? cy - 24 : dir === 'up' ? r.bottom - s.top - 8 : r.top - s.top - 40;
    hand.style.left = Math.max(0, Math.min(345, x)) + 'px';
    hand.style.top = y + 'px';
  }

  /* ---------- 画面 ---------- */
  var S = {};

  S.home = function () {
    var t = T(), ppl = ['you', 'careful', 'future', 'bold'];
    return {
      hdr: '<div class="title">' + t.title + '<small>生存拍卖 · 4 人 · 最后一人获胜</small></div><div class="grow"></div>' +
        '<button class="ibtn box" data-act="settings" aria-label="设置">设置</button>',
      body:
        '<div class="banner">' + ic('banner', 2, '', t.title + '首页插画') + '</div>' +
        '<p class="tagline">' + t.tagline + '</p>' +
        '<p class="home-goal">凑齐今晚的补给，撑到最后</p>' +
        '<div class="people">' + ppl.map(function (id) {
          return '<div class="person card riv">' + ic('face_' + id, 1, '', '') + '<b>' + nm(id) + '</b></div>';
        }).join('') + '</div>',
      ftr: '<button class="btn" data-act="start">开始</button>' +
        '<div class="row">' + (st.resume ? '<button class="btn sec slim" data-act="resume">继续</button>' : '') +
        '<button class="btn sec slim" data-act="rules">规则</button></div>'
    };
  };

  /* Real holdings never change during a preview. The ghost slots show a
   * conditional pick; the dashed life cells show the lights it would cost. */
  function items(values, decorate) {
    var h = '';
    [0, 1, 2].forEach(function (k) {
      for (var i = 0; i < (values[k] || 0); i++) h += ic(RES[k], 1, decorate ? decorate(k, i) : '', '');
    });
    return h;
  }
  function stockSlots(values) {
    return '<span class="stock-slots" role="img" aria-label="' + (resList(values) || '没有物资') + '">' +
      (items(values) || '<span aria-hidden="true">—</span>') + '</span>';
  }
  function gaps(base, after) {
    var h = '';
    [0, 1, 2].forEach(function (k) {
      for (var i = 0; i < base[k]; i++) {
        var ghost = after && i >= after[k];
        h += '<span class="gap-slot ' + (ghost ? 'ghost' : 'empty') + '">' + ic(RES[k], 1, '', '') + '</span>';
      }
    });
    return '<span class="gap-slots" role="img" aria-label="' + (after ? '预览：' : '') +
      (shortText(after || base) || '今晚够用') + '">' + (h || ic('check', 1, '', '')) + '</span>';
  }
  function lifeSlots(life, projected, large, animateFrom) {
    var shown = Math.max(0, projected === undefined ? life : projected);
    var h = '<span class="life-slots' + (large ? ' large' : '') + '" role="img" aria-label="生命值 ' +
      (projected === undefined ? '' : '预计 ') + shown + ' / 5">';
    for (var i = 0; i < 5; i++) {
      var ghost = projected !== undefined && i >= shown && i < life;
      var animate = i >= shown && i < animateFrom;
      h += '<span class="life-slot' + (ghost ? ' ghost' : '') + (animate ? ' extinguish' : '') + '">' +
        ic(i < shown || ghost ? 'life_on' : 'life_off', 1, '', '') + (animate ? ic('life_on', 1, 'fading-light', '') : '') + '</span>';
    }
    return h + '</span>';
  }
  function purse(money, cls) {
    return '<span class="cash ' + (cls || '') + '" role="img" aria-label="' + (cls ? '预计剩余 ' : '可用 ') + money + ' 块">' +
      ic('purse_open', 1, '', '') + '<b>' + money + '</b></span>';
  }
  function previewEval() {
    var g = st.g, t = g.t;
    var lot = st.screen === 'day' && g.bid !== 0 ? g.preview : picking() ? g.pickSel : null;
    return lot === null ? null : TB.evalLot(me().stock, t.lots[lot], t.need, t.needTomorrow);
  }
  function instructionLine(text) {
    var hint = st.hint;
    if (!hint) return '<p class="table-instruction" role="heading" aria-level="2">' + esc(text) + '</p>';
    return '<div class="table-instruction coach" role="note"><span class="coach-text">' + esc(hint.text) + '</span>' +
      (hint.look ? '<button class="ibtn coach-ok" data-act="coachNext">知道了</button>' : '') +
      '<button class="ibtn coach-skip" data-act="coachSkip">跳过引导</button></div>';
  }
  function tableHeader(instruction) {
    var g = st.g, t = g.t, P = me(), rep = t.reports[g.humanSeat];
    var settled = st.screen === 'night' && g.nightStage >= 2 && rep;
    var preview = previewEval();
    return '<div class="table-top"><div class="day-plaque" aria-label="第 ' + t.day + ' 天">第<b>' + t.day + '</b>天</div>' +
      '<div class="life-hud"><span class="hud-label">生命值</span>' +
      lifeSlots(P.life, preview ? P.life - preview.totalShort : undefined, false, settled && st.fx === 'nuse' ? rep.lifeBefore : undefined) + '</div>' +
      purse(P.cash) + '<span class="grow"></span>' +
      '<button class="ibtn forecast" data-act="weather"' + (st.busy ? ' disabled' : '') + '>预报</button></div>' +
      '<div class="supply card"><div class="supply-row ' + (settled ? 'keep' : 'have') + '"><span class="hud-label">' + (settled ? '留到明天' : '你现在有') + '</span>' +
      stockSlots(P.stock) + '<button class="ibtn" data-act="menu"' + (st.busy ? ' disabled' : '') + '>菜单</button></div>' +
      (settled ? '' : '<div class="supply-row need"><span class="hud-label">今晚还缺</span>' + gaps(TB.missing(P.stock, t.need), preview && preview.short) + '</div>') +
      '</div>' + instructionLine(instruction);
  }

  /* Speech takes separate grid slots; it never overlays cards, seats or controls. */
  var TALK_MS = 2500;
  var TALK_ORDER = ['morning', 'seal', 'reveal', 'night', 'market'];
  function npcSlot(seat, seats) { return seats.length === 1 ? 'left-mid' : SLOT[idOf(seat)]; }
  function say(phase) {
    var g = st.g;
    if (!g || st.talkShown[phase]) return;
    st.talkShown[phase] = true;
    var t = g.t, seats = oppSeats().filter(function (s) { return t.players[s].outDay === null || phase === 'night'; });
    if (!seats.length) return;
    var seat = seats[TALK_ORDER.indexOf(phase) % seats.length];
    if (phase === 'night') seat = seats.filter(function (s) { return t.reports[s] && t.reports[s].shortage > 0; })[0] || seat;
    var id = idOf(seat), c = g.coach, rules = SA.dialogue[st.skin].rules;
    if (c.on && !c.said[phase] && rules[phase]) {
      c.said[phase] = true;
      st.talkRecent[id] = { rule: phase };
    } else {
      var options = SA.dialogue[st.skin][id][phase], data = {};
      if (phase === 'reveal') data.mybid = t.bids ? t.bids[seat] : '';
      if (phase === 'night') data.life = Math.max(0, t.players[seat].life);
      st.talkRecent[id] = { phase: phase, index: Math.floor(Math.random() * options.length), data: data };
    }
    showTalk(id);
  }
  function hideTalk(id) {
    if (!st.talkActive[id]) return;
    clearTimeout(st.talkActive[id].timer);
    delete st.talkActive[id];
  }
  function clearTalk() { Object.keys(st.talkActive).forEach(hideTalk); }
  function resetTalk() { clearTalk(); st.talkRecent = {}; st.talkShown = {}; }
  function showTalk(id) {
    if (!st.talkRecent[id]) return;
    hideTalk(id);
    var active = Object.keys(st.talkActive);
    if (active.length >= 2) hideTalk(active[0]);
    var ticket = st.talkActive[id] = {};
    ticket.timer = setTimeout(function () {
      if (st.talkActive[id] !== ticket) return;
      hideTalk(id);
      syncTalk();
    }, TALK_MS);
  }
  function lineText(id) {
    var line = st.talkRecent[id], d = SA.dialogue[st.skin];
    return line.rule ? d.rules[line.rule] : SA.fmt(d[id][line.phase][line.index], line.data);
  }
  function bubble(id) {
    if (!st.talkActive[id]) return '';
    return '<span class="bubble' + (st.talkRecent[id].rule ? ' rule' : '') + '">' + esc(lineText(id)) + '</span>';
  }
  function syncTalk() {
    scr.querySelectorAll('.talk-slot').forEach(function (el) {
      el.innerHTML = bubble(el.dataset.speaker);
    });
  }
  function npcCard(seat, pos) {
    var g = st.g, t = g.t, id = idOf(seat), p = t.players[seat];
    var rep = st.screen === 'night' && g.nightStage >= 2 && t.reports[seat];
    var lot = t.takenBy.indexOf(seat);
    var tied = tiedSeats().indexOf(seat) >= 0;
    var bid = t.bids ? ic('coin', 1, '', '出价') + '<b>' + t.bids[seat] + '</b>' :
      t.sealed[seat] ? ic('purse_closed', 1, '', '已提交') : ic('thinking', 1, '', '思考中');
    return '<article class="npc card ' + pos + '" data-npc="' + id + '">' +
      '<button class="npc-face" data-act="talk" data-arg="' + id + '" aria-label="重看' + nm(id) + '最近一句"' + (st.talkRecent[id] ? '' : ' disabled') + '>' + face(id, 40, p.outDay !== null) + '</button>' +
      '<b class="npc-name">' + nm(id) + '</b>' +
      '<div class="npc-stats">' + lifeSlots(p.life) + purse(p.cash) + '</div>' +
      '<div class="npc-status"><span class="npc-bid' + (tied ? ' tied' : '') + (st.fx === 'reveal' ? ' a-reveal' : st.fx === 'seal' ? ' a-seal' : '') + '">' + bid + '</span>' +
      (lot >= 0 ? '<span class="npc-pick">' + ic('pack_' + Math.min(4, total(t.lots[lot])), 1, '', '拿到：' + resList(t.lots[lot])) + '</span>' : '') +
      (rep ? '<span class="npc-loss" aria-label="' + (rep.shortage ? '生命值减少 ' + rep.shortage : '生命值没掉') + '">' + (rep.shortage ? '−' + rep.shortage : ic('check', 1, '', '')) + '</span>' : '') + '</div></article>';
  }
  function packCard(i) {
    var g = st.g, t = g.t, by = t.takenBy[i], taken = by !== null && by !== undefined, recalled = t.discarded.indexOf(i) >= 0;
    var act = st.screen === 'day' ? 'previewPack' : picking() && !taken ? 'pickSel' : '';
    var selected = act === 'previewPack' ? g.preview === i : act === 'pickSel' && g.pickSel === i;
    var units = t.lots[i], miss = TB.missing(me().stock, t.need);
    var label = '箱子 ' + LETTERS[i] + '：' + resList(units) + (taken ? '，' + nm(idOf(by)) + '已拿走' : recalled ? '，已收回' : '');
    var tag = act ? 'button' : 'div';
    return '<' + tag + ' class="table-pack' + (selected ? ' sel' : '') + (taken || recalled ? ' gone' : '') + (recalled && st.fx === 'recall' ? ' a-recall' : '') + '"' +
      (act ? ' data-act="' + act + '" data-arg="' + i + '" aria-pressed="' + selected + '"' : ' role="img"') + ' aria-label="' + esc(label) + '">' +
      '<span class="pack-items">' + items(units, function (k, j) { return act && g.bid !== 0 && j < miss[k] ? 'helps' : ''; }) + '</span>' +
      (taken ? '<span class="pack-owner' + (st.fx === 'pick' && g.lastPick === i ? ' a-pick' : '') + '">' + face(idOf(by), 40) + '</span>' : '') +
      (selected ? '<span class="pack-check">' + ic('check', 1, '', '') + '</span>' : '') + '</' + tag + '>';
  }
  function packs() {
    var n = st.g.t.lots.length, idx = [];
    for (var i = 0; i < n; i++) idx.push(i);
    return '<div class="pack-row pack-row-one">' + idx.slice(0, 2).map(packCard).join('') + '</div>' +
      (n > 2 ? '<div class="pack-row pack-row-two">' + idx.slice(2).map(packCard).join('') + '</div>' : '');
  }
  function board(instruction, center, dock) {
    var seats = oppSeats();
    return {
      cls: 'table' + (st.screen === 'night' ? ' night' : ''),
      hdr: tableHeader(instruction),
      body: '<div class="board' + (seats.length === 1 ? ' two-packs' : '') + '">' + seats.map(function (s) {
        var pos = npcSlot(s, seats), id = idOf(s);
        return npcCard(s, pos) + '<div class="talk-slot ' + pos + '" data-speaker="' + id + '" aria-live="polite">' + bubble(id) + '</div>';
      }).join('') + center + '</div>',
      ftr: dock
    };
  }
  function bidPreview(bid) {
    var before = TB.missing(me().stock, st.g.t.need), ev = bid === 0 ? null : previewEval();
    return '<div class="dock-preview">' + purse(me().cash - bid, bid ? 'projected' : '') + gaps(before, ev && ev.short) + '</div>';
  }
  function coins(bid) {
    var h = '';
    for (var i = 0; i < Math.min(bid, 24); i++) h += ic('coin', 1, '', '');
    return '<span class="coin-pile" aria-hidden="true">' + h + '</span>';
  }
  var skipDock = '<button class="btn sec" data-act="skip">跳过动画</button>';
  S.day = function () {
    var g = st.g, bid = g.bid, max = me().cash;
    return board(bid === 0 ? '零出价不挑箱' : g.preview !== null ? '价高先挑，拿到才付' : '点箱子看能补什么', packs(),
      '<div class="bid-panel card"><div class="stepper"><button class="sbtn" data-act="step" data-arg="-1" aria-label="减 1"' + (!bid ? ' disabled' : '') + '>−</button>' +
      '<button class="val" data-act="keypad" aria-label="出价 ' + (bid === null ? '未填' : bid) + '，点开数字键盘"><b>' + (bid === null ? '—' : bid) + '</b>' + coins(bid || 0) + '<span aria-hidden="true">▦</span></button>' +
      '<button class="sbtn" data-act="step" data-arg="1" aria-label="加 1"' + (bid === max ? ' disabled' : '') + '>+</button></div>' +
      bidPreview(bid || 0) + '<div class="row"><button class="btn sec slim" data-act="pass">今天不出价</button>' +
      '<button class="btn" data-act="seal"' + (bid === null || bid === 0 ? ' disabled' : '') + '>提交出价' + (bid ? ' ' + bid : '') + '</button></div></div>');
  };
  function tieButton() {
    var t = st.g.t, h = st.g.humanSeat;
    var peers = t.pickOrder.filter(function (s) { return s !== h && t.bids[s] === t.bids[h]; });
    if (!t.bids[h] || !peers.length) return '';
    return '<button class="ibtn" data-act="ties">为什么' + (t.pickOrder.indexOf(h) < t.pickOrder.indexOf(peers[0]) ? '我先' : '同价还要等') + '？</button>';
  }
  S.reveal = function () {
    var g = st.g, t = g.t, h = g.humanSeat, instruction, dock;
    if (picking()) {
      var sel = g.pickSel, mine = t.bids[h];
      instruction = '轮到你了';
      dock = '<div class="reveal-extra">' + (sel !== null ? bidPreview(mine) : '<span class="cash">' + ic('coin', 1, '', '你的出价') + mine + '</span>') + tieButton() + '</div>' +
        '<button class="btn" data-act="pick"' + (sel !== null ? ' aria-label="确认拿箱子 ' + LETTERS[sel] + '，付 ' + mine + ' 块"' : ' disabled') + '>' +
        (sel !== null ? '确认拿箱 · 付 ' + mine + ' 块' : '先点一个箱子') + '</button>';
    } else if (revealDone()) {
      if (marketOpen()) {
        instruction = t.bids[h] ? '挑完了，去集市补缺' : '今天不挑箱，可去集市';
        dock = '<button class="btn" data-act="goMarket">去集市补缺</button>';
      } else {
        var auto = t.market[h] && t.market[h].automatic;
        instruction = auto === 'cannotAfford' ? '钱不够买' : '今晚已经够用';
        dock = '<button class="btn" data-act="toNight">看夜里结果</button>';
      }
    } else {
      var next = t.bids ? t.pickOrder[t.picked] : undefined;
      instruction = !t.bids ? '出价已提交' : next !== undefined && next !== h ? '等' + nm(idOf(next)) + '先挑' : '正在公布出价';
      dock = skipDock;
    }
    return board(instruction, packs(), dock);
  };
  S.market = function () {
    var P = me(), miss = TB.missing(P.stock, st.g.t.need), open = marketOpen();
    var can = open && P.cash >= SHOP && total(miss) > 0;
    var eligible = [0, 1, 2].filter(function (k) { return miss[k] > 0; });
    var sel = eligible.indexOf(st.mkSel) >= 0 ? st.mkSel : eligible[0];
    var center = '';
    if (can) {
      var options = eligible.map(function (k) {
        return eligible.length === 1 ? ic(RES[k], 2, '', rs(k)) : '<button class="ibtn market-item" data-act="mkSel" data-arg="' + k + '" aria-pressed="' + (sel === k) + '" aria-label="' + rs(k) + '">' + ic(RES[k], 2, '', '') + '</button>';
      }).join('');
      center = '<div class="center-scene market-scene card">' + ic('market', 3, 'scene-emblem', '') + '<div class="market-goods">' + options + '</div></div>';
    }
    function option(buy) {
      var after = miss.slice();
      if (buy) after[sel]--;
      return '<div class="market-option"><div class="market-preview">' + gaps(miss, after) +
        lifeSlots(P.life, P.life - total(after)) + purse(P.cash - (buy ? SHOP : 0), buy ? 'projected' : '') + '</div>' +
        (buy ? '<button class="btn" data-act="buy" data-arg="' + sel + '">买 1 份' + rs(sel) + ' · ' + SHOP + ' 块</button>' :
          '<button class="btn sec" data-act="skipMarket"' + (open ? '' : ' disabled') + '>' + (can ? '不买' : '看夜里结果') + '</button>') + '</div>';
    }
    return board(can ? '花 5 块补 1 份' : total(miss) ? '钱不够买' : '今晚已经够用', center,
      st.busy ? skipDock : '<div class="market-actions">' + option(false) + (can ? option(true) : '') + '</div>');
  };
  S.night = function () {
    var g = st.g, t = g.t, rep = t.reports[g.humanSeat], settled = g.nightStage >= 2 && rep, out = humanOut();
    var center = '<div class="night-delta" aria-hidden="true">' + (settled ? (rep.shortage ? '−' + rep.shortage : ic('check', 3, '', '')) : ic('night', 3, '', '')) + '</div>' +
      (settled ? '<div class="center-scene night-scene card">' + lifeSlots(rep.lifeAfter, undefined, true, st.fx === 'nuse' ? rep.lifeBefore : undefined) +
        '<div class="night-used"><span class="hud-label">今晚用掉</span>' + stockSlots(rep.usedByKind) + '</div></div>' : '');
    // The game can end the same night you fall (all down, or one rival left): then go straight to the result.
    var end = g.pause === 'end';
    var allDown = settled && t.seatOrder.every(function (s) { return t.players[s].life <= 0; });
    var main = end ? '<button class="btn" data-act="toFinal">看终局</button>' :
      out ? '<button class="btn" data-act="toOut">下一步</button>' :
      '<button class="btn" data-act="nextDay">开始第 ' + (t.day + 1) + ' 天</button>';
    var line = !settled ? '正在核对物资' : allDown ? '同晚全倒，看谁胜出' : out ? (end ? '你出局了，本局结束' : '生命归零，你已出局') :
      rep.shortage ? '今晚掉了 ' + rep.shortage + ' 点生命' : '今晚没掉生命';
    return board(line, center,
      st.busy ? skipDock : '<div class="row"><button class="btn sec slim" data-act="nightDetails">大家的结果</button>' + main + '</div>');
  };
  function nightDetails() {
    var t = st.g.t, seats = t.seatOrder.slice().sort(function (a, b) { return a - b; });
    var r = t.reports[st.nightOpen];
    return '<div class="sheet-back" data-act="closeSheet"></div><div class="sheet night-details" role="dialog" aria-label="大家的结果"><h4>大家的结果<button class="ibtn" data-act="closeSheet">收起</button></h4>' +
      '<div class="row">' + seats.map(function (s) {
        return '<button class="btn sec slim" data-act="nightOpen" data-arg="' + s + '" aria-pressed="' + (s === st.nightOpen) + '">' + nm(idOf(s)) + '</button>';
      }).join('') + '</div>' +
      '<table class="ntab"><thead><tr><th scope="col">物资</th><th scope="col">要</th><th scope="col">有</th><th scope="col">用</th><th scope="col">缺</th><th scope="col">弃</th><th scope="col">留</th></tr></thead><tbody>' +
      [0, 1, 2].map(function (k) {
        return '<tr><th scope="row">' + ic(RES[k], 1, '', '') + rs(k) + '</th>' + [r.need[k], r.stockBefore[k], r.usedByKind[k], r.shortageByKind[k], r.discardedByKind[k], r.stockAfter[k]].map(function (v, i) {
          return '<td' + (i === 3 && v ? ' class="short"' : '') + '>' + v + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }

  /* ---------- 出局三入口 ---------- */
  S.out = function () {
    var g = st.g, t = g.t, n = me().outDay, rec = t.days[n - 1], rep = rec.reports[g.humanSeat], tx = T();
    return {
      cls: 'night',
      hdr: '<div class="title">第 ' + n + ' 晚 · 你已出局</div>',
      body:
        '<div class="scene sea card">' + ic('face_you_out', 2, '', '') + ic('out', 4, '', tx.out.line) + '</div>' +
        '<p class="out-line">' + tx.out.line + '</p>' +
        '<div class="out-life">生命值' + lamps(0, 5) + '<span class="short">' + rep.lifeBefore + ' → ' + rep.lifeAfter + '</span></div>' +
        '<p class="hint out-why">第 ' + n + ' 晚要 ' + resList(rep.need) + '，' + shortText(rep.shortageByKind) + '。</p>' +
        '<div class="bigbtns">' +
        '<button class="btn" data-act="resultNow">立即看结果</button>' +
        '<button class="btn sec" data-act="replay">逐日回放</button>' +
        '<button class="btn sec" data-act="again">重新开一局</button>' +
        '</div>',
      ftr: '<p class="hint" style="text-align:center">电脑会把这局打完，结果已经定了。</p>'
    };
  };

  /* ---------- 终局 ---------- */
  var BY = {
    life: '剩余生命值最高',
    satisfiedTonight: '生命值打平、当晚补齐的份数最多',
    tomorrowStock: '前两项打平、明晚能用的存货最多',
    seatOrder: '前三项都打平、当天座次靠前'
  };
  function finalSentence() {
    var r = st.g.t.result, w = idOf(r.winner);
    if (!r.allDown) return w === 'you' ? '你是最后留下的人，获胜' : nm(w) + '是最后留下的人，获胜';
    return '第 ' + r.day + ' 晚剩下的人同晚全倒，' + nm(w) + BY[r.decidedBy] + '，获胜';
  }
  function tiebreakRows() {
    var t = st.g.t, last = t.days[t.days.length - 1], seats = last.seatOrder;
    var keys = [
      ['不截断的剩余生命值', 'life', function (s) { return last.reports[s].lifeAfter; }],
      ['当晚补齐的份数', 'satisfiedTonight', function (s) { return last.reports[s].satisfied; }],
      ['明晚能用的存货', 'tomorrowStock', function (s) { return total([0, 1, 2].map(function (k) { return Math.min(last.reports[s].stockAfter[k], last.needTomorrow[k]); })); }],
      ['当天座次', 'seatOrder', function (s) { return '第 ' + (seats.indexOf(s) + 1) + ' 位'; }]
    ];
    return '<table class="tb"><thead><tr><th>全倒决胜（依次比较）</th>' + seats.map(function (s) { return '<th>' + nm(idOf(s)) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      keys.map(function (k, i) {
        var decided = k[1] === t.result.decidedBy;
        return '<tr class="' + (decided ? 'decided' : '') + '"><td>' + (i + 1) + '. ' + k[0] + (decided ? ' ← 决出' : '') + '</td>' + seats.map(function (s) { return '<td>' + k[2](s) + '</td>'; }).join('') + '</tr>';
      }).join('') + '</tbody></table>';
  }
  S.final = function () {
    var g = st.g, t = g.t, r = t.result, w = idOf(r.winner), tx = T();
    var tl = '';
    t.days.forEach(function (d) {
      var outs = d.eliminated.map(function (s) { return nm(idOf(s)).slice(0, 1); }).join('');
      tl += '<div class="' + (outs ? 'mark' : d.seatOrder.length === 2 ? 'duel' : '') + '" title="第 ' + d.day + ' 晚">' + (outs || d.day) + '</div>';
    });
    var duel = t.days.filter(function (d) { return d.seatOrder.length === 2; });
    var hint = st.hint;
    return {
      hdr: '<div class="day">第 <b>' + r.day + '</b> 晚结束</div><div class="grow"></div>' + ic('night', 1, '', ''),
      body:
        '<div class="final-card card riv">' +
        '<span class="face p-' + w + '" style="width:96px;height:96px">' + ic('face_' + w, 2, '', nm(w)) + '</span>' +
        '<div class="final-text"><div class="title">' + nm(w) + '获胜</div><p class="final-sentence">' + finalSentence() + '</p>' +
        '<span class="tag">' + ic('win', 1, '', '') + tx.win.token + '</span></div></div>' +
        (hint ? '<div class="coach-note"><span>' + esc(hint.text) + '</span><button class="ibtn" data-act="coachNext">知道了</button></div>' : '') +
        '<h3 class="sec">本局时间轴（深色 = 有人' + tx.out.verb + '）</h3><div class="timeline" style="grid-template-columns:repeat(' + t.days.length + ',1fr)">' + tl + '</div>' +
        (duel.length ? '<p class="hint">两人对决 ' + duel.length + ' 天（第 ' + duel[0].day + '–' + duel[duel.length - 1].day + ' 天，浅色底）。</p>' : '') +
        (r.allDown ? tiebreakRows() : '') +
        '<p class="hint">本局种子 ' + esc(g.seed) + '</p>',
      ftr: '<div class="row"><button class="btn sec" data-act="replay">逐日回放</button><button class="btn" data-act="again">再来一局</button></div>' +
        '<button class="link" data-act="home" style="align-self:center">回到首页</button>'
    };
  };

  /* ---------- 逐日回放：只翻已经公开的事 ---------- */
  S.replay = function () {
    var g = st.g, t = g.t, n = Math.max(1, Math.min(st.rday, t.days.length)), d = t.days[n - 1];
    var owner = {};
    Object.keys(d.picks).forEach(function (s) { owner[d.picks[s].lot] = +s; });
    var lots = d.lots.map(function (u, i) {
      var by = owner[i];
      return '<div class="rp-lot card"><span class="pack-items">' + items(u) + '</span>' +
        (by !== undefined ? face(idOf(by), 32) + '<b>付 ' + d.picks[by].paid + '</b>' : '<span class="hint">收回</span>') + '</div>';
    }).join('');
    var seats = d.seatOrder.map(function (s) {
      var id = idOf(s), rep = d.reports[s], bid = d.bids ? d.bids[s] : 0;
      return '<div class="rp-seat">' + face(id, 32, d.eliminated.indexOf(s) >= 0) + '<b class="rp-name">' + nm(id) + '</b>' +
        '<span class="rp-bid">' + (bid ? '出 ' + bid : '不出') + '</span>' +
        '<span class="rp-buy">' + (d.market[s] !== undefined && d.market[s] !== null ? ic(RES[d.market[s]], 1, '', '集市补' + rs(d.market[s])) : '') + '</span>' +
        (rep ? lamps(rep.lifeAfter, 5, 'small') + '<span class="' + (rep.shortage ? 'short' : 'ok') + '">' + (rep.shortage ? '−' + rep.shortage : '✓') + '</span>' : '') +
        (d.eliminated.indexOf(s) >= 0 ? '<span class="tag shortbg">出局</span>' : '') + '</div>';
    }).join('');
    return {
      hdr: '<button class="ibtn box" data-act="back" aria-label="返回">‹ 返回</button><div class="title">回放 · 第 ' + n + ' 天<small>共 ' + t.days.length + ' 天 · 只含已公开的事</small></div>',
      body: '<div class="rp-weather card riv">' + ic('w_' + wKey(d.today), 2, '', weatherName(d.today)) + '<span><b>' + weatherName(d.today) + '</b><br>今晚要 ' + resList(d.need) + '</span></div>' +
        '<h3 class="sec">箱子</h3><div class="rp-lots">' + lots + '</div>' +
        '<h3 class="sec">各家（按当天座次）</h3><div class="rp-seats card">' + seats + '</div>',
      ftr: '<div class="row"><button class="btn sec" data-act="rday" data-arg="-1"' + (n <= 1 ? ' disabled' : '') + '>‹ 前一天</button>' +
        '<button class="btn sec" data-act="rday" data-arg="1"' + (n >= t.days.length ? ' disabled' : '') + '>后一天 ›</button></div>'
    };
  };

  /* ---------- 天气牌详情 ---------- */
  S.weather = function () {
    var t = st.g.t, tx = T();
    var card = function (when, c, need, day) {
      return '<div class="card riv"><h4>' + ic('w_' + wKey(c), 2, '', '').replace('<img ', '<img data-wday="' + day + '" ') + '<span>' + when + '<br>' + weatherName(c) + '</span></h4>' +
        '<div style="font-weight:700">' + [0, 1, 2].map(function (k) { return rs(k) + ' ' + need[k]; }).join(' · ') + '</div><div class="hint">' + tx.weatherWhy[wKey(c)] + '</div></div>';
    };
    var deckRow = function (dk, i) {
      var bar = dk.days.map(function (day) {
        var c = day <= t.day + 1 ? t.cards[day] : null;
        return '<i' + (c ? ' data-wday="' + day + '"' : '') + ' class="' + (c && c.hazard !== null ? 'bad ' : '') + (c && day < t.day ? 'used ' : '') + (day === t.day + 1 ? 'fore' : '') + '"></i>';
      }).join('');
      return '<div class="deck card">' + ic('deck', 2, '', '') + '<div><b class="big">' + (i ? '第二副' : '第一副') + '</b> <span class="muted">第 ' + dk.firstDay + '–' + (dk.firstDay + dk.cards - 1) + ' 天</span><br>' +
        '开局 ' + dk.cards + ' 张，坏 ' + dk.bad + ' 张<br><b>还没翻开 ' + dk.remainingCards + ' 张，坏 ' + dk.remainingBad + ' 张</b>' +
        '<div class="bar" aria-hidden="true">' + bar + '</div></div></div>';
    };
    return {
      hdr: '<button class="ibtn box" data-act="back" aria-label="返回">‹ 返回</button><div class="title">今晚和明晚预报<small>' + tx.card + '</small></div><div class="grow"></div>' + ic('deck', 1, '', ''),
      body: '<div class="wx2">' + card('今晚要用', t.today, t.need, t.day) + card('明晚要用', t.tomorrow, t.needTomorrow, t.day + 1) + '</div>' +
        '<details><summary class="link">天气牌明细</summary>' + TB.weatherDecks(t).map(deckRow).join('') +
        '<div class="card riv late-note">' + ic('w_late', 2, '', '') +
        '<div><b>' + tx.lateShort + '（' + tx.weather.late + '）</b><br>' + tx.weatherWhy.late + '只剩两人时每箱从 4 份减到 3 份。</div></div>' +
        '<p class="hint" style="margin:10px 2px">坏天气加哪一类：每累计三次坏天气，把 水/口粮/' + rs(2) + ' 随机排一次序，依次轮到；跨两副牌延续。</p></details>',
      ftr: '<button class="btn" data-act="back">返回牌桌</button>'
    };
  };

  /* ---------- 规则教学 ---------- */
  function tutSteps() {
    var t = T(), u = t.unit;
    var sun = { hazard: 0, hard: false }, fog = { hazard: 2, hard: false };
    return [
      {
        h: '1 · 起点相同',
        ill: function () { return ic('coin', 2) + '<b class="num" style="font-size:1.5rem">' + (st.tutBell ? 25 : 18) + '</b>' + u + '<span class="brk"></span>' + lamps(5, 5) + '<span class="brk"></span>' + [0, 1, 2].map(function (k) { return ic(RES[k], 2) + '×1'; }).join(' '); },
        text: '4 人（你和 3 个电脑）都从 18 ' + u + '、5 ' + t.lifeUnit + t.life + '、水、口粮、' + rs(2) + '各 1 份开始。每天早上每个还在的人领 7 ' + u + '。',
        act: st.tutBell ? '<p class="ok">晨钟响了：+7，所以第一次看到牌桌时是 25。</p>' : '<button class="btn sec slim" data-act="tutBell">点一次晨钟</button>'
      },
      {
        h: '2 · 公开两天需求',
        ill: function () { return ic('w_water', 3) + '<span style="font-weight:700">今晚<br>水 2 口粮 1 ' + rs(2) + ' 1</span>' + ic('w_fuel', 3) + '<span style="font-weight:700">明晚<br>水 1 粮 1 ' + rs(2) + ' 2</span>'; },
        text: '每天公开今晚和明晚各要多少。平常三类各 1 份，坏天气某一类多 1 份。第 18 天起每晚一共要 5 份。',
        q: { ask: '今晚哪一类要 2 份？', opts: ['水', '口粮', rs(2)], right: 0, ok: '对：' + weatherName(sun) + '让水 +1。明晚是' + weatherName(fog) + '，' + rs(2) + ' +1。', no: '再看一眼今晚那张牌：多出来的是哪一类？' }
      },
      {
        h: '3 · 秘密出价，先挑再付',
        ill: function () {
          return [['careful', 3], ['you', 3], ['future', 5], ['bold', 0]].map(function (x) { return '<span class="bidcol">' + face(x[0], 32) + nm(x[0]) + '<span class="bidtag">' + (x[1] || '放弃') + '</span></span>'; }).join('') +
            '<span class="hint" style="flex-basis:100%;text-align:center">席序：' + ['careful', 'you', 'future', 'bold'].map(nm).join(' → ') + '</span>';
        },
        text: '每人只交一次整数价，0 表示放弃、不进队。出价从高到低挑箱，同价按今日席序（每天轮换一格），挑到箱才付自己出的价。每箱两类各 1 份，随机一箱多 1 份。',
        q: { ask: '谁第二个挑？', opts: [nm('careful'), nm('you'), nm('bold')], right: 0, ok: '对：' + nm('future') + ' 5 先挑；' + nm('careful') + '和你同为 3，席序' + nm('careful') + '在前。' + nm('bold') + '今天不出价，不参与挑箱。', no: '同价时看席序，谁更靠前？' }
      },
      {
        h: '4 · 集市只救急',
        ill: function () { return ic('market', 3) + '<span style="font-weight:700">余 ' + (st.tutBuy ? 0 : 5) + ' ' + u + '<br><span class="short">缺 水 ' + (st.tutBuy ? 0 : 1) + ' · ' + rs(2) + ' 1</span></span>'; },
        text: '拍卖之后，每人每晚最多花 5 ' + u + '补 1 份当晚缺的。买来当晚用掉，不能囤，不能卖回。',
        act: st.tutBuy ? '<p class="ok">补了 1 份水，标「今晚用掉」。' + rs(2) + '还缺 1，余 0 也买不了第二份。</p>' : '<button class="btn sec slim" data-act="tutBuy">花 5 ' + u + '补水</button>',
        q: { ask: '只剩 4 ' + u + '还能在集市买吗？', opts: ['能', '不能'], right: 1, ok: '对：要 5 整。', no: '集市一份固定 5。' }
      },
      {
        h: '5 · 缺一份熄一' + t.lifeUnit,
        ill: function () { return lamps(4, 5) + '<span class="short" style="font-weight:700">今晚缺口粮 1</span><span class="brk"></span>' + ic('fuel', 2) + ic('fuel', 2) + ic('fuel', 2) + '→' + ic('discard', 2) + '<span>剩 3 份' + rs(2) + '，只留 2，弃 1</span>'; },
        text: '夜里四人同时结算。每缺 1 份熄 1 ' + t.lifeUnit + '，0 或以下出局，生命值不会恢复。每类过夜最多留 2 份，多的丢掉。',
        q: { ask: '生命值会恢复吗？', opts: ['会', '不会'], right: 1, ok: '对：熄了就不再亮。', no: '不会。所以每一份缺口都很贵。' }
      },
      {
        h: '6 · 剩一人获胜',
        ill: function () { return face('future', 40) + '<b class="num">−1</b><span style="width:20px"></span>' + face('bold', 40) + '<b class="num">−2</b><span class="brk"></span>' + ic('win', 3); },
        text: '同一晚全倒时依次比：不截断的剩余生命值 → 当晚满足份数 → 明晚有效库存 → 当天席序。钱不参与。',
        q: { ask: '这两人同晚全倒，谁赢？', opts: [nm('future') + '（−1）', nm('bold') + '（−2）'], right: 0, ok: '对：先比不截断的生命值，−1 胜 −2。', no: '先比生命值原值：−1 比 −2 多。' }
      }
    ];
  }
  S.tutorial = function () {
    var steps = tutSteps(), i = st.tut, s = steps[i];
    var q = '';
    if (s.q) {
      var a = st.tutAns[i];
      q = '<div class="quiz card"><b>' + s.q.ask + '</b><div class="opts">' + s.q.opts.map(function (o, j) {
        return '<button class="btn sec slim" data-act="tutAns" data-arg="' + j + '" aria-pressed="' + (a === j) + '">' + o + '</button>';
      }).join('') + '</div><div class="fb ' + (a === undefined ? '' : a === s.q.right ? 'ok' : 'short') + '">' + (a === undefined ? '' : a === s.q.right ? s.q.ok : s.q.no) + '</div></div>';
    }
    return {
      hdr: '<button class="ibtn box" data-act="back">‹ 返回</button><div class="title">六条规则</div><div class="grow"></div><div class="dots">' +
        steps.map(function (_, j) { return '<i class="' + (j <= i ? 'on' : '') + '"></i>'; }).join('') + '</div><span class="hint">' + (i + 1) + '/6</span>',
      body: '<div class="tut-ill card riv">' + s.ill() + '</div><div class="tut-text"><h3>' + s.h + '</h3>' + s.text + '</div>' + (s.act || '') + q,
      ftr: '<div class="row"><button class="btn sec" data-act="tutPrev"' + (i === 0 ? ' disabled' : '') + '>上一步</button>' +
        (i < 5 ? '<button class="btn" data-act="tutNext">继续</button>' : '<button class="btn" data-act="start">开始一局</button>') + '</div>' +
        '<button class="link" data-act="home" style="align-self:center">回到首页</button>'
    };
  };

  /* ---------- 浮层：键盘 / 设置 / 菜单 ---------- */
  function kpValidate(s) {
    var money = me().cash;
    if (s === '') return { ok: false, msg: '还没填。有效范围 0–' + money + '。' };
    if (!/^\d+$/.test(s)) return { ok: false, msg: '只能填整数。' };
    if (s.length > 6) return { ok: false, msg: '数字太大，最多 ' + money + '。' };
    var v = parseInt(s, 10);
    if (v > money) return { ok: false, msg: '超过余额：最多出 ' + money + '，删掉一位再试。' };
    return { ok: true, v: v, msg: v === 0 ? '今天不出价 · 余 ' + money : '拿箱后余 ' + (money - v) + (money - v < SHOP ? ' · 提醒：不够集市 5' : '') };
  }
  function seedValid(s) {
    if (!/^\d{1,20}$/.test(s)) return false;
    try { return BigInt(s) <= 18446744073709551615n; } catch (e) { return false; }
  }
  function overlay() {
    if (st.sheet === 'nightDetails') return nightDetails();
    if (st.sheet === 'pass') return '<div class="sheet-back" data-act="closeSheet"></div><div class="sheet" role="dialog" aria-label="今天不出价">' +
      '<h4>今天不出价</h4><p>这轮不挑箱，还是可以去集市补缺。</p><div class="row">' +
      '<button class="btn sec" data-act="closeSheet">返回出价</button><button class="btn" data-act="passDone">确认不出价</button></div></div>';
    if (st.sheet === 'ties') {
      var t = st.g.t, h = st.g.humanSeat, ids = t.pickOrder.filter(function (s) { return t.bids[s] === t.bids[h]; });
      return '<div class="sheet-back" data-act="closeSheet"></div><div class="sheet" role="dialog" aria-label="同价顺序">' +
        '<h4>同价顺序<button class="ibtn" data-act="closeSheet">关闭</button></h4><p>这些人都出 ' + t.bids[h] + ' 块。今天同价按这个顺序挑，先后每天轮换。</p>' +
        '<p>' + ids.map(function (s) { return nm(idOf(s)); }).join(' → ') + '</p></div>';
    }
    if (st.kp !== null) {
      var vd = kpValidate(st.kp), cash = me().cash;
      var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'];
      return '<div class="sheet-back" data-act="kpClose"></div><div class="sheet" role="dialog" aria-label="输入出价">' +
        '<h4>出价 <span class="hint">余额 ' + cash + ' 块 · 整数 0–' + cash + '</span></h4>' +
        '<div class="kp-field card"><span class="v num">' + esc(st.kp) + '</span><span class="caret"></span><span class="muted">块</span></div>' +
        '<div class="kp-msg ' + (vd.ok ? '' : 'short') + '">' + vd.msg + '</div>' +
        '<div class="kp">' + keys.map(function (k) { return '<button class="' + (k === 'C' || k === '⌫' ? 'fn' : '') + '" data-act="kpKey" data-arg="' + k + '">' + (k === 'C' ? '清空' : k === '⌫' ? '删除' : k) + '</button>'; }).join('') + '</div>' +
        '<div class="row" style="margin-top:12px"><button class="btn sec slim" data-act="kpClose">收起（不改）</button><button class="btn slim" data-act="kpDone"' + (vd.ok ? '' : ' disabled') + '>用这个金额</button></div>' +
        '</div>';
    }
    if (st.sheet === 'settings') {
      var sw = function (act, on, label) { return '<div class="setrow"><span>' + label + '</span><button class="switch" role="switch" aria-checked="' + on + '" data-act="' + act + '" aria-label="' + label + '"></button></div>'; };
      var playing = st.g && !st.g.ephemeral && !st.g.session.result;
      return '<div class="sheet-back" data-act="closeSheet"></div><div class="sheet" role="dialog" aria-label="设置"><h4>设置 <button class="ibtn" data-act="closeSheet">完成</button></h4>' +
        sw('toggleReduce', st.reduceUser, '减少动态效果' + (mqReduce.matches ? '（系统已开启）' : '')) +
        sw('toggleBig', st.big, '大字号（模拟动态字体）') +
        '<div class="setrow"><span>世界观皮肤</span><span class="row"><button class="btn sec slim" data-act="skin" data-arg="tide" aria-pressed="' + (st.skin === 'tide') + '">A 潮汐</button><button class="btn sec slim" data-act="skin" data-arg="snow" aria-pressed="' + (st.skin === 'snow') + '">B 雪谷</button></span></div>' +
        '<div class="setrow seed-row"><span>本局种子 <b class="num seed-now">' + (st.g ? esc(st.g.seed) : '—') + '</b></span>' +
        '<span class="row"><input id="seedIn" class="seed-in" inputmode="numeric" autocomplete="off" aria-label="输入种子" placeholder="输入种子" value="' + esc(st.seedDraft) + '">' +
        '<button class="btn sec slim" data-act="seedGo">用它开局</button></span></div>' +
        (st.seedMsg ? '<p class="short seed-msg">' + esc(st.seedMsg) + '</p>' : '') +
        '<div class="setrow"><span>新手引导</span><button class="btn sec slim" data-act="coachAgain">' + (playing ? '重开带引导的第一局' : '重看引导') + '</button></div>' +
        '<div class="setrow"><span>音乐 · 音效 · 触感</span><span class="hint">网页样稿不发声、不震动</span></div>' +
        '<div class="setrow"><span>字体授权</span><a class="link" href="fonts/OFL.txt" target="_blank" rel="noopener">Fusion Pixel Font · OFL 1.1</a></div></div>';
    }
    if (st.sheet === 'menu') {
      var g = st.g, tt = g.t, hs = g.humanSeat;
      var recs = tt.days.slice(-3).map(function (d) {
        var pick = d.picks[hs], rep = d.reports[hs], bid = d.bids ? d.bids[hs] : null, buy = d.market[hs];
        return '<div class="rec"><b>第 ' + d.day + ' 天</b> ' + ic('w_' + wKey(d.today), 1, '', '') + weatherName(d.today) +
          (bid === null ? ' · 还没出价' : ' · 你出价 ' + bid) +
          (pick ? ' · 拿 ' + LETTERS[pick.lot] + '（' + resList(d.lots[pick.lot]) + '），付 ' + pick.paid : bid === null ? '' : ' · 没拿箱') +
          (buy !== undefined && buy !== null ? ' · 集市补' + rs(buy) : '') +
          (rep ? (rep.shortage ? ' · <span class="short">熄 ' + rep.shortage + '</span>' : ' · 全部满足') : ' · 进行中') + '</div>';
      }).join('');
      return '<div class="sheet-back" data-act="closeSheet"></div><div class="sheet" role="dialog" aria-label="菜单"><h4>近三天记录 <button class="ibtn" data-act="closeSheet">关闭</button></h4>' + recs +
        '<p class="hint">只显示已经公开的事。</p><div class="row"><button class="btn sec slim" data-act="settings">设置</button>' +
        (g.coach.on ? '<button class="btn sec slim" data-act="coachSkip">跳过引导</button>' : '') +
        '<button class="btn sec slim" data-act="home">回首页</button></div></div>';
    }
    return '';
  }

  /* ---------- 渲染 ---------- */
  var root, scr;
  var TABLE = { day: true, reveal: true, market: true, night: true };
  function render() {
    if ((TABLE[st.screen] || st.screen === 'out' || st.screen === 'final' || st.screen === 'replay' || st.screen === 'weather') && !st.g) st.screen = 'home';
    coachTick();
    st.hint = TABLE[st.screen] || st.screen === 'final' ? coachHint() : null;
    if (st.screen === 'final' && st.hint && !st.g.coach.tip) st.hint = null;
    var view = S[st.screen]();
    var body = scr.querySelector('.body');
    var keep = body && scr.dataset.screen === st.screen ? body.scrollTop : 0;
    scr.className = 'screen ' + (view.cls || '');
    scr.dataset.screen = st.screen;
    scr.innerHTML = statusBar() + '<header class="hdr">' + view.hdr + '</header><main class="body">' + view.body + '</main><footer class="ftr">' + view.ftr + '</footer>' +
      overlay();
    scr.querySelector('.body').scrollTop = keep;
    document.body.classList.toggle('rm', reduced());
    document.documentElement.classList.toggle('big', st.big);
    root.className = 'skin-' + st.skin + (st.guides ? ' show-guides' : '');
    placeHand();
    syncControls();
  }
  function syncControls() {
    var c = document.getElementById('controls');
    if (!c) return;
    c.querySelectorAll('[data-skin]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.skin === st.skin); });
    c.querySelectorAll('[data-jump]').forEach(function (b) { b.setAttribute('aria-current', b.dataset.jump === st.debug); });
    var rm = c.querySelector('#rm'); if (rm) rm.checked = st.reduceUser;
    var gd = c.querySelector('#gd'); if (gd) gd.checked = st.guides;
    var bg = c.querySelector('#bg'); if (bg) bg.checked = st.big;
    var sys = c.querySelector('#sysrm'); if (sys) sys.textContent = mqReduce.matches ? '系统：已开启减少动态效果' : '系统：未开启';
    var seed = c.querySelector('#seedinfo'); if (seed) seed.textContent = st.g ? '当前种子 ' + st.g.seed + '，第 ' + st.g.t.day + ' 天' : '还没开局';
    var h = '#skin=' + st.skin + (st.reduceUser ? '&reduce=1' : '') + (st.big ? '&big=1' : '') + (st.guides ? '' : '&guides=0');
    if (location.hash !== h && history.replaceState) { try { history.replaceState(null, '', h); } catch (e) { /* 某些 file:// 环境不许改地址 */ } }
  }

  /* ---------- 操作 ---------- */
  function confirmLeave(msg) { return !st.resume || !window.confirm || window.__noConfirm || window.confirm(msg); }
  var A = {
    start: function () {
      if (!confirmLeave('开始新的一局？没打完的那局会被覆盖。')) return;
      var first = !readJSON(COACH_KEY);
      st.debug = null;
      startGame({ seed: first ? FIRST_SEED : randomSeed(), coach: first });
    },
    resume: function () {
      var sv = validSave();
      if (!sv) { st.resume = false; return; }
      st.debug = null;
      startGame({ seed: sv.seed, humanSeat: sv.humanSeat, actions: sv.actions, coach: sv.coach });
    },
    again: function () { st.debug = null; startGame({ seed: randomSeed() }); },
    home: function () {
      if (st.busy) skip();
      clearTalk(); st.sheet = null; st.kp = null; st.screen = 'home';
      st.resume = !!validSave();
    },
    rules: function () { st.back = st.screen; st.screen = 'tutorial'; st.tut = 0; },
    weather: function () { if (!st.busy) { st.back = st.screen; st.screen = 'weather'; } },
    back: function () {
      st.screen = st.back && st.back !== st.screen ? st.back : 'home'; st.back = null;
    },
    talk: function (id) { showTalk(id); syncTalk(); },
    settings: function () { st.sheet = 'settings'; st.seedMsg = ''; },
    menu: function () { if (!st.busy) st.sheet = 'menu'; },
    closeSheet: function () { st.sheet = null; },
    previewPack: function (i) {
      var g = st.g; i = +i;
      if (st.screen === 'day' && g.t.lots[i]) g.preview = g.preview === i ? null : i;
      coachAdvance('need');
    },
    step: function (d) {
      var g = st.g, m = me().cash;
      g.bid = Math.max(0, Math.min(m, (g.bid === null ? 0 : g.bid) + parseInt(d, 10)));
      coachAdvance('need');
    },
    pass: function () { st.sheet = 'pass'; },
    passDone: function () {
      if (st.sheet !== 'pass') return;
      st.sheet = null; A.seal(0);
    },
    ties: function () { if (picking()) st.sheet = 'ties'; },
    keypad: function () { st.kp = st.g.bid === null ? '' : String(st.g.bid); },
    kpKey: function (k) {
      if (k === 'C') st.kp = '';
      else if (k === '⌫') st.kp = st.kp.slice(0, -1);
      else if (st.kp.length < 7) st.kp = (st.kp === '0' ? '' : st.kp) + k;
    },
    kpClose: function () { st.kp = null; },
    kpDone: function () { var v = kpValidate(st.kp); if (v.ok) { st.g.bid = v.v; st.kp = null; if (v.v === 0) A.pass(); } },
    seal: function (pass) {
      var g = st.g, bid = pass === 0 ? 0 : g.bid;
      if (st.screen !== 'day' || bid === null || !kpValidate(String(bid)).ok) return;
      g.bid = bid;
      if (submit(bid ? { type: 'bid', amount: bid } : { type: 'skipBid' })) { coachAdvance('need'); coachAdvance('bid'); }
    },
    skip: function () { skip(); },
    pickSel: function (i) {
      var g = st.g; i = +i;
      if (picking() && g.session.view.availableLots.indexOf(i) >= 0) g.pickSel = g.pickSel === i ? null : i;
    },
    pick: function () {
      var g = st.g;
      if (!picking() || g.pickSel === null) return;
      if (submit({ type: 'pick', lot: g.pickSel })) coachAdvance('pick');
    },
    goMarket: function () { if (marketOpen()) { st.screen = 'market'; clearTalk(); say('market'); } },
    mkSel: function (k) { st.mkSel = +k; },
    buy: function (k) {
      var g = st.g;
      if (st.screen !== 'market' || !marketOpen()) return;
      g.allow = 'night';
      if (submit({ type: 'buy', kind: +k })) coachAdvance('market'); else g.allow = null;
    },
    skipMarket: function () {
      var g = st.g;
      if (st.screen !== 'market' || !marketOpen()) return;
      g.allow = 'night';
      if (submit({ type: 'passMarket' })) coachAdvance('market'); else g.allow = null;
    },
    toNight: function () {
      var g = st.g;
      if (g.pause !== 'toNight') return;
      g.pause = null; g.allow = 'night'; pump();
    },
    nightDetails: function () { st.nightOpen = st.g.humanSeat; st.sheet = 'nightDetails'; },
    nightOpen: function (s) { st.nightOpen = +s; },
    nextDay: function () {
      var g = st.g;
      if (g.pause !== 'nextDay' || humanOut()) return;
      coachAdvance('night');
      g.pause = null; g.allow = 'day'; pump();
    },
    toOut: function () { if (humanOut() && !st.busy && st.g.pause !== 'end') { coachAdvance('night'); clearTalk(); st.screen = 'out'; } },
    toFinal: function () {
      var g = st.g;
      if (g.pause !== 'end') return;
      coachAdvance('night');
      g.pause = null; g.allow = 'final'; pump();
    },
    resultNow: function () {
      var g = st.g;
      g.pause = null; g.allow = 'all'; st.skipping = true; pump(); st.skipping = false; g.allow = null;
      st.screen = 'final';
    },
    replay: function () {
      st.back = st.screen; st.screen = 'replay';
      st.rday = st.g.t.days.length && st.back === 'out' ? me().outDay : 1;
    },
    rday: function (d) { st.rday = Math.max(1, Math.min(st.g.t.days.length, st.rday + parseInt(d, 10))); },
    coachNext: function () {
      var c = st.g && st.g.coach;
      if (!c) return;
      if (c.tip) c.tip = null;
      else if (STEPS[c.step] === 'need') coachAdvance('need');
      else if (STEPS[c.step] === 'night') c.seen = true;
    },
    coachSkip: function () {
      var c = st.g && st.g.coach;
      if (!c) return;
      c.on = false; c.tip = null; c.step = STEPS.length;
      if (st.sheet === 'menu') st.sheet = null;
      coachDone();
    },
    coachAgain: function () {
      if (!confirmLeave('重看引导会从第 1 天重新开局，没打完的那局会被覆盖。')) return;
      st.sheet = null; st.debug = null;
      startGame({ seed: FIRST_SEED, coach: true });
    },
    seedGo: function () {
      var input = scr.querySelector('#seedIn'), s = (input ? input.value : st.seedDraft).trim();
      st.seedDraft = s;
      if (!seedValid(s)) { st.seedMsg = '种子要是 0 到 18446744073709551615 之间的整数'; return; }
      if (!confirmLeave('用这个种子开新局？没打完的那局会被覆盖。')) return;
      st.sheet = null; st.seedMsg = ''; st.debug = null;
      startGame({ seed: String(BigInt(s)) });
    },
    tutNext: function () { st.tut = Math.min(5, st.tut + 1); },
    tutPrev: function () { st.tut = Math.max(0, st.tut - 1); },
    tutAns: function (j) { st.tutAns[st.tut] = parseInt(j, 10); },
    tutBell: function () { st.tutBell = true; },
    tutBuy: function () { st.tutBuy = true; },
    toggleReduce: function () { st.reduceUser = !st.reduceUser; },
    toggleBig: function () { st.big = !st.big; },
    skin: function (s) { st.skin = s; }
  };

  /* ---------- 调试面板 / 地址栏直达：用真引擎和替身玩家推到某个画面 ---------- */
  function drive(style, until) {
    var g = st.g;
    g.auto = true; st.skipping = true;
    pump();
    while (g.session.waitingForHuman && !until(g.session.view)) {
      var action = TB.autopilot(g.session.view, style);
      var delta = g.session.submit(action);
      g.actions.push(action);
      g.q = g.q.concat(delta);
      pump();
    }
    g.auto = false; st.skipping = false;
  }
  function day6(v) { return v.day >= 6 && v.phase === 'bidding'; }
  var SCEN = {
    day: { until: day6 },
    keypad: { until: day6, then: function () { st.kp = String(me().cash + 8); } },
    weather: { until: day6, then: function () { st.back = 'day'; st.screen = 'weather'; } },
    reveal: { until: function (v) { return v.day >= 6 && v.phase === 'picking'; } },
    market: { until: function (v) { return v.phase === 'market'; }, then: function () { A.goMarket(); } },
    night: { until: function (v) { return v.phase === 'market'; }, then: function () {
      st.screen = 'market'; st.g.allow = 'night'; st.skipping = true; submit({ type: 'passMarket' }); st.skipping = false;
    } },
    three: { until: function (v) { return v.aliveCount === 3 && v.phase === 'bidding'; } },
    duel: { until: function (v) { return v.aliveCount === 2 && v.phase === 'bidding'; } },
    late: { until: function (v) { return v.day >= 18 && v.phase === 'bidding'; } },
    out: { seed: '4', style: 'pass', then: function () { st.screen = 'out'; } },
    final: { seed: '4', style: 'pass', then: function () { A.resultNow(); } },
    replay: { seed: '4', style: 'pass', then: function () { A.resultNow(); A.replay(); st.rday = 2; } }
  };
  function setup(name) {
    clearTimeout(st.timer); st.busy = false; st.fx = null; st.sheet = null; st.kp = null; st.back = null;
    st.debug = name;
    if (name === 'home' || name === 'tutorial') { st.screen = name; st.tut = 0; return; }
    if (name === 'guide') { startGame({ seed: FIRST_SEED, coach: true, ephemeral: true }); return; }
    var sc = SCEN[name];
    if (!sc) { st.debug = 'home'; st.screen = 'home'; return; }
    startGame({ seed: sc.seed || DEMO_SEED, ephemeral: true });
    drive(sc.style || 'newcomer', sc.until || function () { return false; });
    resetTalk();
    if (sc.then) sc.then();
    if (TABLE[st.screen]) say(st.screen === 'day' ? 'morning' : st.screen);
  }

  function fromHash() {
    var h = {};
    location.hash.replace(/^#/, '').split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) h[p[0]] = decodeURIComponent(p[1] || ''); });
    if (h.skin && SA.text[h.skin]) st.skin = h.skin;
    st.reduceUser = h.reduce === '1';
    st.guides = h.guides !== '0';
    st.big = h.big === '1';
    setup(h.screen || 'home');
    if (!h.screen) st.debug = null;
    if (h.tut) st.tut = Math.max(0, Math.min(5, parseInt(h.tut, 10) || 0));
  }

  function init() {
    root = document.getElementById('root');
    scr = document.getElementById('screen');
    st.resume = !!validSave();
    document.getElementById('phone').addEventListener('click', function (e) {
      var el = e.target.closest('[data-act]');
      if (!el || el.disabled) return;
      var act = el.dataset.act;
      if (!act || !A[act]) return;
      if ((st.sheet || st.kp !== null) && !el.closest('.sheet, .sheet-back')) return;
      var c = st.g && st.g.coach;
      if (c && c.tip && act !== 'coachNext' && act !== 'coachSkip' && act !== 'talk') c.tip = null;
      A[act](el.dataset.arg);
      if (act !== 'talk') { save(); render(); }
    });
    scr.addEventListener('input', function (e) { if (e.target.id === 'seedIn') st.seedDraft = e.target.value; });
    scr.addEventListener('scroll', function () {
      var hand = scr.querySelector('.coach-hand'), el = hand && scr.querySelector(hand.dataset.target);
      if (el) positionHand(hand, el);
    }, true);
    var c = document.getElementById('controls');
    c.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.skin) { st.skin = b.dataset.skin; render(); }
      if (b.dataset.jump) { setup(b.dataset.jump); render(); }
    });
    c.addEventListener('change', function (e) {
      if (e.target.id === 'rm') st.reduceUser = e.target.checked;
      if (e.target.id === 'gd') st.guides = e.target.checked;
      if (e.target.id === 'bg') st.big = e.target.checked;
      render();
    });
    if (mqReduce.addEventListener) mqReduce.addEventListener('change', render);
    window.addEventListener('hashchange', function () { fromHash(); render(); });
    document.addEventListener('keydown', function (e) {
      if (e.target && e.target.id === 'seedIn') { if (e.key === 'Enter') { A.seedGo(); render(); } return; }
      if (st.kp === null) { if (e.key === 'Escape' && st.sheet) { A.closeSheet(); render(); } return; }
      if (/^\d$/.test(e.key)) A.kpKey(e.key);
      else if (e.key === 'Backspace') A.kpKey('⌫');
      else if (e.key === 'Enter') A.kpDone();
      else if (e.key === 'Escape') A.kpClose();
      else return;
      e.preventDefault(); render();
    });
    fromHash();
    render();
  }

  SA.app = { st: st, setup: setup, render: render, skip: skip, act: function (a, arg) { A[a](arg); render(); },
    newGame: function (seed, coach) { st.debug = null; startGame({ seed: seed, coach: !!coach }); render(); },
    FIRST_SEED: FIRST_SEED, DEMO_SEED: DEMO_SEED, SAVE_KEY: SAVE_KEY, COACH_KEY: COACH_KEY, STEPS: STEPS, idOf: function (s) { return idOf(s); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
