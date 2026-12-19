import { nextPlayer } from '../engine/rules.js';

export function unseenHigherCount(state, card, playerIdx) {
  const played = state.playedBySuit[card.suit];
  const myHand = state.hands[playerIdx];
  let count = 0;
  for (let r = card.rank + 1; r <= 14; r++) {
    if (!played.has(r) && !myHand.some(c => c.suit === card.suit && c.rank === r)) {
      count += 1;
    }
  }
  return count;
}

export function remainingUnseenInSuit(state, suit, playerIdx) {
  const played = state.playedBySuit[suit];
  const myHand = state.hands[playerIdx];
  let count = 0;
  for (let r = 2; r <= 14; r++) {
    if (!played.has(r) && !myHand.some(c => c.suit === suit && c.rank === r)) {
      count += 1;
    }
  }
  return count;
}

export function isBossCard(state, card, playerIdx) {
  return unseenHigherCount(state, card, playerIdx) === 0;
}

export function getRemainingPlayersAfter(state, playerIdx) {
  const played = new Set(state.currentTrick.map(t => t.player));
  played.add(playerIdx);
  const remaining = [];
  let p = nextPlayer(playerIdx, state.roundDirection);
  while (!played.has(p) && remaining.length < 3) {
    remaining.push(p);
    p = nextPlayer(p, state.roundDirection);
  }
  return remaining;
}

export function opponentsHaveTrump(state, playerIdx, targets) {
  const trumpsOut = remainingUnseenInSuit(state, state.trump, playerIdx);
  if (trumpsOut === 0) return false;
  return targets.some(t => !state.voids[t].has(state.trump));
}

export function hasKnownCutThreat(state, suit, playerIdx, targets) {
  if (suit === state.trump) return false;
  const trumpsOut = remainingUnseenInSuit(state, state.trump, playerIdx);
  if (trumpsOut === 0) return false;
  return targets.some(t => state.voids[t].has(suit) && !state.voids[t].has(state.trump));
}

export function isSafeAgainstOpponents(state, card, playerIdx, oppTargets) {
  if (oppTargets.length === 0) return true;
  if (card.suit === state.trump) {
    return unseenHigherCount(state, card, playerIdx) === 0 || oppTargets.every(t => state.voids[t].has(state.trump));
  }
  if (unseenHigherCount(state, card, playerIdx) > 0) return false;
  if (hasKnownCutThreat(state, card.suit, playerIdx, oppTargets)) return false;
  return true;
}
