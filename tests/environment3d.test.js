import { describe, expect, it } from "vitest";
import { createNeonTokyoEnvironment3d } from "../src/core/environment3d.js";
import { isProjectilePathBlocked3d } from "../src/core/collision3d.js";

describe("3D Neon Tokyo environment", () => {
  it("describes a nighttime Tokyo street with neon-visible 3D layers", () => {
    const environment = createNeonTokyoEnvironment3d();

    expect(environment.theme).toBe("Nighttime Tokyo");
    expect(environment.world.bounds).toEqual({
      minX: -42,
      maxX: 42,
      minZ: -60,
      maxZ: 60,
    });
    expect(environment.visualLayers).toContain("neon-kanji-signs");
    expect(environment.visualLayers).toContain("wet-reflective-street");
    expect(environment.visualLayers).toContain("distant-3d-skyscrapers");
    expect(environment.visualLayers).toContain("walkable-city-blocks");
  });

  it("spawns cars and trees as 3D cover that blocks player, boss, and projectiles", () => {
    const environment = createNeonTokyoEnvironment3d();
    const cars = environment.obstacles.filter((obstacle) => obstacle.type === "car");
    const trees = environment.obstacles.filter((obstacle) => obstacle.type === "tree");

    expect(cars.length).toBeGreaterThanOrEqual(2);
    expect(trees.length).toBeGreaterThanOrEqual(2);

    for (const obstacle of environment.obstacles) {
      expect(obstacle.blocks).toEqual(["player", "boss", "projectile"]);
      expect(obstacle.hitbox.x - obstacle.hitbox.width / 2).toBeGreaterThanOrEqual(
        environment.world.bounds.minX,
      );
      expect(obstacle.hitbox.x + obstacle.hitbox.width / 2).toBeLessThanOrEqual(
        environment.world.bounds.maxX,
      );
      expect(obstacle.hitbox.z - obstacle.hitbox.depth / 2).toBeGreaterThanOrEqual(
        environment.world.bounds.minZ,
      );
      expect(obstacle.hitbox.z + obstacle.hitbox.depth / 2).toBeLessThanOrEqual(
        environment.world.bounds.maxZ,
      );
    }
  });

  it("turns the street into a larger city with building hitboxes", () => {
    const environment = createNeonTokyoEnvironment3d();
    const buildings = environment.obstacles.filter(
      (obstacle) => obstacle.type === "building",
    );

    expect(environment.world.streetLength).toBeGreaterThanOrEqual(112);
    expect(environment.world.streetWidth).toBeGreaterThanOrEqual(22);
    expect(buildings.length).toBeGreaterThanOrEqual(40);

    for (const building of buildings) {
      expect(building.blocks).toEqual(["player", "boss", "projectile"]);
      expect(building.hitbox.height).toBeGreaterThanOrEqual(4);
    }
  });

  it("uses the same 3D cover to stop future projectiles", () => {
    const environment = createNeonTokyoEnvironment3d();
    const car = environment.obstacles.find((obstacle) => obstacle.type === "car");

    expect(
      isProjectilePathBlocked3d(
        {
          from: { x: car.hitbox.x - 5, y: 0.9, z: car.hitbox.z },
          to: { x: car.hitbox.x + 5, y: 0.9, z: car.hitbox.z },
        },
        environment.obstacles,
      ),
    ).toBe(true);
  });

  it("uses building hitboxes to stop future projectiles", () => {
    const environment = createNeonTokyoEnvironment3d();
    const building = environment.obstacles.find(
      (obstacle) => obstacle.type === "building",
    );

    expect(
      isProjectilePathBlocked3d(
        {
          from: { x: building.hitbox.x - 6, y: 2.2, z: building.hitbox.z },
          to: { x: building.hitbox.x + 6, y: 2.2, z: building.hitbox.z },
        },
        environment.obstacles,
      ),
    ).toBe(true);
  });
});
