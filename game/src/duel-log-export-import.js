// Duel log JSON export and import: export the full log of any duel, import it
// back, verify its hash, and step through it in the Replay screen. Importing a
// log whose contents were edited fails the hash check instead of replaying lies.
import { hashDuelLog } from './duel-engine.js';

export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJson(jsonText) {
  let log;
  try {
    log = JSON.parse(jsonText);
  } catch {
    return { ok: false, error: 'Not valid JSON.' };
  }
  const problem = verifyImportedDuelLog(log);
  if (problem) return { ok: false, error: problem };
  return { ok: true, log };
}

export function verifyImportedDuelLog(log) {
  if (!log || typeof log !== 'object') return 'Log is not an object.';
  if (log.format !== 'botarena-duel-log/v1') return 'Unknown log format (want botarena-duel-log/v1).';
  if (!Array.isArray(log.entries) || log.entries.length !== 60) {
    return 'Log must hold 60 order entries (30 orders x 2 playings).';
  }
  if (!Array.isArray(log.orders) || log.orders.length !== 30) return 'Log must hold 30 orders.';
  if (typeof log.hash !== 'string' || hashDuelLog(log) !== log.hash) {
    return 'Hash mismatch: this log was edited after the duel.';
  }
  return null;
}

export function downloadDuelLogJson(log, documentRef = document) {
  const blob = new Blob([exportDuelLogJson(log)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = documentRef.createElement('a');
  link.href = url;
  link.download = `botarena-duel-seed-${log.seed}-${log.hash}.json`;
  link.click();
  URL.revokeObjectURL(url);
}
