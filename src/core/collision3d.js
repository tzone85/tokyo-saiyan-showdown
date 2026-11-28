export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function discIntersectsBoxFootprint(disc, box) {
  const closestX = clamp(disc.x, box.x - box.width / 2, box.x + box.width / 2);
  const closestZ = clamp(disc.z, box.z - box.depth / 2, box.z + box.depth / 2);
  const dx = disc.x - closestX;
  const dz = disc.z - closestZ;

  return dx * dx + dz * dz <= disc.radius * disc.radius;
}

export function moveDiscEntity3d(entity, delta, obstacles = [], bounds) {
  const start = clampDiscToBounds(entity, bounds);
  let next = { ...entity, x: start.x, z: start.z };

  const xCandidate = clampDiscToBounds({ ...next, x: next.x + delta.x }, bounds);
  if (!isDiscBlocked(xCandidate, obstacles)) {
    next = { ...next, x: xCandidate.x };
  }

  const zCandidate = clampDiscToBounds({ ...next, z: next.z + delta.z }, bounds);
  if (!isDiscBlocked(zCandidate, obstacles)) {
    next = { ...next, z: zCandidate.z };
  }

  return next;
}

export function isProjectilePathBlocked3d(segment, obstacles = []) {
  return obstacles.some((obstacle) =>
    lineSegmentIntersectsBox(segment.from, segment.to, obstacle.hitbox),
  );
}

export function isEntityClearingObstacle(entity, box) {
  if (
    typeof entity?.y !== "number" ||
    typeof box?.y !== "number" ||
    typeof box?.height !== "number"
  ) {
    return false;
  }

  const obstacleTop = box.y + box.height / 2;
  return entity.y >= obstacleTop - 0.05;
}

function isDiscBlocked(disc, obstacles) {
  return obstacles.some(
    (obstacle) =>
      !isEntityClearingObstacle(disc, obstacle.hitbox) &&
      discIntersectsBoxFootprint(disc, obstacle.hitbox),
  );
}

function clampDiscToBounds(disc, bounds) {
  if (!bounds) {
    return disc;
  }

  return {
    ...disc,
    x: clamp(disc.x, bounds.minX + disc.radius, bounds.maxX - disc.radius),
    z: clamp(disc.z, bounds.minZ + disc.radius, bounds.maxZ - disc.radius),
  };
}

function lineSegmentIntersectsBox(from, to, box) {
  const bounds = getBoxBounds(box);
  let tMin = 0;
  let tMax = 1;

  for (const axis of ["x", "y", "z"]) {
    const delta = to[axis] - from[axis];

    if (Math.abs(delta) < Number.EPSILON) {
      if (from[axis] < bounds.min[axis] || from[axis] > bounds.max[axis]) {
        return false;
      }
      continue;
    }

    const inverseDelta = 1 / delta;
    let t1 = (bounds.min[axis] - from[axis]) * inverseDelta;
    let t2 = (bounds.max[axis] - from[axis]) * inverseDelta;

    if (t1 > t2) {
      [t1, t2] = [t2, t1];
    }

    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);

    if (tMin > tMax) {
      return false;
    }
  }

  return true;
}

function getBoxBounds(box) {
  return {
    min: {
      x: box.x - box.width / 2,
      y: box.y - box.height / 2,
      z: box.z - box.depth / 2,
    },
    max: {
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
      z: box.z + box.depth / 2,
    },
  };
}
