import { describe, expect, it } from "vitest";
import {
  canUseKiBlast,
  createKiEffects,
  updateKiEffects,
} from "../src/core/kiEffects.js";

describe("Ki visual effects", () => {
  it("starts a visible Ki aura when K is held", () => {
    const ki = createKiEffects({ level: 1 });
    const charging = updateKiEffects(ki, { ki: true }, 0.2);

    expect(charging.visualActive).toBe(true);
    expect(charging.charge).toBeGreaterThan(0);
    expect(charging.auraScale).toBeGreaterThan(1);
    expect(charging.projectileReady).toBe(false);
  });

  it("fades the Ki aura after K is released", () => {
    const charging = updateKiEffects(createKiEffects({ level: 1 }), { ki: true }, 0.5);
    const fading = updateKiEffects(charging, { ki: false }, 0.25);

    expect(fading.charge).toBeLessThan(charging.charge);
    expect(fading.visualActive).toBe(true);
  });

  it("keeps Ki Blast locked before level 5 while allowing visual effects", () => {
    expect(canUseKiBlast(4)).toBe(false);

    const charging = updateKiEffects(createKiEffects({ level: 4 }), { ki: true }, 1);

    expect(charging.visualActive).toBe(true);
    expect(charging.projectileReady).toBe(false);
  });

  it("marks Ki as projectile-ready at level 5 without creating the projectile module here", () => {
    expect(canUseKiBlast(5)).toBe(true);

    const charging = updateKiEffects(createKiEffects({ level: 5 }), { ki: true }, 1);

    expect(charging.projectileReady).toBe(true);
  });
});
