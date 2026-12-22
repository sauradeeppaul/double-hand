import {
  MAX_BID,
  MIN_BID,
  PLAYER_SHORT,
  SUITS,
  SUIT_NAME,
  SUIT_SYMBOL
} from '../engine/constants.js?v=mxybmoyl';
import { getMinNextBid, getTeam } from '../engine/rules.js?v=mxybmoyl';
import { chooseAITrump } from './trump.js?v=mxybmoyl';

export function evaluateFiveCardBidStrength(hand5, settings = {}) {
  const bestSuit = chooseAITrump(hand5, settings);
  const trumps = hand5.filter(c => c.suit === bestSuit);
  const lengthTable = [0, 0.4, 1.35, 2.55, 3.85, 5.1];
  let tricks = 4.15 + lengthTable[Math.min(trumps.length, 5)];

  for (const c of trumps) {
    if (c.rank === 14) tricks += settings.noAcePickup ? 1.05 : 1.3;
    else if (c.rank === 13) tricks += 0.95;
    else if (c.rank === 12) tricks += 0.6;
    else if (c.rank === 11) tricks += 0.3;
    else if (c.rank === 10) tricks += 0.15;
  }

  for (const suit of SUITS) {
    if (suit === bestSuit) continue;
    const cards = hand5.filter(c => c.suit === suit);
    const hasA = cards.some(c => c.rank === 14);
    const hasK = cards.some(c => c.rank === 13);
    const hasQ = cards.some(c => c.rank === 12);

    if (hasA && hasK) {
      tricks += settings.noAcePickup ? 1.65 : 2.0;
    } else if (hasA) {
      tricks += settings.noAcePickup ? 0.8 : 1.05;
    } else if (hasK && cards.length >= 2) {
      tricks += 0.55;
    } else if (hasQ && cards.length >= 2) {
      tricks += 0.25;
    }

    if (cards.length === 0 && trumps.length >= 2) {
      tricks += 0.22;
    }
  }

  const rawMax = Math.floor(tricks);
  const maxBid = rawMax < MIN_BID ? 0 : Math.min(12, rawMax);
  return { bestSuit, estimatedTricks: tricks, maxBid };
}

export function chooseAIBid(state, settings, playerIdx) {
  const hand5 = state.hands[playerIdx];
  const minBid = getMinNextBid(state);
  const partnerIdx = (playerIdx + 2) % 4;
  const auction = state.bidding;
  const { bestSuit, estimatedTricks, maxBid: baseMaxBid } = evaluateFiveCardBidStrength(hand5, settings);

  let maxBid = baseMaxBid;
  const partnerLastBid = typeof auction.bids[partnerIdx] === 'number' ? auction.bids[partnerIdx] : 0;

  // If partner showed strength earlier and an opponent outbid them, count slight partner support
  if (partnerLastBid >= MIN_BID && auction.highBidder !== partnerIdx && maxBid >= MIN_BID) {
    maxBid = Math.min(12, Math.floor(estimatedTricks + 0.55));
  }

  // If partner currently holds the winning bid, avoid needlessly pushing our own contract higher
  // unless our 5 cards alone comfortably justify +2 tricks higher.
  if (auction.highBidder === partnerIdx) {
    if (maxBid >= auction.highBid + 2 && minBid <= maxBid) {
      return {
        type: 'bid',
        amount: minBid,
        bestSuit,
        reason: `Your 5 cards are very strong in ${SUIT_NAME[bestSuit]} ${SUIT_SYMBOL[bestSuit]}. Raise ${PLAYER_SHORT[partnerIdx]}'s call to ${minBid} for higher points.`
      };
    }
    return {
      type: 'pass',
      bestSuit,
      reason: `${PLAYER_SHORT[partnerIdx]} already holds the call at ${auction.highBid}. Pass to keep a safe target and let them place Hidden Trump.`
    };
  }

  if (minBid <= maxBid) {
    return {
      type: 'bid',
      amount: minBid,
      bestSuit,
      reason: `Call ${minBid} backed by ${SUIT_NAME[bestSuit]} ${SUIT_SYMBOL[bestSuit]} so you can place the Hidden Trump.`
    };
  }

  // Opening bidder slightly nudges an almost-8 hand when nobody has bid yet
  if (auction.highBid === 0 && estimatedTricks >= 7.75) {
    return {
      type: 'bid',
      amount: MIN_BID,
      bestSuit,
      reason: `Open with the minimum call of ${MIN_BID} and hide ${SUIT_NAME[bestSuit]} ${SUIT_SYMBOL[bestSuit]} as Trump.`
    };
  }

  return {
    type: 'pass',
    bestSuit,
    reason: auction.highBid > 0
      ? `Pass: calling ${minBid} is risky with these 5 cards (estimated ~${Math.max(6, Math.round(estimatedTricks))} tricks).`
      : `Pass: your first 5 cards are light, so let your partner or opponents open the calling.`
  };
}

export function evaluateCleanSweep13(hand13, settings = {}) {
  const bestSuit = chooseAITrump(hand13, settings);
  const trumps = hand13.filter(c => c.suit === bestSuit).sort((a, b) => b.rank - a.rank);
  const hasTrumpA = trumps.some(c => c.rank === 14);
  const hasTrumpK = trumps.some(c => c.rank === 13);
  const hasTrumpQ = trumps.some(c => c.rank === 12);

  let uncoveredSideLosers = 0;
  let sideBossWinners = 0;

  for (const suit of SUITS) {
    if (suit === bestSuit) continue;
    const cards = hand13.filter(c => c.suit === suit).sort((a, b) => b.rank - a.rank);
    if (cards.length === 0) continue;

    let topRun = 0;
    let expectedRank = 14;
    for (const c of cards) {
      if (c.rank === expectedRank) {
        topRun += 1;
        expectedRank -= 1;
      } else {
        break;
      }
    }
    sideBossWinners += topRun;
    uncoveredSideLosers += (cards.length - topRun);
  }

  const dominantTrumps = trumps.length >= 6 && hasTrumpA && hasTrumpK && (hasTrumpQ || trumps.length >= 7);
  const aceRuleSafe = !settings.noAcePickup || trumps.some(c => c.rank === 13 || c.rank === 12);
  const canSweepAll = dominantTrumps
    && aceRuleSafe
    && uncoveredSideLosers === 0
    && (trumps.length + sideBossWinners >= 10);

  return {
    shouldCall13: canSweepAll,
    bestSuit,
    reason: canSweepAll
      ? `Powerhouse 13-card hand (${trumps.length} ${SUIT_NAME[bestSuit]} ${SUIT_SYMBOL[bestSuit]} headed by top honors and no uncovered side losers). Worth calling 13 Clean Sweep (±26 pts)!`
      : `Keep the current call. Calling 13 risks -26 points if opponents sweep even 1 trick.`
  };
}

export function findAICleanSweepCaller(state, settings) {
  if (state.bid >= MAX_BID) return null;
  let p = state.trumpCaller;
  for (let i = 0; i < 4; i++) {
    if (p !== 0) {
      const check = evaluateCleanSweep13(state.hands[p], settings);
      if (check.shouldCall13) {
        return { player: p, bestSuit: check.bestSuit };
      }
    }
    p = (settings.direction === 'ccw' && state.roundDirection === 'ccw') || state.roundDirection === 'ccw'
      ? (p + 1) % 4
      : (p + 3) % 4;
  }
  return null;
}
