import { PRACTICES, PHASE_TEXT } from "./practices.js";
import { SessionEngine } from "./engine.js";
import { beep, vibro } from "./audio.js";
import { toast, fmt, clamp, getTheme, applyTheme, cycleTheme } from "./ui.js";
import { initPWA, checkForUpdates, applyUpdate, promptInstall } from "./pwa.js";

/* ============================================================
   Состояние
   ============================================================ */
let current = "wimhof";
let settings = {};
let engine = null;
let wakeLock = null;

const SETTINGS_KEY = "breath_settings_v2";

/* ============================================================
   DOM
   ============================================================ */
const $ = (id) => document.getElementById(id);

const tabsEl       = $("tabs");
const ring         = $("ring");
const ringWrap     = $("ringWrap");
const ringTouch    = $("ringTouch");
const phaseLabel   = $("phaseLabel");
const counterEl    = $("counter");
const hintEl       = $("hint");
const dotsEl       = $("roundDots");
const statCycle    = $("statCycle");
const statTime     = $("statTime");
const statLeft     = $("statLeft");
const progressBar  = $("progressBar");
const btnStart     = $("btnStart");
const btnPause     = $("btnPause");
const btnStop      = $("btnStop");
const cfgArea      = $("cfgArea");
const descEl       = $("desc");
const subtitle     = $("subtitle");
const optSound     = $("optSound");
const optVibro     = $("optVibro");
const optWake      = $("optWake");
const btnTheme     = $("btnTheme");
const btnCheckUpdate = $("btnCheckUpdate");
const btnApplyUpdate = $("btnApplyUpdate");
const updateRow    = $("updateRow");
const installRow   = $("installRow");
const btnInstall   = $("btnInstall");
const netStatus    = $("netStatus");

/* ============================================================
   Настройки
   ============================================================ */
function loadSettings() {
  try {
    settings = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
  } catch (e) { settings = {}; }
  if (typeof settings.sound !== "boolean") settings.sound = true;
  if (typeof settings.vibro !== "boolean") settings.vibro = true;
  if (typeof settings.wake  !== "boolean") settings.wake  = true;
  if (!settings.practices) settings.practices = {};
}

function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {}
}

function cfgVal(id) {
  const p = PRACTICES[id];
  const s = settings.practices[id] || {};
  return Object.assign({}, p.cfg, s);
}

/* ============================================================
   Вкладки
   ============================================================ */
function renderTabs() {
  tabsEl.innerHTML = "";
  Object.keys(PRACTICES).forEach((id) => {
    const b = document.createElement("button");
    b.className = "tab" + (id === current ? " active" : "");
    b.textContent = PRACTICES[id].name;
    b.dataset.practice = id;
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", id === current ? "true" : "false");
    tabsEl.appendChild(b);
  });
}

tabsEl.addEventListener("click", (e) => {
  const btn = e.target.closest("button.tab");
  if (!btn) return;
  if (engine && engine.running) stopSession();
  current = btn.dataset.practice;
  renderTabs();
  renderSettings();
  renderDesc();
  resetUI();
  beep("click", optSound.checked);
});

/* ============================================================
   Настройки практики
   ============================================================ */
function renderSettings() {
  const p = PRACTICES[current];
  cfgArea.innerHTML = "";
  p.cfgDefs.forEach((d) => {
    const row = document.createElement("div");
    row.className = "row";

    const lab = document.createElement("label");
    lab.textContent = d.label;
    lab.htmlFor = "cfg_" + d.key;

    const inp = document.createElement("input");
    inp.type = "number";
    inp.id = "cfg_" + d.key;
    inp.min = String(d.min ?? 1);
    inp.max = String(d.max ?? 600);
    inp.value = String(cfgVal(current)[d.key]);

    inp.addEventListener("change", () => {
      let v = parseInt(inp.value, 10);
      if (isNaN(v)) v = d.min ?? 1;
      v = clamp(v, d.min ?? 1, d.max ?? 600);
      inp.value = String(v);
      settings.practices[current] = settings.practices[current] || {};
      settings.practices[current][d.key] = v;
      saveSettings();
    });

    row.appendChild(lab);
    row.appendChild(inp);
    cfgArea.appendChild(row);
  });
}

function renderDesc() {
  descEl.innerHTML = PRACTICES[current].desc;
  subtitle.textContent = PRACTICES[current].name;
  const c = PRACTICES[current].color;
  ring.style.background = `radial-gradient(circle, ${c}, ${c}55)`;
  ring.style.boxShadow = `0 0 40px ${c}88`;
}

/* ============================================================
   UI-сброс
   ============================================================ */
function resetUI() {
  phaseLabel.textContent = "Готовы?";
  counterEl.textContent = "";
  hintEl.textContent = "Нажмите «Начать»";
  dotsEl.innerHTML = "";
  statCycle.textContent = "0";
  statTime.textContent = "0:00";
  statLeft.textContent = "—";
  ring.style.transform = "scale(1)";
  ringTouch.classList.remove("visible");
  progressBar.classList.remove("active");
  progressBar.style.width = "0%";
  btnStart.disabled = false;
  btnPause.disabled = true;
  btnStop.disabled = true;
  btnPause.textContent = "Пауза";
}

/* ============================================================
   Очередь фаз
   ============================================================ */
function buildQueue() {
  const p = PRACTICES[current];
  const queue = [];
  let totalCycles = 0;

  if (p.engine === "wimhof") {
    const c = cfgVal(current);
    totalCycles = c.rounds;
    queue.push(["prep", 3, "Сядьте удобно. Дышите спокойно.", 0]);
    for (let r = 0; r < c.rounds; r++) {
      queue.push(["breath", c.breaths, "Мощно: вдох полностью, выдох расслабленно", r + 1]);
      queue.push(["holdEmpty", -1, "Выдохните и держите без воздуха. Коснитесь круга, когда захотите вдохнуть", r + 1]);
      queue.push(["inhale", 2, "Глубокий вдох", r + 1]);
      queue.push(["holdFull", c.holdFull, "Держите на вдохе", r + 1]);
      if (r < c.rounds - 1) queue.push(["rest", c.rest, "Восстановите дыхание", r + 1]);
    }
  } else {
    const c = cfgVal(current);
    totalCycles = (current === "coherent") ? c.minutes * 6 : c.cycles;
    for (let i = 0; i < totalCycles; i++) {
      p.phases.forEach((ph) => {
        queue.push([ph[0], ph[1], null, i + 1]);
      });
    }
  }

  return { queue, totalCycles };
}

/* ============================================================
   Dots
   ============================================================ */
function renderDots(totalCycles, currentRound) {
  dotsEl.innerHTML = "";
  if (totalCycles > 0 && totalCycles <= 20) {
    for (let i = 0; i < totalCycles; i++) {
      const d = document.createElement("div");
      const r = i + 1;
      d.className = "dot" + (r < currentRound ? " done" : r === currentRound ? " current" : "");
      dotsEl.appendChild(d);
    }
  }
}

/* ============================================================
   Wake Lock
   ============================================================ */
async function requestWakeLock() {
  if (!settings.wake) return;
  if (!("wakeLock" in navigator)) return;
  try {
    wakeLock = await navigator.wakeLock.request("screen");
    wakeLock.addEventListener("release", () => { wakeLock = null; });
  } catch (e) { /* ignore */ }
}

function releaseWakeLock() {
  if (wakeLock) {
    wakeLock.release().catch(() => {});
    wakeLock = null;
  }
}

/* ============================================================
   Сессия
   ============================================================ */
let totalCycles = 0;
let totalDuration = 0; // секунд (оценка)
let breathCount = 0;

function estimateDuration(queue) {
  let t = 0;
  queue.forEach(([key, dur]) => {
    if (key === "breath") t += dur * 3.5;
    else if (dur > 0) t += dur;
    else t += 15; // holdEmpty — грубая оценка
  });
  return t;
}

function startSession() {
  if (engine && engine.running) return;

  const { queue, totalCycles: tc } = buildQueue();
  totalCycles = tc;
  totalDuration = estimateDuration(queue);
  breathCount = 0;

  engine = new SessionEngine({
    onPhase: handlePhase,
    onTick: handleTick,
    onFinish: handleFinish
  });
  engine.load(queue);

  btnStart.disabled = true;
  btnPause.disabled = false;
  btnStop.disabled = false;
  btnPause.textContent = "Пауза";
  progressBar.classList.add("active");

  requestWakeLock();
  engine.start();
}

function handlePhase({ key, dur, hint, round }) {
  phaseLabel.textContent = PHASE_TEXT[key] || key;
  hintEl.textContent = hint || "";

  // dots
  renderDots(totalCycles, round || 1);
  statCycle.textContent = String(round || 0);

  // ring touch hint
  ringTouch.classList.toggle("visible", key === "holdEmpty");

  // звук/вибрация
  if (key === "inhale" || key === "inhale2") beep("inhale", optSound.checked);
  else if (key === "exhale") beep("exhale", optSound.checked);
  else if (key === "hold" || key === "holdFull" || key === "holdEmpty") beep("hold", optSound.checked);
  else if (key === "breath") beep("inhale", optSound.checked);

  if (key === "exhale") vibro(60, optVibro.checked);
  else if (key === "holdEmpty") vibro([40, 40, 40], optVibro.checked);

  if (key === "breath") {
    breathCount = 0;
    counterEl.textContent = "0";
  }
  if (key === "prep") {
    counterEl.textContent = String(dur);
  }
  if (key === "holdEmpty") {
    counterEl.textContent = "0:00";
  }
}

function handleTick({ key, elapsed, dur, now }) {
  // общее время
  statTime.textContent = fmt(engine.elapsedTotal());

  // прогресс
  const total = engine.elapsedTotal();
  if (totalDuration > 0) {
    const pct = Math.min(100, (total / totalDuration) * 100);
    progressBar.style.width = pct + "%";
    const left = Math.max(0, totalDuration - total);
    statLeft.textContent = fmt(left);
  }

  // счётчик
  if (key === "breath") {
    const perBreath = 3.5;
    const n = Math.min(Math.floor(elapsed / perBreath) + 1, dur);
    breathCount = n;
    counterEl.textContent = String(n);

    // анимация кольца: 40% вдох, 60% выдох
    const frac = (elapsed % perBreath) / perBreath;
    const scale = frac < 0.4
      ? 0.55 + 0.45 * (frac / 0.4)
      : 1.0 - 0.45 * ((frac - 0.4) / 0.6);
    setScale(scale);

    if (elapsed >= dur * perBreath) {
      engine.finishBreath();
    }
    return;
  }

  if (dur > 0) {
    const remain = Math.max(0, dur - elapsed);
    counterEl.textContent = String(Math.ceil(remain));
  } else if (key === "holdEmpty") {
    counterEl.textContent = fmt(elapsed);
  }

  // анимация кольца
  animateRing(key, elapsed, dur);
}

function animateRing(key, elapsed, dur) {
  if (key === "inhale") {
    setScale(0.55 + 0.45 * Math.min(elapsed / dur, 1));
  } else if (key === "inhale2") {
    setScale(0.98 + 0.08 * Math.min(elapsed / dur, 1));
  } else if (key === "exhale") {
    setScale(1.06 - 0.51 * Math.min(elapsed / dur, 1));
  } else if (key === "hold" || key === "holdFull" || key === "holdEmpty") {
    setScale(1 + 0.02 * Math.sin(elapsed * 2.2));
  } else if (key === "rest" || key === "prep") {
    setScale(1);
  }
}

function setScale(s) {
  ring.style.transform = `scale(${s.toFixed(3)})`;
}

function handleFinish() {
  releaseWakeLock();
  phaseLabel.textContent = "Готово!";
  counterEl.textContent = "";
  hintEl.textContent = "Отличная работа. Пара минут без счёта — и можно возвращаться к делам.";
  ring.style.transform = "scale(1)";
  ringTouch.classList.remove("visible");
  progressBar.classList.remove("active");
  progressBar.style.width = "0%";
  statLeft.textContent = "0:00";

  btnStart.disabled = false;
  btnPause.disabled = true;
  btnStop.disabled = true;

  vibro([80, 60, 80], optVibro.checked);
  beep("finish", optSound.checked);
  toast("Сессия завершена", 1800);
}

function stopSession() {
  if (engine) engine.stop();
  releaseWakeLock();
  resetUI();
}

/* ============================================================
   Кнопки
   ============================================================ */
btnStart.addEventListener("click", startSession);
btnStop.addEventListener("click", stopSession);

btnPause.addEventListener("click", () => {
  if (!engine || !engine.running) return;
  if (!engine.paused) {
    engine.pause();
    btnPause.textContent = "Продолжить";
    phaseLabel.textContent = "Пауза";
  } else {
    engine.resume();
    btnPause.textContent = "Пауза";
  }
});

/* Круг — ручной выход из holdEmpty */
ringWrap.addEventListener("click", () => {
  if (!engine || !engine.running || engine.paused) return;
  engine.skipHoldEmpty();
});

ringWrap.addEventListener("keydown", (e) => {
  if (e.code === "Space" || e.code === "Enter") {
    e.preventDefault();
    ringWrap.click();
  }
});

/* Клавиатура */
document.addEventListener("keydown", (e) => {
  const tag = (e.target && e.target.tagName) || "";
  if (tag === "INPUT" || tag === "TEXTAREA") return;

  if (e.code === "Space") {
    e.preventDefault();
    if (!engine || !engine.running) startSession();
    else btnPause.click();
  } else if (e.code === "Escape") {
    if (engine && engine.running) stopSession();
  }
});

/* beforeunload — предупреждение во время сессии */
window.addEventListener("beforeunload", (e) => {
  if (engine && engine.running) {
    e.preventDefault();
    e.returnValue = "";
  }
});

/* ============================================================
   Тема
   ============================================================ */
btnTheme.addEventListener("click", () => {
  cycleTheme();
  renderDesc(); // перекрасить кольцо под тему (цвет практики не меняется, но пусть)
});

/* ============================================================
   Настройки: свитчи
   ============================================================ */
optSound.checked = settings.sound;
optVibro.checked = settings.vibro;
optWake.checked  = settings.wake;

optSound.addEventListener("change", () => { settings.sound = optSound.checked; saveSettings(); });
optVibro.addEventListener("change", () => { settings.vibro = optVibro.checked; saveSettings(); });
optWake.addEventListener("change",  () => { settings.wake  = optWake.checked;  saveSettings(); });

/* ============================================================
   PWA
   ============================================================ */
function updateNetStatus() {
  const online = navigator.onLine;
  netStatus.textContent = online ? "Онлайн" : "Офлайн";
  netStatus.className = "net-status " + (online ? "online" : "offline");
}
window.addEventListener("online", () => { updateNetStatus(); toast("Сеть появилась"); });
window.addEventListener("offline", () => { updateNetStatus(); toast("Офлайн-режим"); });

initPWA({
  onUpdateAvailable: () => {
    updateRow.style.display = "flex";
  },
  onOfflineReady: () => {
    toast("Приложение готово к работе офлайн", 2200);
  },
  onInstallAvailable: (available = true) => {
    installRow.style.display = available ? "flex" : "none";
  }
});

btnCheckUpdate.addEventListener("click", async () => {
  btnCheckUpdate.disabled = true;
  try {
    const res = await checkForUpdates();
    if (res.offline) {
      toast("Нет сети — проверка невозможна");
    } else if (res.available) {
      updateRow.style.display = "flex";
      toast("Доступно обновление");
    } else {
      toast("У вас последняя версия");
    }
  } catch (e) {
    toast("Не удалось проверить обновления");
  } finally {
    btnCheckUpdate.disabled = false;
  }
});

btnApplyUpdate.addEventListener("click", () => {
  if (applyUpdate()) {
    toast("Применяем обновление…", 1200);
  }
});

btnInstall.addEventListener("click", async () => {
  const ok = await promptInstall();
  if (ok) {
    installRow.style.display = "none";
    toast("Приложение установлено");
  }
});

/* ============================================================
   Старт
   ============================================================ */
function init() {
  loadSettings();
  applyTheme(getTheme());
  updateNetStatus();

  renderTabs();
  renderSettings();
  renderDesc();
  resetUI();
}

init();
