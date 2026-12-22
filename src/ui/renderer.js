import {
  DEFAULT_TARGET_SCORE,
  MAX_BID,
  MIN_BID,
  PLAYER_NAMES,
  PLAYER_SHORT,
  SUIT_NAME,
  SUIT_SYMBOL,
  cardText,
  playerVerb
} from '../engine/constants.js?v=mxybxe75';
import { canOpenTrump, getMinNextBid } from '../engine/rules.js?v=mxybxe75';
import { chooseAITrumpCard } from '../ai/trump.js?v=mxybxe75';
import { createCardHTML, renderPlayerHand } from './cards.js?v=mxybxe75';

function renderTrumpHud(state, doc) {
  const trumpVal = doc.getElementById('hud-trump-value');
  if (!state.trump) {
    trumpVal.textContent = state.phase === 'bidding' || state.phase === 'dealing5'
      ? 'Calling...'
      : 'Hiding...';
    return;
  }

  if (state.trumpRevealed) {
    const isRed = state.trump === 'hearts' || state.trump === 'diamonds';
    trumpVal.innerHTML = `<span class="${isRed ? 'text-rose-400' : 'text-white'} text-sm sm:text-lg leading-none">${SUIT_SYMBOL[state.trump]}</span> <span class="hidden sm:inline">${SUIT_NAME[state.trump]}</span>`;
    return;
  }

  if (state.trumpCaller === 0) {
    const isRed = state.trump === 'hearts' || state.trump === 'diamonds';
    const hiddenLabel = state.hiddenTrumpCard ? cardText(state.hiddenTrumpCard) : SUIT_SYMBOL[state.trump];
    trumpVal.innerHTML = `<span class="text-amber-300 text-[11px]">🔒</span><span class="${isRed ? 'text-rose-400' : 'text-white'} text-xs sm:text-sm leading-none">${hiddenLabel}</span> <span class="hidden sm:inline text-amber-200/80 text-[10px]">(Hidden)</span>`;
    return;
  }

  trumpVal.innerHTML = '<span class="text-amber-200/90">🂠 Hidden</span>';
}

function renderCallHud(state, doc) {
  const callEl = doc.getElementById('hud-call-value');
  if (!callEl) return;

  if (state.phase === 'dealing5' || state.phase === 'bidding') {
    if (state.bidding.highBidder !== null) {
      callEl.textContent = `${state.bidding.highBid} (${PLAYER_SHORT[state.bidding.highBidder]})`;
    } else {
      callEl.textContent = `Min ${MIN_BID}`;
    }
    return;
  }

  const label = state.cleanSweepCalled ? '13 Sweep' : `${state.bid}`;
  callEl.textContent = `${label} (${PLAYER_SHORT[state.trumpCaller]})`;
}

function renderOverlayPanels(state, doc) {
  // 1. Point-Calling Auction Panel
  const bidPanel = doc.getElementById('bid-panel');
  if (bidPanel) {
    const showBid = state.phase === 'bidding';
    bidPanel.classList.toggle('hidden', !showBid);
    if (showBid) {
      const isMyBidTurn = state.bidding.currentBidder === 0 && !state.busy;
      const minBid = getMinNextBid(state);
      const titleEl = doc.getElementById('bid-panel-title');
      const subEl = doc.getElementById('bid-panel-subtitle');

      if (isMyBidTurn) {
        titleEl.textContent = 'Call Your Points (Tricks)';
        subEl.textContent = state.bidding.highBidder === null
          ? `Minimum call is ${MIN_BID} tricks. High caller places Hidden Trump (Rang).`
          : `Current call: ${state.bidding.highBid} by ${PLAYER_SHORT[state.bidding.highBidder]}. Raise to ${minBid}+ or Pass.`;
      } else {
        const activeBidder = state.bidding.currentBidder;
        titleEl.textContent = `${PLAYER_NAMES[activeBidder]} is calling...`;
        subEl.textContent = state.bidding.highBidder === null
          ? `Opening call starts at ${MIN_BID} tricks.`
          : `Current high call: ${state.bidding.highBid} by ${PLAYER_SHORT[state.bidding.highBidder]}.`;
      }

      for (let p = 0; p < 4; p++) {
        const chip = doc.getElementById(`bid-chip-${p}`);
        if (!chip) continue;
        const val = state.bidding.bids[p];
        const statusText = val === 'pass' ? 'Pass' : (val !== null ? `${val}` : '-');
        const isCurrent = state.bidding.currentBidder === p;
        chip.textContent = `${PLAYER_SHORT[p]}: ${statusText}`;
        chip.className = isCurrent
          ? 'px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold bg-amber-400 text-emerald-950 shadow'
          : val === 'pass'
            ? 'px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-medium bg-white/5 text-white/45 border border-white/10'
            : val !== null
              ? 'px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold bg-emerald-800/90 text-amber-200 border border-amber-400/40'
              : 'px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-medium bg-black/35 text-emerald-100/75 border border-white/10';
      }

      for (const btn of doc.querySelectorAll('[data-bid-amount]')) {
        const amt = Number(btn.dataset.bidAmount);
        btn.disabled = !isMyBidTurn || amt < minBid || amt > MAX_BID;
      }
      const passBtn = doc.getElementById('btn-bid-pass');
      if (passBtn) passBtn.disabled = !isMyBidTurn;
    }
  }

  // 2. Hidden Trump Card Selector Overlay
  const trumpSelector = doc.getElementById('trump-selector');
  if (trumpSelector) {
    const showTrump = (state.phase === 'chooseTrump' || state.phase === 'chooseTrump13')
      && state.trumpCaller === 0
      && state.trump === null
      && !state.busy;
    trumpSelector.classList.toggle('hidden', !showTrump);
    if (showTrump) {
      const sub = doc.getElementById('trump-selector-subtitle');
      if (sub) {
        sub.textContent = state.phase === 'chooseTrump13'
          ? '13 Clean Sweep override (±26 pts)! Tap any card in your hand below to hide it face-down as Trump (Rang).'
          : `You won the call at ${state.bid} tricks! Tap any card in your 5-card hand below to hide it face-down as Trump (Rang).`;
      }
      const recBtn = doc.getElementById('btn-hide-recommended');
      if (recBtn) {
        const recCard = chooseAITrumpCard(state.hands[0]);
        if (recCard) {
          recBtn.textContent = `Hide Recommended: ${cardText(recCard)} (${SUIT_NAME[recCard.suit]})`;
          recBtn.classList.remove('hidden');
        } else {
          recBtn.classList.add('hidden');
        }
      }
    }
  }

  // 3. Post-Deal 13 Clean Sweep Prompt
  const slamPanel = doc.getElementById('slam-panel');
  if (slamPanel) {
    const showSlam = state.phase === 'slam13' && !state.busy;
    slamPanel.classList.toggle('hidden', !showSlam);
    if (showSlam) {
      const desc = doc.getElementById('slam-panel-desc');
      if (desc) {
        desc.textContent = `${PLAYER_SHORT[state.trumpCaller]} called ${state.bid} tricks and placed Hidden Trump. Start play, or declare a 13-trick Clean Sweep (±26 pts) and place Trump yourself?`;
      }
    }
  }

  // 4. Open Hidden Trump Button (Inline next to South badge when void)
  const openTrumpBtn = doc.getElementById('btn-open-trump');
  if (openTrumpBtn) {
    const showOpen = canOpenTrump(state, 0) && !state.busy;
    openTrumpBtn.classList.toggle('hidden', !showOpen);
  }
}

export function renderAll(state, settings, doc = document) {
  const targetScore = settings.targetScore || DEFAULT_TARGET_SCORE;

  // HUD
  doc.getElementById('hud-round').textContent = `R${state.round}`;
  doc.getElementById('hud-direction').textContent = state.roundDirection === 'ccw' ? 'CCW ↺' : 'CW ↻';
  const arenaMark = doc.getElementById('arena-direction-emblem');
  if (arenaMark) arenaMark.textContent = state.roundDirection === 'ccw' ? '↺' : '↻';

  renderTrumpHud(state, doc);
  renderCallHud(state, doc);

  const usPtsEl = doc.getElementById('score-us-points');
  const themPtsEl = doc.getElementById('score-them-points');
  if (usPtsEl) usPtsEl.innerHTML = `${state.matchScore[0]}<span class="hidden sm:inline">/${targetScore}</span>`;
  if (themPtsEl) themPtsEl.innerHTML = `${state.matchScore[1]}<span class="hidden sm:inline">/${targetScore}</span>`;

  doc.getElementById('score-us-tricks').textContent = state.teamTricks[0];
  doc.getElementById('score-them-tricks').textContent = state.teamTricks[1];

  // Hint button active whenever South has an interactive decision
  const canHint = !state.busy && (
    (state.phase === 'bidding' && state.bidding.currentBidder === 0)
    || ((state.phase === 'chooseTrump' || state.phase === 'chooseTrump13') && state.trumpCaller === 0)
    || (state.phase === 'slam13' && state.currentTurn === 0)
    || (state.phase === 'playing' && state.currentTurn === 0)
  );
  doc.getElementById('btn-hint').disabled = !canHint;

  // Player Badges
  for (let p = 0; p < 4; p++) {
    const badge = doc.getElementById(`badge-${p}`);
    const isActiveActor = (state.phase === 'playing' && state.currentTurn === p)
      || (state.phase === 'bidding' && state.bidding.currentBidder === p)
      || ((state.phase === 'chooseTrump' || state.phase === 'chooseTrump13') && state.trumpCaller === p);
    badge.classList.toggle('ring-2', isActiveActor);
    badge.classList.toggle('ring-amber-400', isActiveActor);
    badge.classList.toggle('bg-amber-500/20', isActiveActor);

    const hasHiddenCard = !state.trumpRevealed && state.hiddenTrumpCard && p === state.trumpCaller;
    const countLabel = hasHiddenCard ? `${state.hands[p].length}+1` : `${state.hands[p].length}`;
    doc.getElementById(`cards-count-${p}`).textContent = p === 0 || p === 2
      ? countLabel
      : `${countLabel} cards`;

    const roleEl = doc.getElementById(`role-${p}`);
    if (state.phase === 'bidding') {
      const bidVal = state.bidding.bids[p];
      if (bidVal === 'pass') {
        roleEl.textContent = 'Pass';
        roleEl.classList.remove('hidden');
      } else if (bidVal !== null) {
        roleEl.textContent = `Call ${bidVal}`;
        roleEl.classList.remove('hidden');
      } else if (p === state.dealer) {
        roleEl.textContent = 'Dealer';
        roleEl.classList.remove('hidden');
      } else {
        roleEl.classList.add('hidden');
      }
    } else if (p === state.trumpCaller && p === state.dealer) {
      roleEl.textContent = `Dealer • Caller (${state.bid})`;
      roleEl.classList.remove('hidden');
    } else if (p === state.trumpCaller) {
      roleEl.textContent = `Caller (${state.bid})`;
      roleEl.classList.remove('hidden');
    } else if (p === state.dealer) {
      roleEl.textContent = 'Dealer';
      roleEl.classList.remove('hidden');
    } else {
      roleEl.classList.add('hidden');
    }

    const streakEl = doc.getElementById(`streak-${p}`);
    if (state.streakPlayer === p) {
      if (!state.trumpRevealed) {
        streakEl.textContent = `🔒 ${state.streakCount} (Hid)`;
      } else if (state.aceBlocked && settings.noAcePickup) {
        streakEl.textContent = `🔥 ${state.streakCount} (A-Blk)`;
      } else {
        streakEl.textContent = `🔥 ${state.streakCount}/2`;
      }
      streakEl.classList.remove('hidden');
    } else {
      streakEl.classList.add('hidden');
    }
  }

  // When the Open Trump action is visible it already signals South's turn, so drop the
  // redundant "Your Turn!" label to keep the badge + button on a single row on narrow phones.
  doc.getElementById('turn-indicator').classList.toggle(
    'hidden',
    !(state.phase === 'playing' && state.currentTurn === 0 && !state.busy) || canOpenTrump(state, 0)
  );

  // Center Slots: only display active trump star when trump is revealed AND that card acts as trump
  const ledSuit = state.currentTrick[0]?.card.suit || null;
  for (let p = 0; p < 4; p++) {
    const slot = doc.getElementById(`slot-${p}`);
    const play = state.currentTrick.find(t => t.player === p);
    if (!play) {
      slot.innerHTML = '';
      continue;
    }
    const cardActsAsTrump = Boolean(
      state.trumpRevealed
      && state.trump
      && play.card.suit === state.trump
      && (play.trumpActive || ledSuit === state.trump)
    );
    slot.innerHTML = createCardHTML(play.card, cardActsAsTrump ? state.trump : null, 'card-drop');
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
    const needsWord = playerVerb(state.streakPlayer, 'Need', 'Needs');
    if (!state.trumpRevealed) {
      streakInfo.innerHTML = `<span class="text-amber-300 font-bold">🔒 ${PLAYER_SHORT[state.streakPlayer]} (${state.streakCount})</span>: Open Rang to sweep!`;
    } else if (state.aceBlocked && settings.noAcePickup) {
      streakInfo.innerHTML = `<span class="text-amber-300 font-bold">🔥 ${PLAYER_SHORT[state.streakPlayer]} (${state.streakCount}•A-Blk)</span>: ${needsWord} non-Ace!`;
    } else if (settings.noAcePickup && state.tricksPlayed < 12) {
      streakInfo.innerHTML = `<span class="text-amber-300 font-bold">🔥 ${PLAYER_SHORT[state.streakPlayer]} (${state.streakCount}/2)</span>: ${needsWord} non-Ace!`;
    } else {
      streakInfo.innerHTML = `<span class="text-amber-300 font-bold">🔥 ${PLAYER_SHORT[state.streakPlayer]} (${state.streakCount}/2)</span>: ${needsWord} 1 more!`;
    }
  } else if (!state.trumpRevealed && state.trump) {
    streakInfo.textContent = '🔒 Hidden (no sweeps yet)';
  } else {
    streakInfo.textContent = 'No active streak';
  }

  renderOverlayPanels(state, doc);
  renderPlayerHand(state, doc);
}
