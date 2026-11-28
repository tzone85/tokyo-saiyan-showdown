import { createVegitaAiState, updateVegitaAi } from "./bossAi.js";
import {
  applyFinishingBlastDamageToBoss,
  applyFinishingBlastDamageToPlayer,
  createFinalBoss,
  createPlayerStats,
} from "./bossCombat.js";
import { createCombatState, stepCombatState } from "./combatSystem.js";
import {
  createFinishingBlast,
  finishingBlastHitsTarget,
  triggerFinishingBlast,
  updateFinishingBlast,
} from "./finishingBlast.js";
import { createKiEffects, updateKiEffects } from "./kiEffects.js";
import { createPlayer3d, normalizeAngle, updatePlayerPhysics3d } from "./player3d.js";

export const MULTIPLAYER_MODES = Object.freeze({
  SOLO: "solo",
  VERSUS: "versus",
  COOP: "coop",
  LOCAL_2P: "local2p",
});

export const KO_SLOWMO_DELAY = 0.85;

const ROOM_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateRoomCode(random = Math.random) {
  let code = "";
  for (let i = 0; i < 4; i += 1) {
    const idx = Math.floor(random() * ROOM_CHARS.length) % ROOM_CHARS.length;
    code += ROOM_CHARS[idx];
  }
  return code;
}

export function createFighterState({
  id,
  name,
  character = "saiyan",
  x = 0,
  y = 0,
  z = 8,
  angle = 0,
  maxHealth = 200,
} = {}) {
  return {
    id,
    name,
    character,
    level: 10,
    ssjActive: true,
    player: createPlayer3d({ x, y, z, angle }),
    stats: createPlayerStats({ maxHealth, health: maxHealth }),
    kiEffects: createKiEffects({ level: 10 }),
    combat: createCombatState(),
    finishingBlast: createFinishingBlast(),
    blastDamagePending: false,
  };
}

export function createMultiplayerArena({
  mode = MULTIPLAYER_MODES.VERSUS,
  roomCode = "SAJN",
  hostName = "Saiyan P1",
  guestName = mode === MULTIPLAYER_MODES.COOP ? "Saiyan P2" : "Prince Vegita",
} = {}) {
  const isCoop = mode === MULTIPLAYER_MODES.COOP;

  const host = createFighterState({
    id: "host",
    name: hostName,
    character: "saiyan",
    x: isCoop ? -2.6 : 0,
    y: 0,
    z: 9.5,
    angle: 0,
    maxHealth: 200,
  });

  const guest = createFighterState({
    id: "guest",
    name: guestName,
    character: isCoop ? "ally_saiyan" : "vegita",
    x: isCoop ? 2.6 : 0,
    y: 0,
    z: isCoop ? 9.5 : -14.5,
    angle: isCoop ? 0 : 180,
    maxHealth: 200,
  });

  const raidBoss = isCoop
    ? createFinalBoss({
        name: "Raid Vegita",
        maxHealth: 260,
        health: 260,
        position: { x: 0, y: 0, z: -18 },
      })
    : null;

  const raidAi = isCoop
    ? createVegitaAiState({
        speed: 3.8,
        finishingBlastCooldown: 2.2,
      })
    : null;

  return {
    mode,
    roomCode,
    tick: 0,
    elapsed: 0,
    host,
    guest,
    raidBoss,
    raidAi,
    raidBossBlast: createFinishingBlast(),
    raidBossAimOffset: 0,
    winner: null,
    koTimer: 0,
    matchEnded: false,
    events: [],
  };
}

export function stepMultiplayerArena({
  arena,
  hostInput = {},
  guestInput = {},
  environment,
  dt,
  random = Math.random,
}) {
  if (arena.matchEnded) {
    return { ...arena, events: [] };
  }

  // If a KO has already occurred, tick down the dramatic slow-motion timer
  if (arena.winner) {
    const effectiveDt = dt * 0.35;
    const koTimer = Math.max(0, arena.koTimer - dt);
    const nextHostBlast = updateFinishingBlast(arena.host.finishingBlast, effectiveDt);
    const nextGuestBlast = updateFinishingBlast(arena.guest.finishingBlast, effectiveDt);
    const nextRaidBlast = updateFinishingBlast(arena.raidBossBlast, effectiveDt);

    return {
      ...arena,
      tick: arena.tick + 1,
      elapsed: arena.elapsed + dt,
      koTimer,
      matchEnded: koTimer <= 0,
      host: { ...arena.host, finishingBlast: nextHostBlast },
      guest: { ...arena.guest, finishingBlast: nextGuestBlast },
      raidBossBlast: nextRaidBlast,
      events: koTimer <= 0 ? [{ type: "match_ended", winner: arena.winner }] : [],
    };
  }

  if (arena.mode === MULTIPLAYER_MODES.COOP) {
    return stepCoopArena({
      arena,
      hostInput,
      guestInput,
      environment,
      dt,
      random,
    });
  }

  return stepVersusArena({
    arena,
    hostInput,
    guestInput,
    environment,
    dt,
  });
}

function stepVersusArena({ arena, hostInput, guestInput, environment, dt }) {
  const events = [];

  // 1. Step movement & Ki visual aura for both fighters
  let host = stepFighterMovementAndAura(arena.host, hostInput, environment, dt);
  let guest = stepFighterMovementAndAura(arena.guest, guestInput, environment, dt);

  // 2. Step Host combat (Ki Orbs, Melee Rush, Overdrive) against Guest
  const hostCombatStep = stepCombatState({
    combat: host.combat,
    attacker: host.player,
    attackerId: "host",
    target: guest.player,
    targetStats: guest.stats,
    input: {
      chargingKi: Boolean(hostInput.ki),
      kiOrb: Boolean(hostInput.kiOrb),
      melee: Boolean(hostInput.melee),
      toggleOverdrive: Boolean(hostInput.overdrive),
    },
    environment,
    dt,
  });
  host = {
    ...host,
    player: hostCombatStep.attacker,
    combat: hostCombatStep.combat,
  };
  guest = {
    ...guest,
    player: hostCombatStep.target,
    stats: hostCombatStep.targetStats,
  };
  events.push(...hostCombatStep.events);

  // 3. Step Guest combat (Ki Orbs, Melee Rush, Overdrive) against Host
  const guestCombatStep = stepCombatState({
    combat: guest.combat,
    attacker: guest.player,
    attackerId: "guest",
    target: host.player,
    targetStats: host.stats,
    input: {
      chargingKi: Boolean(guestInput.ki),
      kiOrb: Boolean(guestInput.kiOrb),
      melee: Boolean(guestInput.melee),
      toggleOverdrive: Boolean(guestInput.overdrive),
    },
    environment,
    dt,
  });
  guest = {
    ...guest,
    player: guestCombatStep.attacker,
    combat: guestCombatStep.combat,
  };
  host = {
    ...host,
    player: guestCombatStep.target,
    stats: guestCombatStep.targetStats,
  };
  events.push(...guestCombatStep.events);

  // 4. Step Host Finishing Blast (U) against Guest
  const hostBlastStep = stepFighterFinishingBlast({
    attackerFighter: host,
    targetFighter: guest,
    triggerRequested: Boolean(hostInput.finishingBlast),
    environment,
    dt,
  });
  host = hostBlastStep.attackerFighter;
  guest = hostBlastStep.targetFighter;
  events.push(...hostBlastStep.events);

  // 5. Step Guest Finishing Blast (U) against Host
  const guestBlastStep = stepFighterFinishingBlast({
    attackerFighter: guest,
    targetFighter: host,
    triggerRequested: Boolean(guestInput.finishingBlast),
    environment,
    dt,
  });
  guest = guestBlastStep.attackerFighter;
  host = guestBlastStep.targetFighter;
  events.push(...guestBlastStep.events);

  // 6. Check win conditions
  let winner = null;
  let koTimer = 0;
  if (guest.stats.health <= 0) {
    winner = "host";
    koTimer = KO_SLOWMO_DELAY;
    events.push({ type: "ko", winner: "host", defeated: "guest" });
  } else if (host.stats.health <= 0) {
    winner = "guest";
    koTimer = KO_SLOWMO_DELAY;
    events.push({ type: "ko", winner: "guest", defeated: "host" });
  }

  return {
    ...arena,
    tick: arena.tick + 1,
    elapsed: arena.elapsed + dt,
    host,
    guest,
    winner,
    koTimer,
    events,
  };
}

function stepCoopArena({
  arena,
  hostInput,
  guestInput,
  environment,
  dt,
  random,
}) {
  const events = [];
  let host = stepFighterMovementAndAura(arena.host, hostInput, environment, dt);
  let guest = stepFighterMovementAndAura(arena.guest, guestInput, environment, dt);
  let raidBoss = {
    ...arena.raidBoss,
    position: { ...arena.raidBoss.position },
  };

  // Host attacks Raid Boss
  if (host.stats.health > 0) {
    const hostCombat = stepCombatState({
      combat: host.combat,
      attacker: host.player,
      attackerId: "host",
      target: raidBoss,
      targetStats: null,
      input: {
        chargingKi: Boolean(hostInput.ki),
        kiOrb: Boolean(hostInput.kiOrb),
        melee: Boolean(hostInput.melee),
        toggleOverdrive: Boolean(hostInput.overdrive),
      },
      environment,
      dt,
    });
    host = { ...host, player: hostCombat.attacker, combat: hostCombat.combat };
    raidBoss = hostCombat.target;
    events.push(...hostCombat.events);
  }

  // Guest attacks Raid Boss
  if (guest.stats.health > 0) {
    const guestCombat = stepCombatState({
      combat: guest.combat,
      attacker: guest.player,
      attackerId: "guest",
      target: raidBoss,
      targetStats: null,
      input: {
        chargingKi: Boolean(guestInput.ki),
        kiOrb: Boolean(guestInput.kiOrb),
        melee: Boolean(guestInput.melee),
        toggleOverdrive: Boolean(guestInput.overdrive),
      },
      environment,
      dt,
    });
    guest = { ...guest, player: guestCombat.attacker, combat: guestCombat.combat };
    raidBoss = guestCombat.target;
    events.push(...guestCombat.events);
  }

  // Host & Guest Finishing Blasts against Raid Boss
  for (const [key, inputObj] of [
    ["host", hostInput],
    ["guest", guestInput],
  ]) {
    const fighter = key === "host" ? host : guest;
    let blast = fighter.finishingBlast;
    let triggered = false;
    if (inputObj.finishingBlast && !blast.active && fighter.stats.health > 0) {
      blast = triggerFinishingBlast(blast, {
        level: fighter.level,
        ssjActive: fighter.ssjActive,
      });
      triggered = blast.triggered;
    } else {
      blast = updateFinishingBlast(blast, dt);
    }

    if (triggered) {
      events.push({ type: "finishing_blast_fired", owner: key });
      const hit = finishingBlastHitsTarget({
        blast,
        attacker: fighter.player,
        target: raidBoss,
        environment,
      });
      raidBoss = applyFinishingBlastDamageToBoss(raidBoss, blast, { hit });
      if (hit) {
        events.push({
          type: "finishing_blast_hit",
          owner: key,
          target: "raidBoss",
          damage: 50,
        });
      }
    }

    if (key === "host") {
      host = { ...host, finishingBlast: blast };
    } else {
      guest = { ...guest, finishingBlast: blast };
    }
  }

  // Raid Boss AI targets nearest living player
  const targetKey = pickNearestLivingTarget(host, guest, raidBoss);
  const targetFighter = targetKey === "guest" ? guest : host;
  const incomingBlast = host.finishingBlast.triggered
    ? host.finishingBlast
    : guest.finishingBlast;

  const aiResult = updateVegitaAi({
    boss: raidBoss,
    player: targetFighter.player,
    playerStats: targetFighter.stats,
    ai: arena.raidAi,
    incomingBlast,
    environment,
    dt,
    random,
  });

  raidBoss = aiResult.boss;
  let updatedTargetStats = aiResult.playerStats;
  let raidBossBlast = arena.raidBossBlast;
  let raidBossAimOffset = arena.raidBossAimOffset;

  if (aiResult.bossFinishingBlastTriggered) {
    raidBossAimOffset = aiResult.bossFinishingBlastAimOffset;
    raidBossBlast = triggerFinishingBlast(raidBossBlast, {
      level: raidBoss.level,
      ssjActive: true,
    });
    const bossAttacker = {
      x: raidBoss.position.x,
      y: raidBoss.position.y,
      z: raidBoss.position.z,
      angle:
        (Math.atan2(
          targetFighter.player.x - raidBoss.position.x,
          -(targetFighter.player.z - raidBoss.position.z),
        ) *
          180) /
        Math.PI,
    };
    const hit =
      !aiResult.bossFinishingBlastWillMiss &&
      finishingBlastHitsTarget({
        blast: raidBossBlast,
        attacker: bossAttacker,
        target: targetFighter.player,
        environment,
        angleOffset: raidBossAimOffset,
      });
    updatedTargetStats = applyFinishingBlastDamageToPlayer(
      updatedTargetStats,
      raidBossBlast,
      { hit },
    );
    events.push({
      type: "finishing_blast_fired",
      owner: "raidBoss",
      hit,
    });
  } else {
    raidBossBlast = updateFinishingBlast(raidBossBlast, dt);
  }

  if (targetKey === "guest") {
    guest = { ...guest, stats: updatedTargetStats };
  } else {
    host = { ...host, stats: updatedTargetStats };
  }

  let winner = null;
  let koTimer = 0;
  if (raidBoss.defeated || raidBoss.health <= 0) {
    winner = "coop_team";
    koTimer = KO_SLOWMO_DELAY;
    events.push({ type: "ko", winner: "coop_team", defeated: "raidBoss" });
  } else if (host.stats.health <= 0 && guest.stats.health <= 0) {
    winner = "raid_boss";
    koTimer = KO_SLOWMO_DELAY;
    events.push({ type: "ko", winner: "raid_boss", defeated: "coop_team" });
  }

  return {
    ...arena,
    tick: arena.tick + 1,
    elapsed: arena.elapsed + dt,
    host,
    guest,
    raidBoss,
    raidAi: aiResult.ai,
    raidBossBlast,
    raidBossAimOffset,
    winner,
    koTimer,
    events,
  };
}

function stepFighterMovementAndAura(fighter, input, environment, dt) {
  if (fighter.stats.health <= 0) {
    return {
      ...fighter,
      kiEffects: updateKiEffects(fighter.kiEffects, { ki: false }, dt),
    };
  }

  const speedMultiplier = fighter.combat.overdriveActive ? 1.25 : 1;
  const tunedPlayer = {
    ...fighter.player,
    walkSpeed: 5.8 * speedMultiplier,
  };
  const nextPlayer = updatePlayerPhysics3d(
    tunedPlayer,
    {
      forward: Boolean(input.forward),
      back: Boolean(input.back),
      rotateLeft: Boolean(input.rotateLeft),
      rotateRight: Boolean(input.rotateRight),
      sprint: Boolean(input.sprint),
      jump: Boolean(input.jump),
      fly: Boolean(input.fly),
    },
    dt,
    environment,
  );
  const nextKiEffects = updateKiEffects(
    fighter.kiEffects,
    { ki: Boolean(input.ki) || fighter.combat.overdriveActive },
    dt,
  );

  return {
    ...fighter,
    player: nextPlayer,
    kiEffects: nextKiEffects,
  };
}

function stepFighterFinishingBlast({
  attackerFighter,
  targetFighter,
  triggerRequested,
  environment,
  dt,
}) {
  const events = [];
  let blast = attackerFighter.finishingBlast;
  let nextTargetFighter = targetFighter;
  let nextCombat = attackerFighter.combat;

  if (
    triggerRequested &&
    !blast.active &&
    attackerFighter.stats.health > 0
  ) {
    blast = triggerFinishingBlast(blast, {
      level: attackerFighter.level,
      ssjActive: attackerFighter.ssjActive,
    });

    if (blast.triggered) {
      events.push({
        type: "finishing_blast_fired",
        owner: attackerFighter.id,
      });
      const hit = finishingBlastHitsTarget({
        blast,
        attacker: attackerFighter.player,
        target: targetFighter.player,
        environment,
      });

      if (hit) {
        const updatedStats = applyFinishingBlastDamageToPlayer(
          targetFighter.stats,
          blast,
          { hit: true },
        );
        nextTargetFighter = {
          ...targetFighter,
          stats: updatedStats,
          combat: {
            ...targetFighter.combat,
            hitFlashTimer: 0.32,
            screenShake: Math.max(targetFighter.combat.screenShake, 0.55),
          },
        };
        nextCombat = {
          ...nextCombat,
          comboCount: nextCombat.comboCount + 1,
          comboTimer: 2.8,
          screenShake: Math.max(nextCombat.screenShake, 0.45),
        };
        events.push({
          type: "finishing_blast_hit",
          owner: attackerFighter.id,
          target: targetFighter.id,
          damage: 50,
        });
      }
    }
  } else {
    blast = updateFinishingBlast(blast, dt);
  }

  return {
    attackerFighter: {
      ...attackerFighter,
      combat: nextCombat,
      finishingBlast: blast,
    },
    targetFighter: nextTargetFighter,
    events,
  };
}

function pickNearestLivingTarget(host, guest, raidBoss) {
  const hostAlive = host.stats.health > 0;
  const guestAlive = guest.stats.health > 0;
  if (hostAlive && !guestAlive) return "host";
  if (guestAlive && !hostAlive) return "guest";

  const hostDist = Math.hypot(
    host.player.x - raidBoss.position.x,
    host.player.z - raidBoss.position.z,
  );
  const guestDist = Math.hypot(
    guest.player.x - raidBoss.position.x,
    guest.player.z - raidBoss.position.z,
  );
  return guestDist < hostDist ? "guest" : "host";
}

export function serializeArenaSnapshot(arena) {
  return {
    mode: arena.mode,
    roomCode: arena.roomCode,
    tick: arena.tick,
    elapsed: arena.elapsed,
    winner: arena.winner,
    koTimer: arena.koTimer,
    matchEnded: arena.matchEnded,
    host: serializeFighter(arena.host),
    guest: serializeFighter(arena.guest),
    raidBoss: arena.raidBoss
      ? {
          health: arena.raidBoss.health,
          maxHealth: arena.raidBoss.maxHealth,
          defeated: arena.raidBoss.defeated,
          position: { ...arena.raidBoss.position },
        }
      : null,
    raidBossBlast: arena.raidBossBlast ? { ...arena.raidBossBlast } : null,
    raidBossAimOffset: arena.raidBossAimOffset,
    events: arena.events,
  };
}

function serializeFighter(fighter) {
  return {
    id: fighter.id,
    name: fighter.name,
    character: fighter.character,
    player: {
      x: fighter.player.x,
      y: fighter.player.y,
      z: fighter.player.z,
      angle: fighter.player.angle,
      isFlying: fighter.player.isFlying,
      isJumping: fighter.player.isJumping,
    },
    stats: {
      health: fighter.stats.health,
      maxHealth: fighter.stats.maxHealth,
    },
    kiEffects: {
      charge: fighter.kiEffects.charge,
      visualActive: fighter.kiEffects.visualActive,
      auraScale: fighter.kiEffects.auraScale,
      ringOpacity: fighter.kiEffects.ringOpacity,
    },
    combat: {
      ki: fighter.combat.ki,
      maxKi: fighter.combat.maxKi,
      overdriveActive: fighter.combat.overdriveActive,
      comboCount: fighter.combat.comboCount,
      hitFlashTimer: fighter.combat.hitFlashTimer,
      screenShake: fighter.combat.screenShake,
      projectiles: fighter.combat.projectiles.map((p) => ({ ...p })),
    },
    finishingBlast: { ...fighter.finishingBlast },
  };
}

export function interpolatePlayerPose(current, target, alpha = 0.35) {
  if (!current || !target) {
    return target ?? current;
  }
  const t = Math.max(0, Math.min(1, alpha));
  const shortestAngleDelta =
    ((((target.angle - current.angle) % 360) + 540) % 360) - 180;

  return {
    ...target,
    x: current.x + (target.x - current.x) * t,
    y: current.y + (target.y - current.y) * t,
    z: current.z + (target.z - current.z) * t,
    angle: normalizeAngle(current.angle + shortestAngleDelta * t),
  };
}
