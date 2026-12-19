import { PLAYER_SHORT, SUIT_NAME, SUIT_SYMBOL } from '../engine/constants.js';
import { createCardHTML, renderPlayerHand } from './cards.js';

export function renderAll(state, settings, doc = document) {
  // HUD
  doc.getElementById('hud-round').textContent = `Round ${state.round}`;
  doc.getElementById('hud-direction').textContent = state.roundDirection === 'ccw' ? 'CCW ↺' : 'CW ↻';
  const arenaMark = doc.getElementById('arena-direction-emblem');
  if (arenaMark) arenaMark.textContent = state.roundDirection === 'ccw' ? '↺' : '↻';

  const trumpVal = doc.getElementById('hud-trump-value');
  if (state.trump) {
    const isRed = state.trump === 'hearts' || state.trump === 'diamonds';
    trumpVal.innerHTML = `<span class="${isRed ? 'text-rose-400' : 'text-white'} text-lg leading-none">${SUIT_SYMBOL[state.trump]}</span> <span>${SUIT_NAME[state.trump]}</span>`;
  } else {
    trumpVal.textContent = 'Choosing...';
  }

  doc.getElementById('score-us-tricks').textContent = state.teamTricks[0];
  doc.getElementById('score-them-tricks').textContent = state.teamTricks[1];
  doc.getElementById('score-us-meta').textContent = `(R:${state.roundsWon[0]} C:${state.courts[0]})`;
  doc.getElementById('score-them-meta').textContent = `(R:${state.roundsWon[1]} C:${state.courts[1]})`;

  // Hint button state
  doc.getElementById('btn-hint').disabled = !(state.phase === 'playing' && state.currentTurn === 0 && !state.busy);

  // Player Badges
  for (let p = 0; p < 4; p++) {
    const badge = doc.getElementById(`badge-${p}`);
    const isTurn = state.phase === 'playing' && state.currentTurn === p;
    badge.classList.toggle('ring-2', isTurn);
    badge.classList.toggle('ring-amber-400', isTurn);
    badge.classList.toggle('bg-amber-500/20', isTurn);

    doc.getElementById(`cards-count-${p}`).textContent = p === 0 || p === 2
      ? `${state.hands[p].length}`
      : `${state.hands[p].length} cards`;

    const roleEl = doc.getElementById(`role-${p}`);
    if (p === state.dealer) {
      roleEl.textContent = 'Dealer';
      roleEl.classList.remove('hidden');
    } else if (p === state.trumpCaller) {
      roleEl.textContent = 'Caller';
      roleEl.classList.remove('hidden');
    } else {
      roleEl.classList.add('hidden');
    }

    const streakEl = doc.getElementById(`streak-${p}`);
    if (state.streakPlayer === p) {
      streakEl.textContent = state.aceBlocked && settings.noAcePickup
        ? `🔥 ${state.streakCount} (A-Blk)`
        : `🔥 ${state.streakCount}/2`;
      streakEl.classList.remove('hidden');
    } else {
      streakEl.classList.add('hidden');
    }
  }

  doc.getElementById('turn-indicator').classList.toggle(
    'hidden',
    !(state.phase === 'playing' && state.currentTurn === 0 && !state.busy)
  );

  // Center Slots
  for (let p = 0; p < 4; p++) {
    const slot = doc.getElementById(`slot-${p}`);
    const play = state.currentTrick.find(t => t.player === p);
    slot.innerHTML = play ? createCardHTML(play.card, state.trump, 'card-drop') : '';
  }

  // Unclaimed Pile Widget
  doc.getElementById('pile-count').textContent = state.unclaimedPile;
  const stackVisual = doc.getElementById('pile-stack-visual');
  if (state.unclaimedPile === 0) {
    stackVisual.innerHTML = '<span class="text-xs text-white/40 italic">Empty</span>';
  } else {
    const count = Math.min(state.unclaimedPile, 6);
    let html = '<div class="flex items-center justify-center">';
    for (let i = 0; i < count; i++) {
      html += `<div class="mini-card-back" style="margin-left:${i === 0 ? 0 : -14}px; transform: rotate(${(i - count / 2) * 5}deg)"></div>`;
    }
    html += '</div>';
    stackVisual.innerHTML = html;
  }

  const streakInfo = doc.getElementById('pile-streak-info');
  if (state.streakPlayer !== null) {
    if (state.aceBlocked && settings.noAcePickup) {
      streakInfo.innerHTML = `<span class="text-amber-300 font-bold">🔥 ${PLAYER_SHORT[state.streakPlayer]} (${state.streakCount}•A-Blk)</span> — Needs non-Ace!`;
    } else if (settings.noAcePickup && state.tricksPlayed < 12) {
      streakInfo.innerHTML = `<span class="text-amber-300 font-bold">🔥 ${PLAYER_SHORT[state.streakPlayer]} (${state.streakCount}/2)</span> — Needs non-Ace!`;
    } else {
      streakInfo.innerHTML = `<span class="text-amber-300 font-bold">🔥 ${PLAYER_SHORT[state.streakPlayer]} (${state.streakCount}/2)</span> — Needs 1 more!`;
    }
  } else {
    streakInfo.textContent = 'No active streak';
  }

  renderPlayerHand(state, doc);
}
