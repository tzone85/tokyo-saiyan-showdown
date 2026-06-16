import { canUseFinishingBlast } from "./finishingBlast.js";
import { moveDiscEntity3d } from "./collision3d.js";

const MELEE_DAMAGE = 10;
const MISS_AIM_OFFSET_DEGREES = 28;

export function createVegitaAiState(overrides = {}) {
  return {
    attackCooldown: 0,
    dodgeCooldown: 0,
    finishingBlastCooldown: 2.5,
    meleeRange: 1.7,
    preferredRange: 8,
    finishingBlastRange: 24,
    finishingBlastShotsFired: 0,
    speed: 3.2,
    dodgeChance: 0.45,
    dodgeDistance: 2.8,
    ...overrides,
  };
}

export function updateVegitaAi({
  boss,
  player,
  playerStats,
  ai,
  incomingBlast,
  environment = {},
  dt,
  random = Math.random,
}) {
  if (boss.defeated) {
    return {
      boss,
      playerStats,
      ai,
      actions: [],
      dodgedIncomingAttack: false,
      bossFinishingBlastTriggered: false,
      bossFinishingBlastWillMiss: false,
      bossFinishingBlastAimOffset: 0,
    };
  }

  const nextAi = tickCooldowns(ai, dt);
  let nextBoss = { ...boss, position: { ...boss.position }, lastDamageTaken: 0 };
  let nextPlayerStats = { ...playerStats };
  const actions = [];
  let dodgedIncomingAttack = false;
  let bossFinishingBlastTriggered = false;
  let bossFinishingBlastWillMiss = false;
  let bossFinishingBlastAimOffset = 0;

  if (shouldDodgeIncomingBlast(nextAi, incomingBlast, random)) {
    const dodged = dodgeBoss(nextBoss, player, nextAi, environment);
    nextBoss = dodged.boss;
    if (dodged.moved) {
      nextAi.dodgeCooldown = 1.4;
      actions.push("dodge");
      dodgedIncomingAttack = true;
    }
  } else {
    const moved = moveTowardPreferredRange(
      nextBoss,
      player,
      nextAi,
      dt,
      environment,
    );
    nextBoss = moved.boss;
    if (moved.moved) {
      actions.push("approach");
    }
  }

  const distance = groundDistance(nextBoss.position, player);

  if (canVegitaUseFinishingBlast(nextBoss, nextAi, distance)) {
    const shotNumber = nextAi.finishingBlastShotsFired + 1;
    bossFinishingBlastWillMiss = shotNumber % 2 === 0;
    bossFinishingBlastAimOffset = bossFinishingBlastWillMiss
      ? MISS_AIM_OFFSET_DEGREES * (shotNumber % 4 === 0 ? -1 : 1)
      : 0;
    nextAi.finishingBlastShotsFired = shotNumber;
    nextAi.finishingBlastCooldown = 4.5;
    actions.push("finishingBlast");
    bossFinishingBlastTriggered = true;
  } else if (distance <= nextAi.meleeRange && nextAi.attackCooldown <= 0) {
    nextPlayerStats = damagePlayer(nextPlayerStats, MELEE_DAMAGE);
    nextAi.attackCooldown = 1.1;
    actions.push("melee");
  }

  return {
    boss: nextBoss,
    playerStats: nextPlayerStats,
    ai: nextAi,
    actions,
    dodgedIncomingAttack,
    bossFinishingBlastTriggered,
    bossFinishingBlastWillMiss,
    bossFinishingBlastAimOffset,
  };
}

function tickCooldowns(ai, dt) {
  return {
    ...ai,
    attackCooldown: Math.max(0, ai.attackCooldown - dt),
    dodgeCooldown: Math.max(0, ai.dodgeCooldown - dt),
    finishingBlastCooldown: Math.max(0, ai.finishingBlastCooldown - dt),
  };
}

function shouldDodgeIncomingBlast(ai, incomingBlast, random) {
  return (
    incomingBlast.active &&
    incomingBlast.triggered &&
    ai.dodgeCooldown <= 0 &&
    random() < ai.dodgeChance
  );
}

function dodgeBoss(boss, player, ai, environment) {
  const side = boss.position.x <= player.x ? -1 : 1;
  const movedBoss = moveBossWithCollision(
    boss,
    { x: side * ai.dodgeDistance, z: 0 },
    environment,
  );

  return {
    boss: movedBoss,
    moved: bossMoved(boss, movedBoss),
  };
}

function moveTowardPreferredRange(boss, player, ai, dt, environment) {
  const dx = player.x - boss.position.x;
  const dz = player.z - boss.position.z;
  const distance = Math.hypot(dx, dz);

  if (distance <= ai.preferredRange || distance === 0) {
    return { boss, moved: false };
  }

  const travel = Math.min(ai.speed * dt, distance - ai.preferredRange);
  const movedBoss = moveBossWithCollision(
    boss,
    {
      x: (dx / distance) * travel,
      z: (dz / distance) * travel,
    },
    environment,
  );

  return {
    boss: movedBoss,
    moved: bossMoved(boss, movedBoss),
  };
}

function moveBossWithCollision(boss, delta, environment = {}) {
  const moved = moveDiscEntity3d(
    {
      x: boss.position.x,
      y: boss.position.y,
      z: boss.position.z,
      radius: boss.radius,
    },
    delta,
    environment.obstacles ?? [],
    environment.world?.bounds,
  );

  return {
    ...boss,
    position: {
      ...boss.position,
      x: moved.x,
      z: moved.z,
    },
  };
}

function bossMoved(before, after) {
  return (
    before.position.x !== after.position.x ||
    before.position.z !== after.position.z
  );
}

function canVegitaUseFinishingBlast(boss, ai, distance) {
  return (
    ai.finishingBlastCooldown <= 0 &&
    distance <= ai.finishingBlastRange &&
    canUseFinishingBlast({ level: boss.level, ssjActive: true })
  );
}

function damagePlayer(playerStats, damage) {
  return {
    ...playerStats,
    health: Math.max(0, playerStats.health - damage),
  };
}

function groundDistance(from, to) {
  return Math.hypot(to.x - from.x, to.z - from.z);
}
