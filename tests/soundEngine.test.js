import { describe, expect, it } from "vitest";
import { SoundEngine } from "../src/audio/soundEngine.js";

class FakeAudioNode {
  constructor() {
    this.type = "sine";
    this.connected = [];
    this.started = false;
    this.stopped = false;
    this.frequency = {
      calls: [],
      setValueAtTime(v, t) {
        this.calls.push(["setValueAtTime", v, t]);
      },
      exponentialRampToValueAtTime(v, t) {
        this.calls.push(["expRamp", v, t]);
      },
      setTargetAtTime(v, t, c) {
        this.calls.push(["target", v, t, c]);
      },
    };
    this.gain = {
      calls: [],
      setValueAtTime(v, t) {
        this.calls.push(["setValueAtTime", v, t]);
      },
      linearRampToValueAtTime(v, t) {
        this.calls.push(["linearRamp", v, t]);
      },
      exponentialRampToValueAtTime(v, t) {
        this.calls.push(["expRamp", v, t]);
      },
      setTargetAtTime(v, t, c) {
        this.calls.push(["target", v, t, c]);
      },
    };
  }

  connect(dest) {
    this.connected.push(dest);
  }

  disconnect() {
    this.connected = [];
  }

  start() {
    this.started = true;
  }

  stop() {
    this.stopped = true;
  }
}

class FakeAudioContext {
  constructor() {
    this.state = "suspended";
    this.currentTime = 1.0;
    this.destination = { id: "destination" };
    this.nodes = [];
  }

  resume() {
    this.state = "running";
    return Promise.resolve();
  }

  createOscillator() {
    const node = new FakeAudioNode();
    this.nodes.push(node);
    return node;
  }

  createGain() {
    const node = new FakeAudioNode();
    this.nodes.push(node);
    return node;
  }
}

describe("SoundEngine (Procedural Web Audio SFX & Cyberpunk BGM)", () => {
  it("synthesizes all combat SFX, continuous Ki charge hum, and BGM beats", () => {
    const sound = new SoundEngine({ AudioContextClass: FakeAudioContext });

    expect(sound.playKiOrb(false)).toBe(true);
    expect(sound.playKiOrb(true)).toBe(true);
    expect(sound.playFinishingBlast(false)).toBe(true);
    expect(sound.playFinishingBlast(true)).toBe(true);
    expect(sound.playMeleeSwing()).toBe(true);
    expect(sound.playHitImpact(false)).toBe(true);
    expect(sound.playHitImpact(true)).toBe(true);
    expect(sound.playOverdriveSurge()).toBe(true);
    expect(sound.playJump()).toBe(true);
    expect(sound.playKoFanfare(true)).toBe(true);
    expect(sound.playKoFanfare(false)).toBe(true);

    // Continuous Ki charge loop
    expect(sound.updateChargeLoop(true, 0.7)).toBe(true);
    expect(sound.updateChargeLoop(true, 0.9)).toBe(true);
    expect(sound.updateChargeLoop(false)).toBe(false);

    // BGM start, step odd/even ticks, and mute toggle
    expect(sound.startBgm()).toBe(true);
    expect(sound.stepBgmTick()).toBe(true);
    expect(sound.toggleMute()).toBe(true);
    expect(sound.playKiOrb()).toBe(false);
    expect(sound.toggleMute()).toBe(false);
    sound.stopBgm();
    expect(sound.bgmPlaying).toBe(false);
  });

  it("degrades gracefully when AudioContext is unavailable in headless environments", () => {
    const headlessSound = new SoundEngine({ AudioContextClass: null });
    expect(headlessSound.playKiOrb()).toBe(false);
    expect(headlessSound.startBgm()).toBe(false);
  });
});
