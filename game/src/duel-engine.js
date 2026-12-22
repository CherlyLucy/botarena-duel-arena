// BotArena sealed-bid duel engine: 30 delivery orders, played twice with seats swapped.
// Rules (exact): each order needs 1-5 capacity units, ceiling 8-28 pts, cost 3 pts/unit.
// Each bot starts each playing with 24 capacity. A hidden integer bid is valid only when
// cost < bid <= ceiling and the bot still has enough capacity; lowest valid bid wins,
// Seat A has fixed tie priority, winner spends capacity and earns bid - cost.
// No valid bid: the order goes to nobody. Higher total over both playings wins; equal = draw.

export const DUEL_RULES = Object.freeze({
  ordersPerDuel: 30,
  minOrderSize: 1,
  maxOrderSize: 5,
  minCeiling: 8,
  maxCeiling: 28,
  costPerUnit: 3,
  startingCapacity: 24,
  playings: 2,
  tiePrioritySeat: 'A',
});

export function hashSeedToUint32(seed) {
  const text = String(seed);
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createSeededRandom(seed) {
  let state = hashSeedToUint32(seed) || 2654435769;
  return function nextSeededRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateDeliveryOrders(seed) {
  const random = createSeededRandom(`botarena-orders:${seed}`);
  const orders = [];
  for (let i = 0; i < DUEL_RULES.ordersPerDuel; i++) {
    const size = DUEL_RULES.minOrderSize + Math.floor(random() * DUEL_RULES.maxOrderSize);
    const ceiling = DUEL_RULES.minCeiling +
      Math.floor(random() * (DUEL_RULES.maxCeiling - DUEL_RULES.minCeiling + 1));
    orders.push({ index: i, size, ceiling, cost: size * DUEL_RULES.costPerUnit });
  }
  return orders;
}

export function validateSealedBid(bid, order, ownCapacity) {
  if (bid === null || bid === undefined || bid === 'pass') {
    return { valid: false, passed: true, reason: 'passed' };
  }
  if (!Number.isInteger(bid)) return { valid: false, passed: false, reason: 'not a whole number' };
  if (ownCapacity < order.size) return { valid: false, passed: false, reason: 'not enough capacity' };
  if (bid <= order.cost) return { valid: false, passed: false, reason: `bid must beat cost ${order.cost}` };
  if (bid > order.ceiling) return { valid: false, passed: false, reason: `bid above ceiling ${order.ceiling}` };
  return { valid: true, passed: false, reason: 'valid' };
}

export function visibleStateForBot({ seed, playing, seat, order, ownCapacity, ownScore, random }) {
  // Exactly what a bot may see: the order, its own capacity and score, orders left.
  // It never sees the opponent's bid, capacity or score before bidding.
  return Object.freeze({
    seed: String(seed),
    playing,
    seat,
    orderIndex: order.index,
    ordersTotal: DUEL_RULES.ordersPerDuel,
    ordersLeft: DUEL_RULES.ordersPerDuel - order.index,
    orderSize: order.size,
    ceiling: order.ceiling,
    cost: order.cost,
    ownCapacity,
    ownScore,
    tiePrioritySeat: DUEL_RULES.tiePrioritySeat,
    random,
  });
}

export function resolveSealedBidOrder({ order, bidA, bidB, capacityA, capacityB }) {
  const checkA = validateSealedBid(bidA, order, capacityA);
  const checkB = validateSealedBid(bidB, order, capacityB);
  let winnerSeat = null;
  if (checkA.valid && checkB.valid) {
    if (bidA < bidB) winnerSeat = 'A';
    else if (bidB < bidA) winnerSeat = 'B';
    else winnerSeat = DUEL_RULES.tiePrioritySeat; // fixed: Seat A wins equal bids
  } else if (checkA.valid) winnerSeat = 'A';
  else if (checkB.valid) winnerSeat = 'B';
  const winningBid = winnerSeat === 'A' ? bidA : winnerSeat === 'B' ? bidB : null;
  return {
    checkA, checkB, winnerSeat, winningBid,
    profit: winnerSeat ? winningBid - order.cost : 0,
  };
}

export function explainOrderOutcome(entry) {
  const a = entry.seats.A, b = entry.seats.B;
  const label = (s) => s.passed ? `${s.botName} passed`
    : s.valid ? `${s.botName} bid ${s.bid}` : `${s.botName} bid ${s.bid} (invalid: ${s.reason})`;
  if (!entry.winnerSeat) {
    const range = entry.ceiling > entry.cost
      ? `A valid bid had to be ${entry.cost + 1}–${entry.ceiling} with ${entry.size} capacity free.`
      : `No valid bid existed: cost ${entry.cost} already meets the ceiling ${entry.ceiling}.`;
    return `No valid bid — order to nobody. ${label(a)}; ${label(b)}. ${range}`;
  }
  const winner = entry.seats[entry.winnerSeat];
  const loser = entry.seats[entry.winnerSeat === 'A' ? 'B' : 'A'];
  if (a.valid && b.valid && a.bid === b.bid) {
    return `Equal bids ${a.bid} — fixed tie priority gives the order to Seat A (${winner.botName}), ` +
      `earning ${winner.bid} − cost ${entry.cost} = +${entry.profit}.`;
  }
  if (!loser.valid) {
    return `${winner.botName} wins with the only valid bid ${winner.bid}; ${label(loser)}. ` +
      `Profit ${winner.bid} − cost ${entry.cost} = +${entry.profit}.`;
  }
  return `${winner.botName}'s ${winner.bid} undercuts ${loser.botName}'s ${loser.bid} — lowest valid bid wins, ` +
    `profit ${winner.bid} − cost ${entry.cost} = +${entry.profit}.`;
}

export function runSealedBidDuel(botA, botB, seed) {
  const orders = generateDeliveryOrders(seed);
  const bots = { A: botA, B: botB };
  const totals = { [botA.id]: 0, [botB.id]: 0 };
  const entries = [];
  const playings = [];

  for (let playing = 1; playing <= DUEL_RULES.playings; playing++) {
    // Playing 1: botA in Seat A. Playing 2: seats swapped, capacity reset to 24.
    const seatBot = playing === 1 ? { A: botA, B: botB } : { A: botB, B: botA };
    const capacity = { A: DUEL_RULES.startingCapacity, B: DUEL_RULES.startingCapacity };
    const random = {
      A: createSeededRandom(`botarena-bot:${seed}:${playing}:${seatBot.A.id}`),
      B: createSeededRandom(`botarena-bot:${seed}:${playing}:${seatBot.B.id}`),
    };
    const playingScore = { [botA.id]: 0, [botB.id]: 0 };

    for (const order of orders) {
      const bids = {};
      for (const seat of ['A', 'B']) {
        const bot = seatBot[seat];
        const state = visibleStateForBot({
          seed, playing, seat, order,
          ownCapacity: capacity[seat], ownScore: totals[bot.id], random: random[seat],
        });
        let bid;
        try { bid = bot.bid(state); } catch { bid = null; }
        bids[seat] = bid === undefined ? null : bid;
      }
      const resolved = resolveSealedBidOrder({
        order, bidA: bids.A, bidB: bids.B, capacityA: capacity.A, capacityB: capacity.B,
      });
      if (resolved.winnerSeat) {
        const winner = seatBot[resolved.winnerSeat];
        capacity[resolved.winnerSeat] -= order.size;
        totals[winner.id] += resolved.profit;
        playingScore[winner.id] += resolved.profit;
      }
      const seatRecord = (seat) => {
        const check = seat === 'A' ? resolved.checkA : resolved.checkB;
        const bot = seatBot[seat];
        return {
          seat, botId: bot.id, botName: bot.name,
          bid: bids[seat], valid: check.valid, passed: check.passed, reason: check.reason,
          capacityAfter: capacity[seat], scoreAfter: totals[bot.id],
        };
      };
      const entry = {
        playing, orderIndex: order.index, size: order.size, ceiling: order.ceiling, cost: order.cost,
        seats: { A: seatRecord('A'), B: seatRecord('B') },
        winnerSeat: resolved.winnerSeat,
        winnerBotId: resolved.winnerSeat ? seatBot[resolved.winnerSeat].id : null,
        profit: resolved.profit,
      };
      entry.explanation = explainOrderOutcome(entry);
      entries.push(entry);
    }
    playings.push({
      playing,
      seatA: seatBot.A.id, seatB: seatBot.B.id,
      capacityResetTo: DUEL_RULES.startingCapacity,
      score: { ...playingScore },
      capacityLeft: { [seatBot.A.id]: capacity.A, [seatBot.B.id]: capacity.B },
    });
  }

  const scoreA = totals[botA.id], scoreB = totals[botB.id];
  const log = {
    format: 'botarena-duel-log/v1',
    seed: String(seed),
    botA: { id: botA.id, name: botA.name },
    botB: { id: botB.id, name: botB.name },
    tiePrioritySeat: DUEL_RULES.tiePrioritySeat,
    orders,
    playings,
    entries,
    totals: { [botA.id]: scoreA, [botB.id]: scoreB },
    winnerBotId: scoreA === scoreB ? null : scoreA > scoreB ? botA.id : botB.id,
    result: scoreA === scoreB ? 'draw' : `${scoreA > scoreB ? botA.name : botB.name} wins ${Math.max(scoreA, scoreB)}–${Math.min(scoreA, scoreB)}`,
  };
  log.hash = hashDuelLog(log);
  return log;
}

export function canonicalDuelLogJson(log) {
  const { hash, ...rest } = log;
  return JSON.stringify(rest);
}

export function hashDuelLog(log) {
  const text = canonicalDuelLogJson(log);
  let h1 = 0xdeadbeef ^ text.length, h2 = 0x41c6ce57 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')).slice(0, 12);
}
