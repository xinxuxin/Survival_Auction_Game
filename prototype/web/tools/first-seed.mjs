// Pick the fixed seed for the guided first game: node tools/first-seed.mjs [count]
// Plays every seed with a "follows the pointing hand" newcomer (bid a little
// when short, take the box that fills the most of tonight's gap, buy at the
// market when still short) and scores how gentle the first days are.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const engine = require('../js/engine.js');
const table = require('../js/table.js');

export const newcomer = view => table.autopilot(view, 'newcomer');

export function score(seed) {
  const s = engine.newGame({ seed: String(seed) });
  const t = table.foldAll(0, s.events);
  const day1Missing = s.view.missingTonight;
  let firstOut = null, humanOut = null, lostByDay4 = 0, day1Filled = false, marketDay = null, tieDay = null, discardDay = null;
  let day1Tie = false;
  while (s.waitingForHuman) {
    const v = s.view;
    if (v.phase === 'market' && marketDay === null) marketDay = v.day;
    for (const e of s.submit(newcomer(v))) {
      table.fold(t, e);
      if (e.type === 'bidsRevealed') {
        const amounts = e.bids.filter(b => b.amount > 0).map(b => b.amount);
        if (new Set(amounts).size < amounts.length) {
          if (tieDay === null) tieDay = t.day;
          if (t.day === 1) day1Tie = true;
        }
      }
      if (e.type === 'lotPicked' && e.seat === 0 && t.day === 1) {
        day1Filled = table.missing(t.players[0].stock, t.need).every(n => n === 0);
      }
      if (e.type === 'nightSettled' && e.report.seat === 0 && t.day <= 4) lostByDay4 += e.report.shortage;
      if (e.type === 'nightSettled' && e.report.discarded > 0 && discardDay === null) discardDay = t.day;
      if (e.type === 'playerEliminated') {
        if (firstOut === null) firstOut = e.day;
        if (e.seat === 0) humanOut = e.day;
      }
    }
  }
  const r = s.result;
  return { seed, day1Missing, day1Filled, day1Tie, lostByDay4, firstOut, humanOut, marketDay, tieDay, discardDay,
    endDay: r.day, winner: r.winner, allDown: r.allDown };
}

// "Moderate pressure": day 1 shows a gap the first box can fill, no tie on
// day 1, nobody leaves before day 7, at most one light lost in four days, the
// market step really happens by day 3, and the newcomer lasts past day 9.
export function gentle(x) {
  return x.day1Missing === 1 && x.day1Filled && !x.day1Tie && x.lostByDay4 <= 1 &&
    (x.firstOut === null || x.firstOut >= 7) && x.marketDay !== null && x.marketDay <= 3 &&
    (x.humanOut === null || x.humanOut >= 10);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const count = Number(process.argv[2] || 2000);
  const hits = [];
  for (let seed = 1; seed <= count; seed++) {
    const x = score(seed);
    if (gentle(x)) hits.push(x);
  }
  console.log(`${hits.length} / ${count} seeds pass the gentle-start filter`);
  for (const x of hits.slice(0, 15)) console.log(JSON.stringify(x));
}
