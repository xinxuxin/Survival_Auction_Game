/* Port of AuctionRules and AuctionBots for the static web prototype. */
(function (root) {
  'use strict';

  const RULES_VERSION = 2;
  const RANDOM_ALGORITHM = 'xoshiro256**+splitmix64-streams/1';
  const CONFIG_ID = '52_holdout';
  const SEATS = [0, 1, 2, 3];
  const KINDS = [0, 1, 2]; // water, food, fuel
  const PAIRS = [[0, 1], [0, 2], [1, 2]];
  const STARTING_CASH = 18, INCOME = 7, STARTING_LIFE = 5, STARTING_STOCK = 1;
  const STOCK_CAP = 2, SHOP_PRICE = 5, DUEL_EARLY_UNITS = 2;
  const OPENING_CARDS = 8, OPENING_BAD = 7, SECOND_CARDS = 9;
  const HARD_DAY = 18;
  const LAST_DAY = HARD_DAY - 1 + KINDS.length * STOCK_CAP + STARTING_LIFE;
  const sum = xs => xs.reduce((a, b) => a + b, 0);
  const four = value => SEATS.map(() => value);
  const sortedSeats = order => order.slice().sort((a, b) => a - b);
  const untaken = takenBy => takenBy.flatMap((seat, lot) => seat === null ? [lot] : []);
  const u64 = x => BigInt.asUintN(64, x);

  function uint64(value) {
    if (typeof value === 'bigint' ||
        (typeof value === 'number' && Number.isSafeInteger(value)) ||
        (typeof value === 'string' && /^[0-9]+$/.test(value))) {
      const n = BigInt(value);
      if (n >= 0n && n === u64(n)) return n;
    }
    throw new RangeError('Expected a UInt64 seed or game ID');
  }

  // Random.swift: overflowing operations wrap at exactly 64 bits, including left shifts.
  function splitMix64(state) {
    return function next() {
      state = u64(state + 0x9E3779B97F4A7C15n);
      let z = state;
      z = u64((z ^ (z >> 30n)) * 0xBF58476D1CE4E5B9n);
      z = u64((z ^ (z >> 27n)) * 0x94D049BB133111EBn);
      return z ^ (z >> 31n);
    };
  }

  const rotl = (x, k) => u64(x << k) | (x >> (64n - k));
  class Xoshiro256StarStar {
    constructor(seed) {
      const next = splitMix64(seed);
      this.s0 = next(); this.s1 = next(); this.s2 = next(); this.s3 = next();
      if ((this.s0 | this.s1 | this.s2 | this.s3) === 0n) this.s0 = 1n;
    }
    next() {
      const result = u64(rotl(u64(this.s1 * 5n), 7n) * 9n);
      const t = u64(this.s1 << 17n);
      this.s2 ^= this.s0;
      this.s3 ^= this.s1;
      this.s1 ^= this.s2;
      this.s0 ^= this.s3;
      this.s2 ^= t;
      this.s3 = rotl(this.s3, 45n);
      return result;
    }
    uniform(bound) {
      const n = BigInt(bound);
      let product = this.next() * n;
      if (u64(product) < n) {
        const threshold = u64(-n) % n;
        while (u64(product) < threshold) product = this.next() * n;
      }
      return Number(product >> 64n);
    }
    unitDouble() {
      return Number(this.next() >> 11n) * 2 ** -53;
    }
    shuffled(items) {
      const copy = items.slice();
      for (let i = copy.length - 1; i > 0; i--) {
        const j = this.uniform(i + 1);
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    }
  }

  function stream(seed, purpose, index = 0) {
    const k1 = splitMix64(seed)();
    const k2 = splitMix64(k1 ^ u64(BigInt(purpose) * 0xD1B54A32D192ED03n))();
    return new Xoshiro256StarStar(splitMix64(k2 ^ u64(BigInt(index) * 0x8CB92BA72F3D8DD7n))());
  }

  // Supply.swift: the shuffled hazard order is consumed from its end and spans both decks.
  function weatherSchedule(seed) {
    const rng = stream(seed, 2);
    const deck = (cards, bad) => rng.shuffled(Array.from({ length: cards }, (_, i) => i < bad));
    const opening = deck(OPENING_CARDS, OPENING_BAD);
    const secondBad = rng.uniform(SECOND_CARDS + 1);
    const second = deck(SECOND_CARDS, secondBad);
    const flags = opening.concat(second, Array(LAST_DAY + 2 - HARD_DAY).fill(true));
    let order = [];
    const days = flags.map((bad, i) => {
      if (!bad) return { hazard: null, hard: false };
      if (!order.length) order = rng.shuffled(KINDS);
      return { hazard: order.pop(), hard: i + 1 >= HARD_DAY };
    });
    return {
      days,
      openingDeck: { firstDay: 1, cards: OPENING_CARDS, bad: OPENING_BAD },
      secondDeck: { firstDay: OPENING_CARDS + 1, cards: SECOND_CARDS, bad: secondBad },
    };
  }

  function demand({ hazard, hard }) {
    const need = [1, 1, 1];
    if (hazard !== null) {
      need[hazard]++;
      if (hard) need[(hazard + 1) % KINDS.length]++;
    }
    return need;
  }

  function dealLots(seed, day, alive, weather) {
    const rng = stream(seed, 3, day);
    const pair = index => ({ units: KINDS.map(kind => Number(PAIRS[index].includes(kind))) });
    let indices = rng.shuffled(KINDS);
    if (alive === 2) {
      return indices.slice(0, 2).map(index => {
        const kinds = PAIRS[index];
        const lot = pair(index);
        if (day < HARD_DAY) {
          for (const kind of kinds) lot.units[kind] = DUEL_EARLY_UNITS;
        } else {
          const extra = kinds.includes(weather.hazard) ? weather.hazard : kinds[rng.uniform(2)];
          lot.units[extra]++;
        }
        return lot;
      });
    }
    if (alive === 4) {
      indices.push(rng.uniform(PAIRS.length));
      indices = rng.shuffled(indices);
    }
    const lots = indices.map(pair);
    const bonus = rng.uniform(lots.length);
    lots[bonus].units[PAIRS[indices[bonus]][rng.uniform(2)]]++;
    return lots;
  }

  // BotBrain.swift / Autopilot.swift. Like Swift, score all lots with only a seat's view.
  const PROFILES = {
    careful: { tonight: 5, tomorrow: 1.7, intensity: 0.37, marginWeight: 0.25 },
    future: { tonight: 4, tomorrow: 3, intensity: 0.37, marginWeight: 0.29 },
    gambler: { tonight: 5, tomorrow: 1.2, intensity: 0.42, marginWeight: 0.33 },
    adaptive: { tonight: 5, tomorrow: 1.8, intensity: 0.38, marginWeight: 0.30 },
  };
  const SIM_STRATEGIES = { adaptive: 'adaptive', b0: 0, b1: 1, b3: 3, b5: 5, b8: 8 };
  const missing = (stock, need) => sum(KINDS.map(k => Math.max(0, need[k] - stock[k])));

  function bidRandomness(seed, seat, day) {
    const rng = stream(seed, 0x100 + seat, day);
    return { roll: rng.unitDouble(), jitter: rng.uniform(3) - 1 };
  }

  function lotValues(view, profile) {
    return view.lots.map(({ units }) => {
      let gapAfter = 0, reserve = 0;
      for (const k of KINDS) {
        const before = view.stock[k] - view.needToday[k];
        const net = before + units[k];
        gapAfter += Math.max(0, -net);
        reserve += Math.min(Math.max(0, net), view.needTomorrow[k]) -
                   Math.min(Math.max(0, before), view.needTomorrow[k]);
      }
      return {
        score: profile.tonight * (view.missingTonight - gapAfter) + profile.tomorrow * reserve,
        gapAfter,
      };
    });
  }

  function botBid(view, controller, profile, { roll, jitter }) {
    const values = lotValues(view, profile);
    const [best, second = 0] = values.map(v => v.score).sort((a, b) => b - a);
    if (best <= 0) return 0;
    const { cash, life, shopPrice: price, missingTonight: gap } = view;
    const bestGap = Math.min(...values.map(v => v.gapAfter));
    const unfilled = Math.max(0, gap - Number(cash >= price));
    let cap = cash - (bestGap > 0 && cash >= price ? price : 0);
    if (cap < 1) {
      if (unfilled >= life && bestGap < gap) cap = cash;
      else return 0;
    }
    if (controller === 'careful') {
      cap = Math.min(cap, Math.max(1, Math.trunc(cash / (gap > 0 ? 3 : 5))));
      if (gap === 0) cap = Math.min(cap, 2);
    }
    if (gap === 0 && cash <= price + 2) return 0;
    const gambler = controller === 'gambler';
    const danger = unfilled >= life ? (gambler ? 4 : 2) : 0;
    const margin = best - second;
    let raw = 1 + Math.trunc(profile.intensity * best + profile.marginWeight * margin) + danger;
    if (gambler && margin >= 3 && roll < 0.25) raw += 3;
    return Math.min(cap, Math.max(1, raw + jitter));
  }

  function botAction(view, controller, randomness) {
    const fixed = typeof controller === 'number';
    const profile = fixed ? PROFILES.adaptive : PROFILES[controller];
    switch (view.phase) {
      case 'bidding':
        return { type: 'bid', amount: fixed ? Math.min(view.cash, controller) :
          botBid(view, controller, profile, randomness) };
      case 'picking': {
        const values = lotValues(view, profile);
        let best = view.availableLots[0];
        for (const lot of view.availableLots) {
          if (values[lot].score > values[best].score) best = lot;
        }
        return { type: 'pick', lot: best };
      }
      case 'market': {
        const kind = KINDS.find(k => view.stock[k] < view.needToday[k]);
        return view.cash >= view.shopPrice && kind !== undefined ? { type: 'buy', kind } : { type: 'passMarket' };
      }
      default: throw new Error(`No bot action in ${view.phase}`);
    }
  }

  class RuleError extends Error {
    constructor(code) {
      super(code);
      this.name = 'RuleError';
      this.code = code;
    }
  }

  // Events share no mutable references with callers or with subsequent transitions.
  function freezeTree(value) {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) {
      for (const child of Object.values(value)) freezeTree(child);
      Object.freeze(value);
    }
    return value;
  }

  // Engine.swift: no automatic step yields to the caller mid-transition.
  function createTable({ seed, gameID, controllers, seating }) {
    const seatRing = stream(seed, 1).shuffled(SEATS);
    const weather = weatherSchedule(seed);
    const players = controllers.map((controller, seat) => ({
      controller, seat, cash: STARTING_CASH, life: STARTING_LIFE,
      stock: KINDS.map(() => STARTING_STOCK), eliminatedOnDay: null,
    }));
    const events = [];
    let today, headIndex = 0, result = null, firstElimination = null, duelDays = 0;
    let phase = 'notStarted';
    const isAlive = seat => players[seat].eliminatedOnDay === null;
    const emit = (type, fields) => events.push(freezeTree({ type, ...fields }));

    function startDay(day) {
      if (day > 1) {
        do { headIndex = (headIndex + 1) % SEATS.length; }
        while (seating === 'survivors' && !isAlive(seatRing[headIndex]));
      }
      const order = SEATS.map(i => seatRing[(headIndex + i) % SEATS.length]).filter(isAlive);
      if (order.length === 2) duelDays++;
      emit('dayStarted', { day, seatOrder: order });
      for (const seat of order) {
        players[seat].cash += INCOME;
        emit('incomePaid', { seat, amount: INCOME, cashAfter: players[seat].cash });
      }
      const weatherToday = weather.days[day - 1], weatherTomorrow = weather.days[day];
      const needToday = demand(weatherToday), needTomorrow = demand(weatherTomorrow);
      emit('forecast', { day, today: weatherToday, needToday, tomorrow: weatherTomorrow, needTomorrow });
      const lots = dealLots(seed, day, order.length, weatherToday);
      emit('lotsOffered', { day, lots });
      today = { day, order, needToday, needTomorrow, lots,
        takenBy: lots.map(() => null), bids: four(null), pickQueue: [], marketDone: four(false) };
      phase = 'bidding';
    }

    function reveal() {
      const bids = today.order.map(seat => ({ seat, amount: today.bids[seat] }));
      // Stable sort retains today's seat order at equal prices.
      const pickOrder = bids.filter(bid => bid.amount > 0).sort((a, b) => b.amount - a.amount).map(bid => bid.seat);
      today.pickQueue = pickOrder.slice();
      phase = 'picking';
      emit('bidsRevealed', { bids, pickOrder });
      if (!pickOrder.length) openMarket();
    }

    function openMarket() {
      const lots = untaken(today.takenBy);
      if (lots.length) emit('lotsDiscarded', { lots });
      phase = 'market';
      for (const seat of sortedSeats(today.order)) {
        const { stock, cash } = players[seat];
        const short = missing(stock, today.needToday) > 0;
        const affordable = cash >= SHOP_PRICE;
        if (short && affordable) continue;
        const automatic = short ? 'cannotAfford' : affordable ? 'notShort' : 'notShortAndCannotAfford';
        today.marketDone[seat] = true;
        emit('marketPassed', { seat, automatic });
      }
      closeMarketIfDone();
    }

    function closeMarketIfDone() {
      if (today.order.every(seat => today.marketDone[seat])) night();
    }

    function allDownWinner(satisfied) {
      const keys = [
        ['life', seat => players[seat].life],
        ['satisfiedTonight', seat => satisfied[seat]],
        ['tomorrowStock', seat => sum(KINDS.map(k => Math.min(players[seat].stock[k], today.needTomorrow[k])))],
      ];
      let contenders = today.order;
      for (const [decidedBy, key] of keys) {
        const best = Math.max(...contenders.map(key));
        contenders = contenders.filter(seat => key(seat) === best);
        if (contenders.length === 1) return { winner: contenders[0], decidedBy };
      }
      return { winner: contenders[0], decidedBy: 'seatOrder' };
    }

    function night() {
      const { day, order, needToday: need } = today;
      const seats = sortedSeats(order);
      const satisfied = four(0);
      for (const seat of seats) {
        const p = players[seat];
        const usedByKind = KINDS.map(k => Math.min(p.stock[k], need[k]));
        const shortageByKind = KINDS.map(k => need[k] - usedByKind[k]);
        const left = KINDS.map(k => p.stock[k] - usedByKind[k]);
        const stockAfter = left.map(n => Math.min(STOCK_CAP, n));
        const discardedByKind = KINDS.map(k => left[k] - stockAfter[k]);
        satisfied[seat] = sum(usedByKind);
        const shortage = sum(shortageByKind);
        p.stock = stockAfter;
        p.life -= shortage;
        emit('nightSettled', { report: { seat, need, usedByKind, shortageByKind, discardedByKind,
          satisfied: satisfied[seat], shortage, lifeAfter: p.life, stockAfter, discarded: sum(discardedByKind) } });
      }
      const survivors = order.filter(seat => players[seat].life > 0);
      if (survivors.length < SEATS.length && firstElimination === null) firstElimination = day;
      if (!survivors.length) result = { day, allDown: true, ...allDownWinner(satisfied) };
      else if (survivors.length === 1) result = { day, allDown: false, winner: survivors[0], decidedBy: null };
      for (const seat of seats) {
        if (players[seat].life <= 0) {
          players[seat].eliminatedOnDay = day;
          emit('playerEliminated', { seat, day });
        }
      }
      if (result) {
        if (result.allDown) emit('allDownWinner', { seat: result.winner, day, decidedBy: result.decidedBy });
        phase = 'finished';
        emit('gameEnded', { result });
      } else {
        if (day >= LAST_DAY) throw new Error(`Game exceeded day ${LAST_DAY}`);
        startDay(day + 1);
      }
    }

    function pendingSeats() {
      if (phase === 'bidding') return sortedSeats(today.order.filter(seat => today.bids[seat] === null));
      if (phase === 'picking') return today.pickQueue.slice(0, 1);
      if (phase === 'market') return sortedSeats(today.order.filter(seat => !today.marketDone[seat]));
      return [];
    }

    function apply(seat, action) {
      if (phase === 'finished') throw new RuleError('gameOver');
      if (!isAlive(seat)) throw new RuleError('playerEliminated');
      const p = players[seat];
      const type = action?.type;
      switch (type) {
        case 'skipBid':
        case 'bid': {
          const amount = type === 'skipBid' ? 0 : action.amount;
          if (phase !== 'bidding') throw new RuleError('wrongPhase');
          if (today.bids[seat] !== null) throw new RuleError('alreadySubmitted');
          if (!Number.isInteger(amount)) throw new RuleError('invalidBid');
          if (amount < 0) throw new RuleError('negativeBid');
          if (amount > p.cash) throw new RuleError('bidExceedsCash');
          today.bids[seat] = amount === 0 ? 0 : amount; // Normalize JS -0.
          emit('bidSealed', { seat });
          if (today.order.every(s => today.bids[s] !== null)) reveal();
          break;
        }
        case 'pick': {
          const { lot } = action;
          if (phase !== 'picking') throw new RuleError('wrongPhase');
          if (today.pickQueue[0] !== seat) throw new RuleError('notYourTurn');
          if (!Number.isInteger(lot) || lot < 0 || lot >= today.lots.length) throw new RuleError('invalidLot');
          if (today.takenBy[lot] !== null) throw new RuleError('lotAlreadyTaken');
          const paid = today.bids[seat], { units } = today.lots[lot];
          p.cash -= paid;
          p.stock = p.stock.map((n, k) => n + units[k]);
          today.takenBy[lot] = seat;
          today.pickQueue.shift();
          emit('lotPicked', { seat, lot, units, paid, cashAfter: p.cash });
          if (!today.pickQueue.length) openMarket();
          break;
        }
        case 'buy':
        case 'passMarket': {
          if (phase !== 'market') throw new RuleError('wrongPhase');
          if (today.marketDone[seat]) throw new RuleError('alreadySubmitted');
          if (type === 'buy') {
            const { kind } = action;
            if (!KINDS.includes(kind)) throw new RuleError('invalidKind');
            if (p.stock[kind] >= today.needToday[kind]) throw new RuleError('notShortTonight');
            if (p.cash < SHOP_PRICE) throw new RuleError('cannotAfford');
            p.cash -= SHOP_PRICE;
            p.stock = p.stock.map((n, k) => n + Number(k === kind));
            emit('marketBought', { seat, kind, price: SHOP_PRICE, cashAfter: p.cash });
          } else {
            emit('marketPassed', { seat, automatic: null });
          }
          today.marketDone[seat] = true;
          closeMarketIfDone();
          break;
        }
        default: throw new RuleError('invalidAction');
      }
    }

    function view(seat) {
      const { cash, life, stock } = players[seat];
      const { day, needToday, needTomorrow, lots, order } = today;
      const weatherDecks = [weather.openingDeck, weather.secondDeck].map(deck => {
        const shown = Math.max(0, Math.min(deck.cards, day + 2 - deck.firstDay));
        const start = deck.firstDay - 1;
        const shownBad = weather.days.slice(start, start + shown).filter(card => card.hazard !== null).length;
        return { ...deck, remainingCards: deck.cards - shown, remainingBad: deck.bad - shownBad };
      });
      return freezeTree({ seat, day, phase, cash, life, stock, needToday, needTomorrow, lots,
        availableLots: phase === 'bidding' || phase === 'picking' ? untaken(today.takenBy) : [],
        shopPrice: SHOP_PRICE, aliveCount: order.length, seatOrder: order, ownBid: today.bids[seat],
        weatherDecks, missingTonight: missing(stock, needToday) });
    }

    function runComputers() {
      let seat;
      while ((seat = pendingSeats().find(s => controllers[s] !== 'human')) !== undefined) {
        const randomness = phase === 'bidding' ? bidRandomness(seed, seat, today.day) : undefined;
        apply(seat, botAction(view(seat), controllers[seat], randomness));
      }
    }

    // A decimal string keeps a UInt64 ID exact in JSON without exposing the seed.
    emit('gameStarted', { gameID: gameID.toString(), rulesVersion: RULES_VERSION, configID: CONFIG_ID,
      seatRing, openingDeck: weather.openingDeck, secondDeck: weather.secondDeck });
    startDay(1);
    runComputers();
    return { view, pendingSeats, events, apply, runComputers, seatRing, weather,
      get result() { return result; }, get firstElimination() { return firstElimination; },
      get duelDays() { return duelDays; } };
  }

  // UI boundary: the table (including sealed bids and weather schedule) stays in a closure.
  function newGame({ seed, humanSeat = 0, gameID = 0 } = {}) {
    if (!SEATS.includes(humanSeat)) throw new RuleError('unknownSeat');
    const controllers = ['careful', 'future', 'gambler'];
    controllers.splice(humanSeat, 0, 'human');
    const table = createTable({ seed: uint64(seed), gameID: uint64(gameID), controllers, seating: 'survivors' });
    let submitting = false;
    return Object.freeze({
      get view() { return table.view(humanSeat); },
      get events() { return table.events.slice(); },
      get eventCount() { return table.events.length; },
      get waitingForHuman() { return table.pendingSeats().includes(humanSeat); },
      get result() { return table.result; },
      submit(action, expectedEventCount = table.events.length) {
        const before = table.events.length;
        if (expectedEventCount !== before) throw new RuleError('staleCommand');
        if (submitting) throw new RuleError('reentrantSubmit');
        submitting = true;
        try {
          table.apply(humanSeat, action);
          table.runComputers();
          return table.events.slice(before);
        } finally {
          submitting = false;
        }
      },
    });
  }

  // Node-only offline simulator. No trace hook or unrestricted views on the browser API.
  function simulate({ seed, strategy, seating = 'survivors' }) {
    seed = uint64(seed);
    if (!Object.hasOwn(SIM_STRATEGIES, strategy) || !['survivors', 'fixed4'].includes(seating)) {
      throw new RangeError('Unknown simulation strategy or seating');
    }
    const table = createTable({ seed, gameID: seed, seating,
      controllers: [SIM_STRATEGIES[strategy], 'careful', 'future', 'gambler'] });
    const days = [], cash = four(STARTING_CASH);
    const bits = new DataView(new ArrayBuffer(8));
    let current;
    for (const e of table.events) {
      switch (e.type) {
        case 'dayStarted': {
          const draws = e.seatOrder.map(seat => {
            const { roll, jitter } = bidRandomness(seed, seat, e.day);
            bits.setFloat64(0, roll);
            return { seat, rollBits: bits.getBigUint64(0), jitter };
          });
          current = { day: e.day, seatOrder: e.seatOrder, need: [], lots: [],
            draws, bids: four(null), market: four(null), end: [] };
          days.push(current);
          break;
        }
        case 'incomePaid':
        case 'lotPicked': cash[e.seat] = e.cashAfter; break;
        case 'forecast': current.need = e.needToday; break;
        case 'lotsOffered': current.lots = e.lots.map(lot => lot.units); break;
        case 'bidsRevealed': for (const bid of e.bids) current.bids[bid.seat] = bid.amount; break;
        case 'marketBought':
          cash[e.seat] = e.cashAfter;
          current.market[e.seat] = e.kind;
          break;
        case 'nightSettled': {
          const { seat, lifeAfter: life, stockAfter: stock } = e.report;
          current.end.push({ seat, cash: cash[seat], life, stock });
          break;
        }
      }
    }
    const { day: endDay, winner, allDown, decidedBy } = table.result;
    // Match GameTrace's Codable optional hazard field (omitted on clear days).
    const weather = table.weather.days.map(({ hazard, hard }) => hazard === null ? { hard } : { hazard, hard });
    return { events: table.events, trace: { seed, strategy, seating, configID: CONFIG_ID,
      rulesVersion: RULES_VERSION, randomAlgorithm: RANDOM_ALGORITHM, seatRing: table.seatRing, weather, days,
      result: { endDay, winner, allDown, firstElimination: table.firstElimination,
        duelDays: table.duelDays, decidedBySeat: decidedBy === 'seatOrder' } } };
  }

  const api = { newGame, RULES_VERSION, RANDOM_ALGORITHM, CONFIG_ID };
  if (typeof module === 'object' && module.exports) module.exports = Object.freeze({ ...api, simulate });
  else (root.SA || (root.SA = {})).engine = Object.freeze(api);
})(globalThis);
