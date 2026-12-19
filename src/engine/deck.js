import { SUITS, RANKS } from './constants.js';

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

export function dealBatch(deck, hands, cardsPerPlayer, trumpSuit = null) {
  for (let i = 0; i < cardsPerPlayer; i++) {
    for (let p = 0; p < 4; p++) {
      hands[p].push(deck.pop());
    }
  }
  for (let p = 0; p < 4; p++) {
    sortHand(hands[p], trumpSuit);
  }
}
