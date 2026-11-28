import { describe, expect, it } from "vitest";
import {
  applyFinishingBlastDamageToBoss,
  applyFinishingBlastDamageToPlayer,
  createFinalBoss,
  createPlayerStats,
} from "../src/core/bossCombat.js";
import { createFinishingBlast, triggerFinishingBlast } from "../src/core/finishingBlast.js";

describe("final boss combat", () => {
  it("creates the player with 200 HP", () => {
    const player = createPlayerStats();

    expect(player.maxHealth).toBe(200);
    expect(player.health).toBe(200);
  });

  it("adds Vegita as the level 10 final boss with 100 HP", () => {
    const boss = createFinalBoss();

    expect(boss.name).toBe("Vegita");
    expect(boss.level).toBe(10);
    expect(boss.maxHealth).toBe(100);
    expect(boss.health).toBe(100);
    expect(boss.isFinalBoss).toBe(true);
  });

  it("finishing blast removes 50 boss health per successful shot", () => {
    const boss = createFinalBoss();
    const blast = triggerFinishingBlast(createFinishingBlast(), {
      level: 10,
      ssjActive: true,
    });
    const damaged = applyFinishingBlastDamageToBoss(boss, blast);

    expect(damaged.health).toBe(50);
    expect(damaged.lastDamageTaken).toBe(50);
  });

  it("does not remove health when the finishing blast misses the hitbox", () => {
    const boss = createFinalBoss();
    const blast = triggerFinishingBlast(createFinishingBlast(), {
      level: 10,
      ssjActive: true,
    });
    const missed = applyFinishingBlastDamageToBoss(boss, blast, { hit: false });

    expect(missed.health).toBe(100);
    expect(missed.lastDamageTaken).toBe(0);
  });

  it("defeats Vegita after two finishing blast shots and does not go below zero", () => {
    const blast = triggerFinishingBlast(createFinishingBlast(), {
      level: 10,
      ssjActive: true,
    });
    const first = applyFinishingBlastDamageToBoss(createFinalBoss(), blast);
    const second = applyFinishingBlastDamageToBoss(first, blast);
    const overkill = applyFinishingBlastDamageToBoss(second, blast);

    expect(second.health).toBe(0);
    expect(second.defeated).toBe(true);
    expect(overkill.health).toBe(0);
  });

  it("does not damage the boss when the finishing blast is locked", () => {
    const boss = createFinalBoss();
    const lockedBlast = triggerFinishingBlast(createFinishingBlast(), {
      level: 9,
      ssjActive: true,
    });

    expect(applyFinishingBlastDamageToBoss(boss, lockedBlast).health).toBe(100);
  });

  it("applies finishing blast damage to the player only on a triggered hit while alive", () => {
    const stats = createPlayerStats();
    const blast = triggerFinishingBlast(createFinishingBlast(), {
      level: 10,
      ssjActive: true,
    });

    const missed = applyFinishingBlastDamageToPlayer(stats, blast, { hit: false });
    expect(missed.health).toBe(200);

    const hit = applyFinishingBlastDamageToPlayer(stats, blast);
    expect(hit.health).toBe(150);

    const dead = applyFinishingBlastDamageToPlayer({ ...stats, health: 0 }, blast);
    expect(dead.health).toBe(0);
  });
});
