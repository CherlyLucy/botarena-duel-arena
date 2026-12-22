// BotArena engine tests: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DUEL_RULES, generateDeliveryOrders, validateSealedBid, resolveSealedBidOrder,
  runSealedBidDuel, hashDuelLog,
} from '../game/src/duel-engine.js';
import { REFERENCE_BOTS, TAKTIK_BOT, TAKTIK_V1_BOT, MARGE_BOT, SPRINT_BOT, ZUFALL_FIX_BOT } from '../game/src/reference-bots.js';
import { defineBot, makeMarginBot } from '../game/src/bot-interface.js';
import { runRoundRobinLeaderboard, compareBotVersions } from '../game/src/leaderboard-and-version-compare.js';
import { exportDuelLogJson, importDuelLogJson } from '../game/src/duel-log-export-import.js';

test('orders: exactly 30, size 1-5, ceiling 8-28, cost 3/unit', () => {
  for (const seed of [1, 42, 2026, 'league-42-3']) {
    const orders = generateDeliveryOrders(seed);
    assert.equal(orders.length, 30);
    for (const order of orders) {
      assert.ok(order.size >= 1 && order.size <= 5);
      assert.ok(order.ceiling >= 8 && order.ceiling <= 28);
      assert.equal(order.cost, order.size * 3);
    }
  }
});

test('determinism: same seed + bots = identical log and hash, different seed differs', () => {
  const a = runSealedBidDuel(TAKTIK_BOT, MARGE_BOT, 2026);
  const b = runSealedBidDuel(TAKTIK_BOT, MARGE_BOT, 2026);
  assert.deepEqual(a, b);
  assert.equal(a.hash, b.hash);
  assert.equal(a.hash, hashDuelLog(a));
  const c = runSealedBidDuel(ZUFALL_FIX_BOT, SPRINT_BOT, 7);
  const d = runSealedBidDuel(ZUFALL_FIX_BOT, SPRINT_BOT, 7);
  assert.equal(c.hash, d.hash, 'seeded-random bot replays identically');
  assert.notEqual(runSealedBidDuel(TAKTIK_BOT, MARGE_BOT, 2027).hash, a.hash);
});

test('bid validity: above cost, at most ceiling, integer, enough capacity, pass', () => {
  const order = { index: 0, size: 3, ceiling: 20, cost: 9 };
  assert.equal(validateSealedBid(9, order, 24).valid, false, 'bid == cost is invalid');
  assert.equal(validateSealedBid(10, order, 24).valid, true);
  assert.equal(validateSealedBid(20, order, 24).valid, true, 'bid == ceiling is valid');
  assert.equal(validateSealedBid(21, order, 24).valid, false);
  assert.equal(validateSealedBid(12.5, order, 24).valid, false);
  assert.equal(validateSealedBid(12, order, 2).valid, false, 'capacity 2 < size 3');
  assert.equal(validateSealedBid(null, order, 24).passed, true);
});

test('resolution: lowest valid wins, Seat A tie priority, no valid bid = nobody', () => {
  const order = { index: 0, size: 2, ceiling: 20, cost: 6 };
  let r = resolveSealedBidOrder({ order, bidA: 12, bidB: 10, capacityA: 24, capacityB: 24 });
  assert.equal(r.winnerSeat, 'B');
  assert.equal(r.profit, 4);
  r = resolveSealedBidOrder({ order, bidA: 10, bidB: 10, capacityA: 24, capacityB: 24 });
  assert.equal(r.winnerSeat, 'A', 'fixed seat priority on equal bids');
  r = resolveSealedBidOrder({ order, bidA: null, bidB: 6, capacityA: 24, capacityB: 24 });
  assert.equal(r.winnerSeat, null, 'pass + bid at cost: nobody');
  assert.equal(r.profit, 0);
  r = resolveSealedBidOrder({ order, bidA: 25, bidB: null, capacityA: 24, capacityB: 24 });
  assert.equal(r.winnerSeat, null, 'over-ceiling bid cannot win');
});

test('duel structure: 60 entries, seats swapped, capacity resets to 24, totals add up', () => {
  const log = runSealedBidDuel(TAKTIK_BOT, MARGE_BOT, 2026);
  assert.equal(log.entries.length, 60);
  assert.equal(log.playings[0].seatA, 'taktik');
  assert.equal(log.playings[1].seatA, 'marge', 'seats swapped in playing 2');
  assert.equal(log.playings[0].capacityResetTo, 24);
  assert.equal(log.playings[1].capacityResetTo, 24);
  // Same 30 orders in both playings.
  for (let i = 0; i < 30; i++) {
    assert.equal(log.entries[i].size, log.entries[i + 30].size);
    assert.equal(log.entries[i].ceiling, log.entries[i + 30].ceiling);
  }
  // Capacity never negative, drops only for the winner by the order size.
  for (const entry of log.entries) {
    assert.ok(entry.seats.A.capacityAfter >= 0 && entry.seats.B.capacityAfter >= 0);
    assert.ok(entry.seats.A.capacityAfter <= DUEL_RULES.startingCapacity);
    if (entry.winnerSeat) {
      const winner = entry.seats[entry.winnerSeat];
      assert.equal(entry.profit, winner.bid - entry.cost);
      assert.ok(winner.valid);
    }
  }
  const sum = (id) => log.entries.filter((e) => e.winnerBotId === id).reduce((s, e) => s + e.profit, 0);
  assert.equal(log.totals.taktik, sum('taktik'));
  assert.equal(log.totals.marge, sum('marge'));
  assert.equal(log.result, 'Taktik wins 115–114');
});

test('every reference bot only ever makes legal-or-pass bids it can afford', () => {
  for (const botA of REFERENCE_BOTS) {
    for (const botB of REFERENCE_BOTS) {
      const log = runSealedBidDuel(botA, botB, 99);
      for (const entry of log.entries) {
        for (const seat of ['A', 'B']) {
          const record = entry.seats[seat];
          if (!record.passed) assert.equal(record.valid, true, `${record.botName} bid ${record.bid} on ${entry.size}u/≤${entry.ceiling}`);
        }
      }
    }
  }
});

test('leaderboard: 12 duels, W/D/L and league points consistent, sorted', () => {
  const league = runRoundRobinLeaderboard(REFERENCE_BOTS, 'league-42');
  assert.equal(league.matches.length, 12, '6 pairs x both seat orders');
  assert.equal(league.rows.length, 4);
  for (const row of league.rows) {
    assert.equal(row.played, 6);
    assert.equal(row.wins + row.draws + row.losses, 6);
    assert.equal(row.leaguePoints, row.wins * 3 + row.draws);
    assert.ok(Math.abs(row.averageScore - row.scoreFor / 6) < 1e-9);
  }
  const totalWins = league.rows.reduce((s, r) => s + r.wins, 0);
  const totalLosses = league.rows.reduce((s, r) => s + r.losses, 0);
  assert.equal(totalWins, totalLosses);
  for (let i = 1; i < league.rows.length; i++) {
    assert.ok(league.rows[i - 1].leaguePoints >= league.rows[i].leaguePoints);
  }
  assert.equal(league.rows[0].name, 'Taktik');
  assert.equal(league.rows[0].leaguePoints, 18);
});

test('version comparison: same opponents/seeds, diff and changed orders are real', () => {
  const report = compareBotVersions(TAKTIK_V1_BOT, TAKTIK_BOT,
    [SPRINT_BOT, MARGE_BOT, ZUFALL_FIX_BOT], [42, 43, 44, 45, 46]);
  assert.equal(report.duels, 15);
  assert.equal(report.diff, report.totalY - report.totalX);
  assert.ok(report.diff > 0, `Taktik v2 beats v1 on identical seeds (diff ${report.diff})`);
  assert.ok(report.changedOrders.length > 0);
  for (const changed of report.changedOrders) {
    assert.notEqual(changed.before + changed.profitDiff, changed.after + '0');
    assert.ok(changed.orderIndex >= 0 && changed.orderIndex < 30);
  }
  const matchupDiff = report.matchups.reduce((s, m) => s + m.diff, 0);
  assert.equal(matchupDiff, report.diff);
});

test('export/import round-trip, tampered log rejected by hash', () => {
  const log = runSealedBidDuel(TAKTIK_BOT, MARGE_BOT, 2026);
  const json = exportDuelLogJson(log);
  const imported = importDuelLogJson(json);
  assert.equal(imported.ok, true);
  assert.deepEqual(imported.log, log);
  const tampered = JSON.parse(json);
  tampered.totals.taktik += 50;
  assert.equal(importDuelLogJson(JSON.stringify(tampered)).ok, false);
  assert.equal(importDuelLogJson('not json').ok, false);
  assert.equal(importDuelLogJson('{"format":"other"}').ok, false);
});

test('bot interface: custom function bot and margin bot play a full duel', () => {
  const mine = defineBot({
    id: 'mine', name: 'Mine',
    bid: (state) => (state.ownCapacity >= state.orderSize && state.cost + 2 <= state.ceiling ? state.cost + 2 : null),
  });
  const log = runSealedBidDuel(mine, makeMarginBot(3), 5);
  assert.equal(log.entries.length, 60);
  assert.ok(log.hash.length === 12);
  assert.throws(() => defineBot({ id: 'x', name: 'X' }), /bid/);
});
