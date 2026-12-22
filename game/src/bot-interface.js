// Bot interface: a bot is a JavaScript function that receives the visible state
// and returns one hidden integer bid, or null to pass. No other input, no network.
//
//   function myBotBid(state) {
//     // state: { orderSize, ceiling, cost, ownCapacity, ownScore,
//     //          orderIndex, ordersLeft, playing, seat, tiePrioritySeat, random }
//     if (state.ownCapacity < state.orderSize) return null;      // pass
//     const bid = state.cost + 2;                                // margin of 2
//     return bid <= state.ceiling ? bid : null;
//   }
//   export const myBot = defineBot({ id: 'my-bot', name: 'MyBot', bid: myBotBid });
//
// A bid counts only when cost < bid <= ceiling and ownCapacity >= orderSize.
// Lowest valid bid wins the order; Seat A wins equal bids (fixed tie priority).

export function defineBot({ id, name, version = 'v1', style = '', bid }) {
  if (!id || !name || typeof bid !== 'function') {
    throw new Error('defineBot needs { id, name, bid(state) }');
  }
  return Object.freeze({ id, name, version, style, bid });
}

export function exampleMarginBotBid(state) {
  if (state.ownCapacity < state.orderSize) return null;
  const bid = state.cost + 2;
  return bid <= state.ceiling ? bid : null;
}

export const BOT_INTERFACE_EXAMPLE = `function myBotBid(state) {
  // visible: orderSize, ceiling, cost (= 3 x size),
  // ownCapacity, ownScore, ordersLeft, seat, random()
  if (state.ownCapacity < state.orderSize) return null; // pass
  const bid = state.cost + 2;          // must be > cost
  return bid <= state.ceiling ? bid : null;
}
// register: defineBot({ id:'my-bot', name:'MyBot', bid: myBotBid })`;

export function makeMarginBot(marginPerUnit) {
  // A parameterised bot for the Developer page: try a margin without writing code.
  return defineBot({
    id: `margin-${marginPerUnit}`,
    name: `Margin+${marginPerUnit}/unit`,
    style: `always bids cost + ${marginPerUnit} per unit`,
    bid(state) {
      if (state.ownCapacity < state.orderSize) return null;
      const bid = state.cost + marginPerUnit * state.orderSize;
      return bid <= state.ceiling ? bid : null;
    },
  });
}
