import { describe, expect, it } from "vitest";
import { createNeonTokyoEnvironment3d } from "../src/core/environment3d.js";
import { isProjectilePathBlocked3d } from "../src/core/collision3d.js";

describe("3D Neon Tokyo environment", () => {
  it("describes a nighttime Tokyo city with street lights across the full road", () => {
    const environment = createNeonTokyoEnvironment3d();

    expect(environment.theme).toBe("Nighttime Tokyo");
    expect(environment.world.bounds).toEqual({
      minX: -42,
      maxX: 42,
      minZ: -140,
      maxZ: 140,
    });
    expect(environment.visualLayers).toContain("night-sky");
    expect(environment.visualLayers).toContain("street-lights");
    expect(environment.visualLayers).toContain("distant-3d-skyscrapers");
    expect(environment.visualLayers).toContain("walkable-city-blocks");
    expect(environment.visualLayers).toContain("grass-between-buildings");
    expect(environment.streetLights.length).toBeGreaterThanOrEqual(20);
    expect(Math.min(...environment.streetLights.map((light) => light.z))).toBeLessThanOrEqual(
      environment.world.bounds.minZ + 12,
    );
    expect(Math.max(...environment.streetLights.map((light) => light.z))).toBeGreaterThanOrEqual(
      environment.world.bounds.maxZ - 12,
    );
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

  it("keeps trees on the sidewalk instead of the road", () => {
    const environment = createNeonTokyoEnvironment3d();
    const roadHalfWidth = environment.world.streetWidth / 2;
    const trees = environment.obstacles.filter((obstacle) => obstacle.type === "tree");

    for (const tree of trees) {
      expect(Math.abs(tree.hitbox.x) - tree.hitbox.width / 2).toBeGreaterThanOrEqual(
        roadHalfWidth,
      );
    }
  });

  it("turns the street into a larger city with building hitboxes", () => {
    const environment = createNeonTokyoEnvironment3d();
    const buildings = environment.obstacles.filter(
      (obstacle) => obstacle.type === "building",
    );

    expect(environment.world.streetLength).toBeGreaterThanOrEqual(272);
    expect(environment.world.streetWidth).toBeGreaterThanOrEqual(22);
    expect(buildings.length).toBeGreaterThanOrEqual(100);

    for (const building of buildings) {
      expect(building.blocks).toEqual(["player", "boss", "projectile"]);
      expect(building.hitbox.height).toBeGreaterThanOrEqual(4);
    }
  });

  it("adds grass strips between building rows without blocking combat movement", () => {
    const environment = createNeonTokyoEnvironment3d();

    expect(environment.grassPatches.length).toBeGreaterThanOrEqual(16);

    for (const patch of environment.grassPatches) {
      expect(patch.type).toBe("grass");
      expect(patch.blocks).toEqual([]);
      expect(patch.x - patch.width / 2).toBeGreaterThanOrEqual(environment.world.bounds.minX);
      expect(patch.x + patch.width / 2).toBeLessThanOrEqual(environment.world.bounds.maxX);
      expect(patch.z - patch.depth / 2).toBeGreaterThanOrEqual(environment.world.bounds.minZ);
      expect(patch.z + patch.depth / 2).toBeLessThanOrEqual(environment.world.bounds.maxZ);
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
