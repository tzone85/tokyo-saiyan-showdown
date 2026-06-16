import { describe, expect, it } from "vitest";
import { createNeonTokyoEnvironment3d } from "../src/core/environment3d.js";
import { createPlayer3d, updatePlayerPhysics3d } from "../src/core/player3d.js";

describe("3D rotation-based player physics", () => {
  const emptyEnvironment = {
    world: { bounds: { minX: -42, maxX: 42, minZ: -60, maxZ: 60 } },
    obstacles: [],
  };

  it("moves forward and backward relative to the player's facing angle", () => {
    const player = createPlayer3d({ x: 0, y: 0, z: 0, angle: 0 });
    const movedForward = updatePlayerPhysics3d(
      player,
      { forward: true },
      0.1,
      emptyEnvironment,
    );
    const movedBackward = updatePlayerPhysics3d(
      player,
      { back: true },
      0.1,
      emptyEnvironment,
    );

    expect(movedForward.z).toBeLessThan(player.z);
    expect(movedForward.x).toBe(player.x);
    expect(movedBackward.z).toBeGreaterThan(player.z);
  });

  it("rotates with A/D input before applying movement", () => {
    const player = createPlayer3d({ x: 0, y: 0, z: 0, angle: 0 });
    const rotated = updatePlayerPhysics3d(
      player,
      { rotateRight: true, forward: true },
      0.25,
      emptyEnvironment,
    );

    expect(rotated.angle).toBe(90);
    expect(rotated.x).toBeGreaterThan(player.x);
    expect(rotated.z).toBeCloseTo(player.z, 5);
  });

  it("uses Shift sprint for snappy 3D forward movement", () => {
    const player = createPlayer3d({ x: 0, y: 0, z: 0, angle: 0 });
    const walking = updatePlayerPhysics3d(player, { forward: true }, 0.1, emptyEnvironment);
    const sprinting = updatePlayerPhysics3d(
      player,
      { forward: true, sprint: true },
      0.1,
      emptyEnvironment,
    );

    expect(Math.abs(sprinting.z - player.z)).toBeGreaterThan(
      Math.abs(walking.z - player.z) * 1.5,
    );
  });

  it("starts a Space-triggered jump and lands after its short arc", () => {
    const player = createPlayer3d({ x: 0, y: 0, z: 0 });
    const airborne = updatePlayerPhysics3d(player, { jump: true }, 0.05, emptyEnvironment);
    const landed = updatePlayerPhysics3d(airborne, {}, 0.5, emptyEnvironment);

    expect(airborne.isJumping).toBe(true);
    expect(airborne.y).toBeGreaterThan(0);
    expect(landed.isJumping).toBe(false);
    expect(landed.y).toBe(0);
  });

  it("flies upward while F is held and descends after release", () => {
    const player = createPlayer3d({ x: 0, y: 0, z: 0 });
    const flying = updatePlayerPhysics3d(player, { fly: true }, 0.5, emptyEnvironment);
    const descending = updatePlayerPhysics3d(flying, {}, 0.25, emptyEnvironment);

    expect(flying.isFlying).toBe(true);
    expect(flying.y).toBeGreaterThan(player.y);
    expect(flying.y).toBeLessThanOrEqual(flying.maxFlightHeight);
    expect(descending.y).toBeLessThan(flying.y);
  });

  it("cannot move through cars or trees in the 3D Tokyo street", () => {
    const environment = createNeonTokyoEnvironment3d();
    const car = environment.obstacles.find((obstacle) => obstacle.type === "car");
    const player = createPlayer3d({
      x: car.hitbox.x,
      y: 0,
      z: car.hitbox.z + car.hitbox.depth / 2 + 0.55,
      angle: 0,
    });

    const blocked = updatePlayerPhysics3d(
      player,
      { forward: true, sprint: true },
      0.2,
      environment,
    );

    expect(blocked.x).toBe(player.x);
    expect(blocked.z).toBe(player.z);
  });

  it("cannot move through building hitboxes in the wider city", () => {
    const environment = createNeonTokyoEnvironment3d();
    const building = environment.obstacles.find(
      (obstacle) => obstacle.type === "building",
    );
    const player = createPlayer3d({
      x: building.hitbox.x,
      y: 0,
      z: building.hitbox.z + building.hitbox.depth / 2 + 0.55,
      angle: 0,
    });

    const blocked = updatePlayerPhysics3d(
      player,
      { forward: true, sprint: true },
      0.2,
      environment,
    );

    expect(blocked.x).toBe(player.x);
    expect(blocked.z).toBe(player.z);
  });
});
