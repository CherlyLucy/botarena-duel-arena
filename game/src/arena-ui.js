// BotArena screens, all driven by the real duel engine: Arena live duel with
// play/pause/step, Replay from seed with why-won/lost, round-robin Leaderboard,
// bot Version comparison, and the Developer page (bot interface + JSON log
// export/import). Screenshot staging: ?shot=arena|replay|leaderboard|version
import { runSealedBidDuel, DUEL_RULES } from './duel-engine.js';
import { REFERENCE_BOTS, ALL_BOTS, findBotById } from './reference-bots.js';
import { runRoundRobinLeaderboard, compareBotVersions } from './leaderboard-and-version-compare.js';
import { exportDuelLogJson, importDuelLogJson, downloadDuelLogJson } from './duel-log-export-import.js';
import { BOT_INTERFACE_EXAMPLE, makeMarginBot } from './bot-interface.js';

const params = new URLSearchParams(location.search);
const state = {
  screen: params.get('shot') || 'arena',
  botA: params.get('a') || 'taktik',
  botB: params.get('b') || 'marge',
  seed: params.get('seed') || '2026',
  step: Number(params.get('step') ?? 38),
  playing: false,
  timer: null,
  replayLog: null,       // imported / custom-bot log, when set
  leagueSeed: 'league-42',
  versionX: 'taktik-v1',
  versionY: 'taktik',
  versionSeed: 42,
  opponents: ['sprint', 'marge', 'zufall-fix'],
  margin: 2,
  devOpponent: 'sprint',
  devStatus: '',
  devLog: null,
};

const app = document.getElementById('app');
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const botOptions = (bots, selected) => bots.map((bot) =>
  `<option value="${bot.id}" ${bot.id === selected ? 'selected' : ''}>${esc(bot.name)} ${bot.version}</option>`).join('');

function currentLog() {
  if (state.screen === 'replay' && state.replayLog) return state.replayLog;
  return runSealedBidDuel(findBotById(state.botA), findBotById(state.botB), state.seed);
}

function seedHashBanner(log, big = false) {
  return `<div class="seedhash ${big ? 'big' : ''}">
    <span><span class="k">Seed&nbsp;</span><span class="v">${esc(log.seed)}</span></span>
    <span><span class="k">Duel-log hash&nbsp;</span><span class="v">#${log.hash}</span></span>
    <span class="muted">${esc(log.botA.name)} vs ${esc(log.botB.name)} · same seed + bots = same log</span>
  </div>`;
}

function botCard(log, entry, seat) {
  const record = entry ? entry.seats[seat] : null;
  const botId = entry ? record.botId : (seat === 'A' ? log.botA.id : log.botB.id);
  const bot = ALL_BOTS.find((b) => b.id === botId);
  const name = record ? record.botName : (seat === 'A' ? log.botA.name : log.botB.name);
  const won = entry && entry.winnerSeat === seat;
  const bidHtml = !entry ? '<small>sealed…</small>'
    : record.passed ? 'PASS'
    : `${record.bid} <small>pts</small>`;
  const badge = !entry ? ''
    : won ? `<span class="badge win">★ wins order +${entry.profit}</span>`
    : record.valid ? '<span class="badge ok">valid bid</span>'
    : `<span class="badge no">${record.passed ? 'passed' : 'invalid: ' + esc(record.reason)}</span>`;
  const capacity = record ? record.capacityAfter : DUEL_RULES.startingCapacity;
  const score = record ? record.scoreAfter : 0;
  return `<section class="botcard seat${seat} ${won ? 'winner' : ''}">
    <div class="seat">Seat ${seat}${seat === DUEL_RULES.tiePrioritySeat ? ' · tie priority' : ''}</div>
    <div class="botname">${esc(name)}${bot ? ' ' + bot.version : ''}</div>
    <div class="style">${bot ? esc(bot.style) : ''}</div>
    <div class="bid">${bidHtml}</div>
    <div>${badge}</div>
    <div class="capbar"><div class="capfill" style="width:${(capacity / DUEL_RULES.startingCapacity) * 100}%"></div></div>
    <div class="nums"><span>capacity left <b>${capacity}</b> / 24</span><span>score <b>${score}</b></span></div>
  </section>`;
}

function duelBoard(log, step) {
  const entry = step > 0 ? log.entries[step - 1] : null;
  const nextOrder = log.orders[Math.min(step, 59) % 30];
  const order = entry ?? { ...nextOrder, playing: step < 30 ? 1 : 2, orderIndex: nextOrder.index };
  const dots = log.entries.map((e, i) =>
    `<i class="${i < step ? (e.winnerSeat === 'A' ? 'a' : e.winnerSeat === 'B' ? 'b' : 'none') : ''} ${i === step - 1 ? 'cur' : ''}"></i>`).join('');
  return `<div class="board">
    ${botCard(log, entry, 'A')}
    <section class="panel ordercard">
      <div class="playing">PLAYING ${order.playing} OF 2${order.playing === 2 ? ' · SEATS SWAPPED · CAPACITY RESET TO 24' : ''}</div>
      <div class="orderno">Order ${order.orderIndex + 1} / 30</div>
      <div class="units">${'▣'.repeat(order.size)}${'▢'.repeat(5 - order.size)}</div>
      <div class="orderfacts">
        <span>size <b>${order.size} units</b></span>
        <span>ceiling <b>${order.ceiling} pts</b></span>
        <span>cost <b>${order.cost} pts</b></span>
        <span>valid bid <b>${order.ceiling > order.cost ? `${order.cost + 1}–${order.ceiling}` : 'none possible'}</b></span>
      </div>
      <div class="why">${entry ? esc(entry.explanation) : 'Bids are sealed. Step forward to reveal both bids — lowest valid bid wins, Seat A takes ties.'}</div>
      ${step >= 60 ? `<div class="result">🏆 ${esc(log.result)} — final score ${log.totals[log.botA.id]} : ${log.totals[log.botB.id]}</div>` : ''}
    </section>
    ${botCard(log, entry, 'B')}
  </div>
  <div class="dots">${dots}</div>
  <div class="muted">Order ${step} of 60 revealed · amber = Seat A won · teal = Seat B won · grey = nobody (no valid bid)</div>`;
}

function logTable(log, step, rows = 6) {
  const from = Math.max(0, Math.min(step - rows, 60 - rows));
  const body = log.entries.slice(from, from + rows).map((e, i) => {
    const idx = from + i;
    const cell = (s) => s.passed ? 'pass' : s.valid ? s.bid : `${s.bid} ✗`;
    return `<tr class="${idx === step - 1 ? 'cur' : ''}" data-jump="${idx + 1}">
      <td>P${e.playing} #${e.orderIndex + 1}</td><td>${e.size}u</td><td>≤${e.ceiling}</td>
      <td>${esc(e.seats.A.botName)}: ${cell(e.seats.A)}</td><td>${esc(e.seats.B.botName)}: ${cell(e.seats.B)}</td>
      <td>${e.winnerSeat ? esc(e.seats[e.winnerSeat].botName) + ' +' + e.profit : 'nobody'}</td>
      <td>cap ${e.seats.A.capacityAfter}/${e.seats.B.capacityAfter}</td>
      <td>score ${e.seats.A.scoreAfter}:${e.seats.B.scoreAfter}</td></tr>`;
  }).join('');
  return `<table><thead><tr><th>Order</th><th>Size</th><th>Ceiling</th><th>Seat A bid</th><th>Seat B bid</th><th>Winner</th><th>Capacity</th><th>Running score</th></tr></thead><tbody>${body}</tbody></table>`;
}

function transportButtons() {
  return `<div class="transport">
    <button class="ghost" data-act="restart" title="Back to start">⏮</button>
    <button class="ghost" data-act="back" title="Step back">◀ Step</button>
    <button class="act" data-act="play">${state.playing ? '⏸ Pause' : '▶ Play'}</button>
    <button class="ghost" data-act="fwd" title="Step forward">Step ▶</button>
    <button class="ghost" data-act="end" title="Jump to end">⏭</button>
  </div>`;
}

export function renderArenaLiveDuel() {
  const log = currentLog();
  state.step = Math.max(0, Math.min(60, state.step));
  app.innerHTML = `<section class="panel">
    <div class="controls">
      <label>Bot A (Seat A first)<select id="botA">${botOptions(ALL_BOTS, state.botA)}</select></label>
      <label>Bot B<select id="botB">${botOptions(ALL_BOTS, state.botB)}</select></label>
      <label>Seed<input id="seed" type="text" value="${esc(state.seed)}" size="10"></label>
      <button class="act" data-act="new-duel">New duel</button>
      ${transportButtons()}
    </div>
    ${seedHashBanner(log)}
    ${duelBoard(log, state.step)}
    ${logTable(log, state.step)}
  </section>`;
}

export function renderReplayScreen() {
  const log = currentLog();
  state.step = Math.max(0, Math.min(60, state.step));
  const entry = state.step > 0 ? log.entries[state.step - 1] : null;
  app.innerHTML = `<section class="panel">
    <div class="controls">
      <label>Bot A<select id="botA">${botOptions(ALL_BOTS, state.botA)}</select></label>
      <label>Bot B<select id="botB">${botOptions(ALL_BOTS, state.botB)}</select></label>
      <label>Replay seed<input id="seed" type="text" value="${esc(state.seed)}" size="10"></label>
      <button class="act" data-act="open-replay">Open replay from seed</button>
      ${transportButtons()}
    </div>
    ${seedHashBanner(log, true)}
    ${duelBoard(log, state.step)}
    <input type="range" id="scrub" min="0" max="60" value="${state.step}" aria-label="Scrub replay">
    <div class="grid2" style="margin-top:4px">
      <div><h2>Why this order ${entry && entry.winnerSeat ? 'was won' : 'went to nobody'}</h2>
      <div class="why" style="font-size:16px">${entry ? esc(entry.explanation) : 'Step forward: every order shows both sealed bids, validity, capacity and score after it.'}</div>
      <p class="muted" style="margin-top:6px">Reopen this exact duel any time from seed <b>${esc(log.seed)}</b> — the log hash <b>#${log.hash}</b> proves it is identical. Click any log row to jump.</p></div>
      <div class="scroll" id="replayLog" style="max-height:150px">${logTable(log, state.step, 60)}</div>
    </div>
  </section>`;
  const box = document.getElementById('replayLog');
  const current = box?.querySelector('tr.cur');
  if (box && current) box.scrollTop = Math.max(0, current.offsetTop - 55);
}

export function renderLeaderboardScreen() {
  const league = runRoundRobinLeaderboard(REFERENCE_BOTS, state.leagueSeed);
  const rows = league.rows.map((row, i) => `<tr>
    <td><b>${i + 1}</b></td><td><b>${esc(row.name)}</b></td><td>${row.played}</td>
    <td>${row.wins}</td><td>${row.draws}</td><td>${row.losses}</td>
    <td><b>${row.leaguePoints}</b></td><td>${row.averageScore.toFixed(1)}</td>
    <td>${row.scoreFor} : ${row.scoreAgainst}</td></tr>`).join('');
  const matches = league.matches.map((m) =>
    `<div class="match">${esc(m.botA)} <b>${m.scoreA} : ${m.scoreB}</b> ${esc(m.botB)}<br><span class="muted">seed ${esc(m.seed)} · #${m.hash}</span></div>`).join('');
  app.innerHTML = `<section class="panel">
    <div class="controls">
      <div><h2>Leaderboard — round-robin, both seat orders</h2>
      <div class="muted">Every pair duels twice (each bot starts once in Seat A; seats swap again inside each duel). Win = 3 league points, draw = 1.</div></div>
      <label style="margin-left:auto">League seed<input id="leagueSeed" type="text" value="${esc(state.leagueSeed)}" size="12"></label>
      <button class="act" data-act="run-league">Run round-robin</button>
    </div>
    <table style="margin-top:10px"><thead><tr><th>#</th><th>Bot</th><th>Played</th><th>Wins</th><th>Draws</th><th>Losses</th><th>League pts (3/1)</th><th>Avg score</th><th>Score for : against</th></tr></thead>
    <tbody>${rows}</tbody></table>
    <div class="matches">${matches}</div>
    <div class="panel devstrip"><b>Developer:</b><code>bid(state) → integer bid | null</code>
      <span class="muted">state = orderSize, ceiling, cost, ownCapacity, ordersLeft, seat, random() · full duel log exports/imports as JSON on the Developer tab.</span></div>
  </section>`;
}

export function renderVersionCompareScreen() {
  const seeds = [0, 1, 2, 3, 4].map((i) => state.versionSeed + i);
  const report = compareBotVersions(
    findBotById(state.versionX), findBotById(state.versionY),
    state.opponents.map(findBotById), seeds);
  const matchupRows = report.matchups.map((m) => `<tr>
    <td>${esc(m.opponent)}</td><td>${esc(m.seed)}</td><td>${m.scoreX}</td><td>${m.scoreY}</td>
    <td class="${m.diff >= 0 ? 'diff-pos' : 'diff-neg'}">${m.diff >= 0 ? '+' : ''}${m.diff}</td></tr>`).join('');
  const changed = report.changedOrders.slice(0, 60).map((c) => `<tr>
    <td>${esc(c.opponent)} · seed ${esc(c.seed)}</td><td>P${c.playing} #${c.orderIndex + 1} (${c.size}u ≤${c.ceiling})</td>
    <td>${esc(c.before)} → <b>${esc(c.after)}</b></td>
    <td class="${c.profitDiff >= 0 ? 'diff-pos' : 'diff-neg'}">${c.profitDiff >= 0 ? '+' : ''}${c.profitDiff}</td></tr>`).join('');
  app.innerHTML = `<section class="panel">
    <div class="controls">
      <label>Version X<select id="versionX">${botOptions(ALL_BOTS, state.versionX)}</select></label>
      <label>Version Y<select id="versionY">${botOptions(ALL_BOTS, state.versionY)}</select></label>
      ${state.opponents.map((opp, i) => `<label>Opponent ${i + 1}<select id="opp${i}">${botOptions(REFERENCE_BOTS, opp)}</select></label>`).join('')}
      <label>Base seed<input id="versionSeed" type="number" value="${state.versionSeed}" style="width:90px"></label>
      <button class="act" data-act="run-compare">Compare on same seeds</button>
    </div>
    <div class="grid3">
      <div class="panel"><div class="muted">${esc(report.versionX.name)} — total over ${report.duels} duels</div><div class="bigscore">${report.totalX}</div><div class="muted">${report.winsX} wins · ${report.drawsX} draws</div></div>
      <div class="panel"><div class="muted">${esc(report.versionY.name)} — total over ${report.duels} duels</div><div class="bigscore">${report.totalY}</div><div class="muted">${report.winsY} wins · ${report.drawsY} draws</div></div>
      <div class="panel"><div class="muted">Difference Y − X (same 3 opponents, seeds ${seeds.join(', ')})</div>
        <div class="bigscore ${report.diff >= 0 ? 'diff-pos' : 'diff-neg'}">${report.diff >= 0 ? '+' : ''}${report.diff}</div>
        <div class="muted">${report.changedOrders.length} orders changed result</div></div>
    </div>
    <div class="grid2">
      <div><h2>Per matchup: X score → Y score</h2>
        <table class="compact"><thead><tr><th>Opponent</th><th>Seed</th><th>X</th><th>Y</th><th>Diff</th></tr></thead><tbody>${matchupRows}</tbody></table></div>
      <div><h2>Orders where the result changed (${report.changedOrders.length})</h2>
        <div class="scroll" style="max-height:290px"><table class="compact"><thead><tr><th>Matchup</th><th>Order</th><th>X → Y</th><th>Profit Δ</th></tr></thead><tbody>${changed}</tbody></table></div></div>
    </div>
    <div class="panel devstrip"><b>Developer:</b><code>exportDuelLogJson(log) / importDuelLogJson(json)</code>
      <span class="muted">hash-verified JSON duel logs — export, import and replay them on the Developer tab.</span></div>
  </section>`;
}

export function renderDeveloperPage() {
  const log = state.devLog ?? currentLog();
  app.innerHTML = `<section class="panel">
    <h2>Developer — write a bot, export &amp; import duel logs</h2>
    <div class="grid2" style="margin-top:6px">
      <div>
        <p class="muted">A bot is one JavaScript function. It receives only the visible state — order size, ceiling, cost, its own capacity and score, orders left, seat, and a seeded <code>random()</code> — and returns a hidden integer bid or <code>null</code> to pass. Valid: <b>cost &lt; bid ≤ ceiling</b> with enough capacity. Lowest valid bid wins; Seat A takes ties.</p>
        <pre style="margin-top:8px">${esc(BOT_INTERFACE_EXAMPLE)}</pre>
        <p class="muted" style="margin-top:8px">Add yours in <code>game/src/reference-bots.js</code> with <code>defineBot({ id, name, bid })</code> and add it to <code>REFERENCE_BOTS</code> — it joins the Arena, Leaderboard and Version comparison.</p>
        <div class="controls" style="margin-top:10px">
          <label style="white-space:nowrap">Margin bot: cost + <span id="marginVal">${state.margin}</span>/unit
            <input id="margin" type="range" min="1" max="6" value="${state.margin}" style="width:170px"></label>
          <label>Opponent<select id="devOpponent">${botOptions(REFERENCE_BOTS, state.devOpponent)}</select></label>
          <button class="act" data-act="try-margin">Run duel (seed ${esc(state.seed)})</button>
        </div>
        <div class="status">${esc(state.devStatus)}</div>
      </div>
      <div>
        <h2>JSON duel log — export / import</h2>
        <p class="muted">Full log of ${esc(log.botA.name)} vs ${esc(log.botB.name)}, seed ${esc(log.seed)}, hash #${log.hash}. Import verifies the hash before replaying.</p>
        <textarea id="logJson" spellcheck="false">${esc(exportDuelLogJson(log))}</textarea>
        <div class="controls" style="margin-top:8px">
          <button class="ghost" data-act="download-log">⬇ Download JSON</button>
          <button class="ghost" data-act="copy-log">Copy</button>
          <label style="text-transform:none">Import file<input id="logFile" type="file" accept=".json,application/json"></label>
          <button class="act" data-act="import-log">Import &amp; open in Replay</button>
        </div>
        <div class="status" id="importStatus"></div>
      </div>
    </div>
  </section>`;
}

const SCREENS = [
  ['arena', '⚔ Arena', renderArenaLiveDuel],
  ['replay', '⏪ Replay', renderReplayScreen],
  ['leaderboard', '🏆 Leaderboard', renderLeaderboardScreen],
  ['version', '⇄ Version compare', renderVersionCompareScreen],
  ['developer', '</> Developer', renderDeveloperPage],
];

function stopPlaying() {
  state.playing = false;
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
}

export function renderBotArena() {
  document.getElementById('tabs').innerHTML = SCREENS.map(([id, label]) =>
    `<button data-screen="${id}" class="${state.screen === id ? 'active' : ''}">${label}</button>`).join('');
  (SCREENS.find(([id]) => id === state.screen) ?? SCREENS[0])[2]();
}

document.addEventListener('click', (event) => {
  const tab = event.target.closest('[data-screen]');
  if (tab) { stopPlaying(); state.screen = tab.dataset.screen; renderBotArena(); return; }
  const row = event.target.closest('[data-jump]');
  if (row && state.screen === 'replay') { state.step = Number(row.dataset.jump); renderBotArena(); return; }
  const button = event.target.closest('[data-act]');
  if (!button) return;
  const act = button.dataset.act;
  const readDuelControls = () => {
    state.botA = document.getElementById('botA').value;
    state.botB = document.getElementById('botB').value;
    state.seed = document.getElementById('seed').value.trim() || '2026';
    state.replayLog = null;
  };
  if (act === 'new-duel' || act === 'open-replay') { stopPlaying(); readDuelControls(); state.step = act === 'new-duel' ? 0 : 60; }
  if (act === 'restart') { stopPlaying(); state.step = 0; }
  if (act === 'back') { stopPlaying(); state.step = Math.max(0, state.step - 1); }
  if (act === 'fwd') { stopPlaying(); state.step = Math.min(60, state.step + 1); }
  if (act === 'end') { stopPlaying(); state.step = 60; }
  if (act === 'play') {
    if (state.playing) stopPlaying();
    else {
      if (state.step >= 60) state.step = 0;
      state.playing = true;
      state.timer = setInterval(() => {
        state.step = Math.min(60, state.step + 1);
        if (state.step >= 60) stopPlaying();
        renderBotArena();
      }, 650);
    }
  }
  if (act === 'run-league') state.leagueSeed = document.getElementById('leagueSeed').value.trim() || 'league-42';
  if (act === 'run-compare') {
    state.versionX = document.getElementById('versionX').value;
    state.versionY = document.getElementById('versionY').value;
    state.opponents = [0, 1, 2].map((i) => document.getElementById('opp' + i).value);
    state.versionSeed = Number(document.getElementById('versionSeed').value) || 42;
  }
  if (act === 'try-margin') {
    state.margin = Number(document.getElementById('margin').value);
    state.devOpponent = document.getElementById('devOpponent').value;
    const mine = makeMarginBot(state.margin);
    state.devLog = runSealedBidDuel(mine, findBotById(state.devOpponent), state.seed);
    state.devStatus = `${mine.name} vs ${findBotById(state.devOpponent).name}, seed ${state.seed}: ${state.devLog.result} · log #${state.devLog.hash} — export it at right, or import it into Replay.`;
  }
  if (act === 'download-log') downloadDuelLogJson(state.devLog ?? currentLog());
  if (act === 'copy-log') navigator.clipboard?.writeText(document.getElementById('logJson').value);
  if (act === 'import-log') {
    const result = importDuelLogJson(document.getElementById('logJson').value);
    if (!result.ok) {
      document.getElementById('importStatus').textContent = '✗ ' + result.error;
      return;
    }
    state.replayLog = result.log;
    state.seed = result.log.seed;
    state.step = 60;
    state.screen = 'replay';
  }
  renderBotArena();
});

document.addEventListener('input', (event) => {
  if (event.target.id === 'scrub') { stopPlaying(); state.step = Number(event.target.value); renderBotArena(); }
  if (event.target.id === 'margin') document.getElementById('marginVal').textContent = event.target.value;
});

document.addEventListener('change', async (event) => {
  if (event.target.id === 'logFile' && event.target.files[0]) {
    document.getElementById('logJson').value = await event.target.files[0].text();
  }
});

renderBotArena();
