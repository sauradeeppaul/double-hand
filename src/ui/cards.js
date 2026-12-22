import { RANK_LABEL, SUIT_COLOR, SUIT_SYMBOL } from '../engine/constants.js?v=mxydro43';
import { getVisibleTrumpForPlayer } from '../engine/deck.js?v=mxydro43';
import { getLegalCards } from '../engine/rules.js?v=mxydro43';

export function createCardHTML(card, trumpSuit, extraClasses = '', extraAttrs = '', trumpHidden = false) {
  const isTrump = Boolean(trumpSuit && card.suit === trumpSuit);
  const colorClass = SUIT_COLOR[card.suit];
  const rank = RANK_LABEL[card.rank];
  const sym = SUIT_SYMBOL[card.suit];
  const starClass = trumpHidden
    ? 'bg-amber-300/65 text-emerald-950'
    : 'bg-amber-400 text-emerald-950';
  return `
    <div class="playing-card ${isTrump ? 'trump-card' : ''} ${extraClasses}" ${extraAttrs}>
      <div class="flex items-start justify-between leading-none ${colorClass}">
        <div class="flex flex-col items-center">
          <span class="font-extrabold text-xs sm:text-base tracking-tighter">${rank}</span>
          <span class="text-[11px] sm:text-sm -mt-0.5">${sym}</span>
        </div>
        ${isTrump ? `<span class="text-[8px] sm:text-[9px] font-bold ${starClass} px-1 rounded leading-tight">★</span>` : ''}
      </div>
      <div class="text-center text-xl sm:text-3xl leading-none ${colorClass} opacity-90">${sym}</div>
      <div class="flex items-end justify-end leading-none ${colorClass} rotate-180">
        <div class="flex flex-col items-center">
          <span class="font-extrabold text-[11px] sm:text-sm tracking-tighter">${rank}</span>
          <span class="text-[9px] sm:text-xs -mt-0.5">${sym}</span>
        </div>
      </div>
    </div>
  `;
}

export function renderPlayerHand(state, doc = document) {
  const container = doc.getElementById('player-hand');
  const hand = state.hands[0];
  const isMyPlayTurn = state.phase === 'playing' && state.currentTurn === 0 && !state.busy;
  const isChoosingTrump = (state.phase === 'chooseTrump' || state.phase === 'chooseTrump13')
    && state.trumpCaller === 0
    && state.trump === null
    && !state.busy;
  const legalIds = isMyPlayTurn ? new Set(getLegalCards(state, 0).map(c => c.id)) : new Set();
  const visibleTrump = getVisibleTrumpForPlayer(state, 0);
  const trumpHiddenForCaller = Boolean(visibleTrump && !state.trumpRevealed);

  const renderCard = (card, idx) => {
    let cls = '';
    let dataAttr = '';
    if (isChoosingTrump) {
      cls = 'playable';
      dataAttr = `data-card-id="${card.id}"`;
    } else if (isMyPlayTurn) {
      cls = legalIds.has(card.id) ? 'playable' : 'unplayable';
      dataAttr = `data-card-id="${card.id}"`;
    }
    if (state.hintCardId === card.id) cls += ' hinted';
    return createCardHTML(
      card,
      visibleTrump,
      cls,
      `${dataAttr} style="z-index:${idx + 1}"`,
      trumpHiddenForCaller
    );
  };

  if (hand.length <= 7) {
    container.innerHTML = `<div class="hand-row">${hand.map((c, i) => renderCard(c, i)).join('')}</div>`;
    return;
  }

  const splitAt = Math.ceil(hand.length / 2);
  const topRow = hand.slice(0, splitAt).map((c, i) => renderCard(c, i)).join('');
  const bottomRow = hand.slice(splitAt).map((c, i) => renderCard(c, splitAt + i)).join('');
  container.innerHTML = `<div class="hand-row">${topRow}</div><div class="hand-row">${bottomRow}</div>`;
}
