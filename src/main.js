import { createSettings, createState } from './engine/state.js';
import { createScheduler } from './game/scheduler.js';
import { createGameController } from './game/controller.js';
import { createUI } from './ui/feedback.js';
import { bindUIEvents } from './ui/events.js';

function initApp() {
  const settings = createSettings();
  const state = createState();
  const scheduler = createScheduler(() => settings.speed);
  const ui = createUI(scheduler);
  const controller = createGameController({ state, settings, scheduler, ui });

  bindUIEvents({ controller, ui });
  controller.startNewMatch();
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', initApp, { once: true });
} else {
  initApp();
}
