import { DEFAULT_TARGET_SCORE, FORCED_BID } from './constants.js?v=mxydro43';

export function createSettings() {
  return {
    noAcePickup: false,
    direction: 'ccw', // 'ccw' (0->1->2->3) or 'cw' (0->3->2->1)
    speed: 'normal',  // 'normal' or 'fast'
    coachMode: true,
    targetScore: DEFAULT_TARGET_SCORE
  };
}

export function createEmptyPlayedBySuit() {
  return {
    spades: new Set(),
    hearts: new Set(),
    diamonds: new Set(),
    clubs: new Set()
  };
}

export function createEmptyVoids() {
  return [new Set(), new Set(), new Set(), new Set()];
}

export function createEmptyPlayerSuitPlays() {
  return [0, 1, 2, 3].map(() => ({
    spades: [],
    hearts: [],
    diamonds: [],
    clubs: []
  }));
}

export function createAuctionState(firstBidder = 0) {
  return {
    currentBidder: firstBidder,
    highBid: 0,
    highBidder: null,
    passed: new Set(),
    bids: [null, null, null, null] // null | 'pass' | 8 (forced) | 9..13
  };
}

export function createState() {
  return {
    round: 1,
    dealer: 3,             // Round 1: West deals so South (You) bids first in CCW
    firstBidder: 0,
    trumpCaller: 0,
    callingTeam: 0,
    bid: FORCED_BID,
    cleanSweepCalled: false, // true only for the post-deal 13 Clean Sweep override (+/-26)
    bidding: createAuctionState(0),
    roundDirection: 'ccw', // Locked per round so mid-round direction toggles never break turn order
    trump: null,
    hiddenTrumpCard: null, // Physical card removed from Caller's hand until trump is revealed
    trumpRevealed: false,
    trumpRevealedBy: null,
    mustPlayTrumpPlayer: null,
    lastLedSuit: null,
    endedHidden: false,
    endedImpossible: false,
    deck: [],
    hands: [[], [], [], []],
    playedBySuit: createEmptyPlayedBySuit(),
    voids: createEmptyVoids(),
    playerSuitPlays: createEmptyPlayerSuitPlays(),
    signaledVoids: createEmptyVoids(), // Optional inferred high-low echoes (public info, not rules)
    phase: 'idle',         // 'dealing5', 'bidding', 'chooseTrump', 'dealing8', 'slam13', 'chooseTrump13', 'playing', 'trickEnd', 'roundEnd'
    currentTurn: 0,
    trickLeader: 0,
    currentTrick: [],      // [{ player, card, trumpActive }]
    tricksPlayed: 0,
    unclaimedPile: 0,
    streakPlayer: null,
    streakCount: 0,
    aceBlocked: false,
    teamTricks: [0, 0],    // [0: Us (S+N), 1: Them (E+W)]
    matchScore: [0, 0],
    matchWinner: null,     // 0 | 1 | null
    roundsWon: [0, 0],
    cleanSweeps: [0, 0],
    hintCardId: null,
    busy: false
  };
}

export function resetMatchState(state, settings) {
  state.round = 1;
  state.matchScore = [0, 0];
  state.matchWinner = null;
  state.roundsWon = [0, 0];
  state.cleanSweeps = [0, 0];
  state.roundDirection = settings.direction;
  // Ensure South (0) bids first in Round 1
  state.dealer = settings.direction === 'ccw' ? 3 : 1;
}

export function resetRoundState(state, settings, firstBidder, deck) {
  state.roundDirection = settings.direction;
  state.firstBidder = firstBidder;
  state.trumpCaller = firstBidder;
  state.callingTeam = (firstBidder === 0 || firstBidder === 2) ? 0 : 1;
  state.bid = FORCED_BID;
  state.cleanSweepCalled = false;
  state.bidding = createAuctionState(firstBidder);
  state.trump = null;
  state.hiddenTrumpCard = null;
  state.trumpRevealed = false;
  state.trumpRevealedBy = null;
  state.mustPlayTrumpPlayer = null;
  state.lastLedSuit = null;
  state.endedHidden = false;
  state.endedImpossible = false;
  state.deck = deck;
  state.hands = [[], [], [], []];
  state.playedBySuit = createEmptyPlayedBySuit();
  state.voids = createEmptyVoids();
  state.playerSuitPlays = createEmptyPlayerSuitPlays();
  state.signaledVoids = createEmptyVoids();
  state.currentTrick = [];
  state.tricksPlayed = 0;
  state.unclaimedPile = 0;
  state.streakPlayer = null;
  state.streakCount = 0;
  state.aceBlocked = false;
  state.teamTricks = [0, 0];
  state.hintCardId = null;
  state.phase = 'dealing5';
}
