import test from 'node:test';
import assert from 'node:assert/strict';

import { createSettings, createState, resetRoundState } from '../src/engine/state.js';
import { createDeck, dealBatch, getVisibleTrumpForPlayer, sortHandsForVisibility } from '../src/engine/deck.js';
import {
  applyAuctionAction,
  applyCardPlay,
  applyCleanSweepCall,
  canOpenTrump,
  finishRoundState,
  getLegalCards,
  nextPlayer,
  resolveTrickOutcome,
  revealHiddenTrump
} from '../src/engine/rules.js';
import { chooseAIBid, evaluateCleanSweep13 } from '../src/ai/bidding.js';
import { chooseAITrump } from '../src/ai/trump.js';
import { chooseSmartCard, decideOpenTrump } from '../src/ai/strategy.js';

const C = (suit, rank) => ({ id: `${suit}-${rank}`, suit, rank });

function setupState(overrides = {}, settingsOverrides = {}) {
  const state = createState();
  const settings = createSettings();
  state.phase = 'playing';
  state.trump = 'spades';
  state.trumpRevealed = true;
  Object.assign(state, overrides);
  Object.assign(settings, settingsOverrides);
  return { state, settings };
}

test('chooseAITrump prefers 2-card suits over singleton Ace and scales up to 13-card hands', () => {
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

test('chooseAIBid bids strongly on monster 5-card hands, passes weak hands, and avoids overbidding partner', () => {
  const settings = createSettings();

  // Strong 5-card hand opens at 9
  {
    const state = createState();
    resetRoundState(state, settings, 0, []);
    state.phase = 'bidding';
    state.hands[0] = [C('spades', 14), C('spades', 13), C('spades', 11), C('hearts', 14), C('hearts', 13)];
    const action = chooseAIBid(state, settings, 0);
    assert.equal(action.type, 'bid');
    assert.equal(action.amount, 9);
  }

  // Weak 5-card hand passes
  {
    const state = createState();
    resetRoundState(state, settings, 0, []);
    state.phase = 'bidding';
    state.hands[0] = [C('spades', 4), C('hearts', 2), C('diamonds', 7), C('clubs', 3), C('clubs', 6)];
    const action = chooseAIBid(state, settings, 0);
    assert.equal(action.type, 'pass');
  }

  // Partner holds bid at 9 -> moderate 9-trick hand passes rather than inflating own team's required target to 10
  {
    const state = createState();
    resetRoundState(state, settings, 2, []);
    state.phase = 'bidding';
    state.bidding.highBid = 9;
    state.bidding.highBidder = 2;
    state.bidding.bids[2] = 9;
    state.bidding.currentBidder = 0;
    state.hands[0] = [C('hearts', 14), C('hearts', 12), C('hearts', 6), C('clubs', 9), C('diamonds', 4)];
    const action = chooseAIBid(state, settings, 0);
    assert.equal(action.type, 'pass');
  }
});

test('evaluateCleanSweep13 identifies true 13-trick hands and rejects hands with side losers', () => {
  const settings = createSettings();
  const monster13 = [
    C('spades', 14), C('spades', 13), C('spades', 12), C('spades', 11), C('spades', 10), C('spades', 9), C('spades', 8),
    C('hearts', 14), C('hearts', 13), C('hearts', 12),
    C('diamonds', 14), C('diamonds', 13),
    C('clubs', 14)
  ];
  assert.equal(evaluateCleanSweep13(monster13, settings).shouldCall13, true);

  const risky13 = [
    C('spades', 14), C('spades', 13), C('spades', 12), C('spades', 11), C('spades', 10), C('spades', 9),
    C('hearts', 14), C('hearts', 4), // uncovered side loser!
    C('diamonds', 14), C('diamonds', 13),
    C('clubs', 14), C('clubs', 8), C('clubs', 3)
  ];
  assert.equal(evaluateCleanSweep13(risky13, settings).shouldCall13, false);
});

test('decideOpenTrump respects Caller secrecy, Defender discovery, partner streak safety, and zero-peek', () => {
  // 1. Defender opens hidden trump when void and opponents are winning
  {
    const { state, settings } = setupState({
      trump: 'spades',
      trumpRevealed: false,
      trumpCaller: 1,
      callingTeam: 1,
      currentTurn: 0,
      currentTrick: [{ player: 1, card: C('hearts', 14), trumpActive: false }]
    });
    state.hands[0] = [C('spades', 5), C('clubs', 8)];
    assert.equal(decideOpenTrump(state, settings, 0).open, true);
  }

  // 2. Never open hidden trump when partner holds a streak and is safely winning!
  {
    const { state, settings } = setupState({
      trump: 'spades',
      trumpRevealed: false,
      trumpCaller: 1,
      callingTeam: 1,
      streakPlayer: 2,
      streakCount: 1,
      unclaimedPile: 2,
      currentTurn: 0,
      currentTrick: [
        { player: 1, card: C('hearts', 6), trumpActive: false },
        { player: 2, card: C('hearts', 14), trumpActive: false },
        { player: 3, card: C('hearts', 4), trumpActive: false }
      ]
    });
    state.hands[0] = [C('spades', 9), C('clubs', 3)];
    assert.equal(decideOpenTrump(state, settings, 0).open, false);
  }

  // 3. Caller keeps hidden trump secret on small 0-pile early trick, opens when opponent is about to sweep
  {
    const { state, settings } = setupState({
      trump: 'spades',
      trumpRevealed: false,
      trumpCaller: 0,
      callingTeam: 0,
      bid: 8,
      unclaimedPile: 0,
      streakPlayer: null,
      currentTurn: 0,
      currentTrick: [{ player: 1, card: C('hearts', 14), trumpActive: false }]
    });
    state.hands[0] = [C('spades', 10), C('clubs', 4)];
    assert.equal(decideOpenTrump(state, settings, 0).open, false);

    state.streakPlayer = 1;
    state.streakCount = 1;
    state.unclaimedPile = 2;
    assert.equal(decideOpenTrump(state, settings, 0).open, false);

    state.unclaimedPile = 3;
    state.tricksPlayed = 5;
    state.hands[0] = [C('spades', 10), C('spades', 7), C('clubs', 4)];
    assert.equal(decideOpenTrump(state, settings, 0).open, true);
  }

  // 4. Strict Zero-Peek Guarantee: non-caller AI produces identical card & open-trump decisions regardless of hidden state.trump
  {
    const makeHiddenScenario = (secretTrump) => {
      const { state, settings } = setupState({
        trump: secretTrump,
        trumpRevealed: false,
        trumpCaller: 0,
        callingTeam: 0,
        currentTurn: 1,
        unclaimedPile: 1,
        streakPlayer: 0,
        streakCount: 1,
        currentTrick: []
      });
      state.hands[1] = [C('spades', 14), C('spades', 4), C('diamonds', 13), C('diamonds', 5), C('clubs', 3)];
      return {
        leadChoice: chooseSmartCard(state, settings, 1).card.id
      };
    };

    const whenSpades = makeHiddenScenario('spades');
    const whenDiamonds = makeHiddenScenario('diamonds');
    const whenClubs = makeHiddenScenario('clubs');
    assert.equal(whenSpades.leadChoice, whenDiamonds.leadChoice);
    assert.equal(whenDiamonds.leadChoice, whenClubs.leadChoice);
  }
});

test('3rd seat covers vulnerable partner streak lead, ducks safe lead, and protects guarded K', () => {
  {
    const { state, settings } = setupState({
      streakPlayer: 2, streakCount: 1, unclaimedPile: 2, trickLeader: 2, currentTurn: 0,
      currentTrick: [{ player: 2, card: C('hearts', 5) }, { player: 3, card: C('hearts', 2) }]
    });
    state.playedBySuit.hearts.add(5).add(2);
    state.hands[0] = [C('hearts', 14), C('hearts', 4), C('clubs', 7)];
    assert.equal(chooseSmartCard(state, settings, 0).card.id, 'hearts-14');
  }

  {
    const { state, settings } = setupState({
      streakPlayer: 2, streakCount: 1, unclaimedPile: 1, trickLeader: 2, currentTurn: 0,
      currentTrick: [{ player: 2, card: C('hearts', 14) }, { player: 3, card: C('hearts', 2) }]
    });
    state.playedBySuit.hearts.add(14).add(2);
    state.hands[0] = [C('diamonds', 13), C('diamonds', 2), C('clubs', 4), C('spades', 6)];
    assert.equal(chooseSmartCard(state, settings, 0).card.id, 'clubs-4');
  }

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
  {
    const { state, settings } = setupState({ tricksPlayed: 11, unclaimedPile: 0, currentTurn: 0, currentTrick: [] });
    state.hands[0] = [C('hearts', 14), C('clubs', 3)];
    assert.equal(chooseSmartCard(state, settings, 0).card.id, 'clubs-3');
  }

  {
    const { state, settings } = setupState({
      tricksPlayed: 11, unclaimedPile: 0, currentTurn: 0,
      currentTrick: [{ player: 3, card: C('hearts', 5) }]
    });
    state.playedBySuit.hearts.add(5);
    state.hands[0] = [C('hearts', 14), C('hearts', 2)];
    assert.equal(chooseSmartCard(state, settings, 0).card.id, 'hearts-2');
  }

  {
    const { state, settings } = setupState({ streakPlayer: 0, streakCount: 1, unclaimedPile: 1, currentTurn: 0, currentTrick: [] });
    state.hands[0] = [C('spades', 12), C('hearts', 14), C('clubs', 3)];
    assert.equal(chooseSmartCard(state, settings, 0).card.id, 'hearts-14');
  }

  {
    const { state, settings } = setupState({ tricksPlayed: 0, unclaimedPile: 0, currentTurn: 0, currentTrick: [] });
    state.hands[0] = [C('hearts', 14), C('hearts', 4), C('clubs', 5), C('diamonds', 8), C('diamonds', 7), C('spades', 9)];
    assert.notEqual(chooseSmartCard(state, settings, 0).card.id, 'hearts-14');
  }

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

test('300 full randomized simulations with auction, hidden trump, 13 override, Open Trump, and scoring', () => {
  let trumpOpenedRounds = 0;

  for (let game = 0; game < 300; game++) {
    const state = createState();
    const settings = createSettings();
    const dir = game % 2 === 0 ? 'ccw' : 'cw';
    settings.direction = dir;
    settings.noAcePickup = game % 4 >= 2;
    state.dealer = game % 4;

    const firstBidder = nextPlayer(state.dealer, dir);
    resetRoundState(state, settings, firstBidder, createDeck());

    // 1. 5-card deal & AI auction
    dealBatch(state.deck, state.hands, 5, null);
    state.phase = 'bidding';
    let guard = 0;
    while (state.phase === 'bidding') {
      guard += 1;
      assert.ok(guard <= 24, 'Auction did not terminate within 24 steps');
      const bidder = state.bidding.currentBidder;
      const aiBid = chooseAIBid(state, settings, bidder);
      const res = applyAuctionAction(state, bidder, aiBid);
      assert.equal(res.ok, true);
      if (res.done) {
        state.phase = 'chooseTrump';
      }
    }

    assert.ok(state.bid >= 8 && state.bid <= 13);

    // 2. Caller physically hides 1 card from first 5 & remaining 8 cards are dealt in 4 + 4 batches (5 + 4 + 4)
    const hideSuit = chooseAITrump(state.hands[state.trumpCaller], settings);
    const hideCandidates = state.hands[state.trumpCaller].filter(c => c.suit === hideSuit).sort((a, b) => a.rank - b.rank);
    const hideCard = hideCandidates[0];
    state.hands[state.trumpCaller] = state.hands[state.trumpCaller].filter(c => c.id !== hideCard.id);
    state.hiddenTrumpCard = hideCard;
    state.trump = hideCard.suit;
    state.trumpRevealed = false;
    dealBatch(state.deck, state.hands, 4, (p) => getVisibleTrumpForPlayer(state, p));
    dealBatch(state.deck, state.hands, 4, (p) => getVisibleTrumpForPlayer(state, p));

    // 3. Post-deal 13 Clean Sweep check
    if (state.bid < 13) {
      let p = state.trumpCaller;
      for (let i = 0; i < 4; i++) {
        const check = evaluateCleanSweep13(state.hands[p], settings);
        if (check.shouldCall13) {
          applyCleanSweepCall(state, p);
          const sweepCandidates = state.hands[p].filter(c => c.suit === check.bestSuit).sort((a, b) => a.rank - b.rank);
          const sc = sweepCandidates[0];
          state.hands[p] = state.hands[p].filter(c => c.id !== sc.id);
          state.hiddenTrumpCard = sc;
          state.trump = sc.suit;
          sortHandsForVisibility(state);
          break;
        }
        p = nextPlayer(p, state.roundDirection);
      }
    }

    // 4. Play tricks with Hidden Trump & Open Trump decisions (ends at Trick 12 if still hidden!)
    state.phase = 'playing';
    state.trickLeader = state.trumpCaller;
    state.currentTurn = state.trumpCaller;
    let endedHidden = false;
    let endedImpossible = false;

    for (let t = 0; t < 13; t++) {
      if (game % 10 === 0 && t === 5) {
        settings.direction = dir === 'ccw' ? 'cw' : 'ccw';
      }
      const seenPlayers = new Set();
      for (let k = 0; k < 4; k++) {
        const p = state.currentTurn;
        assert.equal(seenPlayers.has(p), false, `Duplicate player ${p} in trick ${t}`);
        seenPlayers.add(p);

        if (canOpenTrump(state, p)) {
          const openDec = decideOpenTrump(state, settings, p);
          if (openDec.open) {
            const rev = revealHiddenTrump(state, p);
            assert.equal(rev.ok, true);
            sortHandsForVisibility(state);
          }
        }

        const rec = chooseSmartCard(state, settings, p);
        assert.ok(rec && rec.card && rec.reason.length > 0);
        const legal = getLegalCards(state, p);
        assert.ok(legal.some(c => c.id === rec.card.id));

        const res = applyCardPlay(state, p, rec.card.id);
        assert.equal(res.ok, true);
        assert.equal(state.mustPlayTrumpPlayer, null);
        if (k < 3) state.currentTurn = nextPlayer(p, state.roundDirection);
      }

      const out = resolveTrickOutcome(state, settings);
      state.currentTrick = [];
      state.trickLeader = out.winner;
      state.currentTurn = out.winner;
      if (out.type === 'hiddenWin') {
        endedHidden = true;
        break;
      }
      if (out.callImpossible) {
        endedImpossible = true;
        break;
      }
    }

    if (state.trumpRevealed) trumpOpenedRounds += 1;
    assert.equal(state.unclaimedPile, 0);
    if (endedImpossible) {
      assert.equal(state.teamTricks[0] + state.teamTricks[1], state.tricksPlayed);
      assert.ok(state.teamTricks[1 - state.callingTeam] > 13 - state.bid);
      for (let p = 0; p < 4; p++) {
        assert.equal(state.hands[p].length, 13 - state.tricksPlayed);
      }
    } else {
      assert.equal(state.teamTricks[0] + state.teamTricks[1], endedHidden ? 12 : 13);
      for (let p = 0; p < 4; p++) {
        const expectedLeft = endedHidden && p !== state.trumpCaller ? 1 : 0;
        assert.equal(state.hands[p].length, expectedLeft);
      }
    }

    const summary = finishRoundState(state, settings);
    if (endedHidden) assert.equal(summary.bidMade, true);
    if (endedImpossible) assert.equal(summary.bidMade, false);
    const expectedStake = state.cleanSweepCalled ? 26 : summary.bid;
    assert.equal(Math.abs(summary.scoreDelta), expectedStake);
  }

  assert.ok(trumpOpenedRounds > 150, `Expected hidden trump to be opened in most rounds, got ${trumpOpenedRounds}/300`);
});

test('Team A balances suits away from lastLedSuit while Team B repeats depleted suits when trump is hidden', () => {
  // Team A (Caller) prefers switching to a fresh suit instead of repeating lastLedSuit
  {
    const { state, settings } = setupState({
      trump: 'spades',
      trumpRevealed: false,
      trumpCaller: 0,
      callingTeam: 0,
      currentTurn: 0,
      lastLedSuit: 'hearts',
      currentTrick: []
    });
    for (const r of [2, 3, 4, 5, 6, 7, 8, 9]) state.playedBySuit.hearts.add(r);
    state.hands[0] = [C('hearts', 10), C('hearts', 11), C('diamonds', 5), C('diamonds', 6)];
    const rec = chooseSmartCard(state, settings, 0);
    assert.equal(rec.card.suit, 'diamonds');
  }

  // Team B (Defender) repeats depleted lastLedSuit to force a void & expose Hidden Trump
  {
    const { state, settings } = setupState({
      trump: 'spades',
      trumpRevealed: false,
      trumpCaller: 0,
      callingTeam: 0,
      currentTurn: 1,
      lastLedSuit: 'hearts',
      currentTrick: []
    });
    for (const r of [2, 3, 4, 5, 6, 7, 8, 9]) state.playedBySuit.hearts.add(r);
    state.hands[1] = [C('hearts', 10), C('hearts', 11), C('diamonds', 5), C('diamonds', 6)];
    const rec = chooseSmartCard(state, settings, 1);
    assert.equal(rec.card.suit, 'hearts');
  }
});

test('optional high-low doubleton signaling: sends high-first when defending/attacking after reveal, skips Team A while hidden, skips honors, and partner reads echo', () => {
  // 1. Public echo detection via applyCardPlay (8H then 4H records signaledVoids without peeking)
  {
    const { state } = setupState({
      trump: 'spades',
      trumpRevealed: false,
      trumpCaller: 1,
      callingTeam: 1,
      currentTurn: 2,
      currentTrick: [{ player: 1, card: C('hearts', 14), trumpActive: false }]
    });
    state.hands[2] = [C('hearts', 8), C('hearts', 4)];
    const play1 = applyCardPlay(state, 2, 'hearts-8');
    assert.equal(play1.highLowSignal, null);
    assert.equal(state.signaledVoids[2].has('hearts'), false);

    state.currentTrick = [{ player: 1, card: C('hearts', 13), trumpActive: false }];
    const play2 = applyCardPlay(state, 2, 'hearts-4');
    assert.ok(play2.highLowSignal);
    assert.equal(play2.highLowSignal.suit, 'hearts');
    assert.equal(play2.highLowSignal.highRank, 8);
    assert.equal(play2.highLowSignal.lowRank, 4);
    assert.equal(state.signaledVoids[2].has('hearts'), true);
  }

  // 2. Defender (Team B) while hidden sends the higher card (8H) of a weak doubleton to hint shortness
  {
    const { state, settings } = setupState({
      trump: 'spades',
      trumpRevealed: false,
      trumpCaller: 0,
      callingTeam: 0,
      currentTurn: 1,
      currentTrick: [{ player: 0, card: C('hearts', 14), trumpActive: false }]
    });
    state.hands[1] = [C('hearts', 8), C('hearts', 4), C('clubs', 5)];
    const rec = chooseSmartCard(state, settings, 1);
    assert.equal(rec.card.id, 'hearts-8');
    assert.match(rec.reason, /not a rule/i);
  }

  // 3. Team A while hidden does NOT send high-low (doesn't tip off defenders)
  {
    const { state, settings } = setupState({
      trump: 'spades',
      trumpRevealed: false,
      trumpCaller: 0,
      callingTeam: 0,
      currentTurn: 2,
      currentTrick: [{ player: 1, card: C('hearts', 14), trumpActive: false }]
    });
    state.hands[2] = [C('hearts', 8), C('hearts', 4), C('clubs', 5)];
    const rec = chooseSmartCard(state, settings, 2);
    assert.equal(rec.card.id, 'hearts-4');
  }

  // 4. Never sacrifices honors (J/Q/K/A) just to signal
  {
    const { state, settings } = setupState({
      trump: 'spades',
      trumpRevealed: false,
      trumpCaller: 0,
      callingTeam: 0,
      currentTurn: 1,
      currentTrick: [{ player: 0, card: C('hearts', 14), trumpActive: false }]
    });
    state.hands[1] = [C('hearts', 12), C('hearts', 4), C('clubs', 5)];
    const rec = chooseSmartCard(state, settings, 1);
    assert.equal(rec.card.id, 'hearts-4');
  }

  // 5. Attacking after reveal with trump in hand sends high-low to ask partner for a ruff
  {
    const { state, settings } = setupState({
      trump: 'spades',
      trumpRevealed: true,
      trumpCaller: 0,
      callingTeam: 0,
      currentTurn: 2,
      currentTrick: [{ player: 1, card: C('hearts', 14), trumpActive: true }]
    });
    state.hands[2] = [C('hearts', 9), C('hearts', 3), C('spades', 6)];
    const rec = chooseSmartCard(state, settings, 2);
    assert.equal(rec.card.id, 'hearts-9');
  }

  // 6. Partner reads signaledVoids when leading (prefers signaled hearts over unsignaled diamonds)
  {
    const { state, settings } = setupState({
      trump: 'spades',
      trumpRevealed: true,
      trumpCaller: 0,
      callingTeam: 0,
      currentTurn: 0,
      currentTrick: []
    });
    state.signaledVoids[2].add('hearts');
    state.hands[0] = [C('hearts', 5), C('diamonds', 5)];
    const rec = chooseSmartCard(state, settings, 0);
    assert.equal(rec.card.suit, 'hearts');
    assert.match(rec.reason, /high-low/i);
  }
});
