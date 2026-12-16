import { t } from './i18n.js';
import { VERSION } from './version.js';
import { MeditationTimer } from './timer.js';
import { getSettings, setSetting } from './storage.js';
import {
  showScreen, renderPresets, fmtClock, onClearHistory, PRESETS,
} from './ui.js';

let settings = null;
let selectedMinutes = 10;
let swRegistration = null;

const $ = (id) => document.getElementById(id);

const els = {
  presets: $('presets'),
  customMin: $('custom-min'),
  startBtn: $('start-btn'),
  clock: $('session-clock'),
  sessionLabel: $('session-label'),
  pauseBtn: $('pause-btn'),
  stopBtn: $('stop-btn'),
  appVersion: $('app-version'),
  iosNote: $('ios-note'),
  updateBanner: $('update-banner'),
  updateText: $('update-text'),
  updateBtn: $('update-btn'),
  checkUpdateBtn: $('check-update-btn'),
};

/* ---------- Тема ---------- */

function applyTheme(mode) {
  const html = document.documentElement;
  if (mode === 'system') html.removeAttribute('data-theme');
  else html.setAttribute('data-theme', mode);
}

/* ---------- Таймер ---------- */

const timer = new MeditationTimer({
  onTick: ({ remaining }) => {
    if (els.clock) els.clock.textContent = fmtClock(remaining);
  },
  onFinish: () => {
    document.body.classList.remove('session-active');
    showScreen('timer');
  },
  onStateChange: (state) => {
    if (state === 'running' || state === 'paused') {
      document.body.classList.add('session-active');
      showScreen('session');
      if (els.sessionLabel) {
        els.sessionLabel.textContent = state === 'paused' ? t.sessionLabelPaused : t.sessionLabel;
      }
      if (els.pauseBtn) {
        els.pauseBtn.textContent = state === 'paused' ? t.resume : t.pause;
      }
    } else {
      document.body.classList.remove('session-active');
    }
  },
});

function isSessionActive() {
  return timer.state === 'running' || timer.state === 'paused';
}

/* ---------- Запуск сессии ---------- */

function startSession() {
  const custom = Number(els.customMin?.value);
  const minutes = custom > 0 ? custom : selectedMinutes;
  if (!minutes || minutes < 1) return;

  setSetting('lastDuration', minutes).catch(() => {});
  if (els.clock) els.clock.textContent = fmtClock(minutes * 60_000);
  timer.setSettings(settings);
  timer.start(minutes);
}

function pauseOrResume() {
  if (timer.state === 'running') timer.pause();
  else if (timer.state === 'paused') timer.resume();
}

function stopSession() {
  timer.stop(true);
}

/* ---------- Настройки ---------- */

function bindSettings() {
  const sSound = $('set-sound');
  const sVib = $('set-vibration');
  const sInt = $('set-interval');
  const sTheme = $('set-theme');

  if (!sSound || !sVib || !sInt || !sTheme) {
    console.warn('Настройки: не все элементы найдены', { sSound, sVib, sInt, sTheme });
    return;
  }

  sSound.checked = settings.sound;
  sVib.checked = settings.vibration;
  sInt.value = String(settings.interval);
  sTheme.value = settings.theme;

  sSound.addEventListener('change', () => {
    settings.sound = sSound.checked;
    setSetting('sound', settings.sound);
    timer.setSettings(settings);
  });
  sVib.addEventListener('change', () => {
    settings.vibration = sVib.checked;
    setSetting('vibration', settings.vibration);
    timer.setSettings(settings);
  });
  sInt.addEventListener('change', () => {
    settings.interval = Number(sInt.value);
    setSetting('interval', settings.interval);
    timer.setSettings(settings);
  });
  sTheme.addEventListener('change', () => {
    settings.theme = sTheme.value;
    setSetting('theme', settings.theme);
    applyTheme(settings.theme);
  });
}

/* ---------- Отключение зума ---------- */

function disableZoomGestures() {
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((ev) => {
    document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
  });

  document.addEventListener('wheel', (e) => {
    if (e.ctrlKey) e.preventDefault();
  }, { passive: false });

  let lastTouchEnd = 0;
  document.addEventListener('touchend', (e) => {
    const now = Date.now();
    if (now - lastTouchEnd <= 300) e.preventDefault();
    lastTouchEnd = now;
  }, { passive: false });
}

/* ---------- Service Worker и обновления ---------- */

function showUpdateBanner() {
  if (els.updateBanner) els.updateBanner.hidden = false;
}

function hideUpdateBanner() {
  if (els.updateBanner) els.updateBanner.hidden = true;
}

function setupServiceWorker() {
  if (!('serviceWorker' in navigator)) return;

  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });

  navigator.serviceWorker.register('./sw.js').then((reg) => {
    swRegistration = reg;

    if (reg.waiting) showUpdateBanner();

    reg.addEventListener('updatefound', () => {
      const newWorker = reg.installing;
      if (!newWorker) return;
      newWorker.addEventListener('statechange', () => {
        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
          showUpdateBanner();
        }
      });
    });
  }).catch((e) => console.warn('SW register failed', e));

  if (els.updateBtn) {
    els.updateBtn.addEventListener('click', () => {
      const waiting = swRegistration && swRegistration.waiting;
      if (waiting) waiting.postMessage({ type: 'SKIP_WAITING' });
      hideUpdateBanner();
    });
  }
}

async function checkForUpdates() {
  if (!swRegistration) {
    if (els.checkUpdateBtn) els.checkUpdateBtn.textContent = t.updateFailed;
    setTimeout(() => {
      if (els.checkUpdateBtn) els.checkUpdateBtn.textContent = t.checkUpdate;
    }, 2000);
    return;
  }

  if (els.checkUpdateBtn) {
    els.checkUpdateBtn.disabled = true;
    els.checkUpdateBtn.textContent = t.checkingUpdate;
  }

  try {
    await swRegistration.update();
    await new Promise((r) => setTimeout(r, 600));

    if (swRegistration.waiting) {
      showUpdateBanner();
      if (els.checkUpdateBtn) els.checkUpdateBtn.textContent = t.updateAvailable;
    } else {
      if (els.checkUpdateBtn) els.checkUpdateBtn.textContent = t.upToDate;
    }
  } catch {
    if (els.checkUpdateBtn) els.checkUpdateBtn.textContent = t.updateFailed;
  }

  setTimeout(() => {
    if (els.checkUpdateBtn) {
      els.checkUpdateBtn.disabled = false;
      els.checkUpdateBtn.textContent = t.checkUpdate;
    }
  }, 2500);
}

/* ---------- Инициализация ---------- */

async function init() {
  // Защита: если критичные элементы не найдены — не падаем молча
  const critical = ['presets', 'start-btn', 'session-clock', 'pause-btn', 'stop-btn'];
  const missing = critical.filter((id) => !$(id));
  if (missing.length) {
    console.error('Не найдены критичные элементы:', missing);
    // всё равно пытаемся продолжить — вдруг это старая разметка
  }

  if (els.appVersion) els.appVersion.textContent = `Версия ${VERSION}`;

  try {
    settings = await getSettings();
  } catch {
    settings = { sound: true, vibration: true, interval: 0, theme: 'system', lastDuration: 10 };
  }

  applyTheme(settings.theme);
  selectedMinutes = settings.lastDuration || 10;

  if (els.presets) {
    renderPresets(els.presets, selectedMinutes, (min) => {
      selectedMinutes = min;
      if (els.customMin) els.customMin.value = '';
    });
  }

  if (els.customMin && !PRESETS.includes(selectedMinutes)) {
    els.customMin.value = selectedMinutes;
  }

  if (els.customMin) {
    els.customMin.addEventListener('input', () => {
      if (els.customMin.value) {
        els.presets?.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('active'));
      } else {
        els.presets?.querySelectorAll('.preset-btn').forEach((b) => {
          b.classList.toggle('active', Number(b.dataset.min) === selectedMinutes);
        });
      }
    });
  }

  bindSettings();
  timer.setSettings(settings);

  if (els.startBtn) els.startBtn.addEventListener('click', startSession);
  if (els.pauseBtn) els.pauseBtn.addEventListener('click', pauseOrResume);
  if (els.stopBtn) els.stopBtn.addEventListener('click', stopSession);
  if (els.checkUpdateBtn) els.checkUpdateBtn.addEventListener('click', checkForUpdates);

  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => showScreen(tab.dataset.nav));
  });

  const clearBtn = $('clear-history-btn');
  if (clearBtn) clearBtn.addEventListener('click', onClearHistory);

  window.addEventListener('beforeunload', (e) => {
    if (isSessionActive()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches
    || window.navigator.standalone;
  if (isIOS && !isStandalone && els.iosNote) els.iosNote.hidden = false;

  disableZoomGestures();
  setupServiceWorker();
  showScreen('timer');
}

init();
