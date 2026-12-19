import { RANK_LABEL, SUIT_COLOR, SUIT_SYMBOL } from '../engine/constants.js';
import { getLegalCards } from '../engine/rules.js';

export function createCardHTML(card, trumpSuit, extraClasses = '', extraAttrs = '') {
  const isTrump = Boolean(trumpSuit && card.suit === trumpSuit);
  const colorClass = SUIT_COLOR[card.suit];
  const rank = RANK_LABEL[card.rank];
  const sym = SUIT_SYMBOL[card.suit];
  return `
    <div class="playing-card ${isTrump ? 'trump-card' : ''} ${extraClasses}" ${extraAttrs}>
      <div class="flex items-start justify-between leading-none ${colorClass}">
        <div class="flex flex-col items-center">
          <span class="font-extrabold text-sm sm:text-base tracking-tighter">${rank}</span>
          <span class="text-xs sm:text-sm -mt-0.5">${sym}</span>
        </div>
        ${isTrump ? '<span class="text-[9px] font-bold bg-amber-400 text-emerald-950 px-1 rounded shadow-sm">★</span>' : ''}
      </div>
      <div class="text-center text-2xl sm:text-3xl leading-none ${colorClass} opacity-90">${sym}</div>
      <div class="flex items-end justify-end leading-none ${colorClass} rotate-180">
        <div class="flex flex-col items-center">
          <span class="font-extrabold text-xs sm:text-sm tracking-tighter">${rank}</span>
          <span class="text-[10px] sm:text-xs -mt-0.5">${sym}</span>
        </div>
      </div>
    </div>
  `;
}

export function renderPlayerHand(state, doc = document) {
  const container = doc.getElementById('player-hand');
  const hand = state.hands[0];
  const isMyTurn = state.phase === 'playing' && state.currentTurn === 0 && !state.busy;
  const legalIds = isMyTurn ? new Set(getLegalCards(state, 0).map(c => c.id)) : new Set();

  container.innerHTML = hand.map((card, idx) => {
    let cls = '';
    let dataAttr = '';
    if (isMyTurn) {
      cls = legalIds.has(card.id) ? 'playable' : 'unplayable';
      dataAttr = `data-card-id="${card.id}"`;
    }
    if (state.hintCardId === card.id) cls += ' hinted';
    return createCardHTML(card, state.trump, cls, `${dataAttr} style="z-index:${idx + 1}"`);
  }).join('');
}
