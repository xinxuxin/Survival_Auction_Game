/* Public table state for the UI, folded only from the engine's public events
 * (see ENGINE.md). Sealed bids and later weather never reach this object:
 * a bid appears at bidsRevealed, a weather card at its forecast. */
(function (root) {
  'use strict';

  const RES = ['water', 'food', 'fuel'];
  const KINDS = [0, 1, 2];
  const CAP = 2, SHOP = 5, START_LIFE = 5;

  function initial(humanSeat) {
    return {
      humanSeat, day: 0, phase: 'notStarted', seatRing: [], decks: [], cards: {},
      players: [0, 1, 2, 3].map(seat => ({ seat, cash: 18, life: START_LIFE, stock: [1, 1, 1], outDay: null })),
      seatOrder: [], today: null, tomorrow: null, need: [1, 1, 1], needTomorrow: [1, 1, 1],
      lots: [], takenBy: [], sealed: {}, bids: null, pickOrder: [], picked: 0,
      discarded: [], market: {}, reports: {}, eliminated: [], allDown: null, result: null,
      days: [], lastEvent: null,
    };
  }

  // A per-day public record for replay, the record sheet and the final card.
  function dayRecord(t) { return t.days[t.days.length - 1]; }

  function fold(t, e) {
    const p = e.seat === undefined ? null : t.players[e.seat];
    const rec = dayRecord(t);
    t.lastEvent = e.type;
    switch (e.type) {
      case 'gameStarted':
        t.seatRing = e.seatRing.slice();
        t.decks = [e.openingDeck, e.secondDeck].map(d => ({ firstDay: d.firstDay, cards: d.cards, bad: d.bad }));
        break;
      case 'dayStarted':
        Object.assign(t, {
          day: e.day, phase: 'bidding', seatOrder: e.seatOrder.slice(), lots: [], takenBy: [], sealed: {},
          bids: null, pickOrder: [], picked: 0, discarded: [], market: {}, reports: {}, eliminated: [],
        });
        t.days.push({ day: e.day, seatOrder: e.seatOrder.slice(), today: null, need: null, needTomorrow: null, lots: [],
          bids: null, pickOrder: [], picks: {}, discarded: [], market: {}, reports: {}, lifeBefore: {}, eliminated: [] });
        break;
      case 'incomePaid': p.cash = e.cashAfter; break;
      case 'forecast':
        t.today = e.today; t.tomorrow = e.tomorrow;
        t.need = e.needToday.slice(); t.needTomorrow = e.needTomorrow.slice();
        t.cards[e.day] = e.today; t.cards[e.day + 1] = e.tomorrow;
        Object.assign(rec, { today: e.today, need: e.needToday.slice(), needTomorrow: e.needTomorrow.slice() });
        break;
      case 'lotsOffered':
        t.lots = e.lots.map(l => l.units.slice());
        t.takenBy = t.lots.map(() => null);
        rec.lots = t.lots.map(u => u.slice());
        break;
      case 'bidSealed': t.sealed[e.seat] = true; break;
      case 'bidsRevealed':
        t.bids = {};
        for (const b of e.bids) t.bids[b.seat] = b.amount;
        t.pickOrder = e.pickOrder.slice();
        t.phase = 'picking';
        rec.bids = Object.assign({}, t.bids); rec.pickOrder = t.pickOrder.slice();
        break;
      case 'lotPicked':
        t.takenBy[e.lot] = e.seat;
        p.cash = e.cashAfter;
        p.stock = p.stock.map((n, k) => n + e.units[k]);
        t.picked++;
        rec.picks[e.seat] = { lot: e.lot, paid: e.paid };
        break;
      case 'lotsDiscarded':
        t.discarded = e.lots.slice(); rec.discarded = e.lots.slice();
        t.phase = 'market';
        break;
      case 'marketPassed':
        t.market[e.seat] = { kind: null, automatic: e.automatic };
        rec.market[e.seat] = null;
        t.phase = 'market';
        break;
      case 'marketBought':
        t.market[e.seat] = { kind: e.kind, automatic: null };
        rec.market[e.seat] = e.kind;
        p.cash = e.cashAfter;
        p.stock = p.stock.map((n, k) => n + Number(k === e.kind));
        t.phase = 'market';
        break;
      case 'nightSettled': {
        const r = e.report, q = t.players[r.seat];
        rec.lifeBefore[r.seat] = q.life;
        t.reports[r.seat] = Object.assign({ lifeBefore: q.life, stockBefore: q.stock.slice() }, r);
        rec.reports[r.seat] = t.reports[r.seat];
        q.stock = r.stockAfter.slice();
        q.life = r.lifeAfter;
        t.phase = 'night';
        break;
      }
      case 'playerEliminated':
        p.outDay = e.day;
        t.eliminated.push(e.seat); rec.eliminated.push(e.seat);
        break;
      case 'allDownWinner': t.allDown = { seat: e.seat, decidedBy: e.decidedBy }; break;
      case 'gameEnded': t.result = e.result; t.phase = 'finished'; break;
    }
    return t;
  }

  function foldAll(humanSeat, events) {
    const t = initial(humanSeat);
    for (const e of events) fold(t, e);
    return t;
  }

  const missing = (stock, need) => KINDS.map(k => Math.max(0, need[k] - stock[k]));
  const total = xs => xs.reduce((a, b) => a + b, 0);

  /* What tonight and tomorrow look like if `units` are added to `stock`. */
  function evalLot(stock, units, need, needTomorrow) {
    const have = KINDS.map(k => stock[k] + (units ? units[k] : 0));
    const short = missing(have, need);
    const keep = KINDS.map(k => Math.min(CAP, Math.max(0, have[k] - need[k])));
    const discard = KINDS.map(k => Math.max(0, have[k] - need[k]) - keep[k]);
    return { have, short, totalShort: total(short), keep, discard: total(discard),
      tomorrow: total(KINDS.map(k => Math.min(keep[k], needTomorrow[k]))) };
  }

  /* Rank lots for a seat by tonight's gap first, then tomorrow's reserve. */
  function bestLot(stock, lots, candidates, need, needTomorrow) {
    let best = null, bestScore = -Infinity;
    for (const i of candidates) {
      const ev = evalLot(stock, lots[i], need, needTomorrow);
      const score = -ev.totalShort * 10 + ev.tomorrow;
      if (score > bestScore) { best = i; bestScore = score; }
    }
    return best;
  }

  /* Remaining cards per deck, counting only cards already forecast (today and tomorrow). */
  function weatherDecks(t) {
    return t.decks.map(d => {
      const shown = Math.max(0, Math.min(d.cards, t.day + 2 - d.firstDay));
      const days = Array.from({ length: d.cards }, (_, i) => d.firstDay + i);
      const shownBad = days.slice(0, shown).filter(day => t.cards[day] && t.cards[day].hazard !== null).length;
      return Object.assign({}, d, { shown, days, remainingCards: d.cards - shown, remainingBad: d.bad - shownBad });
    });
  }

  /* A stand-in player that sees only the human view, for debug jumps and tools.
   * newcomer: bid 3 when short, take the box that fills most, buy when short.
   * pass: never bids or buys. */
  function autopilot(view, style) {
    const { phase, cash, stock, availableLots, needToday, needTomorrow, missingTonight, shopPrice } = view;
    if (phase === 'bidding') {
      const amount = style === 'pass' || missingTonight === 0 ? 0 : Math.min(cash, 3);
      return amount ? { type: 'bid', amount } : { type: 'skipBid' };
    }
    if (phase === 'picking') {
      return { type: 'pick', lot: bestLot(stock, view.lots.map(l => l.units), availableLots, needToday, needTomorrow) };
    }
    const kind = KINDS.find(k => stock[k] < needToday[k]);
    return style !== 'pass' && kind !== undefined && cash >= shopPrice ? { type: 'buy', kind } : { type: 'passMarket' };
  }

  const api = { RES, KINDS, CAP, SHOP, START_LIFE, initial, fold, foldAll, missing, total, evalLot, bestLot, weatherDecks, autopilot };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.SA || (root.SA = {})).table = api;
})(globalThis);
