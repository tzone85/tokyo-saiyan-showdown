export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function circleIntersectsRect(circle, rect) {
  const closestX = clamp(circle.x, rect.x, rect.x + rect.width);
  const closestY = clamp(circle.y, rect.y, rect.y + rect.height);
  const dx = circle.x - closestX;
  const dy = circle.y - closestY;

  return dx * dx + dy * dy <= circle.radius * circle.radius;
}

export function isCircleBlocked(circle, obstacles = []) {
  return obstacles.some((obstacle) => circleIntersectsRect(circle, obstacle.hitbox));
}

export function moveCircleEntity(entity, delta, obstacles = [], bounds) {
  const start = clampCircleToBounds(entity, bounds);
  let next = { ...entity, x: start.x, y: start.y };

  const xCandidate = clampCircleToBounds(
    { ...next, x: next.x + delta.x },
    bounds,
  );
  if (!isCircleBlocked(xCandidate, obstacles)) {
    next = { ...next, x: xCandidate.x };
  }

  const yCandidate = clampCircleToBounds(
    { ...next, y: next.y + delta.y },
    bounds,
  );
  if (!isCircleBlocked(yCandidate, obstacles)) {
    next = { ...next, y: yCandidate.y };
  }

  return next;
}

export function isProjectilePathBlocked(segment, obstacles = []) {
  return obstacles.some((obstacle) => segmentIntersectsRect(segment, obstacle.hitbox));
}

function clampCircleToBounds(circle, bounds) {
  if (!bounds) {
    return circle;
  }

  return {
    ...circle,
    x: clamp(circle.x, bounds.x + circle.radius, bounds.x + bounds.width - circle.radius),
    y: clamp(circle.y, bounds.y + circle.radius, bounds.y + bounds.height - circle.radius),
  };
}

function segmentIntersectsRect(segment, rect) {
  const { from, to } = segment;

  if (pointInRect(from, rect) || pointInRect(to, rect)) {
    return true;
  }

  const left = rect.x;
  const right = rect.x + rect.width;
  const top = rect.y;
  const bottom = rect.y + rect.height;
  const edges = [
    [{ x: left, y: top }, { x: right, y: top }],
    [{ x: right, y: top }, { x: right, y: bottom }],
    [{ x: right, y: bottom }, { x: left, y: bottom }],
    [{ x: left, y: bottom }, { x: left, y: top }],
  ];

  return edges.some(([edgeStart, edgeEnd]) =>
    segmentsIntersect(from, to, edgeStart, edgeEnd),
  );
}

function pointInRect(point, rect) {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
  );
}

function segmentsIntersect(a, b, c, d) {
  const directionA = orientation(a, b, c);
  const directionB = orientation(a, b, d);
  const directionC = orientation(c, d, a);
  const directionD = orientation(c, d, b);

  if (directionA !== directionB && directionC !== directionD) {
    return true;
  }

  return (
    (directionA === 0 && onSegment(a, c, b)) ||
    (directionB === 0 && onSegment(a, d, b)) ||
    (directionC === 0 && onSegment(c, a, d)) ||
    (directionD === 0 && onSegment(c, b, d))
  );
}

function orientation(a, b, c) {
  const value = (b.y - a.y) * (c.x - b.x) - (b.x - a.x) * (c.y - b.y);

  if (Math.abs(value) < Number.EPSILON) {
    return 0;
  }

  return value > 0 ? 1 : 2;
}

function onSegment(a, b, c) {
  return (
    b.x <= Math.max(a.x, c.x) &&
    b.x >= Math.min(a.x, c.x) &&
    b.y <= Math.max(a.y, c.y) &&
    b.y >= Math.min(a.y, c.y)
  );
}
