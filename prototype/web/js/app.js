/* 样稿主程序：画面、点击串联、逐拍动画。纯静态，不需要构建。 */
(function () {
  'use strict';
  var SA = window.SA, G = SA.game, D = G.DAY6, RES = G.RES;
  var HOLD = 420;            // 两拍之间的停顿（只为看清；每拍本身的动画时长见 CSS）
  var HOLD_REDUCED = 140;

  var mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var st = {
    skin: 'tide', screen: 'home',
    reduceUser: false, guides: true, big: false,
    r: G.newRound(), fx: null, beats: null, timer: null,
    nightStage: 0, nightOpen: null, nightRes: null,
    talkActive: {}, talkRecent: {}, talkShown: {},
    tut: 0, tutAns: {}, tutBell: false, tutBuy: false,
    sheet: null, kp: null, toast: null, toastTimer: null, back: null
  };
  function reduced() { return st.reduceUser || mqReduce.matches; }

  /* ---------- 小工具 ---------- */
  function T() { return SA.text[st.skin]; }
  function ic(id, scale, cls, alt) { return SA.art.img(st.skin, id, scale || 1, cls, alt); }
  function rs(k) { return T().res[k].s; }
  function nm(id) { return T().people[id].name; }
  function cash(n) { return n + ' ' + T().unit; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function face(id, size, out) {
    return '<span class="face c' + size + ' p-' + id + '" title="' + esc(nm(id)) + '">' + ic('face_' + ({ you: 'you', careful: 'careful', future: 'future', bold: 'bold' })[id] + (out ? '_out' : ''), 1, '', '') + '</span>';
  }
  function lamps(n, total, cls, fxIdx) {
    var h = '<span class="lamps ' + (cls || '') + '" role="img" aria-label="' + T().life + ' ' + Math.max(n, 0) + ' / ' + total + '">';
    for (var i = 0; i < total; i++) h += SA.art.img(st.skin, i < n ? 'life_on' : 'life_off', 1, fxIdx !== undefined && i >= n && i < fxIdx ? 'a-nlamp' : '', '');
    return h + '</span>';
  }
  function resList(obj, sep) {
    return RES.filter(function (k) { return obj[k] > 0; }).map(function (k) { return rs(k) + ' ' + obj[k]; }).join(sep || '、');
  }
  function shortText(short) {
    var s = resList(short);
    return s ? '缺' + s : '';
  }
  function statusBar() { return '<div class="status"><span>9:41</span><span>●●●● <span class="bat"></span></span></div>'; }
  function weatherName(w) { return T().weather[w]; }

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
        '<p class="hint" style="margin:0 4px">' + t.intro + '</p>' +
        '<div class="people">' + ppl.map(function (id) {
          var p = t.people[id];
          return '<div class="person card riv">' + ic('face_' + id, 1, '', p.name) + '<b>' + p.name + '</b>' +
            (p.trait ? '<span class="tag">' + p.trait + '</span>' : '<span class="tag" style="background:var(--sel);color:#fff">玩家</span>') +
            '<div class="muted" style="font-size:.6875rem;margin-top:2px">' + p.job + '</div></div>';
        }).join('') + '</div>' +
        '<div class="ledger card riv">' +
        '<b>起始</b><div class="icons">' + ic('coin') + '<b class="num">18</b>' + t.unit + '&nbsp;' + lamps(5, 5) + '</div>' +
        '<b>物资</b><div class="icons">' + RES.map(function (k) { return ic(k) + rs(k) + ' 1'; }).join('&nbsp; ') + '</div>' +
        '<b>每天</b><div class="icons">早上每个还在的人领 <b class="num">&nbsp;+7&nbsp;</b>' + t.unit + '（第 1 天开局即 25）</div>' +
        '</div>',
      ftr: '<button class="btn" data-act="go" data-arg="day">继续 · 第 6 天 <small>（示例局）</small></button>' +
        '<div class="row"><button class="btn sec slim" data-act="newgame">新局</button><button class="btn sec slim" data-act="go" data-arg="tutorial">六条规则</button></div>'
    };
  };

  /* The board is shared by all four phases; only the data and the action dock change. */
  var PHASES = { day: '出价', reveal: '揭晓', market: '集市', night: '夜结' };
  function tableHeader() {
    var r = st.r, stage = st.screen, P = D.players.you;
    var bought = stage === 'night' && r.market.you.buy;
    var settled = stage === 'night' && st.nightStage >= 2;
    var ev = stage === 'day' ? G.evalPack(P.stock, null, D.need, D.needTomorrow) : G.afterAuction(r, 'you');
    var stock = settled ? ev.keep : ev.have;
    var tonight = Object.assign({}, ev.short);
    if (bought) tonight[bought]--;
    var tomorrow = {};
    RES.forEach(function (k) { tomorrow[k] = Math.max(0, D.needTomorrow[k] - ev.keep[k]); });
    var money = G.moneyAfterAuction(r, 'you') - (bought ? G.SHOP : 0);
    var life = settled ? st.nightRes.you.lifeAfter : P.life;
    function row(label, values, gaps) {
      return '<tr><th scope="row">' + label + '</th>' + RES.map(function (k) {
        return '<td><b>' + values[k] + '</b>' + (gaps && gaps[k] ? '<strong class="gapn">缺' + gaps[k] + '</strong>' : '') + '</td>';
      }).join('') + '</tr>';
    }
    function weatherLabel(label, w) { return ic('w_' + w, 1, '', '') + label + '·' + weatherName(w); }
    return '<div class="table-top"><div class="day">第 <b>' + D.day + '</b> 天</div><b class="phase">' + PHASES[stage] + '</b>' +
      '<span class="grow"></span>' + lamps(life, 5, '', settled && st.fx === 'nuse' ? P.life : undefined) +
      '<span class="cash">' + ic('coin', 1, '', T().money) + '<b>' + money + '</b></span>' +
      '<button class="ibtn" data-act="record"' + (st.beats ? ' disabled' : '') + '>记录</button></div>' +
      '<div class="supply card"><table aria-label="库存、今晚需求和预计明晚缺口"><thead><tr><th scope="col"><button class="ibtn" data-act="go" data-arg="weather"' + (st.beats ? ' disabled' : '') + '>' +
      ic('deck', 1, '', '') + T().card + ' ›</button></th>' + RES.map(function (k) { return '<th scope="col">' + ic(k, 1, '', '') + rs(k) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      row(settled ? '过夜留存' : '在库', stock) + row(weatherLabel('今晚', D.today), D.need, tonight) +
      row(weatherLabel('明晚', D.tomorrow), D.needTomorrow, tomorrow) + '</tbody></table></div>';
  }

  /* Speech takes separate grid slots; it never overlays cards, seats or controls. */
  var TALK_MS = 2500;
  var TALK_ORDER = ['morning', 'seal', 'reveal', 'night'];
  var SLOT_ORDER = ['left-top', 'right-mid', 'left-bottom'];
  function opponents() { return D.seats.filter(function (id) { return id !== 'you'; }); }
  function npcSlot(i) { return opponents().length === 1 ? 'left-mid' : SLOT_ORDER[i]; }
  function say(phase) {
    var ids = opponents(), index = TALK_ORDER.indexOf(phase);
    if (st.talkShown[phase]) return;
    st.talkShown[phase] = true;
    var id = ids[index % ids.length];
    if (phase === 'night') {
      id = ids.filter(function (who) { return st.nightRes[who].short > 0; })[0] || id;
    }
    if (!id) return;
    var options = SA.dialogue[st.skin][id][phase];
    var data = {};
    if (phase === 'morning') { data.weather = D.today; data.life = D.players[id].life; }
    if (phase === 'reveal') data.mybid = st.r.bids[id];
    if (phase === 'night') data.life = Math.max(0, st.nightRes[id].lifeAfter);
    st.talkRecent[id] = { phase: phase, index: Math.floor(Math.random() * options.length), data: data };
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
  function bubble(id) {
    if (!st.talkActive[id]) return '';
    var line = st.talkRecent[id], data = Object.assign({}, line.data);
    if (data.weather) data.weather = weatherName(data.weather);
    return '<span class="bubble">' + esc(SA.fmt(SA.dialogue[st.skin][id][line.phase][line.index], data)) + '</span>';
  }
  function syncTalk() {
    scr.querySelectorAll('.talk-slot').forEach(function (el) {
      el.innerHTML = bubble(el.dataset.speaker);
    });
  }
  function npcCard(id, pos) {
    var r = st.r, p = D.players[id], stage = st.screen, sg = r.stage;
    var settled = stage === 'night' && st.nightStage >= 2;
    var mk = (stage === 'market' || stage === 'night') && r.market[id];
    var pk = G.packOf(r, id), result = settled && st.nightRes[id];
    var life = Math.max(0, result ? result.lifeAfter : p.life);
    var money = G.moneyAfterAuction(r, id) - (mk && mk.buy ? G.SHOP : 0);
    var revealed = sg.revealed;
    var bid = revealed ? (r.bids[id] ? '出 ' + r.bids[id] : '放弃') : ic('seal', 1, '', '') + '已封价';
    return '<article class="npc card ' + pos + '" data-npc="' + id + '">' +
      '<button class="npc-face" data-act="talk" data-arg="' + id + '" aria-label="重听' + nm(id) + '最近一句"' + (st.talkRecent[id] ? '' : ' disabled') + '>' + face(id, 40, result && result.out) + '</button>' +
      '<b class="npc-name"><small>' + (D.seats.indexOf(id) + 1) + '</small> ' + nm(id) + '</b>' +
      '<div class="npc-stats"><span>' + ic('coin', 1, '', T().money) + money + '</span><span>' + ic('life_on', 1, '', T().life) + life + '</span></div>' +
      '<div class="npc-bid ' + (revealed && st.fx === 'reveal' ? 'a-reveal' : !revealed && st.fx === 'seal' ? 'a-seal' : '') + '">' + bid + '</div>' +
      '<div class="npc-pick">' + (pk ? '拿 ' + pk : sg.done ? '没拿包' : '—') + '</div>' +
      '<div class="npc-shop">' + (mk ? (mk.buy ? '买' + rs(mk.buy) + ' 1' : '没买') : '') + '</div>' +
      '<div class="npc-loss">' + (result ? (result.short ? '<span class="short">体力 −' + result.short + '</span>' : '<span class="ok">体力不扣</span>') : '') + '</div></article>';
  }
  function outcome(pk) {
    var ev = G.evalPack(D.players.you.stock, D.packs[pk], D.need, D.needTomorrow);
    return ev.totalShort ? '<span class="short">仍' + shortText(ev.short).replace(/、/g, ' ') + '</span>' : '<span class="ok">今晚补齐</span>';
  }
  function packCard(pk) {
    var r = st.r, taken = r.taken[pk], recalled = r.recalled.indexOf(pk) >= 0;
    var act = st.screen === 'day' ? 'compare' : picking() && !taken ? 'pickSel' : '';
    var compare = r.compare.indexOf(pk);
    var selected = act === 'compare' ? compare >= 0 : act === 'pickSel' && r.pickSel === pk;
    var pack = D.packs[pk];
    var label = T().pack + ' ' + pk + '：' + resList(pack);
    var note = taken ? nm(taken.by) + ' · 付' + taken.paid : recalled ? T().discardBack : '';
    var fx = st.fx === 'pick' && st.lastPick === pk ? 'a-pick' : st.fx === 'recall' && recalled ? 'a-recall' : '';
    var tag = act ? 'button' : 'div';
    return '<' + tag + ' class="table-pack card' + (selected ? ' sel' : '') + '"' +
      (act ? ' data-act="' + act + '" data-arg="' + pk + '" aria-pressed="' + selected + '" aria-label="' + esc(label) + '"' : '') + '>' +
      '<span class="pack-head"><b class="pxf">' + pk + '</b>' + ic('pack_' + G.units(pack), 1, '', '') +
      '<span class="cmp-mark">' + (act === 'compare' && selected ? '比' + (compare + 1) : '') + '</span></span>' +
      '<span class="pack-items">' + RES.filter(function (k) { return pack[k]; }).map(function (k) {
        return '<span>' + ic(k, 1, '', rs(k)) + '×' + pack[k] + '</span>';
      }).join('') + '</span><span class="pack-note ' + fx + '">' + note + '</span></' + tag + '>';
  }
  function picking() { return st.screen === 'reveal' && st.r.stage.queue && G.whoseTurn(st.r) === 'you' && !st.beats; }
  function seatOrder() {
    var r = st.r, reveal = r.stage.queue, ids = reveal ? r.queue : D.seats;
    var heading = reveal ? '挑包顺序' : '同价先挑';
    return '<div class="table-order' + (st.fx === 'queue' ? ' a-queue' : '') + '"><b>' + heading + '</b><span>' +
      (ids.length ? ids.map(function (id) { return '<span' + (id === 'you' ? ' class="me"' : '') + '>' + nm(id) + '</span>'; }).join(' › ') : '无人出价') +
      '</span></div>';
  }
  function board(summary, dock) {
    var ids = opponents(), keys = Object.keys(D.packs);
    return {
      cls: 'table' + (st.screen === 'night' ? ' night' : ''),
      hdr: tableHeader(),
      body: '<div class="board' + (keys.length <= 2 ? ' two-packs' : '') + '">' + ids.map(function (id, i) {
        var pos = npcSlot(i);
        return npcCard(id, pos) + '<div class="talk-slot ' + pos + '" data-speaker="' + id + '" aria-live="polite">' + bubble(id) + '</div>';
      }).join('') + '<div class="pack-row pack-row-one">' + keys.slice(0, 2).map(packCard).join('') + '</div>' +
        (keys.length > 2 ? '<div class="pack-row pack-row-two">' + keys.slice(2).map(packCard).join('') + '</div>' : '') +
        '</div><div class="table-status">' + seatOrder() + summary + '</div>',
      ftr: dock
    };
  }
  function moneyHint(bid) {
    var m = D.players.you.money;
    return bid === null ? '输入 0–' + m + ' 的整数' : bid === 0 ? '出 0：不挑包，余额 ' + m : '出 ' + bid + '：拿包后余 ' + (m - bid);
  }
  S.day = function () {
    var bid = st.r.bid, max = D.players.you.money;
    var comparisons = st.r.compare.map(function (pk) {
      return '<span><b>' + pk + '</b> ' + outcome(pk) + '</span>';
    });
    return board('<div class="table-summary comparisons">' + (comparisons.length ? '<b>若拿到</b>' + comparisons.join('') : '点包比较今晚缺口（最多两个）') + '</div>',
      '<div class="bid-panel card"><div class="stepper"><button class="sbtn" data-act="step" data-arg="-1" aria-label="减 1"' + (!bid ? ' disabled' : '') + '>−</button>' +
      '<button class="val" data-act="keypad" aria-label="出价 ' + (bid === null ? '未填' : bid) + '，点开数字键盘"><b>' + (bid === null ? '—' : bid) + '</b><small>点此输入</small></button>' +
      '<button class="sbtn" data-act="step" data-arg="1" aria-label="加 1"' + (bid === max ? ' disabled' : '') + '>+</button></div>' +
      '<p class="dock-hint">' + moneyHint(bid) + '</p><div class="row"><button class="btn sec slim pass" data-act="pass" aria-pressed="' + (bid === 0) + '">放弃出价</button>' +
      '<button class="btn" data-act="seal"' + (bid === null ? ' disabled' : '') + '>封价</button></div></div>');
  };
  S.reveal = function () {
    var r = st.r, sg = r.stage, selected = r.pickSel, mine = G.packOf(r, 'you'), summary, dock;
    var ties = sg.queue ? G.tiesIn(r.bids, D.seats) : [];
    var bids = sg.revealed ? '你出 ' + r.bids.you + (r.bids.you === 0 ? '（放弃）' : '') : '你的出价已封存';
    var tie = ties.length ? ' · 同价看今日席序' : '';
    if (picking()) {
      summary = selected ? '若拿到 ' + selected + '：' + outcome(selected) : '轮到你：点一个可选的包';
      dock = '<button class="btn" data-act="pick"' + (selected ? '' : ' disabled') + '>' + (selected ? '挑这个包 · ' + selected : '先选一个包') + '</button>';
    } else if (sg.done) {
      var mi = G.marketInfo(r, 'you');
      summary = (mine ? '你拿了 ' + mine + ' · ' + outcome(mine) : '你没拿包');
      dock = mi.can ? '<button class="btn" data-act="go" data-arg="market">去' + T().market + '</button>' :
        '<p class="dock-hint">集市跳过 · ' + mi.reason + '</p><button class="btn" data-act="toNight">继续：夜里结算</button>';
    } else {
      summary = sg.revealed ? '按揭晓顺序挑包' : '等待同时揭晓';
      dock = '<button class="btn sec" data-act="skip">跳过动画</button>';
    }
    var caption = picking() ? moneyHint(r.bids.you) + tie : bids + tie;
    return board('<div class="table-summary">' + summary + '</div>', '<p class="dock-hint">' + caption + '</p>' + dock);
  };
  S.market = function () {
    var mi = G.marketInfo(st.r, 'you');
    var eligible = RES.filter(function (k) { return mi.ev.short[k] > 0; });
    var sel = eligible.indexOf(st.mkSel) >= 0 ? st.mkSel : eligible[0];
    var rows = eligible.map(function (k) {
      return '<button class="btn sec slim" data-act="mkSel" data-arg="' + k + '" aria-pressed="' + (sel === k) + '">' + ic(k, 1, '', '') + rs(k) + '</button>';
    }).join('');
    return board('<div class="table-summary"><b>' + T().market + '</b> · ' + (mi.can ? '花 5 补今晚的 1 份' : mi.reason) + '</div>',
      (mi.can ? '<div class="row">' + rows + '</div><p class="dock-hint">买后缺 ' + (mi.ev.totalShort - 1) + ' · 余 ' + (mi.money - G.SHOP) + '；跳过缺 ' + mi.ev.totalShort + '</p>' : '') +
      '<div class="row"><button class="btn sec slim" data-act="skipMarket">跳过</button>' +
      (mi.can ? '<button class="btn" data-act="buy" data-arg="' + sel + '">买 1 份' + rs(sel) + ' · 付 5</button>' : '') + '</div>');
  };
  S.night = function () {
    var me = st.nightRes.you, settled = st.nightStage >= 2;
    var n = D.seats.length === 2 ? '两' : D.seats.length === 3 ? '三' : '四';
    return board('<div class="table-summary ' + (st.fx === 'nopen' ? 'a-nopen' : '') + '"><b>' + n + '席同时结算</b> · ' +
      (settled ? (me.short ? '<span class="short">你扣 ' + me.short + ' 体力</span>' : '<span class="ok">你已补齐</span>') : '核对物资…') + '</div>',
      st.beats ? '<button class="btn sec" data-act="skip">跳过动画</button>' :
        '<div class="row"><button class="btn sec slim" data-act="nightDetails">结算明细</button><button class="btn" data-act="toOut">次日 ›</button></div><p class="dock-hint">样稿：次日快进到第 11 晚</p>');
  };
  function hasDiscard() { return D.seats.some(function (id) { return st.nightRes[id].discard > 0; }); }
  function nightDetails() {
    return '<div class="sheet-back" data-act="closeSheet"></div><div class="sheet night-details" role="dialog" aria-label="夜结明细"><h4>' + T().nightTitle + '<button class="ibtn" data-act="closeSheet">收起</button></h4>' +
      '<div class="row">' + D.seats.map(function (id) {
        return '<button class="btn sec slim" data-act="nightOpen" data-arg="' + id + '" aria-pressed="' + (id === st.nightOpen) + '">' + nm(id) + '</button>';
      }).join('') + '</div>' +
      '<table class="ntab"><thead><tr><th scope="col">物资</th><th scope="col">要</th><th scope="col">有</th><th scope="col">用</th><th scope="col">缺</th><th scope="col">弃</th><th scope="col">留</th></tr></thead><tbody>' +
      RES.map(function (k) {
        var x = st.nightRes[st.nightOpen].rows[k];
        return '<tr><th scope="row">' + ic(k, 1, '', '') + rs(k) + '</th>' + [x.need, x.have, x.used, x.short, x.discard, x.keep].map(function (v, i) {
          return '<td' + (i === 3 && v ? ' class="short"' : '') + '>' + v + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
  }

  /* ---------- 出局三入口 ---------- */
  S.out = function () {
    var o = G.LATER.youOut, t = T();
    return {
      cls: 'night',
      hdr: '<div class="title">' + SA.fmt(t.out.title, { n: o.night }) + '</div>',
      body:
        '<div class="scene sea card">' + ic('face_you_out', 2, '', '') + ic('out', 4, '', t.out.line) + '</div>' +
        '<p style="text-align:center;font-weight:700;margin:12px 0 4px">' + t.out.line + '</p>' +
        '<div style="display:flex;justify-content:center;align-items:center;gap:8px">' + lamps(0, 5) + '<span class="short">' + o.lifeBefore + ' → ' + o.lifeAfter + '</span></div>' +
        '<p class="hint" style="text-align:center;margin:6px 8px 0">第 ' + o.night + ' 晚要 ' + resList(o.need) + '；' + SA.fmt(o.reason, { fuel: rs('fuel') }) + '</p>' +
        '<div class="bigbtns">' +
        '<button class="btn" data-act="go" data-arg="final">立即看结果 <small>剩下的人自动打完</small></button>' +
        '<button class="btn sec" data-act="toast" data-arg="逐日回放页不在本轮样稿范围（布局见附录 A）。">逐日回放 <small>从第 1 天翻</small></button>' +
        '<button class="btn sec" data-act="restart">重开 <small>新种子</small></button>' +
        '</div>' +
        '<button class="link" data-act="record" style="margin-top:6px">第 ' + o.night + ' 晚记录</button>',
      ftr: '<p class="hint" style="text-align:center">体力扣到 0 或以下就出局。出局后不再领钱、不再出价。</p>'
    };
  };

  /* ---------- 终局 ---------- */
  S.final = function () {
    var f = G.LATER.final, t = T(), w = f.winner;
    var tl = '';
    for (var n = 1; n <= 19; n++) {
      var ev = f.timeline.filter(function (e) { return e.n === n; })[0];
      tl += '<div class="' + (ev ? 'mark' : n >= f.duelFrom ? 'duel' : '') + '" title="第 ' + n + ' 晚">' + (ev ? (ev.allDown ? '全' : ev.out.map(function (id) { return nm(id).slice(0, 1); }).join('')) : n) + '</div>';
    }
    var tb = '<table class="tb"><thead><tr><th>全倒决胜（依次比较）</th><th>' + nm('future') + '</th><th>' + nm('bold') + '</th></tr></thead><tbody>' +
      f.tiebreak.map(function (row, i) {
        return '<tr class="' + (row.decided ? 'decided' : '') + '"><td>' + (i + 1) + '. ' + row.key + (row.decided ? ' ← 决出' : '') + '</td><td>' + row.future + '</td><td>' + row.bold + '</td></tr>';
      }).join('') + '</tbody></table>';
    return {
      hdr: '<div class="day">第 <b>' + f.night + '</b> 晚结束</div><div class="grow"></div>' + ic('night', 1, '', ''),
      body:
        '<div class="card riv" style="display:flex;align-items:center;gap:14px;padding:12px;margin-top:4px">' +
        '<span class="face p-' + w + '" style="width:96px;height:96px">' + ic('face_' + w, 2, '', nm(w)) + '</span>' +
        '<div style="flex:1"><div class="title">' + t.win.short + '</div><p style="margin:4px 0">' + SA.fmt(t.win.line, { name: nm(w) }) + '</p>' +
        '<span class="tag">' + ic('win', 1, '', '') + t.win.token + '</span></div>' + ic('win', 3, '', t.win.token) + '</div>' +
        '<h3 class="sec">本局时间轴（深色 = 有人' + t.out.verb + '）</h3><div class="timeline">' + tl + '</div>' +
        '<div class="tl-legend"><span>第 1 晚</span><span>浅色底 = 两人对决（第 ' + f.duelFrom + '–' + f.night + ' 天）</span><span>第 19 晚</span></div>' +
        '<p class="hint" style="margin:8px 2px">第 11 晚你' + t.out.verb + '，第 14 晚' + nm('careful') + t.out.verb + '。第 19 晚' + nm('future') + '和' + nm('bold') + '同晚全倒，钱不参与决胜。</p>' +
        tb +
        '<div class="mybox card"><p><b>两人对决 ' + f.duelDays + ' 天</b>（第 ' + f.duelFrom + '–' + f.night + ' 天），第 18 天起每包从 4 份减到 3 份。</p><p class="hint">全倒时只把最后一夜仍在场的人列为候选；赢家体力可以是负数。</p></div>',
      ftr: '<div class="row"><button class="btn sec" data-act="toast" data-arg="逐日回放页不在本轮样稿范围。">逐日回放</button><button class="btn" data-act="restart">再来一局</button></div>'
    };
  };

  /* ---------- 天气牌详情 ---------- */
  S.weather = function () {
    var t = T();
    var card = function (when, w, need) {
      return '<div class="card riv"><h4>' + ic('w_' + w, 2, '', '') + '<span>' + when + '<br>' + weatherName(w) + '</span></h4>' +
        '<div style="font-weight:700">' + RES.map(function (k) { return rs(k) + ' ' + need[k]; }).join(' · ') + '</div><div class="hint">' + t.weatherWhy[w] + '</div></div>';
    };
    var deckRow = function (dk, i) {
      var bar = '';
      for (var c = 0; c < dk.cards; c++) {
        var used = c < dk.usedCards, fore = i === 0 && c === dk.usedCards; // 明日牌已翻开
        var bad = used ? c !== 2 : (i === 0 ? true : c < dk.bad);
        bar += '<i class="' + (bad && (used || i === 0) ? 'bad ' : '') + (used ? 'used ' : '') + (fore ? 'fore' : '') + '"></i>';
      }
      var left = dk.cards - dk.usedCards, leftBad = dk.bad - dk.usedBad;
      return '<div class="deck card">' + ic('deck', 2, '', '') + '<div><b class="big">' + dk.name + '</b> <span class="muted">' + dk.days + '</span><br>' +
        '开局 ' + dk.cards + ' 张，坏 ' + dk.bad + ' 张' + (i === 1 ? '（坏牌数开局抽出并公布）' : '') + '<br>' +
        '<b>当前余 ' + left + ' 张，坏 ' + leftBad + ' 张</b>' +
        (i === 0 ? '<br><span class="hint">含已翻开的明日牌（第 7 天·' + weatherName('fuel') + '）。第 8 天那张必是坏天气。</span>' : '<br><span class="hint">第 9 天的牌在第 8 天预报，第 9 天才从这副扣。</span>') +
        '<div class="bar" aria-hidden="true">' + bar + '</div></div></div>';
    };
    return {
      hdr: '<button class="ibtn box" data-act="back" aria-label="返回">‹ 返回</button><div class="title">' + t.card + '</div><div class="grow"></div>' + ic('deck', 1, '', ''),
      body: '<div class="wx2">' + card('今晚（第 6 天）', D.today, D.need) + card('明晚（第 7 天）', D.tomorrow, D.needTomorrow) + '</div>' +
        D.decks.map(deckRow).join('') +
        '<div class="card riv" style="padding:10px;margin-top:12px;display:grid;grid-template-columns:48px 1fr;gap:8px;font-size:.8125rem">' + ic('w_late', 2, '', '') +
        '<div><b>' + t.lateShort + '（' + weatherName('late') + '）</b><br>' + t.weatherWhy.late + '多出的两份：当天主需求那类 +1，再按 水→粮→' + rs('fuel') + '→水 的环给下一类 +1。<br>只剩两人时每包从 4 份减到 3 份。</div></div>' +
        '<p class="hint" style="margin:10px 2px">坏天气加哪一类：每累计三次坏天气，把 水/粮/' + rs('fuel') + ' 随机排一次序，依次轮到；跨两副牌延续。</p>',
      ftr: '<button class="btn" data-act="back">返回牌桌</button>'
    };
  };

  /* ---------- 规则教学 ---------- */
  function tutSteps() {
    var t = T(), u = t.unit;
    return [
      {
        h: '1 · 起点相同',
        ill: function () { return ic('coin', 2) + '<b class="num" style="font-size:1.5rem">' + (st.tutBell ? 25 : 18) + '</b>' + u + '<span class="brk"></span>' + lamps(5, 5) + '<span class="brk"></span>' + RES.map(function (k) { return ic(k, 2) + '×1'; }).join(' '); },
        text: '4 人（你和 3 个电脑）都从 18 ' + u + '、5 ' + t.lifeUnit + t.life + '、水粮' + rs('fuel') + '各 1 份开始。每天早上每个还在的人领 7 ' + u + '。',
        act: st.tutBell ? '<p class="ok">晨钟响了：+7，所以第一次看到牌桌时是 25。</p>' : '<button class="btn sec slim" data-act="tutBell">点一次晨钟</button>'
      },
      {
        h: '2 · 公开两天需求',
        ill: function () { return ic('w_water', 3) + '<span style="font-weight:700">今晚<br>水 2 粮 1 ' + rs('fuel') + ' 1</span>' + ic('w_fuel', 3) + '<span style="font-weight:700">明晚<br>水 1 粮 1 ' + rs('fuel') + ' 2</span>'; },
        text: '每天公开今晚和明晚各要多少。平常三类各 1 份，坏天气某一类多 1 份。第 18 天起每晚一共要 5 份。',
        q: { ask: '今晚哪一类要 2 份？', opts: ['水', '粮', rs('fuel')], right: 0, ok: '对：' + weatherName('water') + '让水 +1。明晚是' + weatherName('fuel') + '，' + rs('fuel') + ' +1。', no: '再看一眼今晚那张牌：多出来的是哪一类？' }
      },
      {
        h: '3 · 秘密出价，先挑再付',
        ill: function () {
          return [['careful', 3], ['you', 3], ['future', 5], ['bold', 0]].map(function (x) { return '<span class="bidcol">' + face(x[0], 32) + nm(x[0]) + '<span class="bidtag">' + (x[1] || '放弃') + '</span></span>'; }).join('') +
            '<span class="hint" style="flex-basis:100%;text-align:center">席序：' + G.SEAT.map(nm).join(' → ') + '</span>';
        },
        text: '每人只交一次整数价，0 表示放弃、不进队。出价从高到低挑包，同价按今日席序（每天轮换一格），挑到包才付自己出的价。每包两类各 1 份，随机一包多 1 份。',
        q: { ask: '谁第二个挑？', opts: [nm('careful'), nm('you'), nm('bold')], right: 0, ok: '对：' + nm('future') + ' 5 先挑；' + nm('careful') + '和你同为 3，席序' + nm('careful') + '在前。' + nm('bold') + '出 0 不进队。', no: '同价时看席序，谁更靠前？' }
      },
      {
        h: '4 · 集市只救急',
        ill: function () { return ic('market', 3) + '<span style="font-weight:700">余 ' + (st.tutBuy ? 0 : 5) + ' ' + u + '<br><span class="short">缺 水 ' + (st.tutBuy ? 0 : 1) + ' · ' + rs('fuel') + ' 1</span></span>'; },
        text: '拍卖之后，每人每晚最多花 5 ' + u + '补 1 份当晚缺的。买来当晚用掉，不能囤，不能卖回。',
        act: st.tutBuy ? '<p class="ok">补了 1 份水，标「今晚用掉」。' + rs('fuel') + '还缺 1，余 0 也买不了第二份。</p>' : '<button class="btn sec slim" data-act="tutBuy">花 5 ' + u + '补水</button>',
        q: { ask: '只剩 4 ' + u + '还能在集市买吗？', opts: ['能', '不能'], right: 1, ok: '对：要 5 整。', no: '集市一份固定 5。' }
      },
      {
        h: '5 · 缺一份熄一' + t.lifeUnit,
        ill: function () { return lamps(4, 5) + '<span class="short" style="font-weight:700">今晚缺粮 1</span><span class="brk"></span>' + ic('fuel', 2) + ic('fuel', 2) + ic('fuel', 2) + '→' + ic('discard', 2) + '<span>剩 3 份' + rs('fuel') + '，只留 2，弃 1</span>'; },
        text: '夜里四人同时结算。每缺 1 份熄 1 ' + t.lifeUnit + '，0 或以下出局，体力不会恢复。每类过夜最多留 2 份，多的丢掉。',
        q: { ask: '体力会恢复吗？', opts: ['会', '不会'], right: 1, ok: '对：熄了就不再亮。', no: '不会。所以每一份缺口都很贵。' }
      },
      {
        h: '6 · 剩一人获胜',
        ill: function () { return face('future', 40) + '<b class="num">−1</b><span style="width:20px"></span>' + face('bold', 40) + '<b class="num">−2</b><span class="brk"></span>' + ic('win', 3); },
        text: '同一晚全倒时依次比：不截断的剩余体力 → 当晚满足份数 → 明晚有效库存 → 当天席序。钱不参与。',
        q: { ask: '这两人同晚全倒，谁赢？', opts: [nm('future') + '（−1）', nm('bold') + '（−2）'], right: 0, ok: '对：先比不截断的体力，−1 胜 −2。', no: '先比体力原值：−1 比 −2 多。' }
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
        (i < 5 ? '<button class="btn" data-act="tutNext">继续</button>' : '<button class="btn" data-act="go" data-arg="day">开始正式局</button>') + '</div>' +
        '<button class="link" data-act="go" data-arg="home" style="align-self:center">跳过练习</button>'
    };
  };

  /* ---------- 浮层：键盘 / 设置 / 记录 ---------- */
  function kpValidate(s) {
    var money = D.players.you.money;
    if (s === '') return { ok: false, msg: '还没填。有效范围 0–' + money + '。' };
    if (!/^\d+$/.test(s)) return { ok: false, msg: '只能填整数。' };
    if (s.length > 6) return { ok: false, msg: '数字太大，最多 ' + money + '。' };
    var v = parseInt(s, 10);
    if (v > money) return { ok: false, msg: '超过余额：最多出 ' + money + '（有效范围 0–' + money + '）。' };
    return { ok: true, v: v, msg: v === 0 ? '放弃出价 · 余 ' + money : '拿包后余 ' + (money - v) + (money - v < G.SHOP ? ' · 提醒：不够集市 5' : '') };
  }
  function overlay() {
    if (st.sheet === 'nightDetails') return nightDetails();
    if (st.kp !== null) {
      var vd = kpValidate(st.kp);
      var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'];
      return '<div class="sheet-back" data-act="kpClose"></div><div class="sheet" role="dialog" aria-label="输入出价">' +
        '<h4>出价 <span class="hint">余额 ' + cash(D.players.you.money) + ' · 整数 0–' + D.players.you.money + '</span></h4>' +
        '<div class="kp-field card"><span class="v num">' + esc(st.kp) + '</span><span class="caret"></span><span class="muted">' + T().unit + '</span></div>' +
        '<div class="kp-msg ' + (vd.ok ? '' : 'short') + '">' + vd.msg + '</div>' +
        '<div class="kp">' + keys.map(function (k) { return '<button class="' + (k === 'C' || k === '⌫' ? 'fn' : '') + '" data-act="kpKey" data-arg="' + k + '">' + (k === 'C' ? '清空' : k) + '</button>'; }).join('') + '</div>' +
        '<div class="row" style="margin-top:12px"><button class="btn sec slim" data-act="kpClose">收起（不改）</button><button class="btn slim" data-act="kpDone"' + (vd.ok ? '' : ' disabled') + '>填入</button></div>' +
        '</div>';
    }
    if (st.sheet === 'settings') {
      var sw = function (act, on, label) { return '<div class="setrow"><span>' + label + '</span><button class="switch" role="switch" aria-checked="' + on + '" data-act="' + act + '" aria-label="' + label + '"></button></div>'; };
      return '<div class="sheet-back" data-act="closeSheet"></div><div class="sheet" role="dialog" aria-label="设置"><h4>设置 <button class="ibtn" data-act="closeSheet">完成</button></h4>' +
        sw('toggleReduce', st.reduceUser, '减少动态效果' + (mqReduce.matches ? '（系统已开启）' : '')) +
        sw('toggleBig', st.big, '大字号（模拟动态字体）') +
        '<div class="setrow"><span>世界观皮肤</span><span class="row"><button class="btn sec slim" data-act="skin" data-arg="tide" aria-pressed="' + (st.skin === 'tide') + '">A 潮汐</button><button class="btn sec slim" data-act="skin" data-arg="snow" aria-pressed="' + (st.skin === 'snow') + '">B 雪谷</button></span></div>' +
        '<div class="setrow"><span>音乐 · 音效 · 触感</span><span class="hint">网页样稿不发声、不震动</span></div>' +
        '<div class="setrow"><span>字体授权</span><a class="link" href="fonts/OFL.txt" target="_blank" rel="noopener">Fusion Pixel Font · OFL 1.1</a></div></div>';
    }
    if (st.sheet === 'record') {
      var h = D.history.map(function (x) {
        return '<div class="rec"><b>第 ' + x.day + ' 天</b> ' + ic('w_' + x.w, 1, '', '') + weatherName(x.w) + ' · 你出价 ' + x.you.bid + ' · ' +
          (x.you.pack ? '拿 ' + x.you.pack + '（' + resList(x.you.got) + '），付 ' + x.you.paid : '没拿包') +
          (x.you.market ? ' · 集市补' + rs(x.you.market) : '') + (x.you.lost ? ' · <span class="short">熄 ' + x.you.lost + '</span>' : ' · 全部满足') + '</div>';
      }).join('');
      var today = '';
      if (st.r.sealed && st.nightRes && st.nightStage >= 2) {
        var me = st.nightRes.you;
        today = '<div class="rec"><b>第 6 天</b> ' + ic('w_water', 1, '', '') + weatherName('water') + ' · 你出价 ' + me.bid + ' · ' + (me.pack ? '拿 ' + me.pack + '，付 ' + me.paid : '没拿包') +
          (me.market.buy ? ' · 集市补' + rs(me.market.buy) : '') + (me.short ? ' · <span class="short">熄 ' + me.short + '</span>' : ' · 全部满足') + '</div>';
      } else today = '<div class="rec"><b>第 6 天</b> 进行中</div>';
      return '<div class="sheet-back" data-act="closeSheet"></div><div class="sheet" role="dialog" aria-label="近三天记录"><h4>近三天记录 <button class="ibtn" data-act="closeSheet">关闭</button></h4>' + h + today +
        '<p class="hint">只显示已经公开的事。完整逐日回放见出局/终局页入口。</p></div>';
    }
    return '';
  }

  /* ---------- 渲染 ---------- */
  var root, scr;
  function render() {
    var view = S[st.screen]();
    var body = scr.querySelector('.body');
    var keep = body && scr.dataset.screen === st.screen ? body.scrollTop : 0;
    scr.className = 'screen ' + (view.cls || '');
    scr.dataset.screen = st.screen;
    scr.innerHTML = statusBar() + '<header class="hdr">' + view.hdr + '</header><main class="body">' + view.body + '</main><footer class="ftr">' + view.ftr + '</footer>' +
      overlay() + (st.toast ? '<div class="toast" role="status">' + esc(st.toast) + '</div>' : '');
    scr.querySelector('.body').scrollTop = keep;
    document.body.classList.toggle('rm', reduced());
    document.documentElement.classList.toggle('big', st.big);
    root.className = 'skin-' + st.skin + (st.guides ? ' show-guides' : '');
    syncControls();
  }
  function syncControls() {
    var c = document.getElementById('controls');
    if (!c) return;
    c.querySelectorAll('[data-skin]').forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.skin === st.skin); });
    c.querySelectorAll('[data-jump]').forEach(function (b) { b.setAttribute('aria-current', b.dataset.jump === (st.kp !== null ? 'keypad' : st.screen === 'day' && D === G.DUEL ? 'duel' : st.screen)); });
    var rm = c.querySelector('#rm'); if (rm) rm.checked = st.reduceUser;
    var gd = c.querySelector('#gd'); if (gd) gd.checked = st.guides;
    var bg = c.querySelector('#bg'); if (bg) bg.checked = st.big;
    var sys = c.querySelector('#sysrm'); if (sys) sys.textContent = mqReduce.matches ? '系统：已开启减少动态效果' : '系统：未开启';
    var h = '#skin=' + st.skin + '&screen=' + (st.kp !== null ? 'keypad' : st.screen) + (st.reduceUser ? '&reduce=1' : '') + (D === G.DUEL ? '&duel=1' : '') + (st.big ? '&big=1' : '') + (st.guides ? '' : '&guides=0');
    if (location.hash !== h && history.replaceState) { try { history.replaceState(null, '', h); } catch (e) { /* 某些 file:// 环境不许改地址 */ } }
  }
  function toast(msg) {
    st.toast = msg; clearTimeout(st.toastTimer);
    st.toastTimer = setTimeout(function () { st.toast = null; render(); }, 2600);
  }

  /* ---------- 逐拍 ---------- */
  function play(beats, done) {
    stopBeats();
    st.beats = beats.slice();
    st.beatsDone = done;
    next();
  }
  function next() {
    if (!st.beats) return;
    var b = st.beats.shift();
    if (!b) { st.beats = null; st.fx = null; var d = st.beatsDone; st.beatsDone = null; if (d) d(); render(); return; }
    b.fn(); st.fx = b.fx;
    if (!st.beats.length) { st.beats = null; var d2 = st.beatsDone; st.beatsDone = null; if (d2) d2(); }
    render();
    if (st.beats) st.timer = setTimeout(next, (reduced() ? Math.min(b.ms, 100) + HOLD_REDUCED : b.ms + HOLD));
    else st.timer = setTimeout(function () { st.fx = null; }, b.ms + 30);
  }
  function stopBeats() { clearTimeout(st.timer); st.beats = null; st.beatsDone = null; }
  /* 跳过动画：剩下的拍子立刻执行到下一个玩家决策点或摘要 */
  function skip() {
    clearTimeout(st.timer);
    var bs = st.beats || [];
    st.beats = null;
    bs.forEach(function (b) { b.fn(); });
    st.fx = null;
    var d = st.beatsDone; st.beatsDone = null; if (d) d();
    render();
  }

  function revealBeats() {
    var r = st.r, bs = [];
    bs.push({ ms: 100, fx: 'seal', fn: function () { say('seal'); } });
    bs.push({ ms: 200, fx: 'reveal', fn: function () { r.stage.revealed = true; say('reveal'); } });
    bs.push({ ms: 150, fx: 'queue', fn: function () { r.stage.queue = true; } });
    return bs.concat(pickBeats());
  }
  /* 从当前游标起，电脑依次挑包，直到轮到你或挑完 */
  function pickBeats() {
    var r = st.r, bs = [], sim = r.cursor;
    while (sim < r.queue.length && r.queue[sim] !== 'you') {
      (function (id) {
        bs.push({ ms: 160, fx: 'pick', fn: function () { st.lastPick = G.botPick(r, id); } });
      })(r.queue[sim]);
      sim++;
    }
    if (sim >= r.queue.length) {
      bs.push({
        ms: 120, fx: 'recall', fn: function () {
          r.recalled = G.available(r);
          opponents().forEach(function (id) { G.botMarket(r, id); });
          r.stage.done = true;
        }
      });
    }
    return bs;
  }
  function nightBeats() {
    var bs = [{ ms: 120, fx: 'nopen', fn: function () { st.nightStage = 1; } },
      { ms: 320, fx: 'nuse', fn: function () { st.nightStage = 2; } }];
    if (hasDiscard()) bs.push({ ms: 200, fx: 'ndisc', fn: function () { st.nightStage = 3; } });
    if (D.seats.some(function (id) { return st.nightRes[id].out; })) bs.push({ ms: 250, fx: 'nout', fn: function () { st.nightStage = 4; } });
    bs.push({ ms: 0, fx: null, fn: function () { st.nightStage = 4; say('night'); } });
    return bs;
  }
  function startNight() {
    st.nightRes = G.night(st.r);
    st.nightStage = 0; st.nightOpen = null;
    st.screen = 'night';
    play(nightBeats());
  }

  /* ---------- 操作 ---------- */
  var A = {
    go: function (arg) {
      if (arg === 'weather' || arg === 'tutorial') st.back = st.screen;
      if (!PHASES[arg]) clearTalk();
      if (arg === 'day' && st.r.sealed) freshRound();
      stopBeats(); st.fx = null; st.screen = arg;
      if (arg === 'day') say('morning');
    },
    back: function () {
      st.screen = st.back && st.back !== st.screen ? st.back : 'home'; st.back = null;
      if (st.screen === 'day') say('morning');
    },
    newgame: function () { freshRound(); st.screen = 'day'; say('morning'); },
    restart: function () {
      if (window.confirm && !window.__noConfirm && !window.confirm('用新的局 ID 和种子重开？当前回看会关闭。')) return;
      freshRound(); st.screen = 'home'; st.tut = 0;
    },
    talk: function (id) { showTalk(id); syncTalk(); },
    settings: function () { st.sheet = 'settings'; },
    record: function () { st.sheet = 'record'; },
    closeSheet: function () { st.sheet = null; },
    toast: function (arg) { toast(arg); },
    compare: function (pk) {
      var c = st.r.compare, i = c.indexOf(pk);
      if (i >= 0) c.splice(i, 1); else { c.push(pk); if (c.length > 2) c.shift(); }
    },
    step: function (d) {
      var r = st.r, m = D.players.you.money;
      d = parseInt(d, 10);
      r.bid = Math.max(0, Math.min(m, (r.bid === null ? 0 : r.bid) + d));
    },
    pass: function () { st.r.bid = 0; },
    keypad: function () { st.kp = st.r.bid === null ? '' : String(st.r.bid); },
    kpKey: function (k) {
      if (k === 'C') st.kp = '';
      else if (k === '⌫') st.kp = st.kp.slice(0, -1);
      else if (st.kp.length < 7) st.kp = (st.kp === '0' ? '' : st.kp) + k;
    },
    kpClose: function () { st.kp = null; },
    kpDone: function () { var v = kpValidate(st.kp); if (v.ok) { st.r.bid = v.v; st.kp = null; } },
    seal: function () {
      var r = st.r;
      if (st.screen !== 'day' || !kpValidate(String(r.bid)).ok || r.sealed) return;
      G.seal(r, r.bid);
      st.screen = 'reveal';
      play(revealBeats());
    },
    skip: function () { skip(); },
    pickSel: function (pk) { st.r.pickSel = pk; },
    pick: function () {
      var r = st.r;
      if (!picking() || !D.packs[r.pickSel] || r.taken[r.pickSel]) return;
      G.youPick(r, r.pickSel);
      st.lastPick = r.pickSel; st.fx = 'pick';
      play([{ ms: 160, fx: 'pick', fn: function () {} }].concat(pickBeats()));
    },
    mkSel: function (k) { st.mkSel = k; },
    buy: function (k) {
      var mi = G.marketInfo(st.r, 'you');
      if (st.screen !== 'market' || !mi.can || RES.indexOf(k) < 0 || !mi.ev.short[k]) return;
      st.r.market.you = { buy: k, reason: null }; startNight();
    },
    skipMarket: function () { st.r.market.you = { buy: null, reason: null }; startNight(); },
    toNight: function () { var mi = G.marketInfo(st.r, 'you'); st.r.market.you = { buy: null, reason: mi.reason, auto: true }; startNight(); },
    nightDetails: function () { st.nightOpen = 'you'; st.sheet = 'nightDetails'; },
    nightOpen: function (id) { st.nightOpen = id; },
    toOut: function () { clearTalk(); st.screen = 'out'; },
    tutNext: function () { st.tut = Math.min(5, st.tut + 1); },
    tutPrev: function () { st.tut = Math.max(0, st.tut - 1); },
    tutAns: function (j) { st.tutAns[st.tut] = parseInt(j, 10); },
    tutBell: function () { st.tutBell = true; },
    tutBuy: function () { st.tutBuy = true; },
    toggleReduce: function () { st.reduceUser = !st.reduceUser; },
    toggleBig: function () { st.big = !st.big; },
    skin: function (s) { st.skin = s; }
  };

  /* ---------- 直达某个画面（控制台与截图脚本用） ---------- */
  function freshRound() {
    resetTalk();
    st.nightRes = null; st.nightStage = 0; st.mkSel = null;
    return (st.r = G.newRound(D));
  }
  function setup(name, duel) {
    stopBeats(); st.fx = null; st.sheet = null; st.kp = null; st.toast = null; st.back = null;
    D = name === 'duel' || duel ? G.DUEL : G.DAY6;
    if (name === 'duel') name = 'day';
    var r = freshRound();
    if (name === 'home' || name === 'tutorial' || name === 'out' || name === 'final') { st.screen = name; st.tut = 0; return; }
    if (name === 'weather') { st.back = 'day'; st.screen = 'weather'; return; }
    r.bid = D === G.DUEL ? 5 : 6; r.compare = D === G.DUEL ? ['A', 'B'] : ['C', 'B'];
    st.screen = 'day';
    if (name === 'day' || name === 'keypad') { say('morning'); if (name === 'keypad') st.kp = '30'; return; }
    st.talkShown.seal = true;
    if (name !== 'reveal') st.talkShown.reveal = true;
    G.seal(r, r.bid); st.screen = 'reveal';
    play(revealBeats()); skip();
    r.pickSel = D === G.DUEL ? 'A' : 'B';
    if (name === 'reveal') return;
    A.pick(); skip();
    st.screen = 'market';
    if (name === 'market') return;
    A.buy(D === G.DUEL ? 'fuel' : 'water'); skip();
  }

  function fromHash() {
    var h = {};
    location.hash.replace(/^#/, '').split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) h[p[0]] = decodeURIComponent(p[1] || ''); });
    if (h.skin && SA.text[h.skin]) st.skin = h.skin;
    st.reduceUser = h.reduce === '1';
    st.guides = h.guides !== '0';
    st.big = h.big === '1';
    setup(S[h.screen] || h.screen === 'keypad' || h.screen === 'duel' ? h.screen : 'home', h.duel === '1');
    if (h.tut) st.tut = Math.max(0, Math.min(5, parseInt(h.tut, 10) || 0));
  }

  function init() {
    root = document.getElementById('root');
    scr = document.getElementById('screen');
    document.getElementById('phone').addEventListener('click', function (e) {
      var el = e.target.closest('[data-act]');
      if (!el || el.disabled) return;
      var act = el.dataset.act;
      if (!act || !A[act]) return;
      A[act](el.dataset.arg);
      if (act !== 'talk') render();
    });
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
      if (st.kp === null) return;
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

  SA.app = { st: st, setup: setup, render: render, skip: skip, act: function (a, arg) { A[a](arg); render(); } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
