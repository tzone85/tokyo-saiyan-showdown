import {
  clamp,
  isProjectilePathBlocked3d,
  moveDiscEntity3d,
} from "./collision3d.js";

export const COMBAT_CONSTANTS = Object.freeze({
  MAX_KI: 100,
  INITIAL_KI: 65,
  PASSIVE_KI_REGEN: 4.5,
  CHARGE_KI_RATE: 42,
  OVERDRIVE_MIN_KI: 50,
  OVERDRIVE_DRAIN_RATE: 11,
  OVERDRIVE_DAMAGE_MULTIPLIER: 1.35,
  KI_ORB_COST: 10,
  KI_ORB_COOLDOWN: 0.24,
  KI_ORB_SPEED: 30,
  KI_ORB_DAMAGE: 15,
  KI_ORB_DURATION: 1.6,
  KI_ORB_RADIUS: 0.42,
  MELEE_COST: 8,
  MELEE_COOLDOWN: 0.55,
  MELEE_RANGE: 2.75,
  MELEE_DAMAGE: 20,
  MELEE_DASH_DISTANCE: 1.85,
  MELEE_KNOCKBACK: 1.9,
  COMBO_WINDOW: 2.8,
});

export function createCombatState(overrides = {}) {
  return {
    ki: COMBAT_CONSTANTS.INITIAL_KI,
    maxKi: COMBAT_CONSTANTS.MAX_KI,
    overdriveActive: false,
    orbCooldown: 0,
    meleeCooldown: 0,
    meleeVisualTimer: 0,
    hitFlashTimer: 0,
    screenShake: 0,
    comboCount: 0,
    comboTimer: 0,
    projectiles: [],
    nextProjectileId: 1,
    lastEvents: [],
    ...overrides,
  };
}

export function stepCombatState({
  combat,
  attacker,
  attackerId = "player",
  target,
  targetStats,
  input = {},
  environment = {},
  dt,
}) {
  const events = [];
  let nextAttacker = { ...attacker };
  let nextTarget = target
    ? {
        ...target,
        position: target.position ? { ...target.position } : undefined,
      }
    : null;
  let nextTargetStats = targetStats ? { ...targetStats } : null;

  const orbCooldown = Math.max(0, combat.orbCooldown - dt);
  const meleeCooldown = Math.max(0, combat.meleeCooldown - dt);
  let meleeVisualTimer = Math.max(0, combat.meleeVisualTimer - dt);
  let hitFlashTimer = Math.max(0, combat.hitFlashTimer - dt);
  let screenShake = Math.max(0, combat.screenShake - dt * 2.6);
  let comboTimer = Math.max(0, combat.comboTimer - dt);
  let comboCount = comboTimer > 0 ? combat.comboCount : 0;

  // Ki & Overdrive management
  let ki = combat.ki;
  let overdriveActive = combat.overdriveActive;

  if (input.toggleOverdrive) {
    if (!overdriveActive && ki >= COMBAT_CONSTANTS.OVERDRIVE_MIN_KI) {
      overdriveActive = true;
      screenShake = Math.max(screenShake, 0.45);
      events.push({ type: "overdrive_activated", owner: attackerId });
    } else if (overdriveActive) {
      overdriveActive = false;
      events.push({ type: "overdrive_deactivated", owner: attackerId });
    }
  }

  if (input.chargingKi) {
    ki = clamp(ki + COMBAT_CONSTANTS.CHARGE_KI_RATE * dt, 0, combat.maxKi);
    if (ki >= combat.maxKi && !overdriveActive && input.autoOverdrive) {
      overdriveActive = true;
      screenShake = Math.max(screenShake, 0.45);
      events.push({ type: "overdrive_activated", owner: attackerId });
    }
  } else if (overdriveActive) {
    ki = clamp(ki - COMBAT_CONSTANTS.OVERDRIVE_DRAIN_RATE * dt, 0, combat.maxKi);
    if (ki <= 0) {
      overdriveActive = false;
      events.push({ type: "overdrive_deactivated", owner: attackerId });
    }
  } else {
    ki = clamp(ki + COMBAT_CONSTANTS.PASSIVE_KI_REGEN * dt, 0, combat.maxKi);
  }

  const damageMultiplier = overdriveActive
    ? COMBAT_CONSTANTS.OVERDRIVE_DAMAGE_MULTIPLIER
    : 1;

  // Melee Rush Strike (E)
  let nextMeleeCooldown = meleeCooldown;
  if (input.melee && nextMeleeCooldown <= 0 && ki >= COMBAT_CONSTANTS.MELEE_COST) {
    ki = clamp(ki - COMBAT_CONSTANTS.MELEE_COST, 0, combat.maxKi);
    nextMeleeCooldown = COMBAT_CONSTANTS.MELEE_COOLDOWN;
    meleeVisualTimer = 0.26;
    const forward = getForwardVector(nextAttacker.angle ?? 0);
    const dashDelta = {
      x: forward.x * COMBAT_CONSTANTS.MELEE_DASH_DISTANCE,
      z: forward.z * COMBAT_CONSTANTS.MELEE_DASH_DISTANCE,
    };
    nextAttacker = moveDiscEntity3d(
      nextAttacker,
      dashDelta,
      environment.obstacles ?? [],
      environment.world?.bounds,
    );
    events.push({ type: "melee_swing", owner: attackerId });

    if (nextTarget && !isTargetDefeated(nextTarget, nextTargetStats)) {
      const targetPos = getEntityPosition(nextTarget);
      const dist = Math.hypot(
        targetPos.x - nextAttacker.x,
        targetPos.z - nextAttacker.z,
      );
      const verticalDiff = Math.abs((targetPos.y ?? 0) - (nextAttacker.y ?? 0));

      if (dist <= COMBAT_CONSTANTS.MELEE_RANGE && verticalDiff <= 2.4) {
        const damage = Math.round(COMBAT_CONSTANTS.MELEE_DAMAGE * damageMultiplier);
        const applied = applyDamageToTarget(
          nextTarget,
          nextTargetStats,
          damage,
        );
        nextTarget = applied.target;
        nextTargetStats = applied.targetStats;

        // Knockback target away from attacker
        const knockDir =
          dist > 0.001
            ? {
                x: (targetPos.x - nextAttacker.x) / dist,
                z: (targetPos.z - nextAttacker.z) / dist,
              }
            : forward;
        nextTarget = moveEntityWithCollision(
          nextTarget,
          {
            x: knockDir.x * COMBAT_CONSTANTS.MELEE_KNOCKBACK,
            z: knockDir.z * COMBAT_CONSTANTS.MELEE_KNOCKBACK,
          },
          environment,
        );

        comboCount += 1;
        comboTimer = COMBAT_CONSTANTS.COMBO_WINDOW;
        hitFlashTimer = 0.22;
        screenShake = Math.max(screenShake, 0.38);
        events.push({
          type: "melee_hit",
          owner: attackerId,
          damage,
          comboCount,
          position: { ...getEntityPosition(nextTarget) },
        });
      }
    }
  }

  // Spawn Rapid Ki Orb Projectile (J)
  let nextOrbCooldown = orbCooldown;
  let nextProjectileId = combat.nextProjectileId;
  const spawnedProjectiles = [...combat.projectiles];

  if (
    input.kiOrb &&
    nextOrbCooldown <= 0 &&
    ki >= COMBAT_CONSTANTS.KI_ORB_COST
  ) {
    ki = clamp(ki - COMBAT_CONSTANTS.KI_ORB_COST, 0, combat.maxKi);
    nextOrbCooldown = overdriveActive
      ? COMBAT_CONSTANTS.KI_ORB_COOLDOWN * 0.72
      : COMBAT_CONSTANTS.KI_ORB_COOLDOWN;

    const projectile = createKiOrbProjectile({
      id: `${attackerId}-orb-${nextProjectileId}`,
      owner: attackerId,
      attacker: nextAttacker,
      target: nextTarget,
      damage: Math.round(COMBAT_CONSTANTS.KI_ORB_DAMAGE * damageMultiplier),
      overdrive: overdriveActive,
    });
    nextProjectileId += 1;
    spawnedProjectiles.push(projectile);
    events.push({
      type: "ki_orb_fired",
      owner: attackerId,
      projectileId: projectile.id,
      overdrive: overdriveActive,
    });
  }

  if (overdriveActive && ki <= 0) {
    overdriveActive = false;
    events.push({ type: "overdrive_deactivated", owner: attackerId });
  }

  // Advance active projectiles and test obstacle/target collisions
  const remainingProjectiles = [];
  for (const proj of spawnedProjectiles) {
    const stepped = advanceProjectile(
      proj,
      nextTarget,
      nextTargetStats,
      environment,
      dt,
    );

    if (stepped.hitTarget) {
      const applied = applyDamageToTarget(
        nextTarget,
        nextTargetStats,
        proj.damage,
      );
      nextTarget = applied.target;
      nextTargetStats = applied.targetStats;
      comboCount += 1;
      comboTimer = COMBAT_CONSTANTS.COMBO_WINDOW;
      hitFlashTimer = 0.18;
      screenShake = Math.max(screenShake, 0.25);
      events.push({
        type: "ki_orb_hit",
        owner: proj.owner,
        projectileId: proj.id,
        damage: proj.damage,
        comboCount,
        position: { x: stepped.projectile.x, y: stepped.projectile.y, z: stepped.projectile.z },
      });
    } else if (stepped.hitObstacle) {
      events.push({
        type: "ki_orb_blocked",
        owner: proj.owner,
        projectileId: proj.id,
        position: { x: stepped.projectile.x, y: stepped.projectile.y, z: stepped.projectile.z },
      });
    } else if (!stepped.expired) {
      remainingProjectiles.push(stepped.projectile);
    }
  }

  return {
    combat: {
      ...combat,
      ki,
      overdriveActive,
      orbCooldown: nextOrbCooldown,
      meleeCooldown: nextMeleeCooldown,
      meleeVisualTimer,
      hitFlashTimer,
      screenShake,
      comboCount,
      comboTimer,
      projectiles: remainingProjectiles,
      nextProjectileId,
      lastEvents: events,
    },
    attacker: nextAttacker,
    target: nextTarget,
    targetStats: nextTargetStats,
    events,
  };
}

export function createKiOrbProjectile({
  id = "orb-1",
  owner = "player",
  attacker,
  target = null,
  damage = COMBAT_CONSTANTS.KI_ORB_DAMAGE,
  overdrive = false,
}) {
  const origin = getEntityPosition(attacker);
  const forward = getForwardVector(attacker.angle ?? 0);
  let dirX = forward.x;
  let dirY = 0;
  let dirZ = forward.z;

  // Soft lock-on assist if target is within forward 38-degree cone
  if (target) {
    const targetPos = getEntityPosition(target);
    const toX = targetPos.x - origin.x;
    const toY = (targetPos.y ?? 0) + 1.15 - (origin.y + 1.18);
    const toZ = targetPos.z - origin.z;
    const groundDist = Math.hypot(toX, toZ);
    if (groundDist > 0.2 && groundDist <= 38) {
      const normX = toX / groundDist;
      const normZ = toZ / groundDist;
      const dot = normX * forward.x + normZ * forward.z;
      if (dot >= 0.78) {
        const totalDist = Math.hypot(toX, toY, toZ);
        dirX = toX / totalDist;
        dirY = clamp(toY / totalDist, -0.45, 0.45);
        dirZ = toZ / totalDist;
      }
    }
  }

  return {
    id,
    owner,
    x: origin.x + forward.x * 0.85,
    y: (origin.y ?? 0) + 1.18,
    z: origin.z + forward.z * 0.85,
    vx: dirX * COMBAT_CONSTANTS.KI_ORB_SPEED,
    vy: dirY * COMBAT_CONSTANTS.KI_ORB_SPEED,
    vz: dirZ * COMBAT_CONSTANTS.KI_ORB_SPEED,
    radius: COMBAT_CONSTANTS.KI_ORB_RADIUS,
    damage,
    overdrive,
    elapsed: 0,
    duration: COMBAT_CONSTANTS.KI_ORB_DURATION,
  };
}

function advanceProjectile(proj, target, targetStats, environment, dt) {
  const from = { x: proj.x, y: proj.y, z: proj.z };
  const to = {
    x: proj.x + proj.vx * dt,
    y: Math.max(0.25, proj.y + proj.vy * dt),
    z: proj.z + proj.vz * dt,
  };
  const elapsed = proj.elapsed + dt;
  const movedProj = {
    ...proj,
    x: to.x,
    y: to.y,
    z: to.z,
    elapsed,
  };

  if (isProjectilePathBlocked3d({ from, to }, environment.obstacles ?? [])) {
    return {
      projectile: movedProj,
      hitObstacle: true,
      hitTarget: false,
      expired: true,
    };
  }

  if (target && !isTargetDefeated(target, targetStats)) {
    const targetPos = getEntityPosition(target);
    const targetRadius = (target.radius ?? targetStats?.radius ?? 0.7) + proj.radius;
    const targetHeight = target.hitboxHeight ?? targetStats?.hitboxHeight ?? 2.25;
    const verticalHit =
      to.y >= (targetPos.y ?? 0) - 0.25 &&
      to.y <= (targetPos.y ?? 0) + targetHeight + 0.25;
    if (verticalHit && segmentHitsDiscXZ(from, to, targetPos, targetRadius)) {
      return {
        projectile: movedProj,
        hitObstacle: false,
        hitTarget: true,
        expired: true,
      };
    }
  }

  const bounds = environment.world?.bounds;
  const outOfBounds =
    bounds &&
    (to.x < bounds.minX ||
      to.x > bounds.maxX ||
      to.z < bounds.minZ ||
      to.z > bounds.maxZ);

  return {
    projectile: movedProj,
    hitObstacle: false,
    hitTarget: false,
    expired: elapsed >= proj.duration || Boolean(outOfBounds),
  };
}

function segmentHitsDiscXZ(from, to, center, radius) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const lenSq = dx * dx + dz * dz;
  if (lenSq === 0) {
    return Math.hypot(center.x - from.x, center.z - from.z) <= radius;
  }
  const t = clamp(
    ((center.x - from.x) * dx + (center.z - from.z) * dz) / lenSq,
    0,
    1,
  );
  const closestX = from.x + dx * t;
  const closestZ = from.z + dz * t;
  return (
    (center.x - closestX) ** 2 + (center.z - closestZ) ** 2 <= radius * radius
  );
}

function getEntityPosition(entity) {
  return entity?.position ?? entity;
}

function isTargetDefeated(target, targetStats) {
  if (target?.defeated) {
    return true;
  }
  const hp = targetStats ? targetStats.health : target?.health;
  return typeof hp === "number" && hp <= 0;
}

function applyDamageToTarget(target, targetStats, damage) {
  if (targetStats && typeof targetStats.health === "number") {
    const health = Math.max(0, targetStats.health - damage);
    return {
      target,
      targetStats: {
        ...targetStats,
        health,
      },
    };
  }

  if (target && typeof target.health === "number") {
    const health = Math.max(0, target.health - damage);
    return {
      target: {
        ...target,
        health,
        defeated: health === 0,
        lastDamageTaken: damage,
      },
      targetStats,
    };
  }

  return { target, targetStats };
}

function moveEntityWithCollision(entity, delta, environment = {}) {
  const pos = getEntityPosition(entity);
  const moved = moveDiscEntity3d(
    {
      x: pos.x,
      y: pos.y ?? 0,
      z: pos.z,
      radius: entity.radius ?? 0.65,
    },
    delta,
    environment.obstacles ?? [],
    environment.world?.bounds,
  );

  if (entity.position) {
    return {
      ...entity,
      position: {
        ...entity.position,
        x: moved.x,
        z: moved.z,
      },
    };
  }

  return {
    ...entity,
    x: moved.x,
    z: moved.z,
  };
}

function getForwardVector(angleDegrees) {
  const radians = (angleDegrees * Math.PI) / 180;
  return {
    x: Math.sin(radians),
    z: -Math.cos(radians),
  };
}
