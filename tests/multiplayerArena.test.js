import { describe, expect, it } from "vitest";
import { createNeonTokyoEnvironment3d } from "../src/core/environment3d.js";
import {
  MULTIPLAYER_MODES,
  createMultiplayerArena,
  generateRoomCode,
  interpolatePlayerPose,
  serializeArenaSnapshot,
  stepMultiplayerArena,
} from "../src/core/multiplayerArena.js";

describe("Same-network LAN multiplayer arena engine", () => {
  const environment = {
    world: { bounds: { minX: -42, maxX: 42, minZ: -140, maxZ: 140 } },
    obstacles: [],
  };

  it("generates a 4-character alphanumeric room code", () => {
    const code = generateRoomCode(() => 0.25);
    expect(code).toHaveLength(4);
    expect(code).toMatch(/^[A-Z0-9]{4}$/);
  });

  it("steps 1v1 LAN Versus where both Host (Saiyan) and Guest (Vegita) move and trade blasts", () => {
    let arena = createMultiplayerArena({
      mode: MULTIPLAYER_MODES.VERSUS,
      roomCode: "SAJN",
    });

    // Both players move forward toward each other, fire Ki Orbs, and fire Finishing Blasts
    arena = stepMultiplayerArena({
      arena,
      hostInput: { forward: true, kiOrb: true, finishingBlast: true },
      guestInput: { forward: true, kiOrb: true, finishingBlast: true },
      environment,
      dt: 0.1,
    });

    const snapWithOrbs = serializeArenaSnapshot(arena);
    expect(snapWithOrbs.host.combat.projectiles).toHaveLength(1);

    // Advance orbs to hit opponent stats across the 24m arena gap
    const afterOrbHit = stepMultiplayerArena({
      arena,
      hostInput: {},
      guestInput: {},
      environment,
      dt: 0.8,
    });
    expect(afterOrbHit.guest.stats.health).toBeLessThan(150);

    expect(arena.host.player.z).toBeLessThan(9.5);
    expect(arena.guest.player.z).toBeGreaterThan(-14.5);
    expect(arena.host.finishingBlast.active).toBe(true);
    expect(arena.guest.finishingBlast.active).toBe(true);
    expect(arena.guest.stats.health).toBe(150);
    expect(arena.host.stats.health).toBe(150);
  });

  it("triggers dramatic KO slow-motion when a fighter reaches 0 HP before ending the match", () => {
    let arena = createMultiplayerArena({
      mode: MULTIPLAYER_MODES.VERSUS,
      roomCode: "SAJN",
    });
    arena.guest.stats.health = 50;

    arena = stepMultiplayerArena({
      arena,
      hostInput: { finishingBlast: true },
      guestInput: {},
      environment,
      dt: 0.1,
    });

    expect(arena.guest.stats.health).toBe(0);
    expect(arena.winner).toBe("host");
    expect(arena.matchEnded).toBe(false);

    // Advance past KO delay timer
    arena = stepMultiplayerArena({
      arena,
      hostInput: {},
      guestInput: {},
      environment,
      dt: 1.0,
    });

    expect(arena.matchEnded).toBe(true);
  });

  it("steps 2P LAN Co-op Raid where two Saiyans team up against Raid Boss Vegita", () => {
    let arena = createMultiplayerArena({
      mode: MULTIPLAYER_MODES.COOP,
      roomCode: "COOP",
    });

    // Position both players aligned with Raid Vegita and fire dual Finishing Blasts
    arena.host.player.x = 0;
    arena.host.player.z = 0;
    arena.guest.player.x = 0;
    arena.guest.player.z = 2;

    arena = stepMultiplayerArena({
      arena,
      hostInput: { finishingBlast: true },
      guestInput: { finishingBlast: true },
      environment,
      dt: 0.1,
      random: () => 0.99,
    });

    expect(arena.raidBoss.health).toBe(160);
    const snapshot = serializeArenaSnapshot(arena);
    expect(snapshot.mode).toBe("coop");
    expect(snapshot.raidBoss.health).toBe(160);
  });

  it("interpolates remote player positions and wrap-around angles smoothly", () => {
    const current = { x: 0, y: 0, z: 0, angle: 350 };
    const target = { x: 10, y: 4, z: -10, angle: 10 };
    const blended = interpolatePlayerPose(current, target, 0.5);

    expect(blended.x).toBeCloseTo(5, 5);
    expect(blended.y).toBeCloseTo(2, 5);
    expect(blended.z).toBeCloseTo(-5, 5);
    expect(blended.angle).toBeCloseTo(0, 5);
  });

  it("preserves full city obstacle collisions during multiplayer movement", () => {
    const cityEnv = createNeonTokyoEnvironment3d();
    const car = cityEnv.obstacles.find((o) => o.type === "car");
    let arena = createMultiplayerArena({ mode: MULTIPLAYER_MODES.VERSUS });
    arena.host.player.x = car.hitbox.x;
    arena.host.player.y = 0;
    arena.host.player.z = car.hitbox.z + car.hitbox.depth / 2 + 0.55;
    arena.host.player.angle = 0;

    const blocked = stepMultiplayerArena({
      arena,
      hostInput: { forward: true },
      guestInput: {},
      environment: cityEnv,
      dt: 0.15,
    });
    expect(blocked.host.player.z).toBe(arena.host.player.z);

    // Flying above the car clears it
    arena.host.player.y = 2.2;
    const flownOver = stepMultiplayerArena({
      arena,
      hostInput: { forward: true, fly: true },
      guestInput: {},
      environment: cityEnv,
      dt: 0.15,
    });
    expect(flownOver.host.player.z).toBeLessThan(arena.host.player.z);
  });

  it("handles Guest victory in 1v1 Versus, Raid Boss victory and blasts in Co-op, and no-op after matchEnded", () => {
    // 1. Guest defeats Host in 1v1 Versus
    let versusArena = createMultiplayerArena({ mode: MULTIPLAYER_MODES.VERSUS });
    versusArena.host.stats.health = 50;
    versusArena = stepMultiplayerArena({
      arena: versusArena,
      hostInput: {},
      guestInput: { finishingBlast: true },
      environment,
      dt: 0.1,
    });
    expect(versusArena.winner).toBe("guest");

    // Step past KO timer to end match, then verify further steps are no-ops
    versusArena = stepMultiplayerArena({
      arena: versusArena,
      hostInput: {},
      guestInput: {},
      environment,
      dt: 1.0,
    });
    expect(versusArena.matchEnded).toBe(true);
    const afterEnd = stepMultiplayerArena({
      arena: versusArena,
      hostInput: { forward: true },
      guestInput: { forward: true },
      environment,
      dt: 0.2,
    });
    expect(afterEnd.tick).toBe(versusArena.tick);

    // 2. Co-op: Raid Boss fires finishing blast at nearest living player and wins when both fall
    let coopArena = createMultiplayerArena({ mode: MULTIPLAYER_MODES.COOP });
    coopArena.raidAi.finishingBlastCooldown = 0;
    coopArena.host.stats.health = 0; // Host already down -> Raid Boss targets Guest
    coopArena.guest.player.x = 0;
    coopArena.guest.player.z = -10;
    coopArena.guest.stats.health = 50;

    coopArena = stepMultiplayerArena({
      arena: coopArena,
      hostInput: { forward: true },
      guestInput: {},
      environment,
      dt: 0.1,
      random: () => 0.99,
    });

    expect(coopArena.raidBossBlast.active).toBe(true);
    expect(coopArena.guest.stats.health).toBe(0);
    expect(coopArena.winner).toBe("raid_boss");

    // 3. Co-op: Team defeats Raid Boss
    let winCoop = createMultiplayerArena({ mode: MULTIPLAYER_MODES.COOP });
    winCoop.raidBoss.health = 50;
    winCoop.host.player.x = 0;
    winCoop.host.player.z = 0;
    winCoop.guest.stats.health = 0; // Guest down, Host alive
    winCoop = stepMultiplayerArena({
      arena: winCoop,
      hostInput: { finishingBlast: true },
      guestInput: {},
      environment,
      dt: 0.1,
      random: () => 0.99,
    });
    expect(winCoop.winner).toBe("coop_team");

    // Null guard on interpolatePlayerPose
    expect(interpolatePlayerPose(null, { x: 1, y: 2, z: 3, angle: 0 })).toEqual({
      x: 1,
      y: 2,
      z: 3,
      angle: 0,
    });
  });
});
