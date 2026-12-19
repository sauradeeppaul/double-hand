import { PLAYER_NAMES } from './constants.js';

export function getTeam(playerIdx) {
  return (playerIdx === 0 || playerIdx === 2) ? 0 : 1;
}

export function nextPlayer(playerIdx, direction = 'ccw') {
  return direction === 'ccw' ? (playerIdx + 1) % 4 : (playerIdx + 3) % 4;
}

export function getLegalCards(state, playerIdx) {
  const hand = state.hands[playerIdx];
  if (state.currentTrick.length === 0) return hand;
  const ledSuit = state.currentTrick[0].card.suit;
  const matching = hand.filter(c => c.suit === ledSuit);
  return matching.length > 0 ? matching : hand;
}

export function evaluateTrickWinner(trick, trumpSuit) {
  const ledSuit = trick[0].card.suit;
  let winner = trick[0];
  for (let i = 1; i < trick.length; i++) {
    const curr = trick[i];
    const currIsTrump = curr.card.suit === trumpSuit;
    const winIsTrump = winner.card.suit === trumpSuit;

    if (currIsTrump && !winIsTrump) {
      winner = curr;
    } else if (currIsTrump && winIsTrump) {
      if (curr.card.rank > winner.card.rank) winner = curr;
    } else if (!currIsTrump && !winIsTrump && curr.card.suit === ledSuit) {
      if (curr.card.rank > winner.card.rank) winner = curr;
    }
  }
  return winner; // { player, card }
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
    return {
      ok: false,
      reason: 'must_follow_suit',
      ledSuit: state.currentTrick[0].card.suit
    };
  }

  const ledSuit = state.currentTrick.length > 0 ? state.currentTrick[0].card.suit : null;
  state.hintCardId = null;
  const [card] = hand.splice(cardIdx, 1);
  state.playedBySuit[card.suit].add(card.rank);
  if (ledSuit && card.suit !== ledSuit) {
    state.voids[playerIdx].add(ledSuit);
  }
  state.currentTrick.push({ player: playerIdx, card });

  return {
    ok: true,
    card,
    ledSuit,
    trickComplete: state.currentTrick.length === 4
  };
}

export function resolveTrickOutcome(state, settings) {
  const winningPlay = evaluateTrickWinner(state.currentTrick, state.trump);
  const winner = winningPlay.player;
  const winCard = winningPlay.card;
  const winTeam = getTeam(winner);
  state.tricksPlayed += 1;
  state.unclaimedPile += 1;

  const is13th = state.tricksPlayed === 13;
  const isDoubleHand = state.streakPlayer === winner;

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
    return { type: 'doubleHand', winner, winCard, winTeam, swept };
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

export function finishRoundState(state) {
  state.phase = 'roundEnd';
  state.busy = false;
  state.currentTrick = [];

  const us = state.teamTricks[0];
  const them = state.teamTricks[1];
  const winnerTeam = us >= 7 ? 0 : 1;
  const isCourt = us === 13 || them === 13;

  state.roundsWon[winnerTeam] += 1;
  if (isCourt) state.courts[winnerTeam] += 1;

  // Official Dealer Rotation:
  // Losing team deals next. If Dealer's team wins, deal rotates to old Trump Caller.
  // If Trump Caller's team wins, same Dealer deals again.
  const dealerTeam = getTeam(state.dealer);
  let dealerNote = '';
  if (winnerTeam === dealerTeam) {
    state.dealer = state.trumpCaller;
    dealerNote = `Dealer's team won! Deal passes to ${PLAYER_NAMES[state.dealer]}.`;
  } else {
    dealerNote = `Trump Caller's team won! ${PLAYER_NAMES[state.dealer]} deals again.`;
  }

  return { us, them, winnerTeam, isCourt, dealerNote };
}
