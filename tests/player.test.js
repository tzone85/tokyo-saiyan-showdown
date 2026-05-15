import { describe, expect, it } from "vitest";
import { createNeonTokyoEnvironment } from "../src/core/environment.js";
import { createPlayer, updatePlayerPhysics } from "../src/core/player.js";

describe("rotation-based player physics", () => {
  const emptyEnvironment = {
    bounds: { x: 0, y: 0, width: 900, height: 500 },
    obstacles: [],
  };

  it("moves forward and backward relative to the player's facing angle", () => {
    const player = createPlayer({ x: 100, y: 100, angle: 0 });
    const movedForward = updatePlayerPhysics(
      player,
      { forward: true },
      0.1,
      emptyEnvironment,
    );
    const movedBackward = updatePlayerPhysics(
      player,
      { back: true },
      0.1,
      emptyEnvironment,
    );

    expect(movedForward.x).toBeGreaterThan(player.x);
    expect(movedForward.y).toBe(player.y);
    expect(movedBackward.x).toBeLessThan(player.x);
    expect(movedBackward.y).toBe(player.y);
  });

  it("rotates with A/D style input before applying movement", () => {
    const player = createPlayer({ x: 200, y: 200, angle: 0 });
    const rotated = updatePlayerPhysics(
      player,
      { rotateRight: true, forward: true },
      0.25,
      emptyEnvironment,
    );

    expect(rotated.angle).toBe(90);
    expect(rotated.y).toBeGreaterThan(player.y);
    expect(rotated.x).toBeCloseTo(player.x, 5);
  });

  it("uses Shift sprint for snappier forward movement", () => {
    const player = createPlayer({ x: 100, y: 100, angle: 0 });
    const walking = updatePlayerPhysics(player, { forward: true }, 0.1, emptyEnvironment);
    const sprinting = updatePlayerPhysics(
      player,
      { forward: true, sprint: true },
      0.1,
      emptyEnvironment,
    );

    expect(sprinting.x - player.x).toBeGreaterThan((walking.x - player.x) * 1.5);
  });

  it("starts a Space-triggered jump and lands after its short arc", () => {
    const player = createPlayer({ x: 100, y: 100 });
    const airborne = updatePlayerPhysics(player, { jump: true }, 0.05, emptyEnvironment);
    const landed = updatePlayerPhysics(airborne, {}, 0.5, emptyEnvironment);

    expect(airborne.isJumping).toBe(true);
    expect(airborne.jumpOffset).toBeGreaterThan(0);
    expect(landed.isJumping).toBe(false);
    expect(landed.jumpOffset).toBe(0);
  });

  it("cannot move through cars or trees in Neon Tokyo", () => {
    const environment = createNeonTokyoEnvironment(960, 540);
    const car = environment.obstacles.find((obstacle) => obstacle.type === "car");
    const player = createPlayer({
      x: car.hitbox.x - 28,
      y: car.hitbox.y + car.hitbox.height / 2,
      angle: 0,
    });

    const blocked = updatePlayerPhysics(
      player,
      { forward: true, sprint: true },
      0.2,
      environment,
    );

    expect(blocked.x).toBe(player.x);
    expect(blocked.y).toBe(player.y);
  });
});
