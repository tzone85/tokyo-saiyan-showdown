import { describe, expect, it } from "vitest";
import {
  discIntersectsBoxFootprint,
  isProjectilePathBlocked3d,
  moveDiscEntity3d,
} from "../src/core/collision3d.js";

describe("3D rigid environmental hitboxes", () => {
  const bounds = { minX: -12, maxX: 12, minZ: -9, maxZ: 9 };
  const car = {
    id: "test-car",
    type: "car",
    hitbox: { x: 2, y: 0.7, z: 0, width: 3.2, height: 1.4, depth: 1.5 },
  };
  const tree = {
    id: "test-tree",
    type: "tree",
    hitbox: { x: -4, y: 1.8, z: -2, width: 1.2, height: 3.6, depth: 1.2 },
  };

  it("detects player or boss disc collision against 3D cover footprints", () => {
    expect(
      discIntersectsBoxFootprint({ x: 0.6, z: 0, radius: 0.55 }, car.hitbox),
    ).toBe(true);
    expect(
      discIntersectsBoxFootprint({ x: -7, z: 4, radius: 0.55 }, car.hitbox),
    ).toBe(false);
  });

  it("blocks circle-based 3D entities such as player and future bosses", () => {
    const entity = { x: -0.25, y: 0, z: 0, radius: 0.55 };
    const moved = moveDiscEntity3d(entity, { x: 2, z: 0 }, [car, tree], bounds);

    expect(moved.x).toBe(entity.x);
    expect(moved.z).toBe(entity.z);
  });

  it("slides along cover when only one ground axis is blocked", () => {
    const entity = { x: -0.25, y: 0, z: 0, radius: 0.55 };
    const moved = moveDiscEntity3d(entity, { x: 2, z: -1.25 }, [car], bounds);

    expect(moved.x).toBe(entity.x);
    expect(moved.z).toBeLessThan(entity.z);
  });

  it("blocks projectile line paths through cars and trees", () => {
    expect(
      isProjectilePathBlocked3d(
        { from: { x: -3, y: 1, z: 0 }, to: { x: 5, y: 1, z: 0 } },
        [car, tree],
      ),
    ).toBe(true);

    expect(
      isProjectilePathBlocked3d(
        { from: { x: -3, y: 2.7, z: 3 }, to: { x: 5, y: 2.7, z: 3 } },
        [car, tree],
      ),
    ).toBe(false);
  });

  it("allows flying entities to pass over low cover like cars while blocking at tree height", () => {
    const flyingOverCar = { x: -0.25, y: 2.0, z: 0, radius: 0.55 };
    const movedOverCar = moveDiscEntity3d(
      flyingOverCar,
      { x: 2, z: 0 },
      [car],
      bounds,
    );
    expect(movedOverCar.x).toBeGreaterThan(flyingOverCar.x);

    const unbounded = moveDiscEntity3d(flyingOverCar, { x: 2, z: 0 }, []);
    expect(unbounded.x).toBeCloseTo(1.75, 5);

    const lowAtTree = { x: -4, y: 2.0, z: 0, radius: 0.55 };
    const blockedByTree = moveDiscEntity3d(
      lowAtTree,
      { x: 0, z: -2 },
      [tree],
      bounds,
    );
    expect(blockedByTree.z).toBe(lowAtTree.z);
  });
});
