/** Мелкие UI-хелперы: toast, форматирование, тема, safe-area */

let toastTimer = null;

export function toast(msg, duration = 2200) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), duration);
}

export function fmt(sec) {
  sec = Math.max(0, Math.floor(sec));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m + ":" + (s < 10 ? "0" : "") + s;
}

export function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

/* ---------- Тема ---------- */
const THEME_KEY = "breath_theme";

export function getTheme() {
  try { return localStorage.getItem(THEME_KEY) || "auto"; } catch (e) { return "auto"; }
}

export function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === "auto") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", theme);

  const btn = document.getElementById("btnTheme");
  if (btn) {
    btn.textContent = theme === "dark" ? "🌙" : theme === "light" ? "☀️" : "🌗";
    btn.title = theme === "auto" ? "Тема: авто" : theme === "dark" ? "Тема: тёмная" : "Тема: светлая";
  }
  try { localStorage.setItem(THEME_KEY, theme); } catch (e) {}
}

export function cycleTheme() {
  const cur = getTheme();
  const next = cur === "auto" ? "dark" : cur === "dark" ? "light" : "auto";
  applyTheme(next);
  toast(next === "auto" ? "Тема: авто" : next === "dark" ? "Тёмная тема" : "Светлая тема", 1200);
}
