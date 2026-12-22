import { getKnownTrump, nextPlayer } from '../engine/rules.js?v=mxyd7761';

function callerKnowsHiddenCard(state, playerIdx, suit, rank) {
  return (
    playerIdx === state.trumpCaller
    && !state.trumpRevealed
    && state.hiddenTrumpCard
    && state.hiddenTrumpCard.suit === suit
    && state.hiddenTrumpCard.rank === rank
  );
}

export function unseenHigherCount(state, card, playerIdx) {
  const played = state.playedBySuit[card.suit];
  const myHand = state.hands[playerIdx];
  let count = 0;
  for (let r = card.rank + 1; r <= 14; r++) {
    if (
      !played.has(r)
      && !myHand.some(c => c.suit === card.suit && c.rank === r)
      && !callerKnowsHiddenCard(state, playerIdx, card.suit, r)
    ) {
      count += 1;
    }
  }
  return count;
}

export function remainingUnseenInSuit(state, suit, playerIdx) {
  if (!suit) return 0;
  const played = state.playedBySuit[suit];
  const myHand = state.hands[playerIdx];
  let count = 0;
  for (let r = 2; r <= 14; r++) {
    if (
      !played.has(r)
      && !myHand.some(c => c.suit === suit && c.rank === r)
      && !callerKnowsHiddenCard(state, playerIdx, suit, r)
    ) {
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
  const knownTrump = getKnownTrump(state, playerIdx);
  if (!knownTrump) {
    // When trump suit is unknown, assume opponents likely still hold trumps early/mid round
    return state.tricksPlayed < 11;
  }
  const trumpsOut = remainingUnseenInSuit(state, knownTrump, playerIdx);
  if (trumpsOut === 0) return false;
  return targets.some(t => !state.voids[t].has(knownTrump));
}

export function hasKnownCutThreat(state, suit, playerIdx, targets) {
  const knownTrump = getKnownTrump(state, playerIdx);
  if (knownTrump) {
    if (suit === knownTrump) return false;
    const trumpsOut = remainingUnseenInSuit(state, knownTrump, playerIdx);
    if (trumpsOut === 0) return false;
    return targets.some(t => state.voids[t].has(suit) && !state.voids[t].has(knownTrump));
  }
  // Trump is hidden from playerIdx: any opponent void in `suit` could open trump and cut
  return targets.some(t => state.voids[t].has(suit));
}

export function isSafeAgainstOpponents(state, card, playerIdx, oppTargets) {
  if (oppTargets.length === 0) return true;
  const knownTrump = getKnownTrump(state, playerIdx);

  if (knownTrump && card.suit === knownTrump) {
    // Note: while trump is STILL hidden, a hidden trump only acts as trump if led (or opened).
    // Even as a led plain suit, unseenHigherCount === 0 guarantees nobody can beat it in suit,
    // unless an opponent void in knownTrump opens trump (which IS knownTrump, so they have 0 trumps!).
    return unseenHigherCount(state, card, playerIdx) === 0 || oppTargets.every(t => state.voids[t].has(knownTrump));
  }

  if (unseenHigherCount(state, card, playerIdx) > 0) return false;
  if (hasKnownCutThreat(state, card.suit, playerIdx, oppTargets)) return false;
  return true;
}

export function isPartnerSignaledVoid(state, partnerIdx, suit) {
  return Boolean(
    suit
    && state.signaledVoids?.[partnerIdx]?.has(suit)
    && !state.voids[partnerIdx].has(suit)
  );
}
