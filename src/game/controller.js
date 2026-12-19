import {
  SUITS,
  SUIT_NAME,
  SUIT_SYMBOL,
  PLAYER_NAMES,
  PLAYER_SHORT,
  cardText
} from '../engine/constants.js';
import { createDeck, dealBatch } from '../engine/deck.js';
import { resetMatchState, resetRoundState } from '../engine/state.js';
import {
  getTeam,
  nextPlayer,
  applyCardPlay,
  resolveTrickOutcome,
  finishRoundState
} from '../engine/rules.js';
import { chooseAITrump } from '../ai/trump.js';
import { chooseSmartCard } from '../ai/strategy.js';

export function createGameController({ state, settings, scheduler, ui }) {
  function startNewMatch() {
    scheduler.nextToken();
    ui.hideBanner();
    ui.closeModal('modal-round-end');
    resetMatchState(state, settings);
    return startRound();
  }

  function startNextRound() {
    ui.closeModal('modal-round-end');
    state.round += 1;
    return startRound();
  }

  async function startRound() {
    const token = scheduler.nextToken();
    ui.hideBanner();
    state.busy = true;
    const trumpCaller = nextPlayer(state.dealer, settings.direction);
    resetRoundState(state, settings, trumpCaller, createDeck());

    ui.setTrumpSelectorVisible(false);
    ui.renderAll(state, settings);

    ui.setCoach(`Round ${state.round}: ${PLAYER_NAMES[state.dealer]} deals 5 cards each. ${PLAYER_NAMES[state.trumpCaller]} will call Trump.`);
    if (!(await scheduler.wait(500, token))) return;

    // Step 1: Deal 5 cards to each player
    dealBatch(state.deck, state.hands, 5, null);

    state.phase = 'chooseTrump';
    ui.renderAll(state, settings);

    if (state.trumpCaller === 0) {
      state.busy = false;
      ui.setTrumpSelectorVisible(true);
      ui.setCoach('Look at your first 5 cards and choose the Trump suit (Rang). Usually pick a suit with 2+ cards and strong honors.');
    } else {
      ui.setCoach(`${PLAYER_NAMES[state.trumpCaller]} is evaluating their 5 cards to call Trump...`);
      if (!(await scheduler.wait(900, token))) return;
      const aiSuit = chooseAITrump(state.hands[state.trumpCaller], settings);
      await selectTrump(aiSuit, true, token);
    }
  }

  async function selectTrump(suit, fromAI = false, expectedToken = scheduler.getToken()) {
    if (!SUITS.includes(suit)) return;
    if (state.phase !== 'chooseTrump' || state.trump !== null) return;
    if (!fromAI && state.busy) return;
    if (!scheduler.isCurrent(expectedToken)) return;

    const token = expectedToken;
    state.busy = true;
    state.trump = suit;
    state.phase = 'dealing8';
    ui.setTrumpSelectorVisible(false);
    ui.showToast(`${PLAYER_SHORT[state.trumpCaller]} called ${SUIT_NAME[suit]} ${SUIT_SYMBOL[suit]} as Trump!`);
    ui.setCoach(`Trump is ${SUIT_NAME[suit]} ${SUIT_SYMBOL[suit]}! Dealing the remaining 8 cards in two batches of 4...`);
    ui.renderAll(state, settings);

    if (!(await scheduler.wait(550, token))) return;
    // Batch 1 of 4
    dealBatch(state.deck, state.hands, 4, state.trump);
    ui.renderAll(state, settings);

    if (!(await scheduler.wait(450, token))) return;
    // Batch 2 of 4
    dealBatch(state.deck, state.hands, 4, state.trump);

    state.phase = 'playing';
    state.trickLeader = state.trumpCaller;
    state.currentTurn = state.trumpCaller;
    state.busy = false;
    ui.renderAll(state, settings);

    if (state.currentTurn === 0) {
      ui.setCoach('Your turn to lead Trick 1! Remember: you need 2 wins in a row to sweep the pile.');
    } else {
      ui.setCoach(`${PLAYER_NAMES[state.currentTurn]} leads Trick 1.`);
      runAITurn();
    }
  }

  async function playCard(playerIdx, cardId, fromAI = false) {
    if (state.phase !== 'playing' || state.currentTurn !== playerIdx) return;
    if (!fromAI && state.busy) return;

    const result = applyCardPlay(state, playerIdx, cardId);
    if (!result.ok) {
      if (result.reason === 'must_follow_suit' && playerIdx === 0) {
        ui.showToast(`You must follow suit (${SUIT_NAME[result.ledSuit]} ${SUIT_SYMBOL[result.ledSuit]})!`);
      }
      return;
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
    state.busy = true;
    ui.renderAll(state, settings);
    if (!(await scheduler.wait(650, token))) return;
    if (state.phase !== 'playing' || state.currentTurn === 0) return;

    const choice = chooseSmartCard(state, settings, state.currentTurn);
    state.busy = false;
    if (!choice || !choice.card) return;
    playCard(state.currentTurn, choice.card.id, true);
  }

  async function resolveTrick() {
    const token = scheduler.getToken();
    state.phase = 'trickEnd';
    state.busy = true;
    if (!(await scheduler.wait(850, token))) return;

    const outcome = resolveTrickOutcome(state, settings);
    const { winner, winCard, winTeam } = outcome;

    if (outcome.type === 'final13') {
      const { swept } = outcome;
      ui.showBanner(`13TH TRICK! ${PLAYER_SHORT[winner]} sweeps ${swept}!`, winTeam === 0);
      ui.setCoach(`${PLAYER_NAMES[winner]} won the final 13th trick and swept the remaining ${swept} trick${swept > 1 ? 's' : ''}!`);
      if (!(await scheduler.wait(1400, token))) return;
      finishRound();
      return;
    }

    if (outcome.type === 'aceBlocked') {
      ui.showToast(`Ace Block! ${PLAYER_SHORT[winner]} won with an Ace—pile stays!`);
      ui.setCoach(`House Rule (No Ace Pick-Up): ${PLAYER_NAMES[winner]} won with ${cardText(winCard)}, so the ${outcome.pileAfter}-trick pile stays! They keep the lead and streak until a non-Ace win.`);
    } else if (outcome.type === 'doubleHand') {
      const { swept } = outcome;
      ui.showBanner(`DOUBLE HAND! ${PLAYER_SHORT[winner]} swept ${swept} trick${swept > 1 ? 's' : ''}!`, winTeam === 0);
      ui.setCoach(`DOUBLE HAND! ${PLAYER_NAMES[winner]} won 2 tricks in a row and swept ${swept} trick${swept > 1 ? 's' : ''} for ${winTeam === 0 ? 'Your Team' : 'Opponents'}!`);
      if (!(await scheduler.wait(1200, token))) return;
    } else {
      const { prevStreak, pileAfter } = outcome;
      if (prevStreak !== null && getTeam(prevStreak) === winTeam) {
        ui.setCoach(`${PLAYER_NAMES[winner]} won with ${cardText(winCard)}. Since it wasn't ${PLAYER_SHORT[prevStreak]}, the streak transfers to ${PLAYER_SHORT[winner]} (${pileAfter} in pile).`);
      } else if (prevStreak !== null) {
        ui.setCoach(`${PLAYER_NAMES[winner]} broke ${PLAYER_SHORT[prevStreak]}'s streak! ${PLAYER_SHORT[winner]} now has a 1-trick streak with ${pileAfter} in the pile.`);
      } else {
        ui.setCoach(`${PLAYER_NAMES[winner]} won Trick ${state.tricksPlayed} with ${cardText(winCard)}. It moves to the Unclaimed Pile—1 more win to sweep!`);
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
    const summary = finishRoundState(state);
    ui.renderAll(state, settings);
    ui.renderRoundSummary(summary, state.round);
    ui.openModal('modal-round-end');
  }

  function requestHint() {
    if (state.phase !== 'playing' || state.currentTurn !== 0 || state.busy) return;
    const rec = chooseSmartCard(state, settings, 0);
    state.hintCardId = rec.card.id;
    ui.setCoach(`💡 Hint: ${rec.reason}`);
    ui.renderPlayerHand(state);
  }

  function toggleCoachMode() {
    settings.coachMode = !settings.coachMode;
    ui.syncCoachModeUI(settings.coachMode);
  }

  function updateSettings({ noAcePickup, direction, speed }) {
    settings.noAcePickup = noAcePickup;
    settings.direction = direction;
    settings.speed = speed;
    ui.renderAll(state, settings);
    const midRoundDirChange = state.phase !== 'idle' && state.phase !== 'roundEnd' && direction !== state.roundDirection;
    ui.showToast(midRoundDirChange ? 'Settings updated! Direction applies next round.' : 'Settings updated!');
  }

  return {
    startNewMatch,
    startNextRound,
    startRound,
    selectTrump,
    playCard,
    runAITurn,
    resolveTrick,
    finishRound,
    requestHint,
    toggleCoachMode,
    updateSettings
  };
}
