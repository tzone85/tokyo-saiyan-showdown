const COVER_BLOCKS = ["player", "boss", "projectile"];

export function createNeonTokyoEnvironment(width = 960, height = 540) {
  const bounds = { x: 0, y: 0, width, height };

  return {
    theme: "Nighttime Tokyo",
    bounds,
    background: {
      sky: "#090a1f",
      street: "#111522",
      layers: ["moon", "distant-skyscrapers", "neon-storefronts", "wet-street"],
    },
    obstacles: [
      createObstacle("car", "neon-taxi", width * 0.16, height * 0.68, 138, 58),
      createObstacle("car", "midnight-coupe", width * 0.67, height * 0.62, 132, 54),
      createObstacle("tree", "sakura-planter-left", width * 0.07, height * 0.43, 48, 104),
      createObstacle("tree", "sakura-planter-right", width * 0.86, height * 0.42, 50, 108),
    ].map((obstacle) => keepInsideBounds(obstacle, bounds)),
  };
}

function createObstacle(type, id, x, y, width, height) {
  return {
    id,
    type,
    blocks: [...COVER_BLOCKS],
    hitbox: {
      x: Math.round(x),
      y: Math.round(y),
      width,
      height,
    },
  };
}

function keepInsideBounds(obstacle, bounds) {
  return {
    ...obstacle,
    hitbox: {
      ...obstacle.hitbox,
      x: Math.min(
        Math.max(obstacle.hitbox.x, bounds.x),
        bounds.x + bounds.width - obstacle.hitbox.width,
      ),
      y: Math.min(
        Math.max(obstacle.hitbox.y, bounds.y),
        bounds.y + bounds.height - obstacle.hitbox.height,
      ),
    },
  };
}
