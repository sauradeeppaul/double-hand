import { RANK_LABEL, SUIT_SYMBOL, cardText } from '../engine/constants.js';
import { getTeam, wouldTriggerAceBlock } from '../engine/rules.js';
import {
  unseenHigherCount,
  remainingUnseenInSuit,
  isBossCard,
  hasKnownCutThreat,
  isSafeAgainstOpponents
} from './tracker.js';

export function pickBestDiscard(state, cards, playerIdx) {
  const nonTrumps = cards.filter(c => c.suit !== state.trump);
  const pool = nonTrumps.length > 0 ? nonTrumps : cards;
  if (pool.length <= 1) return pool[0];

  const fullHand = state.hands[playerIdx];
  const hasTrump = fullHand.some(c => c.suit === state.trump);
  const trumpsOut = remainingUnseenInSuit(state, state.trump, playerIdx);

  const scored = pool.map(card => {
    const suitCards = fullHand.filter(c => c.suit === card.suit).sort((a, b) => b.rank - a.rank);
    const othersInSuit = suitCards.filter(c => c.id !== card.id);
    let score = card.rank;

    if (isBossCard(state, card, playerIdx)) {
      score += 30;
    } else if (card.rank === 13) {
      score += 16;
    } else if (card.rank === 12) {
      score += 10;
    }

    // Strongly avoid un-guarding a non-boss K/Q by shedding its last low guard
    if (othersInSuit.length === 1) {
      const remaining = othersInSuit[0];
      if (remaining.rank >= 12 && !isBossCard(state, remaining, playerIdx)) {
        score += 18;
      } else if (remaining.rank === 11 && unseenHigherCount(state, remaining, playerIdx) <= 2) {
        score += 10;
      }
    }

    // Prefer dumping weak singletons/doubletons to create future ruffing voids
    const maxInSuit = suitCards[0].rank;
    if (card.suit !== state.trump && maxInSuit <= 10) {
      if (suitCards.length === 1 && (hasTrump || trumpsOut > 0 || state.tricksPlayed < 9)) {
        score -= hasTrump ? 10 : 4;
      } else if (suitCards.length === 2 && card.rank <= 8) {
        score -= 3;
      }
    }

    // Avoid breaking a suit where we hold a non-boss Ace/King that needs lead support
    if (suitCards.length === 1 && card.rank === 14) {
      score += 20;
    }

    return { card, score };
  });

  scored.sort((a, b) => a.score - b.score || a.card.rank - b.card.rank);
  return scored[0].card;
}

export function pickBestLowLead(state, cards, playerIdx) {
  const myTeam = getTeam(playerIdx);
  const partnerIdx = (playerIdx + 2) % 4;
  const oppTargets = [0, 1, 2, 3].filter(p => getTeam(p) !== myTeam);
  const nonTrumps = cards.filter(c => c.suit !== state.trump);
  const pool = nonTrumps.length > 0 ? nonTrumps : cards;
  if (pool.length <= 1) return pool[0];

  const fullHand = state.hands[playerIdx];
  const trumpsOut = remainingUnseenInSuit(state, state.trump, playerIdx);

  const scored = pool.map(card => {
    const suitCards = fullHand.filter(c => c.suit === card.suit).sort((a, b) => b.rank - a.rank);
    const othersInSuit = suitCards.filter(c => c.id !== card.id);
    let score = card.rank;

    if (isBossCard(state, card, playerIdx)) score += 26;
    if (card.rank === 13 && !isBossCard(state, card, playerIdx)) score += 14;
    if (card.rank === 12 && !isBossCard(state, card, playerIdx)) score += 9;

    // Protect guarded non-boss K/Q
    if (othersInSuit.length === 1 && othersInSuit[0].rank >= 12 && !isBossCard(state, othersInSuit[0], playerIdx)) {
      score += 18;
    }

    // Prefer leading a suit where Partner is known void so they can ruff
    if (card.suit !== state.trump && state.voids[partnerIdx].has(card.suit) && trumpsOut > 0 && !state.voids[partnerIdx].has(state.trump)) {
      score -= 14;
    }

    // Avoid leading into an opponent known void who still may hold trumps
    if (hasKnownCutThreat(state, card.suit, playerIdx, oppTargets)) {
      score += 14;
    }

    // Slightly prefer weak short suits to open void opportunities
    if (suitCards[0].rank <= 10 && suitCards.length === 1) score -= 5;
    else if (suitCards[0].rank <= 10 && suitCards.length === 2) score -= 2;

    return { card, score };
  });

  scored.sort((a, b) => a.score - b.score || a.card.rank - b.card.rank);
  return scored[0].card;
}

export function pickBestStreakLead(state, settings, legal, playerIdx) {
  const myTeam = getTeam(playerIdx);
  const oppTargets = [0, 1, 2, 3].filter(p => getTeam(p) !== myTeam);
  const fullHand = state.hands[playerIdx];
  const myTrumps = fullHand.filter(c => c.suit === state.trump);
  const isTrick12 = state.tricksPlayed === 11;

  const safeNonBlockedSide = [];
  const safeNonBlockedTrump = [];
  const safeAceBlocked = [];
  const strongOther = [];

  for (const c of legal) {
    const safe = isSafeAgainstOpponents(state, c, playerIdx, oppTargets);
    const aceBlk = wouldTriggerAceBlock(state, settings, c);
    const unseenInSuit = remainingUnseenInSuit(state, c.suit, playerIdx);

    if (safe && !aceBlk) {
      if (c.suit !== state.trump) safeNonBlockedSide.push({ c, unseenInSuit });
      else safeNonBlockedTrump.push({ c, unseenInSuit });
    } else if (safe && aceBlk) {
      const hasFollowUpKing = fullHand.some(o => o.suit === c.suit && o.rank === 13);
      safeAceBlocked.push({ c, hasFollowUpKing, unseenInSuit });
    } else {
      // Estimate strength without letting trump Q/J outrank a side-suit Ace
      let s = c.rank;
      const higherOut = unseenHigherCount(state, c, playerIdx);
      if (higherOut === 0) s += 8;
      else if (higherOut === 1) s += 2;
      else s -= 4;
      if (aceBlk) s -= 6;
      if (c.suit === state.trump && myTrumps.length >= 3) s += 1.5;
      if (hasKnownCutThreat(state, c.suit, playerIdx, oppTargets)) s -= 10;
      strongOther.push({ c, s });
    }
  }

  // Trick 12 special: if only an Ace-blocked winner + weak card remain, don't trap yourself leading the weak card on Trick 13
  if (isTrick12 && safeNonBlockedSide.length === 0 && safeNonBlockedTrump.length === 0 && safeAceBlocked.length > 0 && legal.length === 2) {
    const other = legal.find(c => c.id !== safeAceBlocked[0].c.id);
    if (other && !isBossCard(state, other, playerIdx) && other.suit !== state.trump) {
      return {
        card: other,
        reason: `On Trick 12 with No Ace Pick-Up, leading ${cardText(safeAceBlocked[0].c)} would leave the pile unclaimed and force you to lead ${cardText(other)} last. Lead ${cardText(other)} now to keep ${cardText(safeAceBlocked[0].c)} for Trick 13!`
      };
    }
  }

  if (safeNonBlockedSide.length > 0) {
    // Prefer fresher suits (more unseen cards -> lower cut risk), then higher rank
    safeNonBlockedSide.sort((a, b) => (b.unseenInSuit >= 4 ? 1 : 0) - (a.unseenInSuit >= 4 ? 1 : 0) || b.unseenInSuit - a.unseenInSuit || b.c.rank - a.c.rank);
    const pick = safeNonBlockedSide[0];
    if (pick.unseenInSuit >= 3 || safeNonBlockedTrump.length === 0) {
      return {
        card: pick.c,
        reason: `You hold a streak with ${state.unclaimedPile} trick(s) in the pile—lead your boss ${cardText(pick.c)} to sweep safely while preserving trumps!`
      };
    }
  }

  if (safeNonBlockedTrump.length > 0) {
    safeNonBlockedTrump.sort((a, b) => b.c.rank - a.c.rank);
    const pick = safeNonBlockedTrump[0].c;
    return {
      card: pick,
      reason: `You hold a streak with ${state.unclaimedPile} trick(s) in the pile—lead your boss trump ${cardText(pick)} to guarantee the sweep!`
    };
  }

  if (safeAceBlocked.length > 0) {
    // Prefer A+K combo under No Ace Pick-Up (keeps streak alive AND sets up K as next boss!)
    safeAceBlocked.sort((a, b) => (b.hasFollowUpKing ? 1 : 0) - (a.hasFollowUpKing ? 1 : 0) || (a.c.suit === state.trump ? 1 : 0) - (b.c.suit === state.trump ? 1 : 0) || b.unseenInSuit - a.unseenInSuit);
    const pick = safeAceBlocked[0];
    const comboNote = pick.hasFollowUpKing ? ` It also promotes your ${RANK_LABEL[13]}${SUIT_SYMBOL[pick.c.suit]} to sweep next trick!` : '';
    return {
      card: pick.c,
      reason: `No guaranteed non-Ace winner available. Lead ${cardText(pick.c)} to safely keep your streak and lead alive under No Ace Pick-Up.${comboNote}`
    };
  }

  strongOther.sort((a, b) => b.s - a.s || b.c.rank - a.c.rank);
  const best = strongOther[0].c;
  if (wouldTriggerAceBlock(state, settings, best)) {
    return {
      card: best,
      reason: `Lead ${cardText(best)} to try keeping your streak alive under No Ace Pick-Up (no safer non-Ace winner left).`
    };
  }
  return {
    card: best,
    reason: `You hold a streak with ${state.unclaimedPile} trick(s) in the pile—lead ${cardText(best)} to contest the sweep!`
  };
}
