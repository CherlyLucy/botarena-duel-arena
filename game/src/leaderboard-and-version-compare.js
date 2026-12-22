// Round-robin leaderboard and bot version comparison, both driven by the real
// duel engine on fixed seeds, so every table shown can be replayed order by order.
import { runSealedBidDuel } from './duel-engine.js';

export function runRoundRobinLeaderboard(bots, baseSeed) {
  // Every pair duels twice: once with each bot starting in Seat A (the duel
  // itself already swaps seats for playing 2). Win 3 league points, draw 1.
  const table = new Map(bots.map((bot) => [bot.id, {
    botId: bot.id, name: bot.name, played: 0, wins: 0, draws: 0, losses: 0,
    leaguePoints: 0, scoreFor: 0, scoreAgainst: 0,
  }]));
  const matches = [];
  let pairIndex = 0;
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const [first, second] of [[bots[i], bots[j]], [bots[j], bots[i]]]) {
        const seed = `${baseSeed}-${pairIndex}`;
        const log = runSealedBidDuel(first, second, seed);
        const rowFirst = table.get(first.id), rowSecond = table.get(second.id);
        const scoreFirst = log.totals[first.id], scoreSecond = log.totals[second.id];
        rowFirst.played++; rowSecond.played++;
        rowFirst.scoreFor += scoreFirst; rowFirst.scoreAgainst += scoreSecond;
        rowSecond.scoreFor += scoreSecond; rowSecond.scoreAgainst += scoreFirst;
        if (scoreFirst > scoreSecond) {
          rowFirst.wins++; rowSecond.losses++; rowFirst.leaguePoints += 3;
        } else if (scoreSecond > scoreFirst) {
          rowSecond.wins++; rowFirst.losses++; rowSecond.leaguePoints += 3;
        } else {
          rowFirst.draws++; rowSecond.draws++;
          rowFirst.leaguePoints += 1; rowSecond.leaguePoints += 1;
        }
        matches.push({
          seed, hash: log.hash,
          botA: first.name, botB: second.name,
          scoreA: scoreFirst, scoreB: scoreSecond,
          result: log.result,
        });
      }
      pairIndex++;
    }
  }
  const rows = [...table.values()]
    .map((row) => ({ ...row, averageScore: row.played ? row.scoreFor / row.played : 0 }))
    .sort((a, b) => b.leaguePoints - a.leaguePoints || b.averageScore - a.averageScore || a.name.localeCompare(b.name));
  return { baseSeed: String(baseSeed), rows, matches };
}

function orderOutcomeFor(log, botId) {
  // Per order (playing + index): did this bot win it, and what did it earn?
  const outcomes = new Map();
  for (const entry of log.entries) {
    outcomes.set(`${entry.playing}:${entry.orderIndex}`, {
      playing: entry.playing, orderIndex: entry.orderIndex,
      size: entry.size, ceiling: entry.ceiling,
      won: entry.winnerBotId === botId,
      profit: entry.winnerBotId === botId ? entry.profit : 0,
      winnerBotId: entry.winnerBotId,
    });
  }
  return outcomes;
}

export function compareBotVersions(versionX, versionY, opponents, seeds) {
  // X and Y face the same opponents on the same seeds (same order sequences).
  // Reports score difference per matchup and every order whose result changed.
  const matchups = [];
  const changedOrders = [];
  let totalX = 0, totalY = 0, winsX = 0, winsY = 0, drawsX = 0, drawsY = 0;

  for (const opponent of opponents) {
    for (const seed of seeds) {
      const logX = runSealedBidDuel(versionX, opponent, seed);
      const logY = runSealedBidDuel(versionY, opponent, seed);
      const scoreX = logX.totals[versionX.id], scoreY = logY.totals[versionY.id];
      totalX += scoreX; totalY += scoreY;
      if (logX.winnerBotId === versionX.id) winsX++; else if (!logX.winnerBotId) drawsX++;
      if (logY.winnerBotId === versionY.id) winsY++; else if (!logY.winnerBotId) drawsY++;
      matchups.push({
        opponent: opponent.name, seed: String(seed),
        scoreX, scoreY, opponentScoreX: logX.totals[opponent.id], opponentScoreY: logY.totals[opponent.id],
        diff: scoreY - scoreX, hashX: logX.hash, hashY: logY.hash,
      });
      const outcomesX = orderOutcomeFor(logX, versionX.id);
      const outcomesY = orderOutcomeFor(logY, versionY.id);
      for (const [key, before] of outcomesX) {
        const after = outcomesY.get(key);
        if (before.won !== after.won || before.profit !== after.profit) {
          changedOrders.push({
            opponent: opponent.name, seed: String(seed),
            playing: before.playing, orderIndex: before.orderIndex,
            size: before.size, ceiling: before.ceiling,
            before: before.won ? `won +${before.profit}` : 'not won',
            after: after.won ? `won +${after.profit}` : 'not won',
            profitDiff: after.profit - before.profit,
          });
        }
      }
    }
  }
  return {
    versionX: { id: versionX.id, name: `${versionX.name} ${versionX.version}` },
    versionY: { id: versionY.id, name: `${versionY.name} ${versionY.version}` },
    opponents: opponents.map((o) => o.name),
    seeds: seeds.map(String),
    matchups, changedOrders,
    totalX, totalY, diff: totalY - totalX,
    winsX, winsY, drawsX, drawsY,
    duels: matchups.length,
  };
}
