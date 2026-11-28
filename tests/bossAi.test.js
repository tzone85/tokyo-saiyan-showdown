import { describe, expect, it } from "vitest";
import { createFinalBoss, createPlayerStats } from "../src/core/bossCombat.js";
import { createFinishingBlast, triggerFinishingBlast } from "../src/core/finishingBlast.js";
import {
  createVegitaAiState,
  updateVegitaAi,
} from "../src/core/bossAi.js";

describe("Vegita boss AI", () => {
  const player = { x: 0, y: 0, z: 5.8, radius: 0.55 };

  it("moves toward the player under his own AI when outside preferred range", () => {
    const boss = createFinalBoss({ position: { x: 0, y: 0, z: -30 } });
    const result = updateVegitaAi({
      boss,
      player,
      playerStats: createPlayerStats(),
      ai: createVegitaAiState(),
      incomingBlast: createFinishingBlast(),
      dt: 1,
      random: () => 0.99,
    });

    expect(result.boss.position.z).toBeGreaterThan(boss.position.z);
    expect(result.actions).toContain("approach");
  });

  it("uses city hitboxes to block Vegita's AI movement", () => {
    const boss = createFinalBoss({ position: { x: 0, y: 0, z: -2 } });
    const result = updateVegitaAi({
      boss,
      player,
      playerStats: createPlayerStats(),
      ai: createVegitaAiState({ preferredRange: 0, finishingBlastCooldown: 10 }),
      incomingBlast: createFinishingBlast(),
      environment: {
        obstacles: [
          {
            id: "blocking-building",
            type: "building",
            hitbox: { x: 0, y: 2, z: 0, width: 5, height: 4, depth: 2 },
          },
        ],
        world: { bounds: { minX: -8, maxX: 8, minZ: -8, maxZ: 8 } },
      },
      dt: 0.2,
      random: () => 0.99,
    });

    expect(result.boss.position.z).toBe(boss.position.z);
    expect(result.actions).not.toContain("approach");
  });

  it("attacks the player with melee when close enough", () => {
    const boss = createFinalBoss({ position: { x: 0, y: 0, z: 4.8 } });
    const result = updateVegitaAi({
      boss,
      player,
      playerStats: createPlayerStats(),
      ai: createVegitaAiState({ attackCooldown: 0, finishingBlastCooldown: 10 }),
      incomingBlast: createFinishingBlast(),
      dt: 0.2,
      random: () => 0.99,
    });

    expect(result.actions).toContain("melee");
    expect(result.playerStats.health).toBe(190);
  });

  it("fires his own finishing blast without direct damage before hitbox resolution", () => {
    const boss = createFinalBoss({ position: { x: 0, y: 0, z: -12 } });
    const result = updateVegitaAi({
      boss,
      player,
      playerStats: createPlayerStats(),
      ai: createVegitaAiState({ finishingBlastCooldown: 0 }),
      incomingBlast: createFinishingBlast(),
      dt: 0.2,
      random: () => 0.99,
    });

    expect(result.actions).toContain("finishingBlast");
    expect(result.bossFinishingBlastTriggered).toBe(true);
    expect(result.bossFinishingBlastWillMiss).toBe(false);
    expect(result.playerStats.health).toBe(200);
  });

  it("makes every second Vegita finishing blast miss on purpose", () => {
    const boss = createFinalBoss({ position: { x: 0, y: 0, z: -12 } });
    const result = updateVegitaAi({
      boss,
      player,
      playerStats: createPlayerStats(),
      ai: createVegitaAiState({
        finishingBlastCooldown: 0,
        finishingBlastShotsFired: 1,
      }),
      incomingBlast: createFinishingBlast(),
      dt: 0.2,
      random: () => 0.99,
    });

    expect(result.actions).toContain("finishingBlast");
    expect(result.bossFinishingBlastTriggered).toBe(true);
    expect(result.bossFinishingBlastWillMiss).toBe(true);
    expect(result.bossFinishingBlastAimOffset).not.toBe(0);
  });

  it("dodges some incoming player finishing blasts", () => {
    const boss = createFinalBoss({ position: { x: 0, y: 0, z: -12 } });
    const incomingBlast = triggerFinishingBlast(createFinishingBlast(), {
      level: 10,
      ssjActive: true,
    });
    const result = updateVegitaAi({
      boss,
      player,
      playerStats: createPlayerStats(),
      ai: createVegitaAiState({ dodgeCooldown: 0, finishingBlastCooldown: 10 }),
      incomingBlast,
      dt: 0.2,
      random: () => 0.1,
    });

    expect(result.actions).toContain("dodge");
    expect(result.dodgedIncomingAttack).toBe(true);
    expect(result.boss.position.x).not.toBe(boss.position.x);
  });

  it("does not dodge every incoming attack", () => {
    const boss = createFinalBoss({ position: { x: 0, y: 0, z: -12 } });
    const incomingBlast = triggerFinishingBlast(createFinishingBlast(), {
      level: 10,
      ssjActive: true,
    });
    const result = updateVegitaAi({
      boss,
      player,
      playerStats: createPlayerStats(),
      ai: createVegitaAiState({ dodgeCooldown: 0, finishingBlastCooldown: 10 }),
      incomingBlast,
      dt: 0.2,
      random: () => 0.95,
    });

    expect(result.actions).not.toContain("dodge");
    expect(result.dodgedIncomingAttack).toBe(false);
  });

  it("stops all AI actions, movement, and attacks once Vegita is defeated", () => {
    const defeatedBoss = createFinalBoss({
      defeated: true,
      health: 0,
      position: { x: 0, y: 0, z: -10 },
    });
    const result = updateVegitaAi({
      boss: defeatedBoss,
      player,
      playerStats: createPlayerStats(),
      ai: createVegitaAiState({ finishingBlastCooldown: 0, attackCooldown: 0 }),
      incomingBlast: createFinishingBlast(),
      dt: 0.5,
    });

    expect(result.actions).toEqual([]);
    expect(result.bossFinishingBlastTriggered).toBe(false);
    expect(result.dodgedIncomingAttack).toBe(false);
  });

  it("alternates miss offset direction every fourth shot and dodges right when positioned right of player", () => {
    const bossRight = createFinalBoss({ position: { x: 2, y: 0, z: -12 } });
    const incomingBlast = triggerFinishingBlast(createFinishingBlast(), {
      level: 10,
      ssjActive: true,
    });
    const result = updateVegitaAi({
      boss: bossRight,
      player,
      playerStats: createPlayerStats(),
      ai: createVegitaAiState({
        dodgeCooldown: 0,
        finishingBlastCooldown: 0,
        finishingBlastShotsFired: 3,
      }),
      incomingBlast,
      dt: 0.2,
      random: () => 0.1,
    });

    expect(result.boss.position.x).toBeGreaterThan(bossRight.position.x);
    expect(result.bossFinishingBlastWillMiss).toBe(true);
    expect(result.bossFinishingBlastAimOffset).toBeLessThan(0);
  });
});
