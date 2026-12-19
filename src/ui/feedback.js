import { PLAYER_SHORT, SUIT_NAME, SUIT_SYMBOL } from '../engine/constants.js';
import { renderAll } from './renderer.js';
import { renderPlayerHand } from './cards.js';

export function createUI(scheduler, doc = document) {
  function showToast(msg) {
    const el = doc.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    scheduler.scheduleNamed('toast', () => el.classList.add('hidden'), 2600);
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
      ? 'px-6 py-4 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 text-emerald-950 font-display font-extrabold text-lg sm:text-2xl shadow-2xl border-2 border-white text-center whitespace-nowrap'
      : 'px-6 py-4 rounded-2xl bg-gradient-to-r from-rose-600 via-rose-500 to-rose-600 text-white font-display font-extrabold text-lg sm:text-2xl shadow-2xl border-2 border-amber-300 text-center whitespace-nowrap';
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
    btn.innerHTML = `<span>🎓</span><span class="hidden lg:inline">Coach: ${enabled ? 'ON' : 'OFF'}</span>`;
    bar.classList.toggle('hidden', !enabled);
  }

  function openModal(id) {
    doc.getElementById(id).classList.remove('hidden');
  }

  function closeModal(id) {
    doc.getElementById(id).classList.add('hidden');
  }

  function renderRoundSummary({ us, them, winnerTeam, isCourt, dealerNote }, round) {
    doc.getElementById('round-end-badge').textContent = isCourt ? '🏆 COURT SCORED! 🏆' : `Round ${round} Complete`;
    doc.getElementById('round-end-title').textContent = winnerTeam === 0 ? 'Your Team Wins!' : 'Opponents Win!';
    doc.getElementById('round-end-subtitle').textContent = isCourt
      ? (winnerTeam === 0 ? 'Incredible! You swept all 13 tricks for a Court!' : 'Opponents swept all 13 tricks for a Court.')
      : (winnerTeam === 0 ? 'Great teamwork capturing the majority of tricks.' : 'Shake it off—ready for the next deal!');
    doc.getElementById('summary-us-tricks').textContent = us;
    doc.getElementById('summary-them-tricks').textContent = them;
    doc.getElementById('summary-dealer-note').textContent = dealerNote;
  }

  function updateTurnCoachTip(state, settings) {
    const nonAceSuffix = (settings.noAcePickup && state.tricksPlayed < 12) ? ' with a non-Ace' : '';
    if (state.streakPlayer === 0) {
      setCoach(state.aceBlocked && settings.noAcePickup
        ? `Your turn! Your streak is Ace-blocked (${state.unclaimedPile} in pile)—win${nonAceSuffix} to sweep!`
        : `Your turn! You have a 1-trick streak—win this trick${nonAceSuffix} to sweep ${state.unclaimedPile + 1} tricks!`);
    } else if (state.streakPlayer === 2) {
      setCoach(`Your turn! Your Partner holds a streak (${state.unclaimedPile} in pile). Help them win${nonAceSuffix} or protect the pile!`);
    } else if (state.streakPlayer !== null) {
      const oppBlockNote = state.aceBlocked && settings.noAcePickup ? ' (needs a non-Ace win)' : '';
      setCoach(`Watch out! ${PLAYER_SHORT[state.streakPlayer]} has a streak with ${state.unclaimedPile} in the pile${oppBlockNote}. Try to break it!`);
    } else if (state.currentTrick.length === 0) {
      setCoach(`Your turn to lead Trick ${state.tricksPlayed + 1}.`);
    } else {
      const ledSuit = state.currentTrick[0].card.suit;
      const hasSuit = state.hands[0].some(c => c.suit === ledSuit);
      setCoach(hasSuit
        ? `Follow ${SUIT_NAME[ledSuit]} ${SUIT_SYMBOL[ledSuit]} (highlighted cards).`
        : `You're void in ${SUIT_NAME[ledSuit]}! You can cut with a Trump (${SUIT_SYMBOL[state.trump]}) or discard.`);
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
