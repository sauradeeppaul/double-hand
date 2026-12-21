import { TARGET_SCORE_OPTIONS } from './engine/constants.js?v=20261220a';
import { createSettings, createState } from './engine/state.js?v=20261220a';
import { createScheduler } from './game/scheduler.js?v=20261220a';
import { createGameController } from './game/controller.js?v=20261220a';
import { createUI } from './ui/feedback.js?v=20261220a';
import { bindUIEvents } from './ui/events.js?v=20261220a';

const STORAGE_KEY = 'doubleHandOptions_v2';

function loadSavedSettings(settings) {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (typeof parsed.coachMode === 'boolean') settings.coachMode = parsed.coachMode;
    if (typeof parsed.noAcePickup === 'boolean') settings.noAcePickup = parsed.noAcePickup;
    if (parsed.direction === 'ccw' || parsed.direction === 'cw') settings.direction = parsed.direction;
    if (parsed.speed === 'normal' || parsed.speed === 'fast') settings.speed = parsed.speed;
    if (TARGET_SCORE_OPTIONS.includes(Number(parsed.targetScore))) {
      settings.targetScore = Number(parsed.targetScore);
    }
  } catch {
    // Ignore storage access errors in restricted/private browser contexts
  }
}

function saveSettings(settings) {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        coachMode: settings.coachMode,
        targetScore: settings.targetScore,
        noAcePickup: settings.noAcePickup,
        direction: settings.direction,
        speed: settings.speed
      })
    );
  } catch {
    // Ignore storage write errors
  }
}

function syncOptionsInputs(settings, doc = document) {
  const coachEl = doc.getElementById('opt-coach-mode');
  const targetEl = doc.getElementById('opt-target-score');
  const aceEl = doc.getElementById('opt-no-ace-pickup');
  const dirEl = doc.getElementById('opt-direction');
  const speedEl = doc.getElementById('opt-speed');

  if (coachEl) coachEl.checked = Boolean(settings.coachMode);
  if (targetEl) targetEl.value = String(settings.targetScore);
  if (aceEl) aceEl.checked = Boolean(settings.noAcePickup);
  if (dirEl) dirEl.value = settings.direction;
  if (speedEl) speedEl.value = settings.speed;
}

function initApp() {
  const settings = createSettings();
  loadSavedSettings(settings);

  const state = createState();
  const scheduler = createScheduler(() => settings.speed);
  const ui = createUI(scheduler);
  const controller = createGameController({
    state,
    settings,
    scheduler,
    ui,
    onSettingsChanged: saveSettings
  });

  syncOptionsInputs(settings);
  ui.syncCoachModeUI(settings.coachMode);
  bindUIEvents({ controller, ui });
  controller.startNewMatch();
  window.__doubleHandBooted = true;
}

if (document.readyState === 'loading') {
  window.addEventListener('DOMContentLoaded', initApp, { once: true });
} else {
  initApp();
}
