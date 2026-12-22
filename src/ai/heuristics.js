import { RANK_LABEL, SUIT_NAME, SUIT_SYMBOL, cardText } from '../engine/constants.js?v=mxyd7761';
import { getKnownTrump, getTeam, wouldTriggerAceBlock } from '../engine/rules.js?v=mxyd7761';
import {
  unseenHigherCount,
  remainingUnseenInSuit,
  isBossCard,
  hasKnownCutThreat,
  isPartnerSignaledVoid,
  isSafeAgainstOpponents
} from './tracker.js?v=mxyd7761';

export function pickBestDiscard(state, cards, playerIdx) {
  const knownTrump = getKnownTrump(state, playerIdx);
  const nonTrumps = knownTrump ? cards.filter(c => c.suit !== knownTrump) : cards;
  const pool = nonTrumps.length > 0 ? nonTrumps : cards;
  if (pool.length <= 1) return pool[0];

  const fullHand = state.hands[playerIdx];
  const myTeam = getTeam(playerIdx);
  const isDefenderWhileHidden = !state.trumpRevealed && myTeam !== state.callingTeam;
  const hasTrump = knownTrump ? fullHand.some(c => c.suit === knownTrump) : false;
  const trumpsOut = knownTrump ? remainingUnseenInSuit(state, knownTrump, playerIdx) : 13;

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

    // Prefer dumping weak singletons/doubletons to create voids
    // Defenders while trump is hidden get an extra incentive to void a suit so they can open trump!
    const maxInSuit = suitCards[0].rank;
    if (card.suit !== knownTrump && maxInSuit <= 11) {
      if (suitCards.length === 1 && (isDefenderWhileHidden || hasTrump || trumpsOut > 0 || state.tricksPlayed < 9)) {
        score -= isDefenderWhileHidden ? 12 : (hasTrump ? 10 : 4);
      } else if (suitCards.length === 2 && card.rank <= 9 && maxInSuit <= 10) {
        score -= isDefenderWhileHidden ? 6 : 3;
      }
    }

    // Avoid breaking a suit where we hold a singleton Ace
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
  const knownTrump = getKnownTrump(state, playerIdx);
  const isDefenderWhileHidden = !state.trumpRevealed && myTeam !== state.callingTeam;

  const nonTrumps = knownTrump ? cards.filter(c => c.suit !== knownTrump) : cards;
  const pool = nonTrumps.length > 0 ? nonTrumps : cards;
  if (pool.length <= 1) return pool[0];

  const fullHand = state.hands[playerIdx];
  const trumpsOut = knownTrump ? remainingUnseenInSuit(state, knownTrump, playerIdx) : 13;

  const scored = pool.map(card => {
    const suitCards = fullHand.filter(c => c.suit === card.suit).sort((a, b) => b.rank - a.rank);
    const othersInSuit = suitCards.filter(c => c.id !== card.id);
    const playedCount = state.playedBySuit[card.suit].size;
    const unseenInSuit = remainingUnseenInSuit(state, card.suit, playerIdx);
    let score = card.rank;

    if (isBossCard(state, card, playerIdx)) score += 26;
    if (card.rank === 13 && !isBossCard(state, card, playerIdx)) score += 14;
    if (card.rank === 12 && !isBossCard(state, card, playerIdx)) score += 9;

    // Protect guarded non-boss K/Q
    if (othersInSuit.length === 1 && othersInSuit[0].rank >= 12 && !isBossCard(state, othersInSuit[0], playerIdx)) {
      score += 18;
    }

    // Prefer leading a suit where Partner is known void so they can cut (or open hidden trump!)
    if (card.suit !== knownTrump && state.voids[partnerIdx].has(card.suit)) {
      const partnerCanTrump = !knownTrump || (trumpsOut > 0 && !state.voids[partnerIdx].has(knownTrump));
      if (partnerCanTrump && (state.trumpRevealed || myTeam !== state.callingTeam)) {
        score -= 14;
      }
    } else if (card.suit !== knownTrump && isPartnerSignaledVoid(state, partnerIdx, card.suit)) {
      // Optional convention read: partner played high-low in this suit, hinting they may be out
      const wantsVoidLead = (!state.trumpRevealed && myTeam !== state.callingTeam)
        || (state.trumpRevealed && trumpsOut > 0 && !state.voids[partnerIdx].has(knownTrump));
      if (wantsVoidLead) {
        score -= 10;
      }
    }

    // Avoid leading into an opponent known void who may cut or open hidden trump
    if (hasKnownCutThreat(state, card.suit, playerIdx, oppTargets)) {
      score += 14;
    }

    if (!state.trumpRevealed) {
      if (isDefenderWhileHidden) {
        // Team B (Defenders): drain depleted suits repeatedly and empty own short suits to force a void & reveal Rang
        if (state.lastLedSuit === card.suit) score -= 9;
        score -= Math.min(playedCount, 12) * 1.4;
        if (unseenInSuit <= 5) score -= 6;
        if (suitCards[0].rank <= 10 && suitCards.length === 1) score -= 10;
        else if (suitCards[0].rank <= 10 && suitCards.length === 2) score -= 5;
      } else {
        // Team A (Caller & Partner): balance suits across tricks to avoid hitting 3 rounds (~13/4) and causing voids
        if (state.lastLedSuit === card.suit) score += 12;
        score += Math.min(playedCount, 12) * 1.6;
        score -= Math.min(unseenInSuit, 12) * 0.6;
        if (suitCards.length === 1) score += 8; // Avoid emptying a suit unnecessarily
      }
    } else {
      if (suitCards[0].rank <= 10 && suitCards.length === 1) score -= 5;
      else if (suitCards[0].rank <= 10 && suitCards.length === 2) score -= 2;
    }

    return { card, score };
  });

  scored.sort((a, b) => a.score - b.score || a.card.rank - b.card.rank);
  return scored[0].card;
}

export function pickBestStreakLead(state, settings, legal, playerIdx) {
  const myTeam = getTeam(playerIdx);
  const oppTargets = [0, 1, 2, 3].filter(p => getTeam(p) !== myTeam);
  const fullHand = state.hands[playerIdx];
  const knownTrump = getKnownTrump(state, playerIdx);
  const myTrumps = knownTrump ? fullHand.filter(c => c.suit === knownTrump) : [];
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
      if (c.suit !== knownTrump) safeNonBlockedSide.push({ c, unseenInSuit });
      else safeNonBlockedTrump.push({ c, unseenInSuit });
    } else if (safe && aceBlk) {
      const hasFollowUpKing = fullHand.some(o => o.suit === c.suit && o.rank === 13);
      safeAceBlocked.push({ c, hasFollowUpKing, unseenInSuit });
    } else {
      let s = c.rank;
      const higherOut = unseenHigherCount(state, c, playerIdx);
      if (higherOut === 0) s += 8;
      else if (higherOut === 1) s += 2;
      else s -= 4;
      if (aceBlk) s -= 6;
      if (knownTrump && c.suit === knownTrump && myTrumps.length >= 3) s += 1.5;
      if (hasKnownCutThreat(state, c.suit, playerIdx, oppTargets)) s -= 10;
      strongOther.push({ c, s });
    }
  }

  // Trick 12 special: if only an Ace-blocked winner + weak card remain, don't trap yourself leading the weak card on Trick 13
  if (isTrick12 && safeNonBlockedSide.length === 0 && safeNonBlockedTrump.length === 0 && safeAceBlocked.length > 0 && legal.length === 2) {
    const other = legal.find(c => c.id !== safeAceBlocked[0].c.id);
    if (other && !isBossCard(state, other, playerIdx) && other.suit !== knownTrump) {
      return {
        card: other,
        reason: `On Trick 12 with No Ace Pick-Up, leading ${cardText(safeAceBlocked[0].c)} would leave the pile unclaimed and force you to lead ${cardText(other)} last. Lead ${cardText(other)} now to keep ${cardText(safeAceBlocked[0].c)} for Trick 13!`
      };
    }
  }

  // While trump is still hidden, neither team can sweep yet — focus on holding control without exposing trump
  if (!state.trumpRevealed) {
    if (safeNonBlockedSide.length > 0) {
      safeNonBlockedSide.sort((a, b) => b.unseenInSuit - a.unseenInSuit || b.c.rank - a.c.rank);
      const pick = safeNonBlockedSide[0].c;
      return {
        card: pick,
        reason: `Lead your boss ${cardText(pick)} to keep the lead (remember: piles don't sweep until Hidden Trump is opened!).`
      };
    }
  }

  // Caller bonus: if trump is still hidden and we have no safe side boss, a boss hidden-trump card keeps control
  if (!state.trumpRevealed && playerIdx === state.trumpCaller && safeNonBlockedTrump.length > 0) {
    safeNonBlockedTrump.sort((a, b) => b.c.rank - a.c.rank);
    const pick = safeNonBlockedTrump[0].c;
    return {
      card: pick,
      reason: `Lead ${cardText(pick)} from your hidden Trump suit to keep control while Rang stays secret.`
    };
  }

  if (safeNonBlockedSide.length > 0) {
    safeNonBlockedSide.sort((a, b) => (b.unseenInSuit >= 4 ? 1 : 0) - (a.unseenInSuit >= 4 ? 1 : 0) || b.unseenInSuit - a.unseenInSuit || b.c.rank - a.c.rank);
    const pick = safeNonBlockedSide[0];
    if (pick.unseenInSuit >= 3 || safeNonBlockedTrump.length === 0) {
      return {
        card: pick.c,
        reason: `You hold a streak with ${state.unclaimedPile} trick(s) in the pile. Lead your boss ${cardText(pick.c)} to sweep safely!`
      };
    }
  }

  if (safeNonBlockedTrump.length > 0) {
    safeNonBlockedTrump.sort((a, b) => b.c.rank - a.c.rank);
    const pick = safeNonBlockedTrump[0].c;
    return {
      card: pick,
      reason: `You hold a streak with ${state.unclaimedPile} trick(s) in the pile. Lead your boss trump ${cardText(pick)} to guarantee the sweep!`
    };
  }

  if (safeAceBlocked.length > 0) {
    safeAceBlocked.sort((a, b) => (b.hasFollowUpKing ? 1 : 0) - (a.hasFollowUpKing ? 1 : 0) || (a.c.suit === knownTrump ? 1 : 0) - (b.c.suit === knownTrump ? 1 : 0) || b.unseenInSuit - a.unseenInSuit);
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
    reason: `You hold a streak with ${state.unclaimedPile} trick(s) in the pile. Lead ${cardText(best)} to contest the sweep!`
  };
}

/**
 * Optional partnership tactic (NOT a rule): when following suit and losing with
 * a weak 2-card doubleton (both <= 10), play the higher spot card first so
 * playing the lower card next completes a high-low echo hinting you are running out.
 */
export function pickHighLowSignalCard(state, losingCards, playerIdx) {
  if (state.currentTrick.length === 0 || losingCards.length < 2) return null;

  const ledSuit = state.currentTrick[0].card.suit;
  const fullHand = state.hands[playerIdx];
  const myTeam = getTeam(playerIdx);
  const knownTrump = getKnownTrump(state, playerIdx);

  // Only useful when defending while Trump is hidden, or for either team after reveal if holding trump
  const wantToSignal = (!state.trumpRevealed && myTeam !== state.callingTeam)
    || (state.trumpRevealed && knownTrump && ledSuit !== knownTrump && fullHand.some(c => c.suit === knownTrump));
  if (!wantToSignal) return null;

  const suitCards = fullHand.filter(c => c.suit === ledSuit).sort((a, b) => b.rank - a.rank);
  if (suitCards.length !== 2) return null;
  if (suitCards[0].rank > 10) return null; // Never waste honors (J/Q/K/A) just to signal

  const plays = state.playerSuitPlays?.[playerIdx]?.[ledSuit];
  if (!plays || plays.length !== 0) return null; // Start the high-low on the first trick of this suit

  const losingSet = new Set(losingCards.map(c => c.id));
  if (!losingSet.has(suitCards[0].id) || !losingSet.has(suitCards[1].id)) return null;

  const high = suitCards[0];
  const low = suitCards[1];
  const goal = state.trumpRevealed ? 'cut with Trump' : 'open Hidden Trump';
  return {
    card: high,
    reason: `Optional tactic (not a rule): you hold 2 low ${SUIT_NAME[ledSuit]} (${cardText(high)}, ${cardText(low)}). Playing ${cardText(high)} first sets up a high-low signal if you follow with ${cardText(low)} next, hinting to your partner you're running out so they can lead it to ${goal}.`
  };
}
