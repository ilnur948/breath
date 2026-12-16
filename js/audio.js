let actx = null;

function ensureCtx() {
  if (!actx) {
    try {
      actx = new (window.AudioContext || window.webkitAudioContext)();
    } catch (e) { return null; }
  }
  if (actx.state === "suspended") actx.resume().catch(() => {});
  return actx;
}

/**
 * type: "inhale" | "exhale" | "hold" | "finish" | "click"
 */
export function beep(type, enabled) {
  if (!enabled) return;
  const ctx = ensureCtx();
  if (!ctx) return;

  const map = {
    inhale: { f: 520, d: 0.32, g: 0.16 },
    exhale: { f: 320, d: 0.40, g: 0.16 },
    hold:   { f: 440, d: 0.28, g: 0.12 },
    finish: { f: 660, d: 0.55, g: 0.20 },
    click:  { f: 480, d: 0.10, g: 0.08 }
  };
  const { f, d, g } = map[type] || map.hold;

  try {
    const o = ctx.createOscillator();
    const gain = ctx.createGain();
    o.frequency.value = f;
    o.type = "sine";
    const t0 = ctx.currentTime;
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(g, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + d);
    o.connect(gain);
    gain.connect(ctx.destination);
    o.start(t0);
    o.stop(t0 + d + 0.02);
  } catch (e) { /* ignore */ }
}

export function vibro(pattern, enabled) {
  if (enabled && navigator.vibrate) {
    try { navigator.vibrate(pattern); } catch (e) {}
  }
}
