import { isProjectilePathBlocked3d } from "./collision3d.js";

const FINISHING_BLAST_LEVEL = 10;
const BLAST_DURATION = 1.25;
const MAX_BEAM_LENGTH = 24;
const DEFAULT_BLAST_HEIGHT = 1.2;

export function createFinishingBlast(overrides = {}) {
  return {
    active: false,
    triggered: false,
    elapsed: 0,
    duration: BLAST_DURATION,
    beamLength: 0,
    opacity: 0,
    ...overrides,
  };
}

export function canUseFinishingBlast({ level, ssjActive }) {
  return level === FINISHING_BLAST_LEVEL && ssjActive === true;
}

export function triggerFinishingBlast(blast, requirements) {
  if (blast.active) {
    return {
      ...blast,
      triggered: false,
    };
  }

  if (!canUseFinishingBlast(requirements)) {
    return {
      ...blast,
      active: false,
      triggered: false,
      beamLength: 0,
      opacity: 0,
    };
  }

  return {
    ...blast,
    active: true,
    triggered: true,
    elapsed: 0,
    beamLength: MAX_BEAM_LENGTH * 0.35,
    opacity: 1,
  };
}

export function updateFinishingBlast(blast, dt) {
  if (!blast.active) {
    return { ...blast, triggered: false };
  }

  const elapsed = blast.elapsed + dt;
  if (elapsed >= blast.duration) {
    return {
      ...blast,
      active: false,
      triggered: false,
      elapsed: 0,
      beamLength: 0,
      opacity: 0,
    };
  }

  const progress = elapsed / blast.duration;
  const swell = Math.sin(progress * Math.PI);

  return {
    ...blast,
    triggered: false,
    elapsed,
    beamLength: MAX_BEAM_LENGTH * (0.62 + swell * 0.38),
    opacity: Math.max(0, 1 - progress * 0.75),
  };
}

export function finishingBlastHitsTarget({
  blast,
  attacker,
  target,
  environment = {},
  angleOffset = 0,
  range = MAX_BEAM_LENGTH,
}) {
  if (!blast.active || !blast.triggered) {
    return false;
  }

  const segment = createFinishingBlastSegment({ attacker, angleOffset, range });
  const targetHitbox = getCombatantHitbox(target);

  if (!segmentCrossesVerticalHitbox(segment, targetHitbox)) {
    return false;
  }

  const targetPoint = {
    x: targetHitbox.x,
    y: segment.from.y,
    z: targetHitbox.z,
  };
  const pathToTarget = { from: segment.from, to: targetPoint };

  if (isProjectilePathBlocked3d(pathToTarget, environment.obstacles ?? [])) {
    return false;
  }

  return segmentIntersectsDisc(segment.from, segment.to, targetHitbox);
}

export function createFinishingBlastSegment({
  attacker,
  angleOffset = 0,
  range = MAX_BEAM_LENGTH,
}) {
  const origin = getCombatantPosition(attacker);
  const angle = degreesToRadians((attacker.angle ?? 0) + angleOffset);
  const direction = {
    x: Math.sin(angle),
    z: -Math.cos(angle),
  };
  const from = {
    x: origin.x,
    y: origin.y + DEFAULT_BLAST_HEIGHT,
    z: origin.z,
  };

  return {
    from,
    to: {
      x: from.x + direction.x * range,
      y: from.y,
      z: from.z + direction.z * range,
    },
  };
}

function getCombatantPosition(combatant) {
  return combatant.position ?? combatant;
}

function getCombatantHitbox(combatant) {
  const position = getCombatantPosition(combatant);

  return {
    x: position.x,
    y: position.y,
    z: position.z,
    radius: combatant.radius,
    height: combatant.hitboxHeight ?? 2.2,
  };
}

function segmentCrossesVerticalHitbox(segment, hitbox) {
  return segment.from.y >= hitbox.y && segment.from.y <= hitbox.y + hitbox.height;
}

function segmentIntersectsDisc(from, to, hitbox) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const lengthSquared = dx * dx + dz * dz;

  if (lengthSquared === 0) {
    return false;
  }

  const targetProjection =
    ((hitbox.x - from.x) * dx + (hitbox.z - from.z) * dz) / lengthSquared;
  const clampedProjection = Math.max(0, Math.min(1, targetProjection));
  const closestX = from.x + dx * clampedProjection;
  const closestZ = from.z + dz * clampedProjection;
  const targetDx = hitbox.x - closestX;
  const targetDz = hitbox.z - closestZ;

  return targetDx * targetDx + targetDz * targetDz <= hitbox.radius * hitbox.radius;
}

function degreesToRadians(degrees) {
  return (degrees * Math.PI) / 180;
}
