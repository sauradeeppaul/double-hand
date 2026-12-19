import test from 'node:test';
import assert from 'node:assert/strict';

import { createSettings, createState, resetRoundState } from '../src/engine/state.js';
import { createDeck, dealBatch } from '../src/engine/deck.js';
import {
  nextPlayer,
  getLegalCards,
  applyCardPlay,
  resolveTrickOutcome
} from '../src/engine/rules.js';
import { chooseAITrump } from '../src/ai/trump.js';
import { chooseSmartCard } from '../src/ai/strategy.js';

const C = (suit, rank) => ({ id: `${suit}-${rank}`, suit, rank });

function setupState(overrides = {}, settingsOverrides = {}) {
  const state = createState();
  const settings = createSettings();
  state.phase = 'playing';
  state.trump = 'spades';
  Object.assign(state, overrides);
  Object.assign(settings, settingsOverrides);
  return { state, settings };
}

test('chooseAITrump prefers 2-card suits over singleton Ace', () => {
  const settings = createSettings();
  assert.equal(
    chooseAITrump([C('spades', 14), C('hearts', 10), C('hearts', 9), C('clubs', 5), C('diamonds', 3)], settings),
    'hearts'
  );
  assert.equal(
    chooseAITrump([C('spades', 14), C('hearts', 8), C('hearts', 4), C('clubs', 5), C('diamonds', 3)], settings),
    'hearts'
  );
});

test('3rd seat covers vulnerable partner streak lead, ducks safe lead, and protects guarded K', () => {
  // Vulnerable 5♥ -> cover with A♥
  {
    const { state, settings } = setupState({
      streakPlayer: 2, streakCount: 1, unclaimedPile: 2, trickLeader: 2, currentTurn: 0,
      currentTrick: [{ player: 2, card: C('hearts', 5) }, { player: 3, card: C('hearts', 2) }]
    });
    state.playedBySuit.hearts.add(5).add(2);
    state.hands[0] = [C('hearts', 14), C('hearts', 4), C('clubs', 7)];
    assert.equal(chooseSmartCard(state, settings, 0).card.id, 'hearts-14');
  }

  // Safe A♥ -> duck with singleton 4♣ rather than un-guarding K-2♦
  {
    const { state, settings } = setupState({
      streakPlayer: 2, streakCount: 1, unclaimedPile: 1, trickLeader: 2, currentTurn: 0,
      currentTrick: [{ player: 2, card: C('hearts', 14) }, { player: 3, card: C('hearts', 2) }]
    });
    state.playedBySuit.hearts.add(14).add(2);
    state.hands[0] = [C('diamonds', 13), C('diamonds', 2), C('clubs', 4), C('spades', 6)];
    assert.equal(chooseSmartCard(state, settings, 0).card.id, 'clubs-4');
  }

  // Forced overtake gives accurate reason
  {
    const { state, settings } = setupState({
      streakPlayer: 2, streakCount: 1, unclaimedPile: 1, trickLeader: 2, currentTurn: 0,
      currentTrick: [{ player: 2, card: C('hearts', 5) }, { player: 3, card: C('hearts', 4) }]
    });
    state.playedBySuit.hearts.add(5).add(4);
    state.hands[0] = [C('hearts', 12), C('hearts', 13)];
    const rec = chooseSmartCard(state, settings, 0);
    assert.match(rec.reason, /Every legal card beats/);
    assert.equal(rec.card.id, 'hearts-12');
  }
});

test('does not panic when opponent streak-holder was already overtaken by their partner', () => {
  const { state, settings } = setupState({
    streakPlayer: 1, streakCount: 1, unclaimedPile: 2, trickLeader: 1, currentTurn: 0,
    currentTrick: [
      { player: 1, card: C('hearts', 5) },
      { player: 2, card: C('hearts', 8) },
      { player: 3, card: C('hearts', 13) }
    ]
  });
  state.playedBySuit.hearts.add(5).add(8).add(13);
  state.hands[0] = [C('spades', 14), C('clubs', 3)];
  const rec = chooseSmartCard(state, settings, 0);
  assert.doesNotMatch(rec.reason, /is about to sweep/);
  assert.match(rec.reason, /already broke/);
});

test('does not cut partner Q in 3rd seat, but protects partner weak trump on non-empty pile', () => {
  {
    const { state, settings } = setupState({
      streakPlayer: null, unclaimedPile: 0, trickLeader: 2, currentTurn: 0,
      currentTrick: [{ player: 2, card: C('hearts', 12) }, { player: 3, card: C('hearts', 3) }]
    });
    state.playedBySuit.hearts.add(12).add(3);
    state.hands[0] = [C('spades', 4), C('clubs', 5), C('diamonds', 8)];
    assert.equal(chooseSmartCard(state, settings, 0).card.id, 'clubs-5');
  }
  {
    const { state, settings } = setupState({
      streakPlayer: 1, streakCount: 1, unclaimedPile: 2, trickLeader: 2, currentTurn: 0,
      currentTrick: [{ player: 2, card: C('spades', 2) }, { player: 3, card: C('hearts', 3) }]
    });
    state.playedBySuit.spades.add(2);
    state.playedBySuit.hearts.add(3);
    state.hands[0] = [C('spades', 14), C('spades', 6), C('clubs', 4)];
    assert.equal(chooseSmartCard(state, settings, 0).card.id, 'spades-14');
  }
});

test('handles Trick 12 endgame, lone Trick 1 Ace, trump-vs-Ace streak lead, and Ace-block defense', () => {
  // Trick 12 lead loser to keep winner for Trick 13
  {
    const { state, settings } = setupState({ tricksPlayed: 11, unclaimedPile: 0, currentTurn: 0, currentTrick: [] });
    state.hands[0] = [C('hearts', 14), C('clubs', 3)];
    assert.equal(chooseSmartCard(state, settings, 0).card.id, 'clubs-3');
  }

  // Trick 12 follow duck on empty pile
  {
    const { state, settings } = setupState({
      tricksPlayed: 11, unclaimedPile: 0, currentTurn: 0,
      currentTrick: [{ player: 3, card: C('hearts', 5) }]
    });
    state.playedBySuit.hearts.add(5);
    state.hands[0] = [C('hearts', 14), C('hearts', 2)];
    assert.equal(chooseSmartCard(state, settings, 0).card.id, 'hearts-2');
  }

  // Boss side-suit Ace over Q of trumps on streak lead
  {
    const { state, settings } = setupState({ streakPlayer: 0, streakCount: 1, unclaimedPile: 1, currentTurn: 0, currentTrick: [] });
    state.hands[0] = [C('spades', 12), C('hearts', 14), C('clubs', 3)];
    assert.equal(chooseSmartCard(state, settings, 0).card.id, 'hearts-14');
  }

  // Do not burn lone side-suit Ace on Trick 1
  {
    const { state, settings } = setupState({ tricksPlayed: 0, unclaimedPile: 0, currentTurn: 0, currentTrick: [] });
    state.hands[0] = [C('hearts', 14), C('hearts', 4), C('clubs', 5), C('diamonds', 8), C('diamonds', 7), C('spades', 9)];
    assert.notEqual(chooseSmartCard(state, settings, 0).card.id, 'hearts-14');
  }

  // Under No Ace Pick-Up, conserve high trump on 1-trick Ace-blocked opponent streak
  {
    const { state, settings } = setupState({
      streakPlayer: 1, streakCount: 1, unclaimedPile: 1, trickLeader: 1, currentTurn: 0,
      currentTrick: [{ player: 1, card: C('hearts', 14) }, { player: 2, card: C('hearts', 3) }, { player: 3, card: C('hearts', 4) }]
    }, { noAcePickup: true });
    state.playedBySuit.hearts.add(14).add(3).add(4);
    state.hands[0] = [C('spades', 13), C('clubs', 2)];
    assert.equal(chooseSmartCard(state, settings, 0).card.id, 'clubs-2');
  }
});

test('300 full randomized simulations across CCW/CW, noAcePickup, and mid-round direction flips', () => {
  for (let game = 0; game < 300; game++) {
    const state = createState();
    const settings = createSettings();
    const dir = game % 2 === 0 ? 'ccw' : 'cw';
    settings.direction = dir;
    settings.noAcePickup = game % 4 >= 2;
    state.dealer = dir === 'ccw' ? 3 : 1;

    const caller = nextPlayer(state.dealer, dir);
    resetRoundState(state, settings, caller, createDeck());
    dealBatch(state.deck, state.hands, 5, null);
    state.trump = chooseAITrump(state.hands[caller], settings);
    dealBatch(state.deck, state.hands, 8, state.trump);

    state.phase = 'playing';
    state.trickLeader = caller;
    state.currentTurn = caller;

    for (let t = 0; t < 13; t++) {
      if (game % 10 === 0 && t === 5) {
        settings.direction = dir === 'ccw' ? 'cw' : 'ccw';
      }
      const seenPlayers = new Set();
      for (let k = 0; k < 4; k++) {
        const p = state.currentTurn;
        assert.equal(seenPlayers.has(p), false, `Duplicate player ${p} in trick ${t}`);
        seenPlayers.add(p);

        const rec = chooseSmartCard(state, settings, p);
        assert.ok(rec && rec.card && rec.reason.length > 0);
        const legal = getLegalCards(state, p);
        assert.ok(legal.some(c => c.id === rec.card.id));

        const res = applyCardPlay(state, p, rec.card.id);
        assert.equal(res.ok, true);
        if (k < 3) state.currentTurn = nextPlayer(p, state.roundDirection);
      }

      const out = resolveTrickOutcome(state, settings);
      state.currentTrick = [];
      state.trickLeader = out.winner;
      state.currentTurn = out.winner;
    }

    assert.equal(state.teamTricks[0] + state.teamTricks[1], 13);
    assert.equal(state.unclaimedPile, 0);
    for (let p = 0; p < 4; p++) {
      assert.equal(state.hands[p].length, 0);
    }
  }
});
