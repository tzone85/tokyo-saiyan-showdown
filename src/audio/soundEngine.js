export class SoundEngine {
  constructor({
    AudioContextClass = globalThis.window?.AudioContext ||
      globalThis.window?.webkitAudioContext ||
      globalThis.AudioContext,
  } = {}) {
    this.AudioContextClass = AudioContextClass;
    this.ctx = null;
    this.muted = false;
    this.bgmEnabled = true;
    this.bgmPlaying = false;
    this.bgmTimer = null;
    this.bgmStep = 0;
    this.chargeOsc = null;
    this.chargeGain = null;
  }

  ensureContext() {
    if (this.muted || typeof this.AudioContextClass !== "function") return null;

    if (!this.ctx) {
      this.ctx = new this.AudioContextClass();
    }

    if (this.ctx.state === "suspended" && typeof this.ctx.resume === "function") {
      this.ctx.resume();
    }

    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) {
      this.stopChargeLoop();
      this.stopBgm();
    } else if (this.bgmEnabled) {
      this.startBgm();
    }
    return this.muted;
  }

  playKiOrb(overdrive = false) {
    const ctx = this.ensureContext();
    if (!ctx) return false;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = overdrive ? "sawtooth" : "triangle";
    osc.frequency.setValueAtTime(overdrive ? 1120 : 880, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.16);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
    return true;
  }

  playFinishingBlast(isBoss = false) {
    const ctx = this.ensureContext();
    if (!ctx) return false;

    const now = ctx.currentTime;
    const sub = ctx.createOscillator();
    const lead = ctx.createOscillator();
    const gain = ctx.createGain();

    sub.type = "sawtooth";
    lead.type = "square";

    const baseFreq = isBoss ? 92 : 115;
    sub.frequency.setValueAtTime(baseFreq, now);
    sub.frequency.exponentialRampToValueAtTime(baseFreq * 1.45, now + 0.35);
    sub.frequency.exponentialRampToValueAtTime(55, now + 1.15);

    lead.frequency.setValueAtTime(baseFreq * 4, now);
    lead.frequency.exponentialRampToValueAtTime(baseFreq * 2.2, now + 1.1);

    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);

    sub.connect(gain);
    lead.connect(gain);
    gain.connect(ctx.destination);

    sub.start(now);
    lead.start(now);
    sub.stop(now + 1.22);
    lead.stop(now + 1.22);
    return true;
  }

  playMeleeSwing() {
    const ctx = this.ensureContext();
    if (!ctx) return false;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.11);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
    return true;
  }

  playHitImpact(heavy = false) {
    const ctx = this.ensureContext();
    if (!ctx) return false;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    const dur = heavy ? 0.28 : 0.16;
    osc.frequency.setValueAtTime(heavy ? 180 : 240, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + dur);

    gain.gain.setValueAtTime(heavy ? 0.32 : 0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.02);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.03);
    return true;
  }

  playOverdriveSurge() {
    const ctx = this.ensureContext();
    if (!ctx) return false;

    const now = ctx.currentTime;
    const freqs = [261.63, 329.63, 392.0, 523.25];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(f * 0.8, now + idx * 0.04);
      osc.frequency.exponentialRampToValueAtTime(f * 1.5, now + 0.45);

      gain.gain.setValueAtTime(0.09, now + idx * 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.04);
      osc.stop(now + 0.56);
    });
    return true;
  }

  playJump() {
    const ctx = this.ensureContext();
    if (!ctx) return false;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(460, now + 0.14);

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
    return true;
  }

  playKoFanfare(victory = true) {
    const ctx = this.ensureContext();
    if (!ctx) return false;

    const now = ctx.currentTime;
    const notes = victory
      ? [392.0, 493.88, 587.33, 783.99]
      : [311.13, 277.18, 246.94, 196.0];

    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      const t = now + i * 0.11;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    });
    return true;
  }

  updateChargeLoop(active, chargeRatio = 0.5) {
    if (!active || this.muted) {
      this.stopChargeLoop();
      return false;
    }

    const ctx = this.ensureContext();
    if (!ctx) return false;

    if (!this.chargeOsc) {
      this.chargeOsc = ctx.createOscillator();
      this.chargeGain = ctx.createGain();
      this.chargeOsc.type = "sawtooth";
      this.chargeGain.gain.setValueAtTime(0.01, ctx.currentTime);
      this.chargeOsc.connect(this.chargeGain);
      this.chargeGain.connect(ctx.destination);
      this.chargeOsc.start();
    }

    const targetFreq = 110 + chargeRatio * 220 + Math.sin(ctx.currentTime * 22) * 14;
    this.chargeOsc.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.04);
    this.chargeGain.gain.setTargetAtTime(
      0.04 + chargeRatio * 0.08,
      ctx.currentTime,
      0.05,
    );
    return true;
  }

  stopChargeLoop() {
    if (this.chargeOsc) {
      this.chargeOsc.stop();
      this.chargeOsc.disconnect();
      this.chargeOsc = null;
      this.chargeGain = null;
    }
  }

  stepBgmTick() {
    if (this.muted || !this.bgmPlaying || !this.ctx) return false;
    const bassLine = [110, 110, 130.81, 130.81, 98, 98, 146.83, 130.81];
    const arpNotes = [440, 523.25, 659.25, 523.25, 392, 493.88, 587.33, 659.25];
    const now = this.ctx.currentTime;
    const step = this.bgmStep % bassLine.length;
    this.bgmStep += 1;

    const bassOsc = this.ctx.createOscillator();
    const bassGain = this.ctx.createGain();
    bassOsc.type = "sawtooth";
    bassOsc.frequency.setValueAtTime(bassLine[step], now);
    bassGain.gain.setValueAtTime(0.038, now);
    bassGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
    bassOsc.connect(bassGain);
    bassGain.connect(this.ctx.destination);
    bassOsc.start(now);
    bassOsc.stop(now + 0.2);

    if (step % 2 === 0) {
      const leadOsc = this.ctx.createOscillator();
      const leadGain = this.ctx.createGain();
      leadOsc.type = "triangle";
      leadOsc.frequency.setValueAtTime(arpNotes[step], now);
      leadGain.gain.setValueAtTime(0.025, now);
      leadGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      leadOsc.connect(leadGain);
      leadGain.connect(this.ctx.destination);
      leadOsc.start(now);
      leadOsc.stop(now + 0.25);
    }
    return true;
  }

  startBgm() {
    if (this.muted || !this.bgmEnabled || this.bgmPlaying) return false;
    const ctx = this.ensureContext();
    if (!ctx) return false;

    this.bgmPlaying = true;
    this.stepBgmTick();
    this.bgmTimer = setInterval(this.stepBgmTick.bind(this), 220);
    return true;
  }

  stopBgm() {
    this.bgmPlaying = false;
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}
