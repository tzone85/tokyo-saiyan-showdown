import { describe, expect, it } from "vitest";
import {
  circleIntersectsRect,
  isProjectilePathBlocked,
  moveCircleEntity,
} from "../src/core/collision.js";

describe("rigid environmental hitboxes", () => {
  const bounds = { x: 0, y: 0, width: 800, height: 450 };
  const car = {
    id: "test-car",
    type: "car",
    hitbox: { x: 120, y: 180, width: 110, height: 54 },
  };
  const tree = {
    id: "test-tree",
    type: "tree",
    hitbox: { x: 500, y: 120, width: 48, height: 92 },
  };

  it("detects circle versus rectangular cover collisions", () => {
    expect(
      circleIntersectsRect({ x: 130, y: 190, radius: 18 }, car.hitbox),
    ).toBe(true);
    expect(
      circleIntersectsRect({ x: 80, y: 80, radius: 18 }, car.hitbox),
    ).toBe(false);
  });

  it("blocks generic circle entities such as the player and future bosses", () => {
    const entity = { x: 88, y: 205, radius: 18 };
    const moved = moveCircleEntity(entity, { x: 80, y: 0 }, [car, tree], bounds);

    expect(moved.x).toBe(entity.x);
    expect(moved.y).toBe(entity.y);
  });

  it("allows sliding on the open axis when only one movement axis is blocked", () => {
    const entity = { x: 88, y: 190, radius: 18 };
    const moved = moveCircleEntity(entity, { x: 80, y: -40 }, [car], bounds);

    expect(moved.x).toBe(entity.x);
    expect(moved.y).toBeLessThan(entity.y);
  });

  it("blocks projectile paths through cars and trees", () => {
    expect(
      isProjectilePathBlocked(
        { from: { x: 70, y: 205 }, to: { x: 280, y: 205 } },
        [car, tree],
      ),
    ).toBe(true);

    expect(
      isProjectilePathBlocked(
        { from: { x: 70, y: 70 }, to: { x: 280, y: 70 } },
        [car, tree],
      ),
    ).toBe(false);

    // Endpoint inside rectangle or collinear with rectangle edge
    expect(
      isProjectilePathBlocked(
        { from: { x: 140, y: 200 }, to: { x: 280, y: 200 } },
        [car],
      ),
    ).toBe(true);

    expect(
      isProjectilePathBlocked(
        { from: { x: 100, y: 180 }, to: { x: 250, y: 180 } },
        [car],
      ),
    ).toBe(true);

    // Move without bounds
    const unbounded = moveCircleEntity({ x: 10, y: 10, radius: 5 }, { x: 15, y: 20 });
    expect(unbounded.x).toBe(25);
    expect(unbounded.y).toBe(30);
  });
});
