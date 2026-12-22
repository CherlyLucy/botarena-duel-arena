// Four deterministic reference bots: Sprint (volume), Marge (margin),
// Taktik (adaptive to capacity and orders left), Zufall-fix (seeded pseudo-random).
// Taktik v1 is kept so the version comparison can pit v1 against v2 on identical seeds.
import { defineBot } from './bot-interface.js';

export function sprintBotBid(state) {
  // Bids the lowest legal price, cost + 1, to win volume while capacity lasts.
  if (state.ownCapacity < state.orderSize) return null;
  const bid = state.cost + 1;
  return bid <= state.ceiling ? bid : null;
}

export function margeBotBid(state) {
  // Holds out for margin: passes thin orders, prices well above cost on rich ones.
  if (state.ownCapacity < state.orderSize) return null;
  const headroom = state.ceiling - state.cost;
  if (headroom < 5) return null;
  return Math.min(state.ceiling, state.cost + Math.max(5, Math.round(state.orderSize * 2.2)));
}

export function taktikV1BotBid(state) {
  // Version 1: one fixed margin, blind to capacity pressure and the endgame.
  if (state.ownCapacity < state.orderSize) return null;
  const bid = state.cost + 4;
  return bid <= state.ceiling ? bid : null;
}

export function taktikBotBid(state) {
  // Version 2 (adaptive): remaining capacity and orders left set the price.
  // Thin orders are skipped early so capacity survives for rich ones; scarce
  // capacity is sold dear; surplus capacity in the endgame is spent cheap
  // before it expires worthless. (v1 bid a fixed margin of 4 and starved.)
  if (state.ownCapacity < state.orderSize) return null;
  const headroom = state.ceiling - state.cost;
  if (headroom < 1) return null;
  const headroomPerUnit = headroom / state.orderSize;
  const capacityPerOrder = state.ownCapacity / Math.max(1, state.ordersLeft);
  const late = state.ordersLeft <= 8;
  if (!late && headroomPerUnit < 1.5) return null;                 // skip thin orders early
  if (!late && capacityPerOrder < 0.5 && headroomPerUnit < 2.4) return null; // scarce: rich only
  let margin = Math.min(headroom, Math.max(4, Math.round(2.1 * state.orderSize)));
  if (capacityPerOrder < 0.5) margin = Math.min(headroom, margin + 2);       // scarce: sell dear
  if (state.ordersLeft <= 6 && state.ownCapacity >= state.ordersLeft) {
    margin = Math.min(headroom, 1);                                          // surplus: spend it
  }
  return state.cost + margin;
}

export function zufallFixBotBid(state) {
  // Seeded pseudo-random: state.random() is fixed by the duel seed, so every
  // replay of the same seed reproduces exactly the same bids.
  if (state.ownCapacity < state.orderSize) return null;
  const headroom = state.ceiling - state.cost;
  if (headroom < 1) return null;
  if (state.random() < 0.15) return null;
  return state.cost + 1 + Math.floor(state.random() * headroom);
}

export const SPRINT_BOT = defineBot({ id: 'sprint', name: 'Sprint', style: 'lowest legal bid, wins volume', bid: sprintBotBid });
export const MARGE_BOT = defineBot({ id: 'marge', name: 'Marge', style: 'holds out for margin, passes thin orders', bid: margeBotBid });
export const TAKTIK_BOT = defineBot({ id: 'taktik', name: 'Taktik', version: 'v2', style: 'adaptive: capacity + orders left set the price', bid: taktikBotBid });
export const TAKTIK_V1_BOT = defineBot({ id: 'taktik-v1', name: 'Taktik', version: 'v1', style: 'fixed margin of 4 (old version)', bid: taktikV1BotBid });
export const ZUFALL_FIX_BOT = defineBot({ id: 'zufall-fix', name: 'Zufall-fix', style: 'seeded pseudo-random bids', bid: zufallFixBotBid });

export const REFERENCE_BOTS = [SPRINT_BOT, MARGE_BOT, TAKTIK_BOT, ZUFALL_FIX_BOT];
export const ALL_BOTS = [...REFERENCE_BOTS, TAKTIK_V1_BOT];

export function findBotById(id) {
  return ALL_BOTS.find((bot) => bot.id === id) ?? REFERENCE_BOTS[0];
}
