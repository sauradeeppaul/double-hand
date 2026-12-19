import test from 'node:test';
import assert from 'node:assert/strict';

import { createSettings, createState } from '../src/engine/state.js';
import {
  nextPlayer,
  evaluateTrickWinner,
  applyCardPlay,
  resolveTrickOutcome,
  finishRoundState
} from '../src/engine/rules.js';
import { createScheduler } from '../src/game/scheduler.js';
import { createGameController } from '../src/game/controller.js';

const C = (suit, rank) => ({ id: `${suit}-${rank}`, suit, rank });

function createMockUI() {
  const calls = { toasts: [], coach: [], banners: [], modalsOpened: [], modalsClosed: [] };
  return {
    calls,
    renderAll() {},
    renderPlayerHand() {},
    showToast(msg) { calls.toasts.push(msg); },
    setCoach(msg) { calls.coach.push(msg); },
    showBanner(text) { calls.banners.push(text); },
    hideBanner() {},
    setTrumpSelectorVisible() {},
    syncCoachModeUI() {},
    openModal(id) { calls.modalsOpened.push(id); },
    closeModal(id) { calls.modalsClosed.push(id); },
    renderRoundSummary() {},
    updateTurnCoachTip() {}
  };
}

test('evaluateTrickWinner respects trump cuts and led suit', () => {
  const trick1 = [
    { player: 0, card: C('hearts', 10) },
    { player: 1, card: C('hearts', 14) },
    { player: 2, card: C('clubs', 14) },
    { player: 3, card: C('spades', 2) }
  ];
  assert.equal(evaluateTrickWinner(trick1, 'spades').player, 3);
  assert.equal(evaluateTrickWinner(trick1, 'diamonds').player, 1);
});

test('applyCardPlay enforces following suit and records voids', () => {
  const state = createState();
  state.trump = 'spades';
  state.hands[0] = [C('hearts', 5), C('spades', 14)];
  state.hands[1] = [C('clubs', 9), C('spades', 3)];
  state.currentTrick = [{ player: 2, card: C('hearts', 10) }];

  const illegal = applyCardPlay(state, 0, 'spades-14');
  assert.equal(illegal.ok, false);
  assert.equal(illegal.reason, 'must_follow_suit');

  const legalFollow = applyCardPlay(state, 0, 'hearts-5');
  assert.equal(legalFollow.ok, true);
  assert.equal(state.playedBySuit.hearts.has(5), true);
  assert.equal(state.voids[0].has('hearts'), false);

  const voidCut = applyCardPlay(state, 1, 'spades-3');
  assert.equal(voidCut.ok, true);
  assert.equal(state.voids[1].has('hearts'), true);
});

test('resolveTrickOutcome handles Double Hand, No Ace Pick-Up, and 13th trick', () => {
  const state = createState();
  const settings = createSettings();
  settings.noAcePickup = true;
  state.trump = 'spades';

  // Trick 1: South wins with A♥ -> starts streak
  state.currentTrick = [
    { player: 0, card: C('hearts', 14) },
    { player: 1, card: C('hearts', 2) },
    { player: 2, card: C('hearts', 3) },
    { player: 3, card: C('hearts', 4) }
  ];
  let out = resolveTrickOutcome(state, settings);
  assert.equal(out.type, 'streakChange');
  assert.equal(state.streakPlayer, 0);
  assert.equal(state.unclaimedPile, 1);

  // Trick 2: South wins again with A♦ -> Ace-blocked!
  state.currentTrick = [
    { player: 0, card: C('diamonds', 14) },
    { player: 1, card: C('diamonds', 2) },
    { player: 2, card: C('diamonds', 3) },
    { player: 3, card: C('diamonds', 4) }
  ];
  out = resolveTrickOutcome(state, settings);
  assert.equal(out.type, 'aceBlocked');
  assert.equal(state.aceBlocked, true);
  assert.equal(state.streakCount, 2);
  assert.equal(state.unclaimedPile, 2);

  // Trick 3: South wins with K♦ -> sweeps all 3!
  state.currentTrick = [
    { player: 0, card: C('diamonds', 13) },
    { player: 1, card: C('diamonds', 5) },
    { player: 2, card: C('diamonds', 6) },
    { player: 3, card: C('diamonds', 7) }
  ];
  out = resolveTrickOutcome(state, settings);
  assert.equal(out.type, 'doubleHand');
  assert.equal(out.swept, 3);
  assert.equal(state.teamTricks[0], 3);
  assert.equal(state.aceBlocked, false);

  // Trick 13: Ace still sweeps on final trick
  state.tricksPlayed = 12;
  state.unclaimedPile = 4;
  state.streakPlayer = 0;
  state.currentTrick = [
    { player: 0, card: C('clubs', 14) },
    { player: 1, card: C('clubs', 2) },
    { player: 2, card: C('clubs', 3) },
    { player: 3, card: C('clubs', 4) }
  ];
  out = resolveTrickOutcome(state, settings);
  assert.equal(out.type, 'final13');
  assert.equal(out.swept, 5);
  assert.equal(state.teamTricks[0], 8);
});

test('mid-round direction toggle locks current roundDirection and rotates dealer to trumpCaller', () => {
  const state = createState();
  const settings = createSettings();
  const scheduler = createScheduler(() => 'fast');
  const ui = createMockUI();
  const controller = createGameController({ state, settings, scheduler, ui });

  state.phase = 'playing';
  state.dealer = 3;
  state.trumpCaller = 0;
  state.roundDirection = 'ccw';

  controller.updateSettings({ noAcePickup: false, direction: 'cw', speed: 'fast' });
  assert.equal(state.roundDirection, 'ccw');
  assert.equal(nextPlayer(2, state.roundDirection), 3);
  assert.match(ui.calls.toasts.at(-1), /next round/);

  state.teamTricks = [0, 13];
  finishRoundState(state);
  assert.equal(state.dealer, 0);
  assert.equal(state.courts[1], 1);
});

test('scheduler cancels stale startNewMatch / double selectTrump cleanly', async () => {
  const state = createState();
  const settings = createSettings();
  const fastSetTimeout = (fn) => setTimeout(fn, 0);
  const scheduler = createScheduler(() => 'fast', { setTimeoutFn: fastSetTimeout });
  const ui = createMockUI();
  const controller = createGameController({ state, settings, scheduler, ui });

  controller.startNewMatch();
  controller.startNewMatch();
  await new Promise(r => setTimeout(r, 25));

  assert.equal(state.phase, 'chooseTrump');
  for (let p = 0; p < 4; p++) {
    assert.equal(state.hands[p].length, 5);
  }

  controller.selectTrump('spades');
  controller.selectTrump('hearts');
  await new Promise(r => setTimeout(r, 25));

  assert.equal(state.trump, 'spades');
  assert.equal(state.phase, 'playing');
  for (let p = 0; p < 4; p++) {
    assert.equal(state.hands[p].length, 13);
  }
});
