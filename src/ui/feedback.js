import { DEFAULT_TARGET_SCORE, PLAYER_SHORT, SUIT_NAME, SUIT_SYMBOL, cardText } from '../engine/constants.js?v=mxydro43';
import { getKnownTrump } from '../engine/rules.js?v=mxydro43';
import { renderAll } from './renderer.js?v=mxydro43';
import { renderPlayerHand } from './cards.js?v=mxydro43';

export function createUI(scheduler, doc = document) {
  function showToast(msg) {
    const el = doc.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    scheduler.scheduleNamed('toast', () => el.classList.add('hidden'), 3200);
  }

  function setCoach(msg) {
    doc.getElementById('coach-text').textContent = msg;
  }

  function hideBanner() {
    const overlay = doc.getElementById('banner-overlay');
    scheduler.clearNamed('banner');
    overlay.classList.add('hidden');
    overlay.classList.remove('banner-pop');
  }

  function showBanner(text, isGold = true) {
    const overlay = doc.getElementById('banner-overlay');
    const content = doc.getElementById('banner-content');
    scheduler.clearNamed('banner');
    content.textContent = text;
    content.className = isGold
      ? 'px-5 py-3 sm:px-6 sm:py-3.5 rounded-2xl bg-gradient-to-b from-amber-300 to-amber-400 text-emerald-950 font-display font-extrabold text-base sm:text-2xl shadow-xl border border-amber-100/80 text-center whitespace-nowrap'
      : 'px-5 py-3 sm:px-6 sm:py-3.5 rounded-2xl bg-gradient-to-b from-rose-600 to-rose-700 text-white font-display font-extrabold text-base sm:text-2xl shadow-xl border border-rose-300/60 text-center whitespace-nowrap';
    overlay.classList.remove('hidden', 'banner-pop');
    void overlay.offsetWidth; // trigger reflow
    overlay.classList.add('banner-pop');
    scheduler.scheduleNamed('banner', () => overlay.classList.add('hidden'), 1850);
  }

  function setTrumpSelectorVisible(visible) {
    doc.getElementById('trump-selector').classList.toggle('hidden', !visible);
  }

  function syncCoachModeUI(enabled) {
    const btn = doc.getElementById('btn-coach');
    const bar = doc.getElementById('coach-bar');
    const optCheckbox = doc.getElementById('opt-coach-mode');

    btn.innerHTML = `<span aria-hidden="true">🎓</span><span class="hidden lg:inline">Coach: ${enabled ? 'ON' : 'OFF'}</span>`;
    btn.className = enabled
      ? 'px-2 py-1 lg:px-2.5 lg:py-1 rounded-lg text-xs font-semibold bg-sky-500/25 text-sky-100 border border-sky-400/45 hover:bg-sky-500/35 transition flex items-center gap-1 whitespace-nowrap'
      : 'px-2 py-1 lg:px-2.5 lg:py-1 rounded-lg text-xs font-semibold bg-white/10 text-slate-300 border border-white/15 hover:bg-white/20 transition flex items-center gap-1 whitespace-nowrap';
    btn.setAttribute('aria-pressed', String(Boolean(enabled)));

    bar.classList.toggle('hidden', !enabled);
    if (optCheckbox) {
      optCheckbox.checked = Boolean(enabled);
    }
  }

  function openModal(id) {
    doc.getElementById(id).classList.remove('hidden');
  }

  function closeModal(id) {
    doc.getElementById(id).classList.add('hidden');
  }

  function formatDelta(delta) {
    return delta > 0 ? `+${delta}` : `${delta}`;
  }

  function renderRoundSummary(summary, round) {
    const {
      us,
      them,
      callerTeam = 0,
      callerPlayer = 0,
      bid = 8,
      isCleanSweepBid = false,
      endedHidden = false,
      endedImpossible = false,
      scoreDelta = 8,
      matchScore = [0, 0],
      targetScore = DEFAULT_TARGET_SCORE,
      matchWinner = null,
      winnerTeam = 0,
      trumpSuit = null,
      hiddenTrumpCard = null,
      trumpWasRevealed = true
    } = summary;

    const badgeEl = doc.getElementById('round-end-badge');
    const titleEl = doc.getElementById('round-end-title');
    const metaEl = doc.getElementById('round-end-meta');

    if (matchWinner !== null) {
      badgeEl.textContent = `Match Complete · First to ${targetScore}`;
      badgeEl.classList.remove('hidden');
      titleEl.textContent = matchWinner === 0 ? 'You Win the Match!' : 'Opponents Win!';
    } else if (endedHidden) {
      badgeEl.textContent = 'Trump Stayed Hidden';
      badgeEl.classList.remove('hidden');
      titleEl.textContent = winnerTeam === 0 ? `You Win Round ${round}` : `Opponents Win Round ${round}`;
    } else if (endedImpossible) {
      badgeEl.textContent = 'Call Unreachable';
      badgeEl.classList.remove('hidden');
      titleEl.textContent = winnerTeam === 0 ? `You Win Round ${round}` : `Opponents Win Round ${round}`;
    } else if (isCleanSweepBid && scoreDelta > 0) {
      badgeEl.textContent = '13 Clean Sweep';
      badgeEl.classList.remove('hidden');
      titleEl.textContent = winnerTeam === 0 ? `You Win Round ${round}` : `Opponents Win Round ${round}`;
    } else {
      badgeEl.classList.add('hidden');
      titleEl.textContent = winnerTeam === 0 ? `You Win Round ${round}` : `Opponents Win Round ${round}`;
    }

    const callLabel = isCleanSweepBid ? '13 Sweep' : `${bid}`;
    const hiddenDetail = hiddenTrumpCard ? ` (${cardText(hiddenTrumpCard)})` : '';
    const trumpPart = trumpSuit
      ? ` · Trump: ${SUIT_SYMBOL[trumpSuit]} ${SUIT_NAME[trumpSuit]}${hiddenDetail}${trumpWasRevealed ? '' : ' Hidden'}`
      : '';
    if (metaEl) {
      metaEl.textContent = `Call: ${callLabel} (${PLAYER_SHORT[callerPlayer]})${trumpPart}`;
    }

    doc.getElementById('summary-us-tricks').textContent = us;
    doc.getElementById('summary-them-tricks').textContent = them;

    const usDeltaEl = doc.getElementById('summary-us-delta');
    const themDeltaEl = doc.getElementById('summary-them-delta');
    const usDelta = callerTeam === 0 ? scoreDelta : 0;
    const themDelta = callerTeam === 1 ? scoreDelta : 0;
    if (usDeltaEl) {
      usDeltaEl.textContent = `${formatDelta(usDelta)} · ${matchScore[0]}/${targetScore}`;
    }
    if (themDeltaEl) {
      themDeltaEl.textContent = `${formatDelta(themDelta)} · ${matchScore[1]}/${targetScore}`;
    }

    const nextBtn = doc.getElementById('btn-next-round');
    if (nextBtn) {
      nextBtn.textContent = matchWinner !== null ? 'New Match →' : 'Next Round →';
    }
  }

  function updateTurnCoachTip(state, settings) {
    const nonAce = (settings.noAcePickup && state.tricksPlayed < 12) ? ' (non-Ace)' : '';
    if (state.streakPlayer === 0) {
      if (!state.trumpRevealed) {
        setCoach(state.callingTeam === 0
          ? 'Your lead. Balance suits to keep Trump hidden.'
          : 'Your lead. Repeat a suit to force a void.');
      } else {
        setCoach(state.aceBlocked && settings.noAcePickup
          ? `Ace-blocked: win${nonAce} to sweep.`
          : `1-trick streak: win${nonAce} to sweep ${state.unclaimedPile + 1}.`);
      }
    } else if (state.streakPlayer === 2) {
      setCoach(!state.trumpRevealed
        ? 'Partner leads streak (no sweeps while hidden).'
        : `Partner holds streak: help them win${nonAce}.`);
    } else if (state.streakPlayer !== null) {
      setCoach(!state.trumpRevealed
        ? `${PLAYER_SHORT[state.streakPlayer]} leads streak (no sweeps yet).`
        : `${PLAYER_SHORT[state.streakPlayer]} can sweep next trick. Break it!`);
    } else if (state.currentTrick.length === 0) {
      setCoach(`Your lead (Trick ${state.tricksPlayed + 1}).`);
    } else {
      const ledSuit = state.currentTrick[0].card.suit;
      const hasSuit = state.hands[0].some(c => c.suit === ledSuit);
      if (hasSuit) {
        setCoach(`Follow ${SUIT_NAME[ledSuit]} ${SUIT_SYMBOL[ledSuit]}.`);
      } else if (state.trumpRevealed && state.trump) {
        setCoach(`Void in ${SUIT_NAME[ledSuit]}: cut with ${SUIT_SYMBOL[state.trump]} or discard.`);
      } else {
        const mySecretTrump = getKnownTrump(state, 0);
        setCoach(mySecretTrump
          ? `Void in ${SUIT_NAME[ledSuit]}: discard to stay hidden, or Open Trump.`
          : `Void in ${SUIT_NAME[ledSuit]}: Open Trump or discard.`);
      }
    }
  }

  return {
    renderAll: (state, settings) => renderAll(state, settings, doc),
    renderPlayerHand: (state) => renderPlayerHand(state, doc),
    showToast,
    setCoach,
    showBanner,
    hideBanner,
    setTrumpSelectorVisible,
    syncCoachModeUI,
    openModal,
    closeModal,
    renderRoundSummary,
    updateTurnCoachTip
  };
}
