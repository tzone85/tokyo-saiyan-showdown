import { describe, expect, it } from "vitest";
import { createNeonTokyoEnvironment } from "../src/core/environment.js";
import { isProjectilePathBlocked } from "../src/core/collision.js";

describe("Neon Tokyo environment", () => {
  it("creates a nighttime Tokyo street with visible neon layers", () => {
    const environment = createNeonTokyoEnvironment(960, 540);

    expect(environment.theme).toBe("Nighttime Tokyo");
    expect(environment.background.sky).toBe("#090a1f");
    expect(environment.background.layers).toContain("moon");
    expect(environment.background.layers).toContain("distant-skyscrapers");
    expect(environment.background.layers).toContain("neon-storefronts");
    expect(environment.background.layers).toContain("wet-street");
  });

  it("spawns cars and trees with rigid hitboxes inside world bounds", () => {
    const environment = createNeonTokyoEnvironment(960, 540);
    const cars = environment.obstacles.filter((obstacle) => obstacle.type === "car");
    const trees = environment.obstacles.filter((obstacle) => obstacle.type === "tree");

    expect(cars.length).toBeGreaterThanOrEqual(2);
    expect(trees.length).toBeGreaterThanOrEqual(2);

    for (const obstacle of environment.obstacles) {
      expect(obstacle.blocks).toEqual(["player", "boss", "projectile"]);
      expect(obstacle.hitbox.x).toBeGreaterThanOrEqual(environment.bounds.x);
      expect(obstacle.hitbox.y).toBeGreaterThanOrEqual(environment.bounds.y);
      expect(obstacle.hitbox.x + obstacle.hitbox.width).toBeLessThanOrEqual(
        environment.bounds.x + environment.bounds.width,
      );
      expect(obstacle.hitbox.y + obstacle.hitbox.height).toBeLessThanOrEqual(
        environment.bounds.y + environment.bounds.height,
      );
    }
  });

  it("uses the same environmental cover to stop future projectiles", () => {
    const environment = createNeonTokyoEnvironment(960, 540);
    const car = environment.obstacles.find((obstacle) => obstacle.type === "car");

    expect(
      isProjectilePathBlocked(
        {
          from: { x: car.hitbox.x - 80, y: car.hitbox.y + car.hitbox.height / 2 },
          to: { x: car.hitbox.x + car.hitbox.width + 80, y: car.hitbox.y + car.hitbox.height / 2 },
        },
        environment.obstacles,
      ),
    ).toBe(true);
  });
});
