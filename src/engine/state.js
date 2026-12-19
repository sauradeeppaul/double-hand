export function createSettings() {
  return {
    noAcePickup: false,
    direction: 'ccw', // 'ccw' (0->1->2->3) or 'cw' (0->3->2->1)
    speed: 'normal',  // 'normal' or 'fast'
    coachMode: true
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

export function createState() {
  return {
    round: 1,
    dealer: 3,             // Round 1: West deals so South (You) is Trump Caller in CCW
    trumpCaller: 0,
    roundDirection: 'ccw', // Locked per round so mid-round direction toggles never break turn order
    trump: null,
    deck: [],
    hands: [[], [], [], []],
    playedBySuit: createEmptyPlayedBySuit(),
    voids: createEmptyVoids(),
    phase: 'idle',         // 'dealing5', 'chooseTrump', 'dealing8', 'playing', 'trickEnd', 'roundEnd'
    currentTurn: 0,
    trickLeader: 0,
    currentTrick: [],      // [{ player, card }]
    tricksPlayed: 0,
    unclaimedPile: 0,
    streakPlayer: null,
    streakCount: 0,
    aceBlocked: false,
    teamTricks: [0, 0],    // [0: Us (S+N), 1: Them (E+W)]
    roundsWon: [0, 0],
    courts: [0, 0],
    hintCardId: null,
    busy: false
  };
}

export function resetMatchState(state, settings) {
  state.round = 1;
  state.roundsWon = [0, 0];
  state.courts = [0, 0];
  state.roundDirection = settings.direction;
  // Ensure South (0) is Trump Caller in Round 1
  state.dealer = settings.direction === 'ccw' ? 3 : 1;
}

export function resetRoundState(state, settings, trumpCaller, deck) {
  state.roundDirection = settings.direction;
  state.trumpCaller = trumpCaller;
  state.trump = null;
  state.deck = deck;
  state.hands = [[], [], [], []];
  state.playedBySuit = createEmptyPlayedBySuit();
  state.voids = createEmptyVoids();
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
