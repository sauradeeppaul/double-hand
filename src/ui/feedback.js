import { DEFAULT_TARGET_SCORE, PLAYER_SHORT, SUIT_NAME, SUIT_SYMBOL, TEAM_NAMES, cardText, playerPossessive, teamVerb } from '../engine/constants.js?v=mxybmoyl';
import { getKnownTrump } from '../engine/rules.js?v=mxybmoyl';
import { renderAll } from './renderer.js?v=mxybmoyl';
import { renderPlayerHand } from './cards.js?v=mxybmoyl';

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
      ? 'px-5 py-3.5 sm:px-6 sm:py-4 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 text-emerald-950 font-display font-extrabold text-base sm:text-2xl shadow-2xl border-2 border-white text-center whitespace-nowrap'
      : 'px-5 py-3.5 sm:px-6 sm:py-4 rounded-2xl bg-gradient-to-r from-rose-600 via-rose-500 to-rose-600 text-white font-display font-extrabold text-base sm:text-2xl shadow-2xl border-2 border-amber-300 text-center whitespace-nowrap';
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

    btn.innerHTML = `<span>🎓</span><span>Coach: ${enabled ? 'ON' : 'OFF'}</span>`;
    btn.className = enabled
      ? 'px-1.5 py-1 sm:px-2.5 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold bg-sky-500/25 text-sky-100 border border-sky-400/50 hover:bg-sky-500/35 transition flex items-center gap-1 whitespace-nowrap'
      : 'px-1.5 py-1 sm:px-2.5 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold bg-white/10 text-slate-300 border border-white/15 hover:bg-white/20 transition flex items-center gap-1 whitespace-nowrap';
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
    return delta > 0 ? `+${delta} pts` : delta < 0 ? `${delta} pts` : '+0 pts';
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
      bidMade = true,
      scoreDelta = 8,
      matchScore = [0, 0],
      targetScore = DEFAULT_TARGET_SCORE,
      matchWinner = null,
      winnerTeam = 0,
      trumpSuit = null,
      hiddenTrumpCard = null,
      trumpWasRevealed = true,
      dealerNote = ''
    } = summary;

    const badgeEl = doc.getElementById('round-end-badge');
    const titleEl = doc.getElementById('round-end-title');
    const subEl = doc.getElementById('round-end-subtitle');

    if (matchWinner !== null) {
      badgeEl.textContent = `🏆 MATCH TARGET (${targetScore} PTS) REACHED! 🏆`;
      titleEl.textContent = matchWinner === 0 ? 'Your Team Wins the Match!' : 'Opponents Win the Match!';
    } else if (endedHidden) {
      badgeEl.textContent = '🔒 TRUMP STAYED HIDDEN!';
      titleEl.textContent = winnerTeam === 0 ? 'Your Team Wins the Round!' : 'Opponents Win the Round!';
    } else if (isCleanSweepBid && bidMade) {
      badgeEl.textContent = '🔥 13 CLEAN SWEEP (+26 PTS)! 🔥';
      titleEl.textContent = winnerTeam === 0 ? 'Your Team Wins!' : 'Opponents Win!';
    } else {
      badgeEl.textContent = `Round ${round} Complete`;
      titleEl.textContent = winnerTeam === 0 ? 'Your Team Wins the Round!' : 'Opponents Win the Round!';
    }

    const callerName = PLAYER_SHORT[callerPlayer];
    const callerTricks = callerTeam === 0 ? us : them;
    const callLabel = isCleanSweepBid ? '13 Clean Sweep' : `${bid} tricks`;
    const deltaStr = scoreDelta > 0 ? `+${scoreDelta}` : `${scoreDelta}`;
    if (endedHidden) {
      subEl.textContent = `${playerPossessive(callerPlayer)} Hidden Trump stayed secret through Trick 12. ${TEAM_NAMES[callerTeam]} automatically ${teamVerb(callerTeam, 'wins', 'win')} the call (${callLabel}) for ${deltaStr} points!`;
    } else {
      subEl.textContent = bidMade
        ? `${callerName} called ${callLabel} and captured ${callerTricks}. ${TEAM_NAMES[callerTeam]} ${teamVerb(callerTeam, 'scores', 'score')} ${deltaStr} points!`
        : `${callerName} called ${callLabel} and captured ${callerTricks}. ${TEAM_NAMES[callerTeam]} ${teamVerb(callerTeam, 'takes', 'take')} ${deltaStr} points (other team +0).`;
    }

    doc.getElementById('summary-us-tricks').textContent = us;
    doc.getElementById('summary-them-tricks').textContent = them;

    const usDeltaEl = doc.getElementById('summary-us-delta');
    const themDeltaEl = doc.getElementById('summary-them-delta');
    const usDelta = callerTeam === 0 ? scoreDelta : 0;
    const themDelta = callerTeam === 1 ? scoreDelta : 0;
    if (usDeltaEl) {
      usDeltaEl.textContent = `${formatDelta(usDelta)} • Total: ${matchScore[0]}/${targetScore}`;
    }
    if (themDeltaEl) {
      themDeltaEl.textContent = `${formatDelta(themDelta)} • Total: ${matchScore[1]}/${targetScore}`;
    }

    const cardDetail = hiddenTrumpCard ? ` (${cardText(hiddenTrumpCard)} hidden)` : '';
    const trumpNote = trumpSuit
      ? `Trump (Rang): ${SUIT_SYMBOL[trumpSuit]} ${SUIT_NAME[trumpSuit]}${cardDetail}, ${trumpWasRevealed ? 'Opened' : 'Stayed Hidden'}. `
      : '';
    doc.getElementById('summary-dealer-note').textContent = `${trumpNote}${dealerNote}`;

    const nextBtn = doc.getElementById('btn-next-round');
    if (nextBtn) {
      nextBtn.textContent = matchWinner !== null ? 'Start New Match →' : 'Deal Next Round →';
    }
  }

  function updateTurnCoachTip(state, settings) {
    const nonAceSuffix = (settings.noAcePickup && state.tricksPlayed < 12) ? ' with a non-Ace' : '';
    if (state.streakPlayer === 0) {
      if (!state.trumpRevealed) {
        setCoach(`Your turn to lead! Piles don't sweep until Hidden Trump is opened. Keep control${state.callingTeam === 0 ? ' and balance suits.' : ' and drain a suit to force a void!'}`);
      } else {
        setCoach(state.aceBlocked && settings.noAcePickup
          ? `Your turn! Your streak is Ace-blocked (${state.unclaimedPile} in pile). Win${nonAceSuffix} to sweep!`
          : `Your turn! You have a 1-trick streak. Win this trick${nonAceSuffix} to sweep ${state.unclaimedPile + 1} tricks!`);
      }
    } else if (state.streakPlayer === 2) {
      setCoach(!state.trumpRevealed
        ? `Your turn! Partner holds the streak (${state.unclaimedPile} in pile). Piles don't sweep until Trump is opened.`
        : `Your turn! Your Partner holds a streak (${state.unclaimedPile} in pile). Help them win${nonAceSuffix} or protect the pile!`);
    } else if (state.streakPlayer !== null) {
      const oppBlockNote = state.aceBlocked && settings.noAcePickup ? ' (needs a non-Ace win)' : '';
      setCoach(!state.trumpRevealed
        ? `${PLAYER_SHORT[state.streakPlayer]} leads the streak (${state.unclaimedPile} in pile). No sweeps while hidden; win to control the next suit!`
        : `Watch out! ${PLAYER_SHORT[state.streakPlayer]} has a streak with ${state.unclaimedPile} in the pile${oppBlockNote}. Try to break it!`);
    } else if (state.currentTrick.length === 0) {
      setCoach(`Your turn to lead Trick ${state.tricksPlayed + 1}.`);
    } else {
      const ledSuit = state.currentTrick[0].card.suit;
      const hasSuit = state.hands[0].some(c => c.suit === ledSuit);
      if (hasSuit) {
        setCoach(`Follow ${SUIT_NAME[ledSuit]} ${SUIT_SYMBOL[ledSuit]} (highlighted cards).`);
      } else if (state.trumpRevealed && state.trump) {
        setCoach(`You're void in ${SUIT_NAME[ledSuit]}! Cut with Trump (${SUIT_SYMBOL[state.trump]}) or discard.`);
      } else {
        const mySecretTrump = getKnownTrump(state, 0);
        if (mySecretTrump) {
          setCoach(
            `You're void in ${SUIT_NAME[ledSuit]}! Discard to keep your ${SUIT_NAME[mySecretTrump]} ${SUIT_SYMBOL[mySecretTrump]} hidden (auto-win at Trick 12), or tap "Open Trump" to reveal it.`
          );
        } else {
          setCoach(
            `You're void in ${SUIT_NAME[ledSuit]}! Tap "Open Trump" to reveal Rang and play a trump if you hold one, or discard to keep it hidden.`
          );
        }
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
