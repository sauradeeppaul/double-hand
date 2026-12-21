import { SUITS, RANKS } from './constants.js?v=20261220a';

export function createDeck(rng = Math.random) {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ id: `${suit}-${rank}`, suit, rank });
    }
  }
  // Fisher-Yates shuffle
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function sortHand(hand, trumpSuit) {
  const order = trumpSuit
    ? [trumpSuit, ...SUITS.filter(s => s !== trumpSuit)]
    : ['spades', 'hearts', 'clubs', 'diamonds'];
  return hand.sort((a, b) => {
    const suitDiff = order.indexOf(a.suit) - order.indexOf(b.suit);
    if (suitDiff !== 0) return suitDiff;
    return b.rank - a.rank;
  });
}

export function getVisibleTrumpForPlayer(state, playerIdx) {
  if (!state.trump) return null;
  if (state.trumpRevealed || state.trumpCaller === playerIdx) {
    return state.trump;
  }
  return null;
}

export function sortHandsForVisibility(state) {
  for (let p = 0; p < 4; p++) {
    sortHand(state.hands[p], getVisibleTrumpForPlayer(state, p));
  }
}

export function dealBatch(deck, hands, cardsPerPlayer, trumpSuitOrResolver = null) {
  for (let i = 0; i < cardsPerPlayer; i++) {
    for (let p = 0; p < 4; p++) {
      hands[p].push(deck.pop());
    }
  }
  for (let p = 0; p < 4; p++) {
    const trumpSuit = typeof trumpSuitOrResolver === 'function'
      ? trumpSuitOrResolver(p)
      : trumpSuitOrResolver;
    sortHand(hands[p], trumpSuit);
  }
}
