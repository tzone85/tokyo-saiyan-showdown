import { describe, expect, it } from "vitest";
import {
  canUseFinishingBlast,
  createFinishingBlast,
  finishingBlastHitsTarget,
  triggerFinishingBlast,
  updateFinishingBlast,
} from "../src/core/finishingBlast.js";

describe("finishing blast", () => {
  it("is locked below level 10 even if Super Saiyan is active", () => {
    expect(canUseFinishingBlast({ level: 9, ssjActive: true })).toBe(false);
  });

  it("requires Super Saiyan mode at level 10", () => {
    expect(canUseFinishingBlast({ level: 10, ssjActive: false })).toBe(false);
    expect(canUseFinishingBlast({ level: 10, ssjActive: true })).toBe(true);
  });

  it("triggers a visible beam only when level and Super Saiyan requirements are met", () => {
    const locked = triggerFinishingBlast(createFinishingBlast(), {
      level: 10,
      ssjActive: false,
    });
    const active = triggerFinishingBlast(createFinishingBlast(), {
      level: 10,
      ssjActive: true,
    });

    expect(locked.active).toBe(false);
    expect(locked.triggered).toBe(false);
    expect(active.active).toBe(true);
    expect(active.triggered).toBe(true);
    expect(active.beamLength).toBeGreaterThan(0);
  });

  it("does not retrigger damage while the beam is already active", () => {
    const active = triggerFinishingBlast(createFinishingBlast(), {
      level: 10,
      ssjActive: true,
    });
    const repeated = triggerFinishingBlast(active, {
      level: 10,
      ssjActive: true,
    });

    expect(repeated.active).toBe(true);
    expect(repeated.triggered).toBe(false);
  });

  it("expires after its short visual burst", () => {
    const active = triggerFinishingBlast(createFinishingBlast(), {
      level: 10,
      ssjActive: true,
    });
    const expired = updateFinishingBlast(active, 2);

    expect(expired.active).toBe(false);
    expect(expired.beamLength).toBe(0);
    expect(expired.opacity).toBe(0);
  });

  it("only hits a target when the beam intersects the target hitbox", () => {
    const blast = triggerFinishingBlast(createFinishingBlast(), {
      level: 10,
      ssjActive: true,
    });
    const attacker = { x: 0, y: 0, z: 0, angle: 0 };

    expect(
      finishingBlastHitsTarget({
        blast,
        attacker,
        target: { x: 0, y: 0, z: -12, radius: 0.7, hitboxHeight: 2.2 },
        environment: { obstacles: [] },
      }),
    ).toBe(true);

    expect(
      finishingBlastHitsTarget({
        blast,
        attacker,
        target: { x: 6, y: 0, z: -12, radius: 0.7, hitboxHeight: 2.2 },
        environment: { obstacles: [] },
      }),
    ).toBe(false);
  });

  it("lets cover hitboxes block finishing blast damage", () => {
    const blast = triggerFinishingBlast(createFinishingBlast(), {
      level: 10,
      ssjActive: true,
    });

    expect(
      finishingBlastHitsTarget({
        blast,
        attacker: { x: 0, y: 0, z: 0, angle: 0 },
        target: { x: 0, y: 0, z: -12, radius: 0.7, hitboxHeight: 2.2 },
        environment: {
          obstacles: [
            {
              id: "cover-car",
              type: "car",
              hitbox: { x: 0, y: 0.7, z: -6, width: 3, height: 1.4, depth: 1.5 },
            },
          ],
        },
      }),
    ).toBe(false);
  });
});
