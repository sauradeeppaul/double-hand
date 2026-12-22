import { SUITS } from '../engine/constants.js?v=mxybxe75';

export function chooseAITrump(hand, settings = {}) {
  const lengthBonus = [-100, 4, 16, 28, 42, 58, 74, 90, 108, 126, 144, 162, 180, 200];
  const sideSuitCounts = {};
  for (const s of SUITS) sideSuitCounts[s] = hand.filter(c => c.suit === s).length;

  let bestSuit = 'spades';
  let bestScore = -Infinity;
  let bestTieBreak = -Infinity;

  for (const suit of SUITS) {
    const cards = hand.filter(c => c.suit === suit);
    let score = lengthBonus[Math.min(cards.length, lengthBonus.length - 1)];
    let rankSum = 0;
    for (const c of cards) {
      rankSum += c.rank;
      if (c.rank === 14) score += settings.noAcePickup ? 10 : 12;
      else if (c.rank === 13) score += 9;
      else if (c.rank === 12) score += 6.5;
      else if (c.rank === 11) score += 4;
      else if (c.rank === 10) score += 2;
      else score += c.rank * 0.15;
    }
    // Tie-break toward hands with side-suit Aces/Kings and short side suits for cutting
    let tieBreak = rankSum * 0.01;
    for (const other of SUITS) {
      if (other === suit) continue;
      const cnt = sideSuitCounts[other];
      if (cnt === 0) tieBreak += 1.5;
      else if (cnt === 1) tieBreak += 0.5;
      if (hand.some(c => c.suit === other && c.rank === 14)) tieBreak += 1.2;
      else if (hand.some(c => c.suit === other && c.rank === 13)) tieBreak += 0.4;
    }
    if (score > bestScore || (score === bestScore && tieBreak > bestTieBreak)) {
      bestScore = score;
      bestTieBreak = tieBreak;
      bestSuit = suit;
    }
  }
  return bestSuit;
}

export function chooseAITrumpCard(hand, settings = {}) {
  const suit = chooseAITrump(hand, settings);
  const candidates = hand
    .filter(c => c.suit === suit)
    .sort((a, b) => a.rank - b.rank);
  // Hide the lowest card of the chosen trump suit so high cards stay playable while trump is hidden
  return candidates[0] || hand[0] || null;
}
