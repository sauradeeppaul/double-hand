import {
  MAX_BID,
  PLAYER_NAMES,
  PLAYER_SHORT,
  RANK_LABEL,
  SUITS,
  SUIT_NAME,
  SUIT_SYMBOL,
  TEAM_NAMES,
  cardText,
  playerPossessive,
  playerVerb,
  teamVerb
} from '../engine/constants.js?v=mxydro43';
import {
  createDeck,
  dealBatch,
  getVisibleTrumpForPlayer,
  sortHandsForVisibility
} from '../engine/deck.js?v=mxydro43';
import { resetMatchState, resetRoundState } from '../engine/state.js?v=mxydro43';
import {
  applyAuctionAction,
  applyCardPlay,
  applyCleanSweepCall,
  canOpenTrump,
  finishRoundState,
  getMinNextBid,
  getTeam,
  hideTrumpCard,
  nextPlayer,
  resolveTrickOutcome,
  revealHiddenTrump
} from '../engine/rules.js?v=mxydro43';
import { chooseAIBid, evaluateCleanSweep13 } from '../ai/bidding.js?v=mxydro43';
import { chooseAITrumpCard } from '../ai/trump.js?v=mxydro43';
import { chooseSmartCard, decideOpenTrump } from '../ai/strategy.js?v=mxydro43';

export function createGameController({ state, settings, scheduler, ui, onSettingsChanged = null }) {
  function notifySettingsChanged() {
    if (typeof onSettingsChanged === 'function') {
      onSettingsChanged(settings);
    }
  }

  function showHintFeedback(message) {
    ui.setCoach(message);
    if (!settings.coachMode) {
      ui.showToast(message);
    }
  }

  function startNewMatch() {
    scheduler.nextToken();
    ui.hideBanner();
    ui.closeModal('modal-round-end');
    ui.closeModal('modal-settings');
    resetMatchState(state, settings);
    return startRound();
  }

  function startNextRound() {
    ui.closeModal('modal-round-end');
    if (state.matchWinner !== null) {
      return startNewMatch();
    }
    state.round += 1;
    return startRound();
  }

  async function startRound() {
    const token = scheduler.nextToken();
    ui.hideBanner();
    state.busy = true;
    const firstBidder = nextPlayer(state.dealer, settings.direction);
    resetRoundState(state, settings, firstBidder, createDeck());

    ui.renderAll(state, settings);
    ui.setCoach(
      `R${state.round}: ${state.dealer === 0 ? 'You deal' : `${PLAYER_SHORT[state.dealer]} deals`} 5 cards. ${firstBidder === 0 ? 'You call' : `${PLAYER_SHORT[firstBidder]} calls`} first.`
    );
    if (!(await scheduler.wait(450, token))) return;

    // Step 1: Deal 5 cards to each player
    dealBatch(state.deck, state.hands, 5, null);

    state.phase = 'bidding';
    state.currentTurn = state.bidding.currentBidder;
    state.busy = false;
    ui.renderAll(state, settings);

    await advanceAuctionTurn(token);
  }

  // ===========================================================================
  // PHASE 1: 5-CARD POINT CALLING (9..13, ALL PASS = FORCED 8)
  // ===========================================================================
  async function advanceAuctionTurn(token = scheduler.getToken()) {
    if (state.phase !== 'bidding' || !scheduler.isCurrent(token)) return;

    const bidder = state.bidding.currentBidder;
    state.currentTurn = bidder;

    if (bidder === 0) {
      state.busy = false;
      ui.renderAll(state, settings);
      ui.setCoach(state.bidding.highBid === 0
        ? 'Your call (9+ or Pass).'
        : `Raise to ${getMinNextBid(state)}+ or Pass.`);
      return;
    }

    state.busy = true;
    ui.renderAll(state, settings);
    if (!(await scheduler.wait(900, token))) return;
    if (state.phase !== 'bidding') return;

    const aiAction = chooseAIBid(state, settings, bidder);
    state.busy = false;
    await handleAuctionAction(bidder, aiAction, true, token);
  }

  async function handleAuctionAction(playerIdx, action, fromAI = false, expectedToken = scheduler.getToken()) {
    if (state.phase !== 'bidding') return;
    if (!fromAI && state.busy) return;
    if (!scheduler.isCurrent(expectedToken)) return;

    const res = applyAuctionAction(state, playerIdx, action);
    if (!res.ok) return;

    if (!res.done) {
      state.currentTurn = res.nextBidder;
      ui.renderAll(state, settings);
      await advanceAuctionTurn(expectedToken);
      return;
    }

    const { winner, bid, forced } = res;
    state.phase = 'chooseTrump';
    state.currentTurn = winner;

    const callMsg = forced
      ? `All passed: ${PLAYER_SHORT[winner]} ${playerVerb(winner, 'take', 'takes')} ${bid}.`
      : `${PLAYER_SHORT[winner]} called ${bid}.`;

    if (winner === 0) {
      state.busy = false;
      ui.renderAll(state, settings);
      ui.setCoach(`${callMsg} Tap 1 card to hide as Trump.`);
    } else {
      state.busy = true;
      ui.renderAll(state, settings);
      ui.setCoach(`${callMsg} Hiding 1 card as Trump...`);
      if (!(await scheduler.wait(600, expectedToken))) return;
      const aiCard = chooseAITrumpCard(state.hands[winner], settings);
      await selectTrumpCard(aiCard.id, true, expectedToken);
    }
  }

  function submitBid(amount) {
    return handleAuctionAction(0, { type: 'bid', amount: Number(amount) }, false);
  }

  function passBid() {
    return handleAuctionAction(0, { type: 'pass' }, false);
  }

  // ===========================================================================
  // PHASE 2 & 3: HIDE 1 TRUMP CARD, DEAL 4 + 4 CARDS, & 13 CLEAN SWEEP
  // ===========================================================================
  function getTurnOrderFrom(startPlayer) {
    const order = [];
    let p = startPlayer;
    for (let i = 0; i < 4; i++) {
      order.push(p);
      p = nextPlayer(p, state.roundDirection);
    }
    return order;
  }

  async function selectTrumpCard(cardId, fromAI = false, expectedToken = scheduler.getToken()) {
    if ((state.phase !== 'chooseTrump' && state.phase !== 'chooseTrump13') || state.trump !== null) return;
    if (!fromAI && state.busy) return;
    if (!scheduler.isCurrent(expectedToken)) return;

    const caller = state.trumpCaller;
    const hideRes = hideTrumpCard(state, caller, cardId);
    if (!hideRes.ok) return;

    const token = expectedToken;
    const isPost13 = state.phase === 'chooseTrump13';
    state.busy = true;
    state.hintCardId = null;
    sortHandsForVisibility(state);

    if (caller === 0) {
      ui.setCoach(`Hid ${cardText(hideRes.card)} as Trump. Dealing 4 + 4...`);
    } else {
      ui.setCoach(`${PLAYER_SHORT[caller]} hid 1 card as Trump. Dealing 4 + 4...`);
    }

    if (isPost13) {
      ui.renderAll(state, settings);
      if (!(await scheduler.wait(400, token))) return;
      beginTrickPlay();
      return;
    }

    state.phase = 'dealing8';
    ui.renderAll(state, settings);

    if (!(await scheduler.wait(500, token))) return;
    dealBatch(state.deck, state.hands, 4, (p) => getVisibleTrumpForPlayer(state, p));
    ui.renderAll(state, settings);

    if (!(await scheduler.wait(400, token))) return;
    dealBatch(state.deck, state.hands, 4, (p) => getVisibleTrumpForPlayer(state, p));

    if (state.bid >= MAX_BID) {
      beginTrickPlay();
      return;
    }

    await enterPostDealCleanSweepCheck(token);
  }

  // Fallback helper: hide the lowest card of the requested suit
  async function selectTrump(suit, fromAI = false, expectedToken = scheduler.getToken()) {
    if (!SUITS.includes(suit)) return;
    const caller = state.trumpCaller;
    const candidates = state.hands[caller].filter(c => c.suit === suit).sort((a, b) => a.rank - b.rank);
    if (candidates.length === 0) return;
    await selectTrumpCard(candidates[0].id, fromAI, expectedToken);
  }

  function hideRecommendedTrumpCard() {
    if ((state.phase !== 'chooseTrump' && state.phase !== 'chooseTrump13') || state.trumpCaller !== 0 || state.busy) return;
    const rec = chooseAITrumpCard(state.hands[0], settings);
    if (!rec) return;
    return selectTrumpCard(rec.id, false);
  }

  async function enterPostDealCleanSweepCheck(token = scheduler.getToken()) {
    if (!scheduler.isCurrent(token)) return;
    const order = getTurnOrderFrom(state.trumpCaller);
    const southPos = order.indexOf(0);
    const beforeSouth = order.slice(0, southPos);

    for (const aiIdx of beforeSouth) {
      const check = evaluateCleanSweep13(state.hands[aiIdx], settings);
      if (check.shouldCall13) {
        await executeAICleanSweep13(aiIdx, check.bestSuit, token);
        return;
      }
    }

    state.phase = 'slam13';
    state.currentTurn = 0;
    state.busy = false;
    ui.renderAll(state, settings);
    ui.setCoach(
      `All 13 cards dealt! Start with ${playerPossessive(state.trumpCaller).toLowerCase()} call of ${state.bid}, or call 13 Clean Sweep (±26 pts) to hide your own Trump card.`
    );
  }

  async function executeAICleanSweep13(aiIdx, bestSuit, token = scheduler.getToken()) {
    state.busy = true;
    applyCleanSweepCall(state, aiIdx);
    state.phase = 'chooseTrump13';
    state.currentTurn = aiIdx;
    sortHandsForVisibility(state);
    ui.showBanner(`${PLAYER_SHORT[aiIdx]} CALLS 13 CLEAN SWEEP!`, getTeam(aiIdx) === 0);
    ui.setCoach(`${PLAYER_NAMES[aiIdx]} called 13 Clean Sweep (±26 pts) and is hiding 1 card face-down as Trump!`);
    ui.renderAll(state, settings);
    if (!(await scheduler.wait(900, token))) return;
    await selectTrump(bestSuit, true, token);
  }

  function callCleanSweep13() {
    if (state.phase !== 'slam13' || state.busy) return;
    applyCleanSweepCall(state, 0);
    state.phase = 'chooseTrump13';
    state.currentTurn = 0;
    state.busy = false;
    sortHandsForVisibility(state);
    ui.showBanner('13 CLEAN SWEEP CALLED!', true);
    ui.setCoach('You called 13 Clean Sweep (±26 pts)! Tap 1 card from your 13 cards to hide face-down as Trump.');
    ui.renderAll(state, settings);
  }

  async function declineCleanSweep13() {
    if (state.phase !== 'slam13' || state.busy) return;
    const token = scheduler.getToken();
    const order = getTurnOrderFrom(state.trumpCaller);
    const southPos = order.indexOf(0);
    const afterSouth = order.slice(southPos + 1);

    for (const aiIdx of afterSouth) {
      const check = evaluateCleanSweep13(state.hands[aiIdx], settings);
      if (check.shouldCall13) {
        await executeAICleanSweep13(aiIdx, check.bestSuit, token);
        return;
      }
    }

    beginTrickPlay();
  }

  function beginTrickPlay() {
    state.phase = 'playing';
    state.trickLeader = state.trumpCaller;
    state.currentTurn = state.trumpCaller;
    state.busy = false;
    ui.renderAll(state, settings);

    if (state.currentTurn === 0) {
      ui.setCoach(
        'Your turn to lead Trick 1! Hidden Trump acts as a regular suit until someone void opens it.'
      );
    } else {
      ui.setCoach(`${PLAYER_NAMES[state.currentTurn]} leads Trick 1 (Call: ${state.bid} by ${PLAYER_SHORT[state.trumpCaller]}).`);
      runAITurn();
    }
  }

  // ===========================================================================
  // PHASE 4: TRICK PLAY & OPENING HIDDEN TRUMP
  // ===========================================================================
  function openTrump(playerIdx = 0, fromAI = false) {
    if (state.phase !== 'playing' || state.currentTurn !== playerIdx) return false;
    if (!fromAI && state.busy) return false;

    const res = revealHiddenTrump(state, playerIdx);
    if (!res.ok) return false;

    sortHandsForVisibility(state);
    const suitLabel = `${SUIT_NAME[res.trump]} ${SUIT_SYMBOL[res.trump]}`;
    const cardLabel = res.returnedCard ? ` (${cardText(res.returnedCard)})` : '';
    ui.showBanner(`TRUMP OPENED: ${suitLabel}!`, getTeam(playerIdx) === 0);

    if (playerIdx === 0) {
      ui.setCoach(
        res.hasTrumpToPlay
          ? `Trump is ${suitLabel}${cardLabel}. Play a ${SUIT_NAME[res.trump]} card.`
          : `Trump is ${suitLabel}${cardLabel}. No ${SUIT_NAME[res.trump]}, discard any card.`
      );
    } else {
      ui.setCoach(`${PLAYER_SHORT[playerIdx]} opened Trump: ${suitLabel}${cardLabel}.`);
    }

    ui.renderAll(state, settings);
    return true;
  }

  function onHandCardClick(cardId) {
    if ((state.phase === 'chooseTrump' || state.phase === 'chooseTrump13') && state.trumpCaller === 0 && state.trump === null) {
      return selectTrumpCard(cardId, false);
    }
    return playCard(0, cardId, false);
  }

  async function playCard(playerIdx, cardId, fromAI = false) {
    if (state.phase !== 'playing' || state.currentTurn !== playerIdx) return;
    if (!fromAI && state.busy) return;

    const result = applyCardPlay(state, playerIdx, cardId);
    if (!result.ok) {
      if (playerIdx === 0) {
        if (result.reason === 'must_play_trump') {
          ui.showToast(`Must play ${SUIT_NAME[result.trumpSuit]} ${SUIT_SYMBOL[result.trumpSuit]} after opening Trump.`);
        } else if (result.reason === 'must_follow_suit') {
          ui.showToast(`Must follow ${SUIT_NAME[result.ledSuit]} ${SUIT_SYMBOL[result.ledSuit]}.`);
        }
      }
      return;
    }

    if (result.highLowSignal && result.highLowSignal.player === 2 && settings.coachMode) {
      const { suit, highRank, lowRank } = result.highLowSignal;
      const sym = SUIT_SYMBOL[suit];
      ui.showToast(
        `Tip: Partner echoed high-low in ${SUIT_NAME[suit]} (${RANK_LABEL[highRank]}${sym} then ${RANK_LABEL[lowRank]}${sym}), optional signal.`
      );
    }

    ui.renderAll(state, settings);

    if (!result.trickComplete) {
      state.currentTurn = nextPlayer(playerIdx, state.roundDirection);
      ui.renderAll(state, settings);
      if (state.currentTurn === 0) {
        ui.updateTurnCoachTip(state, settings);
      } else {
        runAITurn();
      }
    } else {
      await resolveTrick();
    }
  }

  async function runAITurn() {
    if (state.phase !== 'playing' || state.currentTurn === 0) return;
    const token = scheduler.getToken();
    const aiPlayer = state.currentTurn;
    state.busy = true;
    ui.renderAll(state, settings);
    if (!(await scheduler.wait(1150, token))) return;
    if (state.phase !== 'playing' || state.currentTurn !== aiPlayer) return;

    if (canOpenTrump(state, aiPlayer)) {
      const decision = decideOpenTrump(state, settings, aiPlayer);
      if (decision.open) {
        openTrump(aiPlayer, true);
        if (!(await scheduler.wait(1200, token))) return;
        if (state.phase !== 'playing' || state.currentTurn !== aiPlayer) return;
      }
    }

    const choice = chooseSmartCard(state, settings, aiPlayer);
    state.busy = false;
    if (!choice || !choice.card) return;
    playCard(aiPlayer, choice.card.id, true);
  }

  async function resolveTrick() {
    const token = scheduler.getToken();
    state.phase = 'trickEnd';
    state.busy = true;
    if (!(await scheduler.wait(1700, token))) return;

    const outcome = resolveTrickOutcome(state, settings);
    const { winner, winCard, winTeam } = outcome;
    const winnerLabel = winner === 0 ? 'You' : PLAYER_SHORT[winner];

    if (outcome.type === 'hiddenWin') {
      const { callerTeam } = outcome;
      ui.showBanner(`TRUMP STAYED HIDDEN! ${TEAM_NAMES[callerTeam].toUpperCase()} ${teamVerb(callerTeam, 'WINS', 'WIN')}!`, callerTeam === 0);
      ui.setCoach(`Trump stayed hidden through Trick 12. ${TEAM_NAMES[callerTeam]} ${teamVerb(callerTeam, 'wins', 'win')}!`);
      if (!(await scheduler.wait(2100, token))) return;
      finishRound();
      return;
    }

    if (outcome.type === 'final13') {
      const { swept } = outcome;
      ui.showBanner(`13TH TRICK! ${PLAYER_SHORT[winner]} ${playerVerb(winner, 'sweep', 'sweeps')} ${swept}!`, winTeam === 0);
      ui.setCoach(`${winnerLabel} swept the final ${swept} trick${swept > 1 ? 's' : ''}.`);
      if (!(await scheduler.wait(2000, token))) return;
      finishRound();
      return;
    }

    if (outcome.type === 'hiddenStreak') {
      ui.setCoach(`${winnerLabel} won ${outcome.streakCount} in a row. No sweeps until Trump opens.`);
    } else if (outcome.type === 'aceBlocked') {
      ui.setCoach(`Ace Block: ${winnerLabel} won with ${cardText(winCard)}. Pile stays until a non-Ace win.`);
    } else if (outcome.type === 'doubleHand') {
      const { swept, callImpossible } = outcome;
      if (callImpossible) {
        const callerTeam = state.callingTeam ?? getTeam(state.trumpCaller);
        ui.showBanner(`CALL BROKEN! ${TEAM_NAMES[winTeam].toUpperCase()} ${teamVerb(winTeam, 'WINS', 'WIN')}!`, winTeam === 0);
        ui.setCoach(`${winnerLabel} swept ${swept}. ${TEAM_NAMES[callerTeam]} can no longer reach ${state.bid}.`);
        if (!(await scheduler.wait(2100, token))) return;
        finishRound();
        return;
      }
      ui.showBanner(`DOUBLE HAND! ${PLAYER_SHORT[winner]} swept ${swept}!`, winTeam === 0);
      ui.setCoach(`${winnerLabel} swept ${swept} trick${swept > 1 ? 's' : ''} for ${TEAM_NAMES[winTeam]}.`);
      if (!(await scheduler.wait(1900, token))) return;
    } else {
      const { prevStreak, pileAfter } = outcome;
      if (prevStreak !== null && getTeam(prevStreak) === winTeam) {
        ui.setCoach(`Streak moves to ${winner === 0 ? 'you' : PLAYER_SHORT[winner]} (${pileAfter} in pile).`);
      } else if (prevStreak !== null) {
        ui.setCoach(`${winnerLabel} broke ${playerPossessive(prevStreak).toLowerCase()} streak (${pileAfter} in pile).`);
      } else {
        ui.setCoach(`${winnerLabel} won Trick ${state.tricksPlayed}${state.trumpRevealed ? ' (1 more to sweep).' : ' (hidden).'}`);
      }
    }

    // Clear table & start next trick
    state.currentTrick = [];
    state.trickLeader = winner;
    state.currentTurn = winner;
    state.phase = 'playing';
    state.busy = false;
    ui.renderAll(state, settings);

    if (state.currentTurn === 0) {
      ui.updateTurnCoachTip(state, settings);
    } else {
      runAITurn();
    }
  }

  function finishRound() {
    const summary = finishRoundState(state, settings);
    ui.renderAll(state, settings);
    ui.renderRoundSummary(summary, state.round);
    ui.openModal('modal-round-end');
  }

  // ===========================================================================
  // HINTS, COACH MODE, & OPTIONS
  // ===========================================================================
  function requestHint() {
    if (state.busy) return;

    if (state.phase === 'bidding' && state.bidding.currentBidder === 0) {
      const rec = chooseAIBid(state, settings, 0);
      showHintFeedback(rec.reason);
      return;
    }

    if ((state.phase === 'chooseTrump' || state.phase === 'chooseTrump13') && state.trumpCaller === 0) {
      const recCard = chooseAITrumpCard(state.hands[0], settings);
      if (recCard) {
        state.hintCardId = recCard.id;
        ui.renderPlayerHand(state);
        showHintFeedback(
          `Hide ${cardText(recCard)} (${SUIT_NAME[recCard.suit]} ${SUIT_SYMBOL[recCard.suit]}) to keep high cards playable.`
        );
      }
      return;
    }

    if (state.phase === 'slam13' && state.currentTurn === 0) {
      const rec = evaluateCleanSweep13(state.hands[0], settings);
      showHintFeedback(rec.reason);
      return;
    }

    if (state.phase === 'playing' && state.currentTurn === 0) {
      if (canOpenTrump(state, 0)) {
        const openRec = decideOpenTrump(state, settings, 0);
        if (openRec.open) {
          state.hintCardId = null;
          showHintFeedback(openRec.reason);
          ui.renderPlayerHand(state);
          return;
        }
      }
      const rec = chooseSmartCard(state, settings, 0);
      state.hintCardId = rec.card.id;
      showHintFeedback(rec.reason);
      ui.renderPlayerHand(state);
    }
  }

  function setCoachMode(enabled, announce = false) {
    settings.coachMode = Boolean(enabled);
    ui.syncCoachModeUI(settings.coachMode);
    notifySettingsChanged();
    if (announce && !settings.coachMode) {
      ui.showToast('Coach hidden. Tap "Coach: OFF" or Options anytime to turn it back on.');
    }
  }

  function toggleCoachMode(announce = false) {
    setCoachMode(!settings.coachMode, announce);
  }

  function updateSettings({ noAcePickup, direction, speed, targetScore, coachMode }) {
    if (typeof noAcePickup === 'boolean') settings.noAcePickup = noAcePickup;
    if (direction) settings.direction = direction;
    if (speed) settings.speed = speed;
    if (targetScore) settings.targetScore = Number(targetScore);
    if (typeof coachMode === 'boolean') {
      settings.coachMode = coachMode;
      ui.syncCoachModeUI(settings.coachMode);
    }
    notifySettingsChanged();
    ui.renderAll(state, settings);
    const midRoundDirChange = state.phase !== 'idle'
      && state.phase !== 'roundEnd'
      && settings.direction !== state.roundDirection;
    ui.showToast(midRoundDirChange ? 'Options saved! Direction applies next round.' : 'Options saved!');
  }

  return {
    startNewMatch,
    startNextRound,
    startRound,
    submitBid,
    passBid,
    selectTrump,
    selectTrumpCard,
    hideRecommendedTrumpCard,
    onHandCardClick,
    callCleanSweep13,
    declineCleanSweep13,
    openTrump,
    playCard,
    runAITurn,
    resolveTrick,
    finishRound,
    requestHint,
    setCoachMode,
    toggleCoachMode,
    updateSettings
  };
}
