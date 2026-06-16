const COVER_BLOCKS = ["player", "boss", "projectile"];
const WORLD_BOUNDS = {
  minX: -42,
  maxX: 42,
  minZ: -140,
  maxZ: 140,
};

export function createNeonTokyoEnvironment3d() {
  const streetCover = [
    createObstacle("car", "neon-taxi", -5.4, 0.7, -1.5, 3.4, 1.4, 1.55),
    createObstacle("car", "black-night-coupe", 5.7, 0.65, 1.6, 3.1, 1.3, 1.45),
    createObstacle("tree", "left-sakura-planter", -13.25, 1.9, 2.2, 1.25, 3.8, 1.25),
    createObstacle("tree", "right-sakura-planter", 13.25, 1.9, -2.4, 1.25, 3.8, 1.25),
  ];
  const buildings = createCityBuildings();
  const grassPatches = createGrassPatches();
  const streetLights = createStreetLights();
  const obstacles = [...streetCover, ...buildings].map(keepInsideBounds);

  return {
    theme: "Nighttime Tokyo",
    visualLayers: [
      "night-sky",
      "distant-3d-skyscrapers",
      "street-lights",
      "street-cover",
      "walkable-city-blocks",
      "grass-between-buildings",
    ],
    world: {
      bounds: WORLD_BOUNDS,
      streetWidth: 24,
      streetLength: 280,
    },
    buildings: obstacles.filter((obstacle) => obstacle.type === "building"),
    grassPatches,
    streetLights,
    obstacles,
  };
}

function createObstacle(type, id, x, y, z, width, height, depth) {
  return {
    id,
    type,
    blocks: [...COVER_BLOCKS],
    hitbox: { x, y, z, width, height, depth },
  };
}

function createCityBuildings() {
  const rows = [
    { side: "west-back", x: -34, width: 6.8 },
    { side: "west-front", x: -24, width: 6.2 },
    { side: "east-front", x: 24, width: 6.2 },
    { side: "east-back", x: 34, width: 6.8 },
  ];
  const zPositions = [
    -135,
    -125,
    -115,
    -105,
    -95,
    -85,
    -75,
    -65,
    -55,
    -45,
    -35,
    -25,
    -15,
    -5,
    5,
    15,
    25,
    35,
    45,
    55,
    65,
    75,
    85,
    95,
    105,
    115,
    125,
    135,
  ];

  return rows.flatMap((row) =>
    zPositions.map((z, index) => {
      const height = 8 + ((index * 1.7) % 5.6);

      return createObstacle(
        "building",
        `${row.side}-tower-${index + 1}`,
        row.x,
        height / 2,
        z,
        row.width + (index % 2) * 1.2,
        height,
        5.0 + (index % 3) * 0.7,
      );
    }),
  );
}

function createGrassPatches() {
  const lanes = [
    { id: "west-inner", x: -17.8, width: 5.4 },
    { id: "west-outer", x: -29.2, width: 3.0 },
    { id: "east-inner", x: 17.8, width: 5.4 },
    { id: "east-outer", x: 29.2, width: 3.0 },
  ];
  const segments = [-120, -96, -72, -48, -24, 0, 24, 48, 72, 96, 120];

  return lanes.flatMap((lane) =>
    segments.map((z, index) => ({
      id: `${lane.id}-grass-${index + 1}`,
      type: "grass",
      blocks: [],
      x: lane.x,
      z,
      width: lane.width,
      depth: 16,
    })),
  );
}

function createStreetLights() {
  const zPositions = [
    -132,
    -108,
    -84,
    -60,
    -36,
    -12,
    12,
    36,
    60,
    84,
    108,
    132,
  ];

  return zPositions.flatMap((z, index) => [
    {
      id: `west-street-light-${index + 1}`,
      x: -10.9,
      z,
      height: 5.4,
      radius: 23,
    },
    {
      id: `east-street-light-${index + 1}`,
      x: 10.9,
      z,
      height: 5.4,
      radius: 23,
    },
  ]);
}

function keepInsideBounds(obstacle) {
  return {
    ...obstacle,
    hitbox: {
      ...obstacle.hitbox,
      x: clamp(
        obstacle.hitbox.x,
        WORLD_BOUNDS.minX + obstacle.hitbox.width / 2,
        WORLD_BOUNDS.maxX - obstacle.hitbox.width / 2,
      ),
      z: clamp(
        obstacle.hitbox.z,
        WORLD_BOUNDS.minZ + obstacle.hitbox.depth / 2,
        WORLD_BOUNDS.maxZ - obstacle.hitbox.depth / 2,
      ),
    },
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
