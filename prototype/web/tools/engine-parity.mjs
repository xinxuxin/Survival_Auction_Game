// Node 22+. Re-run the JS engine from Swift's seeds, not from Swift's random draws.
import assert from 'node:assert/strict';
import { createReadStream, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import { runInNewContext } from 'node:vm';

const require = createRequire(import.meta.url);
const engine = require('../js/engine.js');
const fixtures = name => new URL(`fixtures/${name}.jsonl`, import.meta.url);
const strategies = ['adaptive', 'b0', 'b1', 'b3', 'b5', 'b8'];

function parseExact(line) {
  // JSONEncoder emits UInt64 as bare numbers. Never convert rollBits or seed via Number.
  return JSON.parse(line, (key, value, context) =>
    key === 'seed' || key === 'rollBits' ? BigInt(context.source) : value);
}

function compare(expected, actual, path, report) {
  if (expected === actual) return;
  if (Array.isArray(expected) && Array.isArray(actual)) {
    if (expected.length !== actual.length) report(`${path}.length`, expected.length, actual.length);
    for (let i = 0; i < Math.min(expected.length, actual.length); i++) {
      compare(expected[i], actual[i], `${path}[${i}]`, report);
    }
  } else if (expected && actual && typeof expected === 'object' && typeof actual === 'object' &&
             !Array.isArray(expected) && !Array.isArray(actual)) {
    // Follow the port's field order (seat order and lots before dependent draws/bids).
    for (const key of new Set([...Object.keys(actual), ...Object.keys(expected)])) {
      compare(expected[key], actual[key], `${path}.${key}`, report);
    }
  } else report(path, expected, actual);
}

async function checkTraces(file, gamesPerStrategy, seedStart = 510000n) {
  const counts = new Map(strategies.map(s => [s, { seeds: new Set(), days: 0, gamesWithDiffs: 0, diffs: 0 }]));
  let printed = 0;
  for await (const line of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
    const expected = parseExact(line);
    const { strategy, seed } = expected;
    const count = counts.get(strategy);
    assert(count, `Unexpected strategy ${strategy}`);
    assert(seed >= seedStart && seed < seedStart + BigInt(gamesPerStrategy), `Unexpected seed ${seed}`);
    assert(!count.seeds.has(seed), `Duplicate ${strategy} seed ${seed}`);
    count.seeds.add(seed);
    count.days += expected.days.length;
    const { trace } = engine.simulate({ seed, strategy, seating: 'survivors' });
    const before = count.diffs;
    compare(expected, trace, 'trace', (path, swift, js) => {
      count.diffs++;
      if (printed++ < 12) {
        const repr = value => JSON.stringify(value, (_, v) => typeof v === 'bigint' ? v.toString() : v);
        console.error(`${strategy} seed ${seed} ${path}: Swift=${repr(swift)} JS=${repr(js)}`);
      }
    });
    if (count.diffs > before) count.gamesWithDiffs++;
  }
  let total = 0, days = 0, diffs = 0;
  for (const [strategy, count] of counts) {
    assert.equal(count.seeds.size, gamesPerStrategy, `Incomplete ${strategy} seed set`);
    console.log(`${strategy}: ${count.seeds.size} games, ${count.days} days, ${count.gamesWithDiffs} games with differences, ${count.diffs} differences`);
    total += count.seeds.size;
    days += count.days;
    diffs += count.diffs;
  }
  console.log(`Survivor total: ${total} games, ${days} days, ${diffs} differences`);
  if (diffs) process.exitCode = 1;
}

// GameEvent's Swift Codable layout; the UI instead sees flat, tagged objects.
function swiftEvent(event) {
  const { type, ...fields } = event;
  switch (type) {
    case 'gameStarted': fields.gameID = JSON.rawJSON(fields.gameID); break;
    case 'forecast':
      for (const key of ['today', 'tomorrow']) {
        if (fields[key].hazard === null) fields[key] = { hard: fields[key].hard };
      }
      break;
    case 'marketPassed': if (fields.automatic === null) delete fields.automatic; break;
    case 'nightSettled': return { nightSettled: { _0: fields.report } };
    case 'gameEnded': {
      const result = { ...fields.result };
      if (result.decidedBy === null) delete result.decidedBy;
      return { gameEnded: { _0: result } };
    }
  }
  return { [type]: fields };
}

function eventHash(events) {
  const json = JSON.stringify(events.map(swiftEvent), (_, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value) || JSON.isRawJSON(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
  });
  let hash = 0xCBF29CE484222325n;
  for (const byte of Buffer.from(json)) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x00000100000001B3n);
  return hash.toString(16);
}

function humanAction(view) {
  switch (view.phase) {
    case 'bidding': return { type: 'bid', amount: Math.min(view.cash, 2 + view.day % 3) };
    case 'picking': {
      const total = lot => view.lots[lot].units.reduce((a, b) => a + b, 0);
      const lot = view.availableLots.reduce((best, i) => total(i) > total(best) ? i : best);
      return { type: 'pick', lot };
    }
    case 'market': {
      const kind = view.stock.findIndex((n, k) => n < view.needToday[k]);
      return kind >= 0 && view.cash >= view.shopPrice ? { type: 'buy', kind } : { type: 'passMarket' };
    }
    default: assert.fail(`Unexpected wait in ${view.phase}`);
  }
}

function playHuman(seed, humanSeat) {
  const session = engine.newGame({ seed, humanSeat, gameID: seed });
  const allEvents = session.events;
  while (session.waitingForHuman) {
    allEvents.push(...session.submit(humanAction(session.view), session.eventCount));
    assert.equal(allEvents.length, session.eventCount);
  }
  assert.deepEqual(allEvents, session.events);
  assert(session.result, 'No human input pending and no result');
  return allEvents;
}

function checkGoldenGames() {
  // Pinned by Tests/AuctionBotsTests/GoldenGameTests.swift, not by this port.
  const golden = [
    { seed: '1', humanSeat: 0, eventHash: '654238f916e10aed', events: 244, endDay: 11, winner: 3, allDown: false },
    { seed: '2', humanSeat: 0, eventHash: '58ecb856d8e340a9', events: 384, endDay: 18, winner: 3, allDown: true },
    { seed: '510000', strategy: 'adaptive', eventHash: '1d558b91bb370c41', events: 378, endDay: 17, winner: 0, allDown: false },
    { seed: '510001', strategy: 'b3', eventHash: 'f5686359a5441ad9', events: 366, endDay: 19, winner: 3, allDown: false },
    { seed: '510002', strategy: 'b8', eventHash: 'e25933e98513cac', events: 187, endDay: 8, winner: 3, allDown: false },
  ];
  const extra = readFileSync(fixtures('scripted-events'), 'utf8').trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(extra.map(({ seed, humanSeat }) => [seed, humanSeat]), [['3', 0], ['0', 2], ['18446744073709551615', 3]]);
  for (const { seed, strategy, humanSeat, ...expected } of [...golden, ...extra]) {
    const events = strategy ? engine.simulate({ seed, strategy }).events : playHuman(seed, humanSeat);
    const { day: endDay, winner, allDown } = events.at(-1).result;
    const actual = { eventHash: eventHash(events), events: events.length, endDay, winner, allDown };
    assert.deepEqual(actual, expected, `${strategy ?? 'scripted human'} seed ${seed}, seat ${humanSeat ?? 0}`);
  }
  console.log('Event log hashes: 5 Swift goldens + 3 additional scripted-human games, 0 differences');
}

function checkPublicBoundary() {
  const context = runInNewContext(readFileSync(new URL('../js/engine.js', import.meta.url), 'utf8') + '\nSA.engine');
  assert.equal(context.simulate, undefined);
  const browser = context.newGame({ seed: 1 });
  const game = engine.newGame({ seed: 1 });
  assert.equal(JSON.stringify(browser.events), JSON.stringify(game.events));
  assert.equal(JSON.stringify(browser.view), JSON.stringify(game.view));
  assert.deepEqual(Object.keys(game.view).sort(), [
    'aliveCount', 'availableLots', 'cash', 'day', 'life', 'lots', 'missingTonight', 'needToday', 'needTomorrow',
    'ownBid', 'phase', 'seat', 'seatOrder', 'shopPrice', 'stock', 'weatherDecks',
  ]);
  assert.equal(game.view.ownBid, null);
  assert.equal(game.view.day, 1);
  assert(game.waitingForHuman);
  assert.deepEqual(game.events.filter(e => e.type === 'bidSealed'), [1, 2, 3].map(seat => ({ type: 'bidSealed', seat })));
  assert(!game.events.some(e => e.type === 'bidsRevealed'));
  assert.deepEqual(game.events.filter(e => e.type === 'forecast').map(e => e.day), [1]);
  assert.deepEqual(game.view.weatherDecks.map(d => d.remainingCards), [6, 9]);
  assert(!Object.hasOwn(game.events[0], 'seed'));
  const before = game.eventCount, oldView = game.view;
  const reject = (action, code, token) => {
    const oldEvents = game.events, view = game.view;
    assert.throws(() => game.submit(action, token), { code });
    assert.deepEqual(game.events, oldEvents);
    assert.deepEqual(game.view, view);
  };
  reject({ type: 'bid', amount: 1.5 }, 'invalidBid');
  reject({ type: 'bid', amount: -1 }, 'negativeBid');
  reject({ type: 'bid', amount: 26 }, 'bidExceedsCash');
  reject({ type: 'pick', lot: 0 }, 'wrongPhase');
  reject({ type: 'bid', get amount() { game.submit({ type: 'skipBid' }); return 3; } }, 'reentrantSubmit');
  assert.throws(() => { game.view.stock[0] = 99; }, TypeError);
  assert.throws(() => { game.events[0].seatRing[0] = 99; }, TypeError);
  game.events.length = 0; // Mutating the returned array cannot truncate the session.
  const delta = game.submit({ type: 'bid', amount: 3 });
  assert.deepEqual(delta, game.events.slice(before));
  assert.equal(oldView.phase, 'bidding');
  assert.equal(oldView.ownBid, null);
  assert.equal(game.view.phase, 'picking');
  reject({ type: 'pick', lot: 1 }, 'staleCommand', before);
  reject({ type: 'pick', lot: 0 }, 'lotAlreadyTaken');
  reject({ type: 'pick', lot: 4 }, 'invalidLot');
  game.submit({ type: 'pick', lot: 1 });
  assert.equal(game.view.day, 2);
  game.submit({ type: 'skipBid' });
  assert.equal(game.view.phase, 'market');
  reject({ type: 'buy', kind: 3 }, 'invalidKind');
  reject({ type: 'buy', kind: 0 }, 'notShortTonight');
  const pass = game.submit({ type: 'passMarket' });
  assert.deepEqual(pass[0], { type: 'marketPassed', seat: 0, automatic: null });
  // No further human input after elimination: the last submit must still reach a result.
  while (game.waitingForHuman) game.submit(game.view.phase === 'market' ? { type: 'passMarket' } : { type: 'skipBid' });
  assert(game.result);
  assert(game.events.at(-1).type === 'gameEnded');
  assert(game.events.find(e => e.type === 'playerEliminated' && e.seat === 0).day < game.result.day);
  reject({ type: 'skipBid' }, 'gameOver');
  assert.throws(() => engine.newGame({ seed: Number.MAX_SAFE_INTEGER + 1 }), RangeError);
  assert.throws(() => engine.newGame({ seed: '18446744073709551616' }), RangeError);
  console.log('Public API: classic script/require, sealed bids, snapshots, validation and post-elimination continuation passed');
}

const args = process.argv.slice(2);
assert(args.length === 0 || ((args.length === 2 || args.length === 4) && args[0] === '--full'
  && (args.length === 2 || args[2] === '--seed-start')),
  'Usage: node engine-parity.mjs [--full /path/to/swift-survivor.jsonl [--seed-start S]]  (500 games per strategy, seeds S..S+499, default S=510000)');
await checkTraces(args.length ? args[1] : fixtures('survivor-sample'), args.length ? 500 : 8,
  args.length === 4 ? BigInt(args[3]) : 510000n);
if (!process.exitCode) {
  checkGoldenGames();
  checkPublicBoundary();
}
