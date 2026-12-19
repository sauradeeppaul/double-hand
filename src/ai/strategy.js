import { PLAYER_SHORT, RANK_LABEL, SUIT_NAME, SUIT_SYMBOL, cardText } from '../engine/constants.js';
import {
  getTeam,
  getLegalCards,
  evaluateTrickWinner,
  wouldTriggerAceBlock
} from '../engine/rules.js';
import {
  remainingUnseenInSuit,
  isBossCard,
  getRemainingPlayersAfter,
  hasKnownCutThreat,
  isSafeAgainstOpponents
} from './tracker.js';
import {
  pickBestDiscard,
  pickBestLowLead,
  pickBestStreakLead
} from './heuristics.js';

export function chooseSmartCard(state, settings, playerIdx) {
  const legal = getLegalCards(state, playerIdx);
  if (legal.length === 1) {
    return { card: legal[0], reason: `${cardText(legal[0])} is your only legal card.` };
  }

  const fullHand = state.hands[playerIdx];
  const myTeam = getTeam(playerIdx);
  const partnerIdx = (playerIdx + 2) % 4;
  const myTrumps = fullHand.filter(c => c.suit === state.trump).sort((a, b) => a.rank - b.rank);
  const trumpsOut = remainingUnseenInSuit(state, state.trump, playerIdx);

  const iHoldStreak = state.streakPlayer === playerIdx;
  const partnerHoldsStreak = state.streakPlayer === partnerIdx;
  const oppHoldsStreak = state.streakPlayer !== null && getTeam(state.streakPlayer) !== myTeam;
  const isTrick12 = state.tricksPlayed === 11;

  const myTricks = state.teamTricks[myTeam];
  const oppTricks = state.teamTricks[1 - myTeam];
  const pileAfterWin = state.unclaimedPile + 1;
  const clinchesWin = myTricks + pileAfterWin >= 7;
  const preventsLoss = oppTricks + pileAfterWin >= 7;
  const preventsCourt = myTricks === 0 && (oppTricks + pileAfterWin >= 13 || state.tricksPlayed >= 9);
  const highValuePile = state.unclaimedPile >= 2 || clinchesWin || preventsLoss || preventsCourt;

  // CASE 1: LEADING A TRICK (Note: iHoldStreak can only occur here because the trick winner always leads next)
  if (state.currentTrick.length === 0) {
    if (iHoldStreak) {
      return pickBestStreakLead(state, settings, legal, playerIdx);
    }

    const oppTargets = [0, 1, 2, 3].filter(p => getTeam(p) !== myTeam);

    // Trick 12 endgame: with empty pile, leading a loser keeps our stronger card for the 13th-trick sweep
    if (isTrick12 && state.unclaimedPile === 0 && legal.length === 2) {
      const ordered = [...legal].sort((a, b) => {
        const aWin = (isSafeAgainstOpponents(state, a, playerIdx, oppTargets) ? 20 : 0) + (a.suit === state.trump ? 8 : 0) + a.rank;
        const bWin = (isSafeAgainstOpponents(state, b, playerIdx, oppTargets) ? 20 : 0) + (b.suit === state.trump ? 8 : 0) + b.rank;
        return aWin - bWin;
      });
      if (ordered[1].rank >= 11 || ordered[1].suit === state.trump || isBossCard(state, ordered[1], playerIdx)) {
        return {
          card: ordered[0],
          reason: `Trick 12 endgame: lead ${cardText(ordered[0])} so you keep ${cardText(ordered[1])} to win Trick 13 and sweep both tricks!`
        };
      }
    }

    // Draw trumps if holding dominant trump length (4+ trumps with a boss trump, or 5+ trumps) while trumps remain out
    if (myTrumps.length >= 4 && trumpsOut > 0) {
      const bossTrump = myTrumps.find(c => isBossCard(state, c, playerIdx));
      if (bossTrump) {
        return {
          card: bossTrump,
          reason: `You hold strong trump control (${myTrumps.length} trumps)—lead ${cardText(bossTrump)} to draw out opponents' trumps.`
        };
      }
      if (myTrumps.length >= 5) {
        return {
          card: myTrumps[0],
          reason: `You hold ${myTrumps.length} trumps—lead ${cardText(myTrumps[0])} to bleed opponents' trumps.`
        };
      }
    }

    // Lead a safe side-suit Ace only if we have a follow-up plan (not burning a lone stopper on Trick 1)
    const safeAces = legal.filter(c => c.rank === 14 && c.suit !== state.trump && !hasKnownCutThreat(state, c.suit, playerIdx, oppTargets));
    const otherStrongWinners = legal.filter(c =>
      c.suit !== state.trump && isSafeAgainstOpponents(state, c, playerIdx, oppTargets) && c.rank < 14
    ).length + (myTrumps.some(c => isBossCard(state, c, playerIdx)) ? 1 : 0);

    for (const ace of safeAces) {
      const hasKingFollow = legal.some(c => c.suit === ace.suit && c.rank === 13);
      const hasMultipleAces = safeAces.length >= 2;
      const canFollowUp = hasKingFollow || hasMultipleAces || otherStrongWinners >= 1 || (state.tricksPlayed >= 4 && myTrumps.length >= 2);
      if (canFollowUp) {
        const note = hasKingFollow
          ? ` You also hold the ${RANK_LABEL[13]}${SUIT_SYMBOL[ace.suit]} to threaten a Double Hand next trick.`
          : '';
        return {
          card: ace,
          reason: `Lead ${cardText(ace)} to start a streak while you have follow-up strength.${note}`
        };
      }
    }

    // Otherwise lead a smart low card (favoring partner voids, protecting guarded honors)
    const low = pickBestLowLead(state, legal, playerIdx);
    if (low.suit !== state.trump && state.voids[partnerIdx].has(low.suit) && trumpsOut > 0 && !state.voids[partnerIdx].has(state.trump)) {
      return { card: low, reason: `Lead ${cardText(low)}—your partner is known void in ${SUIT_NAME[low.suit]} and may cut with trump.` };
    }
    return { card: low, reason: `Lead ${cardText(low)} to probe the table while protecting guarded honors and trumps.` };
  }

  // CASE 2: FOLLOWING A TRICK (Note: iHoldStreak is never true here since the streak holder always leads)
  const currentWinner = evaluateTrickWinner(state.currentTrick, state.trump);
  const seat = state.currentTrick.length + 1; // 2, 3, or 4
  const isLastToPlay = seat === 4;
  const partnerWinning = currentWinner.player === partnerIdx;
  const streakHolderWinning = state.streakPlayer !== null && currentWinner.player === state.streakPlayer;
  const remainingAfter = getRemainingPlayersAfter(state, playerIdx);
  const remainingOpps = remainingAfter.filter(p => getTeam(p) !== myTeam);

  // Find legal cards that can beat currentWinner
  const winningCards = legal.filter(c => {
    const sim = [...state.currentTrick, { player: playerIdx, card: c }];
    return evaluateTrickWinner(sim, state.trump).player === playerIdx;
  }).sort((a, b) => {
    // Prefer winning with non-trump over trump, then lowest winning rank
    const aT = a.suit === state.trump ? 1 : 0;
    const bT = b.suit === state.trump ? 1 : 0;
    if (aT !== bT) return aT - bT;
    return a.rank - b.rank;
  });
  const winningSet = new Set(winningCards.map(c => c.id));
  const losingCards = legal.filter(c => !winningSet.has(c.id));
  const nonTrumpWinners = winningCards.filter(c => c.suit !== state.trump);
  const trumpWinners = winningCards.filter(c => c.suit === state.trump);

  // Helper for smart seat-aware winning card selection
  const pickBestWinner = (preferHighInSeat3 = true, allowHighTrump = true) => {
    if (nonTrumpWinners.length > 0) {
      if (isLastToPlay) return nonTrumpWinners[0];
      const safeBoss = nonTrumpWinners.find(c => isSafeAgainstOpponents(state, c, playerIdx, remainingOpps));
      if (safeBoss) return safeBoss;
      if (preferHighInSeat3 && seat === 3) return nonTrumpWinners[nonTrumpWinners.length - 1];
      return nonTrumpWinners[0];
    }
    if (trumpWinners.length > 0) {
      const candidates = allowHighTrump ? trumpWinners : trumpWinners.filter(c => c.rank < 12 || myTrumps.length >= 3);
      if (candidates.length === 0) return null;
      if (isLastToPlay) return candidates[0];
      if (highValuePile && seat === 3) {
        const safeTrump = candidates.find(c => isSafeAgainstOpponents(state, c, playerIdx, remainingOpps));
        if (safeTrump) return safeTrump;
      }
      return candidates[0];
    }
    return null;
  };

  // Subcase A: Partner is currently winning AND holds the active streak (always 3rd seat; 4th seat is opponent)
  if (partnerWinning && partnerHoldsStreak) {
    const partnerAceBlocked = wouldTriggerAceBlock(state, settings, currentWinner.card);
    if (losingCards.length === 0) {
      const forced = (highValuePile ? pickBestWinner(true, true) : pickBestWinner(false, true)) || winningCards[0];
      return {
        card: forced,
        reason: `Every legal card beats your partner's ${cardText(currentWinner.card)}—play ${cardText(forced)} to take over the streak${highValuePile ? ' and secure the pile' : ' with minimal damage'}.`
      };
    }

    const partnerSafe = isSafeAgainstOpponents(state, currentWinner.card, playerIdx, remainingOpps);
    if (partnerSafe) {
      const duck = pickBestDiscard(state, losingCards, playerIdx);
      const msg = partnerAceBlocked
        ? `Your partner's ${cardText(currentWinner.card)} is strong and keeps their streak & lead alive under No Ace Pick-Up—play ${cardText(duck)} to duck.`
        : `Your partner's ${cardText(currentWinner.card)} looks safe to sweep! Play ${cardText(duck)} so they complete the Double Hand.`;
      return { card: duck, reason: msg };
    }

    // Partner's card is weak/vulnerable to 4th seat opponent -> protect the team's trick if worthwhile
    const coverNonTrump = nonTrumpWinners.find(c => isSafeAgainstOpponents(state, c, playerIdx, remainingOpps))
      || nonTrumpWinners[nonTrumpWinners.length - 1];
    if (coverNonTrump) {
      return {
        card: coverNonTrump,
        reason: `Your partner's ${cardText(currentWinner.card)} is vulnerable to ${PLAYER_SHORT[remainingOpps[0]]}—play ${cardText(coverNonTrump)} to secure the trick and keep the pile with your team.`
      };
    }
    if (trumpWinners.length > 0 && (highValuePile || currentWinner.card.rank <= 8)) {
      const cutCard = trumpWinners[0];
      return {
        card: cutCard,
        reason: `Your partner's ${cardText(currentWinner.card)} is exposed to ${PLAYER_SHORT[remainingOpps[0]]} with ${state.unclaimedPile} trick(s) in the pile—cut with ${cardText(cutCard)} to keep control.`
      };
    }

    const duck = pickBestDiscard(state, losingCards, playerIdx);
    return {
      card: duck,
      reason: `Let your partner hold with ${cardText(currentWinner.card)} and discard ${cardText(duck)} rather than spending scarce trumps.`
    };
  }

  // Subcase B: Opponent streak-holder is ACTUALLY winning this trick
  if (oppHoldsStreak && streakHolderWinning) {
    const oppAceBlocked = wouldTriggerAceBlock(state, settings, currentWinner.card);
    if (winningCards.length > 0) {
      if (oppAceBlocked) {
        const cheapBreak = pickBestWinner(false, highValuePile || isTrick12);
        if (cheapBreak && (cheapBreak.suit !== state.trump || highValuePile || isTrick12 || cheapBreak.rank <= 10)) {
          const costNote = (cheapBreak.suit === state.trump && cheapBreak.rank >= 12)
            ? 'takes control of the pile'
            : `breaks ${PLAYER_SHORT[state.streakPlayer]}'s streak cheaply`;
          return {
            card: cheapBreak,
            reason: `Ace Block prevents a sweep right now, and ${cardText(cheapBreak)} ${costNote}.`
          };
        }
        if (losingCards.length > 0) {
          const duck = pickBestDiscard(state, losingCards, playerIdx);
          return {
            card: duck,
            reason: `Ace Block prevents a sweep right now—save your high trump and discard ${cardText(duck)}.`
          };
        }
      } else {
        const pick = pickBestWinner(true, true) || winningCards[0];
        const urgentPick = (!isLastToPlay && nonTrumpWinners.length > 0 && !isSafeAgainstOpponents(state, pick, playerIdx, remainingOpps))
          ? nonTrumpWinners[nonTrumpWinners.length - 1]
          : pick;
        return {
          card: urgentPick,
          reason: `${PLAYER_SHORT[state.streakPlayer]} is about to sweep ${pileAfterWin} trick${pileAfterWin > 1 ? 's' : ''}! Play ${cardText(urgentPick)} to break their streak.`
        };
      }
    }
  }

  // Subcase C: Partner is currently winning (no active partner streak)
  if (partnerWinning) {
    if (losingCards.length === 0 && isLastToPlay) {
      const forced = winningCards[0];
      return {
        card: forced,
        reason: `Every legal card beats your partner's ${cardText(currentWinner.card)}—play ${cardText(forced)} to keep the lead cheaply.`
      };
    }

    const partnerSafe = isSafeAgainstOpponents(state, currentWinner.card, playerIdx, remainingOpps);
    const partnerHighNonTrump = currentWinner.card.suit !== state.trump && currentWinner.card.rank >= 12;
    const partnerStrongTrump = currentWinner.card.suit === state.trump && (currentWinner.card.rank >= 11 || partnerSafe);

    if (isLastToPlay || partnerSafe || partnerHighNonTrump || partnerStrongTrump) {
      if (losingCards.length === 0) {
        const forced = winningCards[0];
        return {
          card: forced,
          reason: `Every legal card beats your partner's ${cardText(currentWinner.card)}—play ${cardText(forced)} to keep the lead cheaply.`
        };
      }
      const duck = pickBestDiscard(state, losingCards, playerIdx);
      return { card: duck, reason: `Your partner is winning with ${cardText(currentWinner.card)}—play ${cardText(duck)} to conserve strength.` };
    }

    // 3rd seat covering Partner's weak non-trump (no cutting partner's honor!)
    if (seat === 3 && nonTrumpWinners.length > 0) {
      const cover = nonTrumpWinners.find(c => isSafeAgainstOpponents(state, c, playerIdx, remainingOpps))
        || nonTrumpWinners[nonTrumpWinners.length - 1];
      return {
        card: cover,
        reason: `Your partner's ${cardText(currentWinner.card)} is weak in 3rd seat—play ${cardText(cover)} to guard against ${PLAYER_SHORT[remainingOpps[0]]}.`
      };
    }

    // 3rd seat protecting Partner's weak trump on a non-empty pile
    if (seat === 3 && currentWinner.card.suit === state.trump && currentWinner.card.rank < 11 && trumpWinners.length > 0 && (state.unclaimedPile >= 1 || preventsLoss || preventsCourt)) {
      const overTrump = trumpWinners.find(c => isSafeAgainstOpponents(state, c, playerIdx, remainingOpps)) || trumpWinners[trumpWinners.length - 1];
      if (overTrump.rank <= 13 || state.unclaimedPile >= 2 || myTrumps.length >= 2) {
        return {
          card: overTrump,
          reason: `Your partner's low trump (${cardText(currentWinner.card)}) can be beaten—step up with ${cardText(overTrump)} to lock down the trick.`
        };
      }
    }

    if (losingCards.length === 0) {
      const forced = winningCards[0];
      return {
        card: forced,
        reason: `Every legal card beats your partner's ${cardText(currentWinner.card)}—play ${cardText(forced)} to keep the lead cheaply.`
      };
    }
    const duck = pickBestDiscard(state, losingCards, playerIdx);
    return { card: duck, reason: `Your partner is currently winning—save your high cards and trumps by playing ${cardText(duck)}.` };
  }

  // Subcase D: Trick 12 duck when no sweep is on the line so we keep a winner for Trick 13
  if (isTrick12 && state.unclaimedPile === 0 && losingCards.length > 0 && winningCards.length > 0) {
    const bestLoser = pickBestDiscard(state, losingCards, playerIdx);
    const keptCard = winningCards[0];
    if (keptCard.suit === state.trump || isBossCard(state, keptCard, playerIdx) || keptCard.rank >= 12) {
      return {
        card: bestLoser,
        reason: `Trick 12 endgame: duck with ${cardText(bestLoser)} so you keep ${cardText(keptCard)} to win Trick 13 and sweep both tricks!`
      };
    }
  }

  // Subcase E: Opponent holds streak, BUT their partner already overtook them (no sweep happens on this trick)
  const oppPartnerBrokeStreak = oppHoldsStreak && !streakHolderWinning;

  // Subcase F: Normal seat-aware winning logic
  if (winningCards.length > 0) {
    if (seat === 2) {
      // 2nd hand low: avoid cutting with trump or burning high non-boss honors on an empty pile
      if (nonTrumpWinners.length > 0) {
        const candidate = nonTrumpWinners[0];
        const expensiveEmpty = state.unclaimedPile === 0 && candidate.rank >= 12 && !isBossCard(state, candidate, playerIdx) && losingCards.length > 0;
        if (!expensiveEmpty) {
          const reason = oppPartnerBrokeStreak
            ? `${PLAYER_SHORT[currentWinner.player]} already broke ${PLAYER_SHORT[state.streakPlayer]}'s streak—play ${cardText(candidate)} to take control.`
            : `Play ${cardText(candidate)} to take control of the trick cheaply.`;
          return { card: candidate, reason };
        }
      } else if (trumpWinners.length > 0 && (highValuePile || myTrumps.length >= 4 || (state.unclaimedPile >= 1 && trumpWinners[0].rank <= 9))) {
        const cutCard = trumpWinners[0];
        const reason = oppPartnerBrokeStreak
          ? `${PLAYER_SHORT[currentWinner.player]} already broke ${PLAYER_SHORT[state.streakPlayer]}'s streak—cut with ${cardText(cutCard)} for the ${state.unclaimedPile + 1}-trick pile.`
          : `Cut with ${cardText(cutCard)} to fight for the ${state.unclaimedPile + 1}-trick pile.`;
        return { card: cutCard, reason };
      }
    } else {
      // 3rd seat high (non-trumps) / 4th seat win as cheaply as possible
      const allowHighTrump = state.unclaimedPile >= 1 || myTrumps.length >= 3 || preventsLoss || preventsCourt || isTrick12;
      const pick = pickBestWinner(true, allowHighTrump);
      if (pick) {
        const reason = oppPartnerBrokeStreak
          ? `${PLAYER_SHORT[currentWinner.player]} already broke ${PLAYER_SHORT[state.streakPlayer]}'s streak—no sweep here, so play ${cardText(pick)} to take control.`
          : (seat === 3 && pick.suit !== state.trump && pick.rank >= 12
              ? `Third hand high: play ${cardText(pick)} so the last opponent can't win cheaply.`
              : `Play ${cardText(pick)} to win this trick and build a streak.`);
        return { card: pick, reason };
      }
    }
  }

  // Subcase G: Cannot win (or chose to duck/conserve) -> Smart discard
  const discardPool = losingCards.length > 0 ? losingCards : legal;
  const discard = pickBestDiscard(state, discardPool, playerIdx);
  const discardNote = winningCards.length > 0
    ? `Conserve your stronger cards and trumps—play ${cardText(discard)}.`
    : `You can't beat ${cardText(currentWinner.card)}—discard ${cardText(discard)} while keeping honors guarded.`;
  return { card: discard, reason: discardNote };
}
