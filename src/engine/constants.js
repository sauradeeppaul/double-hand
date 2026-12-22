export const SUITS = ['spades', 'hearts', 'diamonds', 'clubs'];

export const SUIT_SYMBOL = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣'
};

export const SUIT_NAME = {
  spades: 'Spades',
  hearts: 'Hearts',
  diamonds: 'Diamonds',
  clubs: 'Clubs'
};

export const SUIT_COLOR = {
  spades: 'text-slate-900',
  hearts: 'text-rose-600',
  diamonds: 'text-rose-600',
  clubs: 'text-slate-900'
};

export const PLAYER_NAMES = ['You (South)', 'East', 'Partner (North)', 'West'];
export const PLAYER_SHORT = ['You', 'East', 'Partner', 'West'];
export const TEAM_NAMES = ['Your Team', 'Opponents'];

export const RANKS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

export const RANK_LABEL = {
  14: 'A',
  13: 'K',
  12: 'Q',
  11: 'J',
  10: '10',
  9: '9',
  8: '8',
  7: '7',
  6: '6',
  5: '5',
  4: '4',
  3: '3',
  2: '2'
};

export const FORCED_BID = 8;
export const MIN_BID = 9;
export const MAX_BID = 13;
export const CLEAN_SWEEP_POINTS = 26;
export const DEFAULT_TARGET_SCORE = 42;
export const TARGET_SCORE_OPTIONS = [42, 52, 70];

export function cardText(card) {
  return `${RANK_LABEL[card.rank]}${SUIT_SYMBOL[card.suit]}`;
}

export function playerPossessive(playerIdx) {
  return playerIdx === 0 ? 'Your' : `${PLAYER_SHORT[playerIdx]}'s`;
}

export function playerVerb(playerIdx, youForm, otherForm) {
  return playerIdx === 0 ? youForm : otherForm;
}

export function teamVerb(teamIdx, usForm, themForm) {
  return teamIdx === 0 ? usForm : themForm;
}
