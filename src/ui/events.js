export function bindUIEvents({ controller, ui }, doc = document) {
  doc.getElementById('btn-coach').addEventListener('click', () => controller.toggleCoachMode(true));
  const hideCoachBtn = doc.getElementById('btn-coach-hide');
  if (hideCoachBtn) {
    hideCoachBtn.addEventListener('click', () => controller.setCoachMode(false, true));
  }

  doc.getElementById('btn-hint').addEventListener('click', () => controller.requestHint());
  doc.getElementById('btn-rules').addEventListener('click', () => ui.openModal('modal-rules'));
  doc.getElementById('btn-settings').addEventListener('click', () => ui.openModal('modal-settings'));
  doc.getElementById('btn-new-match').addEventListener('click', () => controller.startNewMatch());
  doc.getElementById('btn-next-round').addEventListener('click', () => controller.startNextRound());

  const optNewMatchBtn = doc.getElementById('btn-options-new-match');
  if (optNewMatchBtn) {
    optNewMatchBtn.addEventListener('click', () => controller.startNewMatch());
  }

  for (const btn of doc.querySelectorAll('[data-bid-amount]')) {
    btn.addEventListener('click', () => controller.submitBid(Number(btn.dataset.bidAmount)));
  }
  const passBtn = doc.getElementById('btn-bid-pass');
  if (passBtn) {
    passBtn.addEventListener('click', () => controller.passBid());
  }

  const hideRecBtn = doc.getElementById('btn-hide-recommended');
  if (hideRecBtn) {
    hideRecBtn.addEventListener('click', () => controller.hideRecommendedTrumpCard());
  }

  for (const btn of doc.querySelectorAll('[data-trump-suit]')) {
    btn.addEventListener('click', () => controller.selectTrump(btn.dataset.trumpSuit));
  }

  const call13Btn = doc.getElementById('btn-call-13');
  if (call13Btn) {
    call13Btn.addEventListener('click', () => controller.callCleanSweep13());
  }
  const skip13Btn = doc.getElementById('btn-skip-13');
  if (skip13Btn) {
    skip13Btn.addEventListener('click', () => controller.declineCleanSweep13());
  }

  const openTrumpBtn = doc.getElementById('btn-open-trump');
  if (openTrumpBtn) {
    openTrumpBtn.addEventListener('click', () => controller.openTrump(0));
  }

  for (const btn of doc.querySelectorAll('[data-close-modal]')) {
    btn.addEventListener('click', () => ui.closeModal(btn.dataset.closeModal));
  }

  const readAndApplySettings = () => {
    const coachEl = doc.getElementById('opt-coach-mode');
    const targetEl = doc.getElementById('opt-target-score');
    controller.updateSettings({
      coachMode: coachEl ? coachEl.checked : undefined,
      targetScore: targetEl ? Number(targetEl.value) : undefined,
      noAcePickup: doc.getElementById('opt-no-ace-pickup').checked,
      direction: doc.getElementById('opt-direction').value,
      speed: doc.getElementById('opt-speed').value
    });
  };

  const coachOpt = doc.getElementById('opt-coach-mode');
  if (coachOpt) coachOpt.addEventListener('change', readAndApplySettings);
  const targetOpt = doc.getElementById('opt-target-score');
  if (targetOpt) targetOpt.addEventListener('change', readAndApplySettings);
  doc.getElementById('opt-no-ace-pickup').addEventListener('change', readAndApplySettings);
  doc.getElementById('opt-direction').addEventListener('change', readAndApplySettings);
  doc.getElementById('opt-speed').addEventListener('change', readAndApplySettings);

  doc.getElementById('player-hand').addEventListener('click', (event) => {
    const cardEl = event.target.closest('.playing-card[data-card-id]');
    if (!cardEl) return;
    controller.onHandCardClick(cardEl.dataset.cardId);
  });
}
