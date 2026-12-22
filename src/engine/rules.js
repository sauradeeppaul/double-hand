import {
  CLEAN_SWEEP_POINTS,
  DEFAULT_TARGET_SCORE,
  FORCED_BID,
  MAX_BID,
  MIN_BID,
  PLAYER_NAMES
} from './constants.js?v=mxydro43';

export function getTeam(playerIdx) {
  return (playerIdx === 0 || playerIdx === 2) ? 0 : 1;
}

export function nextPlayer(playerIdx, direction = 'ccw') {
  return direction === 'ccw' ? (playerIdx + 1) % 4 : (playerIdx + 3) % 4;
}

export function getKnownTrump(state, playerIdx) {
  if (!state.trump) return null;
  if (state.trumpRevealed || state.trumpCaller === playerIdx) {
    return state.trump;
  }
  return null;
}

// ============================================================================
// AUCTION (POINT CALLING: 9..13, ALL PASS = FORCED 8) & 13 OVERRIDE
// ============================================================================
export function getMinNextBid(state) {
  return state.bidding.highBid === 0 ? MIN_BID : state.bidding.highBid + 1;
}

export function findNextActiveBidder(state, fromPlayer) {
  let p = nextPlayer(fromPlayer, state.roundDirection);
  for (let i = 0; i < 3; i++) {
    if (!state.bidding.passed.has(p)) return p;
    p = nextPlayer(p, state.roundDirection);
  }
  return null;
}

export function applyAuctionAction(state, playerIdx, action) {
  const auction = state.bidding;
  if (playerIdx !== auction.currentBidder || auction.passed.has(playerIdx)) {
    return { ok: false, reason: 'not_your_turn' };
  }

  if (action.type === 'bid') {
    const amount = Number(action.amount);
    const minBid = getMinNextBid(state);
    if (!Number.isInteger(amount) || amount < minBid || amount > MAX_BID) {
      return { ok: false, reason: 'invalid_bid', minBid };
    }

    auction.highBid = amount;
    auction.highBidder = playerIdx;
    auction.bids[playerIdx] = amount;

    if (amount === MAX_BID || auction.passed.size === 3) {
      state.bid = amount;
      state.trumpCaller = playerIdx;
      state.callingTeam = getTeam(playerIdx);
      return { ok: true, done: true, winner: playerIdx, bid: amount, forced: false };
    }

    auction.currentBidder = findNextActiveBidder(state, playerIdx);
    return { ok: true, done: false, nextBidder: auction.currentBidder };
  }

  if (action.type === 'pass') {
    auction.passed.add(playerIdx);
    auction.bids[playerIdx] = 'pass';

    if (auction.highBidder !== null && auction.passed.size === 3) {
      state.bid = auction.highBid;
      state.trumpCaller = auction.highBidder;
      state.callingTeam = getTeam(state.trumpCaller);
      return { ok: true, done: true, winner: state.trumpCaller, bid: state.bid, forced: false };
    }

    if (auction.highBidder === null && auction.passed.size === 4) {
      // Everyone passed: first bidder (person next to Dealer) takes forced call of 8
      const forcedCaller = state.firstBidder;
      auction.highBid = FORCED_BID;
      auction.highBidder = forcedCaller;
      auction.bids[forcedCaller] = FORCED_BID;
      state.bid = FORCED_BID;
      state.trumpCaller = forcedCaller;
      state.callingTeam = getTeam(forcedCaller);
      return { ok: true, done: true, winner: forcedCaller, bid: FORCED_BID, forced: true };
    }

    auction.currentBidder = findNextActiveBidder(state, playerIdx);
    return { ok: true, done: false, nextBidder: auction.currentBidder };
  }

  return { ok: false, reason: 'unknown_action' };
}

export function returnHiddenTrumpCard(state) {
  if (!state.hiddenTrumpCard) return null;
  const card = state.hiddenTrumpCard;
  state.hands[state.trumpCaller].push(card);
  state.hiddenTrumpCard = null;
  return card;
}

export function hideTrumpCard(state, playerIdx, cardId) {
  if (playerIdx !== state.trumpCaller) {
    return { ok: false, reason: 'not_caller' };
  }
  const hand = state.hands[playerIdx];
  const idx = hand.findIndex(c => c.id === cardId);
  if (idx === -1) {
    return { ok: false, reason: 'not_found' };
  }
  const [card] = hand.splice(idx, 1);
  state.hiddenTrumpCard = card;
  state.trump = card.suit;
  state.trumpRevealed = false;
  state.trumpRevealedBy = null;
  state.mustPlayTrumpPlayer = null;
  return { ok: true, card, trump: card.suit };
}

export function applyCleanSweepCall(state, playerIdx) {
  // Return the previous Caller's hidden card to their hand before transferring Caller role
  returnHiddenTrumpCard(state);
  state.bid = MAX_BID;
  state.cleanSweepCalled = true;
  state.bidding.highBid = MAX_BID;
  state.bidding.highBidder = playerIdx;
  state.bidding.bids[playerIdx] = MAX_BID;
  state.trumpCaller = playerIdx;
  state.callingTeam = getTeam(playerIdx);
  state.trump = null;
  state.hiddenTrumpCard = null;
  state.trumpRevealed = false;
  state.trumpRevealedBy = null;
  state.mustPlayTrumpPlayer = null;
  return { ok: true, caller: playerIdx, bid: MAX_BID };
}

// ============================================================================
// HIDDEN TRUMP & TRICK RULES
// ============================================================================
export function canOpenTrump(state, playerIdx) {
  if (state.phase !== 'playing') return false;
  if (state.trumpRevealed || !state.trump) return false;
  if (state.currentTrick.length === 0) return false;
  if (state.currentTurn !== playerIdx) return false;
  const ledSuit = state.currentTrick[0].card.suit;
  const hasLedSuit = state.hands[playerIdx].some(c => c.suit === ledSuit);
  return !hasLedSuit;
}

export function revealHiddenTrump(state, playerIdx) {
  if (!canOpenTrump(state, playerIdx)) {
    return { ok: false, reason: 'cannot_open_trump' };
  }
  const ledSuit = state.currentTrick[0].card.suit;
  state.voids[playerIdx].add(ledSuit);
  const returnedCard = returnHiddenTrumpCard(state);
  state.trumpRevealed = true;
  state.trumpRevealedBy = playerIdx;
  state.mustPlayTrumpPlayer = playerIdx;
  state.hintCardId = null;

  const hasTrumpToPlay = state.hands[playerIdx].some(c => c.suit === state.trump);
  return {
    ok: true,
    trump: state.trump,
    returnedCard,
    revealedBy: playerIdx,
    hasTrumpToPlay
  };
}

export function getLegalCards(state, playerIdx) {
  const hand = state.hands[playerIdx];
  if (state.currentTrick.length === 0) return hand;

  const ledSuit = state.currentTrick[0].card.suit;
  const matching = hand.filter(c => c.suit === ledSuit);
  if (matching.length > 0) return matching;

  // Player who just opened the hidden trump on this trick must play a trump if able
  if (state.mustPlayTrumpPlayer === playerIdx && state.trumpRevealed && state.trump) {
    const trumps = hand.filter(c => c.suit === state.trump);
    if (trumps.length > 0) return trumps;
  }

  return hand;
}

export function evaluateTrickWinner(trick, trumpSuit, defaultTrumpActive = true) {
  const ledSuit = trick[0].card.suit;
  const anyTrumpActive = trick.some(entry => entry.trumpActive ?? defaultTrumpActive);

  const isEffectiveTrump = (entry) => {
    if (!trumpSuit || entry.card.suit !== trumpSuit) return false;
    const active = entry.trumpActive ?? defaultTrumpActive;
    if (active) return true;
    // If the led suit itself turns out to be trump when revealed mid-trick,
    // all cards of that led suit follow standard rank order.
    return anyTrumpActive && ledSuit === trumpSuit;
  };

  let winner = trick[0];
  for (let i = 1; i < trick.length; i++) {
    const curr = trick[i];
    const currIsTrump = isEffectiveTrump(curr);
    const winIsTrump = isEffectiveTrump(winner);

    if (currIsTrump && !winIsTrump) {
      winner = curr;
    } else if (currIsTrump && winIsTrump) {
      if (curr.card.rank > winner.card.rank) winner = curr;
    } else if (!currIsTrump && !winIsTrump && curr.card.suit === ledSuit) {
      if (curr.card.rank > winner.card.rank) winner = curr;
    }
  }
  return winner; // { player, card, trumpActive? }
}

export function wouldTriggerAceBlock(state, settings, card) {
  return settings.noAcePickup && state.tricksPlayed < 12 && card.rank === 14;
}

export function applyCardPlay(state, playerIdx, cardId) {
  const hand = state.hands[playerIdx];
  const cardIdx = hand.findIndex(c => c.id === cardId);
  if (cardIdx === -1) return { ok: false, reason: 'not_found' };

  const legal = getLegalCards(state, playerIdx);
  if (!legal.some(c => c.id === cardId)) {
    const ledSuit = state.currentTrick[0]?.card.suit;
    const hasLedSuit = ledSuit && hand.some(c => c.suit === ledSuit);
    if (!hasLedSuit && state.mustPlayTrumpPlayer === playerIdx && state.trumpRevealed) {
      return {
        ok: false,
        reason: 'must_play_trump',
        trumpSuit: state.trump
      };
    }
    return {
      ok: false,
      reason: 'must_follow_suit',
      ledSuit
    };
  }

  const ledSuit = state.currentTrick.length > 0 ? state.currentTrick[0].card.suit : null;
  const openedTrumpThisTurn = state.mustPlayTrumpPlayer === playerIdx;
  state.hintCardId = null;
  if (openedTrumpThisTurn) {
    state.mustPlayTrumpPlayer = null;
  }

  const [card] = hand.splice(cardIdx, 1);
  if (!ledSuit) {
    state.lastLedSuit = card.suit;
  }
  state.playedBySuit[card.suit].add(card.rank);
  let highLowSignal = null;
  if (state.playerSuitPlays?.[playerIdx]?.[card.suit]) {
    const plays = state.playerSuitPlays[playerIdx][card.suit];
    plays.push(card.rank);
    // Optional public reading: following suit high-then-low with spot cards (<=10) often signals a doubleton
    if (
      ledSuit
      && card.suit === ledSuit
      && plays.length === 2
      && plays[0] > plays[1]
      && plays[0] <= 10
      && (!state.trumpRevealed || card.suit !== state.trump)
      && !state.voids[playerIdx].has(card.suit)
    ) {
      state.signaledVoids?.[playerIdx]?.add(card.suit);
      highLowSignal = {
        player: playerIdx,
        suit: card.suit,
        highRank: plays[0],
        lowRank: plays[1]
      };
    }
  }
  if (ledSuit && card.suit !== ledSuit) {
    state.voids[playerIdx].add(ledSuit);
  }
  if (openedTrumpThisTurn && state.trump && card.suit !== state.trump) {
    // Player opened trump and couldn't play one -> publicly known void in trump
    state.voids[playerIdx].add(state.trump);
  }

  state.currentTrick.push({
    player: playerIdx,
    card,
    trumpActive: Boolean(state.trumpRevealed)
  });

  return {
    ok: true,
    card,
    ledSuit,
    highLowSignal,
    trickComplete: state.currentTrick.length === 4
  };
}

export function resolveTrickOutcome(state, settings) {
  const winningPlay = evaluateTrickWinner(state.currentTrick, state.trump, state.trumpRevealed);
  const winner = winningPlay.player;
  const winCard = winningPlay.card;
  const winTeam = getTeam(winner);
  state.tricksPlayed += 1;
  state.unclaimedPile += 1;

  const is12thHidden = state.tricksPlayed === 12 && !state.trumpRevealed;
  const is13th = state.tricksPlayed === 13;
  const isDoubleHand = state.streakPlayer === winner;

  if (is12thHidden) {
    // Caller physically hid 1 card (12 playable cards) and kept Trump hidden all round -> Caller's team auto-wins!
    const callerTeam = state.callingTeam ?? getTeam(state.trumpCaller);
    const swept = state.unclaimedPile;
    state.teamTricks[callerTeam] += swept;
    state.unclaimedPile = 0;
    state.streakPlayer = null;
    state.streakCount = 0;
    state.aceBlocked = false;
    state.endedHidden = true;
    return { type: 'hiddenWin', winner, winCard, winTeam, swept, callerTeam };
  }

  if (is13th) {
    const swept = state.unclaimedPile;
    state.teamTricks[winTeam] += swept;
    state.unclaimedPile = 0;
    state.streakPlayer = null;
    state.streakCount = 0;
    state.aceBlocked = false;
    return { type: 'final13', winner, winCard, winTeam, swept };
  }

  if (isDoubleHand) {
    // Neither team can sweep on 2 consecutive tricks while Hidden Trump is still unrevealed
    if (!state.trumpRevealed) {
      state.streakPlayer = winner;
      state.streakCount = Math.max(2, state.streakCount + 1);
      state.aceBlocked = false;
      return {
        type: 'hiddenStreak',
        winner,
        winCard,
        winTeam,
        pileAfter: state.unclaimedPile,
        streakCount: state.streakCount
      };
    }

    // House Rule: No Pick-Up with an Ace
    if (settings.noAcePickup && winCard.rank === 14) {
      state.streakPlayer = winner;
      state.streakCount = Math.max(2, state.streakCount + 1);
      state.aceBlocked = true;
      return {
        type: 'aceBlocked',
        winner,
        winCard,
        winTeam,
        pileAfter: state.unclaimedPile
      };
    }

    const swept = state.unclaimedPile;
    state.teamTricks[winTeam] += swept;
    state.unclaimedPile = 0;
    state.streakPlayer = null;
    state.streakCount = 0;
    state.aceBlocked = false;
    const callImpossible = isCallImpossible(state);
    if (callImpossible) {
      state.endedImpossible = true;
    }
    return { type: 'doubleHand', winner, winCard, winTeam, swept, callImpossible };
  }

  const prevStreak = state.streakPlayer;
  state.streakPlayer = winner;
  state.streakCount = 1;
  state.aceBlocked = false;
  return {
    type: 'streakChange',
    winner,
    winCard,
    winTeam,
    prevStreak,
    pileAfter: state.unclaimedPile
  };
}

export function isCallImpossible(state) {
  const callerTeam = state.callingTeam ?? getTeam(state.trumpCaller);
  const defenderTeam = 1 - callerTeam;
  const bid = state.bid || FORCED_BID;
  return state.teamTricks[defenderTeam] > (13 - bid);
}

export function finishRoundState(state, settings = {}) {
  state.phase = 'roundEnd';
  state.busy = false;
  state.currentTrick = [];

  const us = state.teamTricks[0];
  const them = state.teamTricks[1];
  const callerTeam = state.callingTeam ?? getTeam(state.trumpCaller);
  const callerTricks = state.teamTricks[callerTeam];
  const bid = state.bid || FORCED_BID;
  // Only the post-deal override is worth +/-26; a plain 13 call in the auction scores +/-13.
  const isCleanSweepBid = Boolean(state.cleanSweepCalled);
  const endedHidden = Boolean(state.endedHidden);
  const endedImpossible = Boolean(state.endedImpossible);
  const bidMade = endedHidden ? true : callerTricks >= bid;

  const stake = isCleanSweepBid ? CLEAN_SWEEP_POINTS : bid;
  const scoreDelta = bidMade ? stake : -stake;
  state.matchScore[callerTeam] += scoreDelta;

  const winnerTeam = bidMade ? callerTeam : 1 - callerTeam;
  const isCleanSweep = us === 13 || them === 13;
  state.roundsWon[winnerTeam] += 1;
  if (isCleanSweep) {
    state.cleanSweeps[us === 13 ? 0 : 1] += 1;
  }

  const targetScore = settings.targetScore || DEFAULT_TARGET_SCORE;
  if (state.matchScore[0] >= targetScore) {
    state.matchWinner = 0;
  } else if (state.matchScore[1] >= targetScore) {
    state.matchWinner = 1;
  } else {
    state.matchWinner = null;
  }

  // Rotate dealer by 1 seat in the round's play direction so everyone bids first fairly
  state.dealer = nextPlayer(state.dealer, state.roundDirection);
  const dealerNote = state.matchWinner !== null
    ? `Target of ${targetScore} points reached!`
    : `Next deal passes to ${PLAYER_NAMES[state.dealer]}.`;

  return {
    us,
    them,
    callerTeam,
    callerPlayer: state.trumpCaller,
    bid,
    isCleanSweepBid,
    endedHidden,
    endedImpossible,
    bidMade,
    scoreDelta,
    matchScore: [...state.matchScore],
    targetScore,
    matchWinner: state.matchWinner,
    winnerTeam,
    isCleanSweep,
    trumpSuit: state.trump,
    hiddenTrumpCard: state.hiddenTrumpCard,
    trumpWasRevealed: state.trumpRevealed,
    dealerNote
  };
}
