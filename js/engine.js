/**
 * Единый движок сессии.
 * Никаких setTimeout для переключения фаз — только tick.
 * Это устраняет рассинхрон при паузе и двойные вызовы next().
 */
export class SessionEngine {
  constructor({ onPhase, onTick, onFinish }) {
    this.onPhase = onPhase;
    this.onTick = onTick;
    this.onFinish = onFinish;

    this.queue = [];
    this.idx = 0;
    this.running = false;
    this.paused = false;

    this.phaseStart = 0;
    this.phaseDur = 0;
    this.phaseKey = null;
    this.phaseHint = null;
    this.phaseRound = 0;

    this.startTime = 0;
    this.pausedAt = 0;
    this.interval = null;

    // спец-флаг для breath-фазы Вима Хофа
    this._breathDone = false;
  }

  load(queue) {
    this.queue = queue;
    this.idx = 0;
    this._breathDone = false;
  }

  start() {
    if (!this.queue.length) return;
    this.running = true;
    this.paused = false;
    this.startTime = performance.now();
    this.enterPhase(0);
    clearInterval(this.interval);
    this.interval = setInterval(() => this.tick(), 50);
  }

  enterPhase(i) {
    this.idx = i;
    const [key, dur, hint, round] = this.queue[i];
    this.phaseKey = key;
    this.phaseDur = dur;
    this.phaseHint = hint || null;
    this.phaseRound = round || 0;
    this.phaseStart = performance.now();
    this._breathDone = false;
    this.onPhase({
      key,
      dur,
      hint: this.phaseHint,
      round: this.phaseRound,
      index: i
    });
  }

  tick() {
    if (!this.running || this.paused) return;
    const now = performance.now();
    const elapsed = (now - this.phaseStart) / 1000;

    this.onTick({
      key: this.phaseKey,
      elapsed,
      dur: this.phaseDur,
      round: this.phaseRound,
      now
    });

    // Фиксированные фазы переключаем здесь
    if (this.phaseDur > 0 && this.phaseKey !== "breath") {
      if (elapsed >= this.phaseDur) this.next();
    }
  }

  next() {
    if (this.idx + 1 >= this.queue.length) return this.finish();
    this.enterPhase(this.idx + 1);
  }

  /** Ручной выход из holdEmpty (касание круга) */
  skipHoldEmpty() {
    if (this.phaseKey === "holdEmpty") this.next();
  }

  /** Завершить фазу breath у Вима Хофа (вызывает app при достижении счёта) */
  finishBreath() {
    if (this.phaseKey === "breath" && !this._breathDone) {
      this._breathDone = true;
      this.next();
    }
  }

  pause() {
    if (!this.running || this.paused) return;
    this.paused = true;
    this.pausedAt = performance.now();
  }

  resume() {
    if (!this.running || !this.paused) return;
    const shift = performance.now() - this.pausedAt;
    this.phaseStart += shift;
    this.startTime += shift;
    this.paused = false;
  }

  stop() {
    this.running = false;
    this.paused = false;
    clearInterval(this.interval);
    this.interval = null;
  }

  finish() {
    this.stop();
    this.onFinish();
  }

  /** Общее прошедшее время в секундах (без учёта пауз) */
  elapsedTotal() {
    if (!this.running) return 0;
    const now = this.paused ? this.pausedAt : performance.now();
    return Math.max(0, (now - this.startTime) / 1000);
  }
}
