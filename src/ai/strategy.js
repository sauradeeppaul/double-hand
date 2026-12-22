import { MAX_BID, PLAYER_SHORT, RANK_LABEL, SUIT_NAME, SUIT_SYMBOL, cardText } from '../engine/constants.js?v=mxydro43';
import {
  canOpenTrump,
  evaluateTrickWinner,
  getKnownTrump,
  getLegalCards,
  getTeam,
  wouldTriggerAceBlock
} from '../engine/rules.js?v=mxydro43';
import {
  getRemainingPlayersAfter,
  hasKnownCutThreat,
  isBossCard,
  isPartnerSignaledVoid,
  isSafeAgainstOpponents,
  remainingUnseenInSuit
} from './tracker.js?v=mxydro43';
import {
  pickBestDiscard,
  pickBestLowLead,
  pickBestStreakLead,
  pickHighLowSignalCard
} from './heuristics.js?v=mxydro43';

export function decideOpenTrump(state, settings, playerIdx) {
  if (!canOpenTrump(state, playerIdx)) {
    return { open: false, reason: '' };
  }

  const fullHand = state.hands[playerIdx];
  const myTeam = getTeam(playerIdx);
  const partnerIdx = (playerIdx + 2) % 4;
  const seat = state.currentTrick.length + 1;
  const isLastToPlay = seat === 4;
  const remainingAfter = getRemainingPlayersAfter(state, playerIdx);
  const remainingOpps = remainingAfter.filter(p => getTeam(p) !== myTeam);

  // Before trump is revealed, current trick has no active trumps
  const currentWinner = evaluateTrickWinner(state.currentTrick, null, false);
  const partnerWinning = currentWinner.player === partnerIdx;
  const partnerHoldsStreak = state.streakPlayer === partnerIdx;
  const oppHoldsStreak = state.streakPlayer !== null && getTeam(state.streakPlayer) !== myTeam;
  const oppStreakWinning = oppHoldsStreak
    && currentWinner.player === state.streakPlayer
    && !wouldTriggerAceBlock(state, settings, currentWinner.card);

  // Never open trump if partner holds a streak and is safely winning (opening forces us to ruff partner!)
  if (partnerWinning && partnerHoldsStreak && isSafeAgainstOpponents(state, currentWinner.card, playerIdx, remainingOpps)) {
    return {
      open: false,
      reason: `Keep Trump hidden. Opening it could force you to cut your partner's winning streak!`
    };
  }

  // ROLE 1: THE TRUMP CALLER (knows state.trump and hiddenTrumpCard)
  if (playerIdx === state.trumpCaller) {
    const myTrumps = fullHand.filter(c => c.suit === state.trump);
    const hasHiddenCard = Boolean(state.hiddenTrumpCard && state.hiddenTrumpCard.suit === state.trump);
    if (myTrumps.length === 0 && !hasHiddenCard) {
      return {
        open: false,
        reason: `Keep Trump hidden; you have no ${SUIT_NAME[state.trump]} cards left to cut with anyway.`
      };
    }

    if (partnerWinning && (isLastToPlay || isSafeAgainstOpponents(state, currentWinner.card, playerIdx, remainingOpps) || currentWinner.card.rank >= 13)) {
      return {
        open: false,
        reason: `Your partner is winning this trick, so keep Trump hidden! Remember: staying hidden through Trick 12 wins the round automatically.`
      };
    }

    // Keeping Trump hidden through Trick 12 auto-wins the round, and nobody can sweep before reveal.
    // Only open Trump proactively mid-round if opponents are taking over with a large pile and Caller holds real trump strength.
    const bigMidGameFight = state.unclaimedPile >= 3 && state.tricksPlayed >= 3 && state.tricksPlayed <= 8 && myTrumps.length >= 2;
    if (bigMidGameFight && !partnerWinning) {
      return {
        open: true,
        reason: `Open your Hidden Trump (${SUIT_NAME[state.trump]} ${SUIT_SYMBOL[state.trump]}) to cut and seize lead control. You have strong trump depth to defend your call.`
      };
    }

    return {
      open: false,
      reason: `Keep ${SUIT_NAME[state.trump]} ${SUIT_SYMBOL[state.trump]} hidden! If it stays unrevealed through Trick 12, your team wins automatically.`
    };
  }

  // ROLE 2: DEFENDING TEAM (wants to uncover hidden trump!)
  if (myTeam !== state.callingTeam) {
    if (partnerWinning && (isLastToPlay || isSafeAgainstOpponents(state, currentWinner.card, playerIdx, remainingOpps))) {
      return {
        open: false,
        reason: `Your partner already has this trick won. Save opening Trump for a trick opponents are winning.`
      };
    }

    return {
      open: true,
      reason: `You're void in the led suit! Open Hidden Trump now to expose the Caller's Rang. Defenders cannot win if it stays hidden.`
    };
  }

  // ROLE 3: CALLER'S PARTNER (doesn't know trump; protect the Trick-12 hidden auto-win!)
  if (partnerWinning) {
    return {
      open: false,
      reason: `Your partner (the Caller) is winning. Keep their Hidden Trump secret!`
    };
  }

  return {
    open: false,
    reason: `Keep your partner's Hidden Trump secret; nobody can sweep while hidden, and staying hidden through Trick 12 wins the round!`
  };
}

export function chooseSmartCard(state, settings, playerIdx) {
  const legal = getLegalCards(state, playerIdx);
  if (legal.length === 1) {
    return { card: legal[0], reason: `${cardText(legal[0])} is your only legal card.` };
  }

  const fullHand = state.hands[playerIdx];
  const myTeam = getTeam(playerIdx);
  const partnerIdx = (playerIdx + 2) % 4;
  // Strictly respect hidden trump visibility: only active trump counts for cutting,
  // while the Caller also knows their secret suit for leading/preserving.
  const knownTrump = getKnownTrump(state, playerIdx);
  const activeTrump = state.trumpRevealed ? state.trump : null;
  const myTrumps = knownTrump ? fullHand.filter(c => c.suit === knownTrump).sort((a, b) => a.rank - b.rank) : [];
  const trumpsOut = knownTrump ? remainingUnseenInSuit(state, knownTrump, playerIdx) : 13;

  const iHoldStreak = state.streakPlayer === playerIdx;
  const partnerHoldsStreak = state.streakPlayer === partnerIdx;
  const oppHoldsStreak = state.streakPlayer !== null && getTeam(state.streakPlayer) !== myTeam;
  const isTrick12 = state.tricksPlayed === 11;

  const myTricks = state.teamTricks[myTeam];
  const oppTricks = state.teamTricks[1 - myTeam];
  const pileAfterWin = state.unclaimedPile + 1;

  const myNeeded = myTeam === state.callingTeam ? state.bid : Math.max(1, 14 - state.bid);
  const oppNeeded = myTeam === state.callingTeam ? Math.max(1, 14 - state.bid) : state.bid;
  const clinchesWin = myTricks + pileAfterWin >= myNeeded;
  const preventsLoss = oppTricks + pileAfterWin >= oppNeeded;
  const preventsCleanSweep = (state.bid === MAX_BID) || (myTricks === 0 && (oppTricks + pileAfterWin >= 13 || state.tricksPlayed >= 9));
  const highValuePile = state.unclaimedPile >= 2 || clinchesWin || preventsLoss || preventsCleanSweep;

  // CASE 1: LEADING A TRICK
  if (state.currentTrick.length === 0) {
    if (iHoldStreak) {
      return pickBestStreakLead(state, settings, legal, playerIdx);
    }

    const oppTargets = [0, 1, 2, 3].filter(p => getTeam(p) !== myTeam);

    // Trick 12 endgame: with empty pile, leading a loser keeps our stronger card for the 13th-trick sweep
    if (isTrick12 && state.unclaimedPile === 0 && legal.length === 2) {
      const ordered = [...legal].sort((a, b) => {
        const aWin = (isSafeAgainstOpponents(state, a, playerIdx, oppTargets) ? 20 : 0) + (activeTrump && a.suit === activeTrump ? 8 : 0) + a.rank;
        const bWin = (isSafeAgainstOpponents(state, b, playerIdx, oppTargets) ? 20 : 0) + (activeTrump && b.suit === activeTrump ? 8 : 0) + b.rank;
        return aWin - bWin;
      });
      if (ordered[1].rank >= 11 || (activeTrump && ordered[1].suit === activeTrump) || isBossCard(state, ordered[1], playerIdx)) {
        return {
          card: ordered[0],
          reason: `Trick 12 endgame: lead ${cardText(ordered[0])} so you keep ${cardText(ordered[1])} to win Trick 13 and sweep both tricks!`
        };
      }
    }

    // Draw trumps once revealed (or if Caller holds overwhelming 5+ trumps and no risk of losing control)
    if (state.trumpRevealed && myTrumps.length >= 4 && trumpsOut > 0) {
      const bossTrump = [...myTrumps].reverse().find(c => isBossCard(state, c, playerIdx));
      if (bossTrump) {
        return {
          card: bossTrump,
          reason: `You hold strong trump control (${myTrumps.length} trumps). Lead ${cardText(bossTrump)} to draw out opponents' trumps.`
        };
      }
      if (myTrumps.length >= 5) {
        return {
          card: myTrumps[0],
          reason: `You hold ${myTrumps.length} trumps. Lead ${cardText(myTrumps[0])} to bleed opponents' trumps.`
        };
      }
    }

    // Lead a safe side-suit Ace only if we have a follow-up plan
    const safeAces = legal.filter(c => c.rank === 14 && c.suit !== knownTrump && !hasKnownCutThreat(state, c.suit, playerIdx, oppTargets));
    const otherStrongWinners = legal.filter(c =>
      c.suit !== knownTrump && isSafeAgainstOpponents(state, c, playerIdx, oppTargets) && c.rank < 14
    ).length + (myTrumps.some(c => isBossCard(state, c, playerIdx)) ? 1 : 0);

    for (const ace of safeAces) {
      const hasKingFollow = legal.some(c => c.suit === ace.suit && c.rank === 13);
      const hasMultipleAces = safeAces.length >= 2;
      const canFollowUp = hasKingFollow || hasMultipleAces || otherStrongWinners >= 1 || (state.tricksPlayed >= 4 && myTrumps.length >= 2);
      if (canFollowUp) {
        const note = hasKingFollow
          ? ` You also hold the ${RANK_LABEL[13]}${SUIT_SYMBOL[ace.suit]} to keep the lead next trick.`
          : '';
        return {
          card: ace,
          reason: `Lead ${cardText(ace)} to keep control of the lead.${note}`
        };
      }
    }

    // Otherwise lead a smart low card:
    // - While hidden, Team A balances suits (switches away from last led suit) to prevent voids
    // - While hidden, Team B drains depleted/short suits to force voids & expose Hidden Trump
    const low = pickBestLowLead(state, legal, playerIdx);
    if (activeTrump && low.suit !== activeTrump && state.voids[partnerIdx].has(low.suit) && trumpsOut > 0 && !state.voids[partnerIdx].has(activeTrump)) {
      return { card: low, reason: `Lead ${cardText(low)}: your partner is known void in ${SUIT_NAME[low.suit]} and may cut with trump.` };
    }
    if (isPartnerSignaledVoid(state, partnerIdx, low.suit) && (!activeTrump || (low.suit !== activeTrump && trumpsOut > 0 && !state.voids[partnerIdx].has(activeTrump)))) {
      if (state.trumpRevealed || myTeam !== state.callingTeam) {
        const goal = state.trumpRevealed ? 'cut with trump' : 'open Hidden Trump';
        return {
          card: low,
          reason: `Optional read (not a rule): your partner played high-low in ${SUIT_NAME[low.suit]}, which often hints they're running out. Leading ${cardText(low)} may let them ${goal}.`
        };
      }
    }
    if (!state.trumpRevealed) {
      if (myTeam !== state.callingTeam) {
        const suitCount = fullHand.filter(c => c.suit === low.suit).length;
        if (state.lastLedSuit === low.suit) {
          return {
            card: low,
            reason: `Repeat ${SUIT_NAME[low.suit]} (${cardText(low)}) to drain that suit past 3 rounds and force a void to expose Hidden Trump!`
          };
        }
        if (suitCount <= 2 && low.rank <= 10) {
          return {
            card: low,
            reason: `Lead ${cardText(low)} from a short suit so you can run out of ${SUIT_NAME[low.suit]} and open Hidden Trump!`
          };
        }
      } else if (state.lastLedSuit && low.suit !== state.lastLedSuit) {
        return {
          card: low,
          reason: `Switch to ${SUIT_NAME[low.suit]} (${cardText(low)}) to keep suits balanced and delay voids so Hidden Trump stays secret!`
        };
      }
    }
    return { card: low, reason: `Lead ${cardText(low)} to probe the table while protecting guarded honors.` };
  }

  // CASE 2: FOLLOWING A TRICK
  // Evaluate trick winner using ONLY activeTrump (hidden trump does NOT cut!)
  const currentWinner = evaluateTrickWinner(state.currentTrick, activeTrump, Boolean(activeTrump));
  const seat = state.currentTrick.length + 1; // 2, 3, or 4
  const isLastToPlay = seat === 4;
  const partnerWinning = currentWinner.player === partnerIdx;
  const streakHolderWinning = state.streakPlayer !== null && currentWinner.player === state.streakPlayer;
  const remainingAfter = getRemainingPlayersAfter(state, playerIdx);
  const remainingOpps = remainingAfter.filter(p => getTeam(p) !== myTeam);

  // Find legal cards that can beat currentWinner right now (with current trumpRevealed state)
  const winningCards = legal.filter(c => {
    const sim = [...state.currentTrick, { player: playerIdx, card: c, trumpActive: Boolean(activeTrump) }];
    return evaluateTrickWinner(sim, activeTrump, Boolean(activeTrump)).player === playerIdx;
  }).sort((a, b) => {
    const aT = activeTrump && a.suit === activeTrump ? 1 : 0;
    const bT = activeTrump && b.suit === activeTrump ? 1 : 0;
    if (aT !== bT) return aT - bT;
    return a.rank - b.rank;
  });

  const winningSet = new Set(winningCards.map(c => c.id));
  const losingCards = legal.filter(c => !winningSet.has(c.id));
  const nonTrumpWinners = winningCards.filter(c => !activeTrump || c.suit !== activeTrump);
  const trumpWinners = activeTrump ? winningCards.filter(c => c.suit === activeTrump) : [];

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

  // Subcase A: Partner is currently winning AND holds the active streak
  if (partnerWinning && partnerHoldsStreak) {
    const partnerAceBlocked = wouldTriggerAceBlock(state, settings, currentWinner.card);
    if (losingCards.length === 0) {
      const forced = (highValuePile ? pickBestWinner(true, true) : pickBestWinner(false, true)) || winningCards[0];
      return {
        card: forced,
        reason: `Every legal card beats your partner's ${cardText(currentWinner.card)}. Play ${cardText(forced)} to take over the streak${highValuePile ? ' and secure the pile' : ' with minimal damage'}.`
      };
    }

    const partnerSafe = isSafeAgainstOpponents(state, currentWinner.card, playerIdx, remainingOpps);
    if (partnerSafe) {
      const duck = pickBestDiscard(state, losingCards, playerIdx);
      const msg = partnerAceBlocked
        ? `Your partner's ${cardText(currentWinner.card)} is strong and keeps their streak & lead alive under No Ace Pick-Up. Play ${cardText(duck)} to duck.`
        : `Your partner's ${cardText(currentWinner.card)} looks safe to sweep! Play ${cardText(duck)} so they complete the Double Hand.`;
      return { card: duck, reason: msg };
    }

    const coverNonTrump = nonTrumpWinners.find(c => isSafeAgainstOpponents(state, c, playerIdx, remainingOpps))
      || nonTrumpWinners[nonTrumpWinners.length - 1];
    if (coverNonTrump) {
      return {
        card: coverNonTrump,
        reason: `Your partner's ${cardText(currentWinner.card)} is vulnerable to ${PLAYER_SHORT[remainingOpps[0]]}. Play ${cardText(coverNonTrump)} to secure the trick and keep the pile with your team.`
      };
    }
    if (trumpWinners.length > 0 && (highValuePile || currentWinner.card.rank <= 8)) {
      const cutCard = trumpWinners[0];
      return {
        card: cutCard,
        reason: `Your partner's ${cardText(currentWinner.card)} is exposed to ${PLAYER_SHORT[remainingOpps[0]]} with ${state.unclaimedPile} trick(s) in the pile. Cut with ${cardText(cutCard)} to keep control.`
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
        if (cheapBreak && (cheapBreak.suit !== activeTrump || highValuePile || isTrick12 || cheapBreak.rank <= 10)) {
          const costNote = (activeTrump && cheapBreak.suit === activeTrump && cheapBreak.rank >= 12)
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
            reason: `Ace Block prevents a sweep right now. Save your high trump and discard ${cardText(duck)}.`
          };
        }
      } else {
        const pick = pickBestWinner(true, true) || winningCards[0];
        const urgentPick = (!isLastToPlay && nonTrumpWinners.length > 0 && !isSafeAgainstOpponents(state, pick, playerIdx, remainingOpps))
          ? nonTrumpWinners[nonTrumpWinners.length - 1]
          : pick;
        return {
          card: urgentPick,
          reason: state.trumpRevealed
            ? `${PLAYER_SHORT[state.streakPlayer]} is about to sweep ${pileAfterWin} trick${pileAfterWin > 1 ? 's' : ''}! Play ${cardText(urgentPick)} to break their streak.`
            : `${PLAYER_SHORT[state.streakPlayer]} already leads the streak. Play ${cardText(urgentPick)} to take control of the lead and choose the next suit!`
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
        reason: `Every legal card beats your partner's ${cardText(currentWinner.card)}. Play ${cardText(forced)} to keep the lead cheaply.`
      };
    }

    const partnerSafe = isSafeAgainstOpponents(state, currentWinner.card, playerIdx, remainingOpps);
    const partnerHighNonTrump = (!activeTrump || currentWinner.card.suit !== activeTrump) && currentWinner.card.rank >= 12;
    const partnerStrongTrump = Boolean(activeTrump) && currentWinner.card.suit === activeTrump && (currentWinner.card.rank >= 11 || partnerSafe);

    if (isLastToPlay || partnerSafe || partnerHighNonTrump || partnerStrongTrump) {
      if (losingCards.length === 0) {
        const forced = winningCards[0];
        return {
          card: forced,
          reason: `Every legal card beats your partner's ${cardText(currentWinner.card)}. Play ${cardText(forced)} to keep the lead cheaply.`
        };
      }
      const signal = pickHighLowSignalCard(state, losingCards, playerIdx);
      if (signal) return signal;
      const duck = pickBestDiscard(state, losingCards, playerIdx);
      return { card: duck, reason: `Your partner is winning with ${cardText(currentWinner.card)}. Play ${cardText(duck)} to conserve strength.` };
    }

    if (seat === 3 && nonTrumpWinners.length > 0) {
      const cover = nonTrumpWinners.find(c => isSafeAgainstOpponents(state, c, playerIdx, remainingOpps))
        || nonTrumpWinners[nonTrumpWinners.length - 1];
      return {
        card: cover,
        reason: `Your partner's ${cardText(currentWinner.card)} is weak in 3rd seat. Play ${cardText(cover)} to guard against ${PLAYER_SHORT[remainingOpps[0]]}.`
      };
    }

    if (seat === 3 && activeTrump && currentWinner.card.suit === activeTrump && currentWinner.card.rank < 11 && trumpWinners.length > 0 && (state.unclaimedPile >= 1 || preventsLoss || preventsCleanSweep)) {
      const overTrump = trumpWinners.find(c => isSafeAgainstOpponents(state, c, playerIdx, remainingOpps)) || trumpWinners[trumpWinners.length - 1];
      if (overTrump.rank <= 13 || state.unclaimedPile >= 2 || myTrumps.length >= 2) {
        return {
          card: overTrump,
          reason: `Your partner's low trump (${cardText(currentWinner.card)}) can be beaten. Step up with ${cardText(overTrump)} to lock down the trick.`
        };
      }
    }

    if (losingCards.length === 0) {
      const forced = winningCards[0];
      return {
        card: forced,
        reason: `Every legal card beats your partner's ${cardText(currentWinner.card)}. Play ${cardText(forced)} to keep the lead cheaply.`
      };
    }
    const duck = pickBestDiscard(state, losingCards, playerIdx);
    return { card: duck, reason: `Your partner is currently winning. Save your high cards and trumps by playing ${cardText(duck)}.` };
  }

  // Subcase D: Trick 12 duck when no sweep is on the line so we keep a winner for Trick 13
  if (isTrick12 && state.unclaimedPile === 0 && losingCards.length > 0 && winningCards.length > 0) {
    const bestLoser = pickBestDiscard(state, losingCards, playerIdx);
    const keptCard = winningCards[0];
    if ((activeTrump && keptCard.suit === activeTrump) || isBossCard(state, keptCard, playerIdx) || keptCard.rank >= 12) {
      return {
        card: bestLoser,
        reason: `Trick 12 endgame: duck with ${cardText(bestLoser)} so you keep ${cardText(keptCard)} to win Trick 13 and sweep both tricks!`
      };
    }
  }

  // Subcase E: Opponent holds streak, BUT their partner already overtook them
  const oppPartnerBrokeStreak = oppHoldsStreak && !streakHolderWinning;

  // Subcase F: Normal seat-aware winning logic
  if (winningCards.length > 0) {
    if (seat === 2) {
      if (nonTrumpWinners.length > 0) {
        const candidate = nonTrumpWinners[0];
        const expensiveEmpty = state.unclaimedPile === 0 && candidate.rank >= 12 && !isBossCard(state, candidate, playerIdx) && losingCards.length > 0;
        if (!expensiveEmpty) {
          const reason = oppPartnerBrokeStreak
            ? `${PLAYER_SHORT[currentWinner.player]} already broke ${PLAYER_SHORT[state.streakPlayer]}'s streak. Play ${cardText(candidate)} to take control.`
            : `Play ${cardText(candidate)} to take control of the trick cheaply.`;
          return { card: candidate, reason };
        }
      } else if (trumpWinners.length > 0 && (highValuePile || myTrumps.length >= 4 || (state.unclaimedPile >= 1 && trumpWinners[0].rank <= 9) || state.mustPlayTrumpPlayer === playerIdx)) {
        const cutCard = trumpWinners[0];
        const reason = oppPartnerBrokeStreak
          ? `${PLAYER_SHORT[currentWinner.player]} already broke ${PLAYER_SHORT[state.streakPlayer]}'s streak. Cut with ${cardText(cutCard)} for the ${state.unclaimedPile + 1}-trick pile.`
          : `Cut with ${cardText(cutCard)} to fight for the ${state.unclaimedPile + 1}-trick pile.`;
        return { card: cutCard, reason };
      }
    } else {
      const allowHighTrump = state.unclaimedPile >= 1 || myTrumps.length >= 3 || preventsLoss || preventsCleanSweep || isTrick12 || state.mustPlayTrumpPlayer === playerIdx;
      const pick = pickBestWinner(true, allowHighTrump);
      if (pick) {
        const reason = oppPartnerBrokeStreak
          ? `${PLAYER_SHORT[currentWinner.player]} already broke ${PLAYER_SHORT[state.streakPlayer]}'s streak. No sweep here, so play ${cardText(pick)} to take control.`
          : (seat === 3 && (!activeTrump || pick.suit !== activeTrump) && pick.rank >= 12
              ? `Third hand high: play ${cardText(pick)} so the last opponent can't win cheaply.`
              : `Play ${cardText(pick)} to win this trick and build a streak.`);
        return { card: pick, reason };
      }
    }
  }

  // Subcase G: Cannot win (or chose to duck/conserve) -> Optional high-low signal or smart discard
  if (winningCards.length === 0) {
    const signal = pickHighLowSignalCard(state, losingCards, playerIdx);
    if (signal) return signal;
  }
  const discardPool = losingCards.length > 0 ? losingCards : legal;
  const discard = pickBestDiscard(state, discardPool, playerIdx);
  const discardNote = winningCards.length > 0
    ? `Conserve your stronger cards. Play ${cardText(discard)}.`
    : `You can't beat ${cardText(currentWinner.card)}. Discard ${cardText(discard)} while keeping honors guarded.`;
  return { card: discard, reason: discardNote };
}
