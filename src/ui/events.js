export function bindUIEvents({ controller, ui }, doc = document) {
  doc.getElementById('btn-coach').addEventListener('click', () => controller.toggleCoachMode());
  doc.getElementById('btn-hint').addEventListener('click', () => controller.requestHint());
  doc.getElementById('btn-rules').addEventListener('click', () => ui.openModal('modal-rules'));
  doc.getElementById('btn-settings').addEventListener('click', () => ui.openModal('modal-settings'));
  doc.getElementById('btn-new-match').addEventListener('click', () => controller.startNewMatch());
  doc.getElementById('btn-next-round').addEventListener('click', () => controller.startNextRound());

  for (const btn of doc.querySelectorAll('[data-trump-suit]')) {
    btn.addEventListener('click', () => controller.selectTrump(btn.dataset.trumpSuit));
  }

  for (const btn of doc.querySelectorAll('[data-close-modal]')) {
    btn.addEventListener('click', () => ui.closeModal(btn.dataset.closeModal));
  }

  const readAndApplySettings = () => {
    controller.updateSettings({
      noAcePickup: doc.getElementById('opt-no-ace-pickup').checked,
      direction: doc.getElementById('opt-direction').value,
      speed: doc.getElementById('opt-speed').value
    });
  };

  doc.getElementById('opt-no-ace-pickup').addEventListener('change', readAndApplySettings);
  doc.getElementById('opt-direction').addEventListener('change', readAndApplySettings);
  doc.getElementById('opt-speed').addEventListener('change', readAndApplySettings);

  doc.getElementById('player-hand').addEventListener('click', (event) => {
    const cardEl = event.target.closest('.playing-card[data-card-id]');
    if (!cardEl) return;
    controller.playCard(0, cardEl.dataset.cardId);
  });
}
