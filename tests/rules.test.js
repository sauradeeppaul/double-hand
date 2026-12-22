import test from 'node:test';
import assert from 'node:assert/strict';

import { createSettings, createState, resetRoundState } from '../src/engine/state.js';
import { createDeck, getVisibleTrumpForPlayer, sortHandsForVisibility } from '../src/engine/deck.js';
import {
  applyAuctionAction,
  applyCardPlay,
  applyCleanSweepCall,
  canOpenTrump,
  evaluateTrickWinner,
  finishRoundState,
  getKnownTrump,
  getLegalCards,
  getMinNextBid,
  isCallImpossible,
  nextPlayer,
  resolveTrickOutcome,
  revealHiddenTrump
} from '../src/engine/rules.js';
import { createScheduler } from '../src/game/scheduler.js';
import { createGameController } from '../src/game/controller.js';

const C = (suit, rank) => ({ id: `${suit}-${rank}`, suit, rank });

function createMockUI() {
  const calls = { toasts: [], coach: [], banners: [], modalsOpened: [], modalsClosed: [], summaries: [] };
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
    renderRoundSummary(summary) { calls.summaries.push(summary); },
    updateTurnCoachTip() {}
  };
}

test('point-calling auction enforces min 9, sequential raises, pass lockout, and forced-8 all-pass fallback', () => {
  const state = createState();
  const settings = createSettings();
  resetRoundState(state, settings, 0, createDeck());
  state.phase = 'bidding';

  // Reject bid below 9 (including voluntary 8) or out of turn
  assert.equal(applyAuctionAction(state, 1, { type: 'bid', amount: 9 }).ok, false);
  assert.equal(applyAuctionAction(state, 0, { type: 'bid', amount: 8 }).ok, false);

  // South calls 9, East passes, North raises to 10, West passes, South passes -> North wins at 10
  assert.equal(applyAuctionAction(state, 0, { type: 'bid', amount: 9 }).nextBidder, 1);
  assert.equal(getMinNextBid(state), 10);
  assert.equal(applyAuctionAction(state, 1, { type: 'pass' }).nextBidder, 2);
  assert.equal(applyAuctionAction(state, 2, { type: 'bid', amount: 10 }).nextBidder, 3);
  assert.equal(applyAuctionAction(state, 3, { type: 'pass' }).nextBidder, 0); // skips passed East (1) back to South (0)

  const doneRes = applyAuctionAction(state, 0, { type: 'pass' });
  assert.equal(doneRes.ok, true);
  assert.equal(doneRes.done, true);
  assert.equal(doneRes.winner, 2);
  assert.equal(doneRes.bid, 10);
  assert.equal(state.trumpCaller, 2);
  assert.equal(state.callingTeam, 0);

  // All 4 players pass -> firstBidder (next to Dealer) is forced onto call 8
  resetRoundState(state, settings, 1, createDeck());
  state.phase = 'bidding';
  assert.equal(applyAuctionAction(state, 1, { type: 'pass' }).done, false);
  assert.equal(applyAuctionAction(state, 2, { type: 'pass' }).done, false);
  assert.equal(applyAuctionAction(state, 3, { type: 'pass' }).done, false);
  const forcedRes = applyAuctionAction(state, 0, { type: 'pass' });
  assert.equal(forcedRes.done, true);
  assert.equal(forcedRes.forced, true);
  assert.equal(forcedRes.winner, 1);
  assert.equal(forcedRes.bid, 8);
});

test('post-deal 13 Clean Sweep override transfers caller and resets hidden trump for re-placement', () => {
  const state = createState();
  state.bid = 9;
  state.trumpCaller = 1;
  state.callingTeam = 1;
  state.trump = 'clubs';
  state.trumpRevealed = false;

  const res = applyCleanSweepCall(state, 0);
  assert.equal(res.ok, true);
  assert.equal(state.bid, 13);
  assert.equal(state.trumpCaller, 0);
  assert.equal(state.callingTeam, 0);
  assert.equal(state.trump, null);
});

test('hidden trump acts as plain suit until opened, enforces must-play-trump on reveal, and is non-retroactive', () => {
  // 1. While trump is hidden, a discard of the hidden trump suit does NOT cut the led suit
  const hiddenTrick = [
    { player: 0, card: C('hearts', 10), trumpActive: false },
    { player: 1, card: C('hearts', 14), trumpActive: false },
    { player: 2, card: C('spades', 13), trumpActive: false },
    { player: 3, card: C('hearts', 4), trumpActive: false }
  ];
  assert.equal(evaluateTrickWinner(hiddenTrick, 'spades', false).player, 1);

  // 2. Non-retroactive mid-trick reveal: Player 1 discarded K♠ while hidden; Player 2 opens trump and cuts with 3♠ -> 3♠ wins!
  const midRevealTrick = [
    { player: 0, card: C('hearts', 14), trumpActive: false },
    { player: 1, card: C('spades', 13), trumpActive: false },
    { player: 2, card: C('spades', 3), trumpActive: true },
    { player: 3, card: C('hearts', 8), trumpActive: true }
  ];
  assert.equal(evaluateTrickWinner(midRevealTrick, 'spades', false).player, 2);

  // 3. If the led suit itself was the hidden trump (A♠ led before reveal) and trump is opened mid-trick, A♠ still wins!
  const ledHiddenTrumpTrick = [
    { player: 0, card: C('spades', 14), trumpActive: false },
    { player: 1, card: C('spades', 5), trumpActive: false },
    { player: 2, card: C('clubs', 9), trumpActive: true },
    { player: 3, card: C('spades', 10), trumpActive: true }
  ];
  assert.equal(evaluateTrickWinner(ledHiddenTrumpTrick, 'spades', false).player, 0);

  // 4. Opening trump requires being void in led suit and forces playing a trump if held
  const state = createState();
  state.phase = 'playing';
  state.trump = 'spades';
  state.trumpCaller = 1;
  state.trumpRevealed = false;
  state.currentTurn = 0;
  state.currentTrick = [{ player: 3, card: C('hearts', 12), trumpActive: false }];
  state.hands[0] = [C('hearts', 4), C('spades', 6), C('clubs', 9)];

  // Not void in hearts -> cannot open trump
  assert.equal(canOpenTrump(state, 0), false);
  assert.equal(revealHiddenTrump(state, 0).ok, false);

  // Now void in hearts -> can open trump, and must play spades-6
  state.hands[0] = [C('spades', 6), C('clubs', 9)];
  assert.equal(canOpenTrump(state, 0), true);
  const rev = revealHiddenTrump(state, 0);
  assert.equal(rev.ok, true);
  assert.equal(rev.hasTrumpToPlay, true);
  assert.equal(state.trumpRevealed, true);
  assert.deepEqual(getLegalCards(state, 0).map(c => c.id), ['spades-6']);

  const badPlay = applyCardPlay(state, 0, 'clubs-9');
  assert.equal(badPlay.ok, false);
  assert.equal(badPlay.reason, 'must_play_trump');

  const goodPlay = applyCardPlay(state, 0, 'spades-6');
  assert.equal(goodPlay.ok, true);
  assert.equal(state.mustPlayTrumpPlayer, null);
});

test('anti-leak visibility never exposes AI hidden trump via getKnownTrump or hand sorting', () => {
  const state = createState();
  state.trump = 'clubs';
  state.trumpCaller = 1; // East is Caller
  state.trumpRevealed = false;
  state.hands[0] = [C('clubs', 2), C('spades', 14), C('hearts', 10)];
  state.hands[1] = [C('clubs', 3), C('spades', 13)];

  assert.equal(getKnownTrump(state, 0), null);
  assert.equal(getVisibleTrumpForPlayer(state, 0), null);
  assert.equal(getKnownTrump(state, 1), 'clubs');
  assert.equal(getVisibleTrumpForPlayer(state, 1), 'clubs');

  sortHandsForVisibility(state);
  // South's hand sorts normally (Spades before Clubs) without floating Clubs to the front
  assert.equal(state.hands[0][0].suit, 'spades');
  // East (Caller) gets their own secret trump sorted first
  assert.equal(state.hands[1][0].suit, 'clubs');

  // Once revealed, South also sees Clubs sorted first
  state.trumpRevealed = true;
  sortHandsForVisibility(state);
  assert.equal(state.hands[0][0].suit, 'clubs');
});

test('finishRoundState awards +call/-call (no camping bonus), ±26 on 13 Clean Sweep, and match win at 70', () => {
  const state = createState();
  const settings = createSettings(); // targetScore = 70

  // 1. Calling 8 and winning 11 tricks still scores +8 (tricks called, NOT +11), defenders +0
  state.trumpCaller = 0;
  state.callingTeam = 0;
  state.bid = 8;
  state.teamTricks = [11, 2];
  let summary = finishRoundState(state, settings);
  assert.equal(summary.scoreDelta, 8);
  assert.deepEqual(state.matchScore, [8, 0]);

  // 2. Opponents call 10 and capture 9 -> Opponents lose -10, Team 0 stays at 8
  state.trumpCaller = 1;
  state.callingTeam = 1;
  state.bid = 10;
  state.teamTricks = [4, 9];
  summary = finishRoundState(state, settings);
  assert.equal(summary.scoreDelta, -10);
  assert.deepEqual(state.matchScore, [8, -10]);

  // 3. Team 0 makes the post-deal 13 Clean Sweep override and captures 12 -> -26 penalty
  state.trumpCaller = 2;
  state.callingTeam = 0;
  state.bid = 13;
  state.cleanSweepCalled = true;
  state.teamTricks = [12, 1];
  summary = finishRoundState(state, settings);
  assert.equal(summary.scoreDelta, -26);
  assert.deepEqual(state.matchScore, [-18, -10]);

  // 4. Team 0 reaches 70 via +26 Clean Sweep -> matchWinner === 0
  state.matchScore = [50, 10];
  state.trumpCaller = 0;
  state.callingTeam = 0;
  state.bid = 13;
  state.cleanSweepCalled = true;
  state.teamTricks = [13, 0];
  summary = finishRoundState(state, settings);
  assert.equal(summary.scoreDelta, 26);
  assert.deepEqual(state.matchScore, [76, 10]);
  assert.equal(state.matchWinner, 0);
  assert.equal(summary.matchWinner, 0);
});

test('a plain 13 call in the auction scores +/-13, and the override flag resets each round', () => {
  const state = createState();
  const settings = createSettings();
  resetRoundState(state, settings, 0, createDeck());
  state.phase = 'bidding';

  const res = applyAuctionAction(state, 0, { type: 'bid', amount: 13 });
  assert.equal(res.done, true);
  assert.equal(state.bid, 13);
  assert.equal(state.cleanSweepCalled, false);

  state.teamTricks = [13, 0];
  assert.equal(finishRoundState(state, settings).scoreDelta, 13);

  resetRoundState(state, settings, 0, createDeck());
  state.bid = 13;
  state.callingTeam = 0;
  state.teamTricks = [12, 1];
  assert.equal(finishRoundState(state, settings).scoreDelta, -13);

  // Post-deal override is the only +/-26 path
  resetRoundState(state, settings, 0, createDeck());
  applyCleanSweepCall(state, 2);
  assert.equal(state.cleanSweepCalled, true);
  resetRoundState(state, settings, 0, createDeck());
  assert.equal(state.cleanSweepCalled, false);
});

test('resolveTrickOutcome handles Double Hand, No Ace Pick-Up, and 13th trick', () => {
  const state = createState();
  const settings = createSettings();
  settings.noAcePickup = true;
  state.trump = 'spades';
  state.trumpRevealed = true;

  // Trick 1: South wins with A♥ -> starts streak
  state.currentTrick = [
    { player: 0, card: C('hearts', 14), trumpActive: true },
    { player: 1, card: C('hearts', 2), trumpActive: true },
    { player: 2, card: C('hearts', 3), trumpActive: true },
    { player: 3, card: C('hearts', 4), trumpActive: true }
  ];
  let out = resolveTrickOutcome(state, settings);
  assert.equal(out.type, 'streakChange');
  assert.equal(state.streakPlayer, 0);
  assert.equal(state.unclaimedPile, 1);

  // Trick 2: South wins again with A♦ -> Ace-blocked!
  state.currentTrick = [
    { player: 0, card: C('diamonds', 14), trumpActive: true },
    { player: 1, card: C('diamonds', 2), trumpActive: true },
    { player: 2, card: C('diamonds', 3), trumpActive: true },
    { player: 3, card: C('diamonds', 4), trumpActive: true }
  ];
  out = resolveTrickOutcome(state, settings);
  assert.equal(out.type, 'aceBlocked');
  assert.equal(state.aceBlocked, true);
  assert.equal(state.streakCount, 2);
  assert.equal(state.unclaimedPile, 2);

  // Trick 3: South wins with K♦ -> sweeps all 3!
  state.currentTrick = [
    { player: 0, card: C('diamonds', 13), trumpActive: true },
    { player: 1, card: C('diamonds', 5), trumpActive: true },
    { player: 2, card: C('diamonds', 6), trumpActive: true },
    { player: 3, card: C('diamonds', 7), trumpActive: true }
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
    { player: 0, card: C('clubs', 14), trumpActive: true },
    { player: 1, card: C('clubs', 2), trumpActive: true },
    { player: 2, card: C('clubs', 3), trumpActive: true },
    { player: 3, card: C('clubs', 4), trumpActive: true }
  ];
  out = resolveTrickOutcome(state, settings);
  assert.equal(out.type, 'final13');
  assert.equal(out.swept, 5);
  assert.equal(state.teamTricks[0], 8);
});

test('mid-round direction toggle locks current roundDirection and rotates dealer 1 seat', () => {
  const state = createState();
  const settings = createSettings();
  const scheduler = createScheduler(() => 'fast');
  const ui = createMockUI();
  const controller = createGameController({ state, settings, scheduler, ui });

  state.phase = 'playing';
  state.dealer = 3;
  state.trumpCaller = 2;
  state.callingTeam = 0;
  state.bid = 9;
  state.roundDirection = 'ccw';

  controller.updateSettings({ noAcePickup: false, direction: 'cw', speed: 'fast' });
  assert.equal(state.roundDirection, 'ccw');
  assert.equal(nextPlayer(2, state.roundDirection), 3);
  assert.match(ui.calls.toasts.at(-1), /next round/);

  state.teamTricks = [13, 0];
  finishRoundState(state, settings);
  assert.equal(state.dealer, 0); // rotated 1 seat CCW from 3 -> 0
  assert.equal(state.cleanSweeps[0], 1);
});

test('scheduler cancels stale startNewMatch and drives auction -> hidden trump -> slam13 -> play cleanly', async () => {
  const state = createState();
  const settings = createSettings();
  const fastSetTimeout = (fn) => setTimeout(fn, 0);
  const scheduler = createScheduler(() => 'fast', { setTimeoutFn: fastSetTimeout });
  const ui = createMockUI();
  const controller = createGameController({ state, settings, scheduler, ui });

  controller.startNewMatch();
  controller.startNewMatch();
  await new Promise(r => setTimeout(r, 25));

  assert.equal(state.phase, 'bidding');
  assert.equal(state.bidding.currentBidder, 0);
  for (let p = 0; p < 4; p++) {
    assert.equal(state.hands[p].length, 5);
  }

  // South calls 12 -> all 3 AIs pass (5-card AI maxBid <= 12) -> South chooses hidden trump
  controller.submitBid(12);
  await new Promise(r => setTimeout(r, 35));
  assert.equal(state.phase, 'chooseTrump');
  assert.equal(state.trumpCaller, 0);
  assert.equal(state.bid, 12);

  const chosenCard = state.hands[0][0];
  controller.selectTrumpCard(chosenCard.id);
  controller.selectTrump('hearts'); // duplicate ignored
  await new Promise(r => setTimeout(r, 35));

  assert.equal(state.trump, chosenCard.suit);
  assert.equal(state.hiddenTrumpCard.id, chosenCard.id);
  assert.equal(state.trumpRevealed, false);
  assert.equal(state.phase, 'slam13');
  assert.equal(state.hands[0].length, 12);
  for (let p = 1; p < 4; p++) {
    assert.equal(state.hands[p].length, 13);
  }

  await controller.declineCleanSweep13();
  await new Promise(r => setTimeout(r, 25));
  assert.equal(state.phase, 'playing');
});

test('hidden trump rules: no sweep before reveal, Trick 12 auto-win, Clean Sweep returns hidden card, and default target 42', () => {
  const settings = createSettings();
  assert.equal(settings.targetScore, 42);

  // 1. Neither team can sweep on 2 consecutive tricks while Trump is hidden
  const state = createState();
  state.trumpCaller = 0;
  state.callingTeam = 0;
  state.bid = 9;
  state.trump = 'spades';
  state.hiddenTrumpCard = { suit: 'spades', rank: 2, id: 'spades-2' };
  state.trumpRevealed = false;
  state.hands[0] = [{ suit: 'hearts', rank: 14, id: 'hearts-14' }];
  state.currentTrick = [
    { player: 0, card: { suit: 'hearts', rank: 14, id: 'hearts-14' }, trumpActive: false },
    { player: 1, card: { suit: 'hearts', rank: 2, id: 'hearts-2' }, trumpActive: false },
    { player: 2, card: { suit: 'hearts', rank: 3, id: 'hearts-3' }, trumpActive: false },
    { player: 3, card: { suit: 'hearts', rank: 4, id: 'hearts-4' }, trumpActive: false }
  ];
  state.streakPlayer = 0;
  state.streakCount = 1;
  state.unclaimedPile = 1;
  const out = resolveTrickOutcome(state, settings);
  assert.equal(out.type, 'hiddenStreak');
  assert.equal(state.unclaimedPile, 2);
  assert.equal(state.teamTricks[0], 0);
  assert.equal(state.streakCount, 2);

  // 2. Clean Sweep override returns previous Caller's hidden card back to their hand
  applyCleanSweepCall(state, 1);
  assert.equal(state.hiddenTrumpCard, null);
  assert.equal(state.hands[0].some(c => c.id === 'spades-2'), true);
  assert.equal(state.trumpCaller, 1);

  // 3. Trick 12 ending with Trump still hidden auto-wins for Caller's team (+call)
  const hState = createState();
  hState.trumpCaller = 2;
  hState.callingTeam = 0;
  hState.bid = 10;
  hState.trump = 'clubs';
  hState.hiddenTrumpCard = { suit: 'clubs', rank: 3, id: 'clubs-3' };
  hState.trumpRevealed = false;
  hState.tricksPlayed = 11;
  hState.unclaimedPile = 5;
  hState.teamTricks = [2, 4];
  hState.currentTrick = [
    { player: 1, card: { suit: 'diamonds', rank: 14, id: 'diamonds-14' }, trumpActive: false },
    { player: 2, card: { suit: 'diamonds', rank: 2, id: 'diamonds-2' }, trumpActive: false },
    { player: 3, card: { suit: 'diamonds', rank: 3, id: 'diamonds-3' }, trumpActive: false },
    { player: 0, card: { suit: 'diamonds', rank: 4, id: 'diamonds-4' }, trumpActive: false }
  ];
  const hOut = resolveTrickOutcome(hState, settings);
  assert.equal(hOut.type, 'hiddenWin');
  assert.equal(hState.endedHidden, true);
  const summary = finishRoundState(hState, settings);
  assert.equal(summary.endedHidden, true);
  assert.equal(summary.bidMade, true);
  assert.equal(summary.scoreDelta, 10);
  assert.equal(summary.targetScore, 42);
  assert.equal(summary.hiddenTrumpCard.id, 'clubs-3');
});

test('round ends early with callImpossible when defenders capture enough tricks to break the call', () => {
  const settings = createSettings();
  const state = createState();
  state.trumpCaller = 0;
  state.callingTeam = 0;
  state.bid = 9;
  state.trump = 'spades';
  state.trumpRevealed = true;
  state.tricksPlayed = 4;
  state.unclaimedPile = 4;
  state.teamTricks = [0, 0];
  state.streakPlayer = 1;
  state.streakCount = 1;
  state.currentTrick = [
    { player: 1, card: C('hearts', 14), trumpActive: true },
    { player: 2, card: C('hearts', 2), trumpActive: true },
    { player: 3, card: C('hearts', 3), trumpActive: true },
    { player: 0, card: C('hearts', 4), trumpActive: true }
  ];

  // Not impossible before the sweep
  assert.equal(isCallImpossible(state), false);

  // Defenders sweep 5 tricks against a call of 9 (caller max possible is 8 < 9)
  const out = resolveTrickOutcome(state, settings);
  assert.equal(out.type, 'doubleHand');
  assert.equal(out.callImpossible, true);
  assert.equal(state.endedImpossible, true);
  assert.equal(isCallImpossible(state), true);

  const summary = finishRoundState(state, settings);
  assert.equal(summary.endedImpossible, true);
  assert.equal(summary.bidMade, false);
  assert.equal(summary.scoreDelta, -9);
  assert.equal(summary.winnerTeam, 1);

  // Forced 8 allows defenders up to 5 tricks (8+5=13), becomes impossible at 6
  state.bid = 8;
  state.teamTricks = [0, 5];
  assert.equal(isCallImpossible(state), false);
  state.teamTricks = [0, 6];
  assert.equal(isCallImpossible(state), true);
});

