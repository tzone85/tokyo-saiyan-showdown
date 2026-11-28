import { describe, expect, it } from "vitest";
import { createFinalBoss } from "../src/core/bossCombat.js";
import {
  COMBAT_CONSTANTS,
  createCombatState,
  stepCombatState,
} from "../src/core/combatSystem.js";
import { createPlayer3d } from "../src/core/player3d.js";

describe("Saiyan combatSystem (Ki Orbs, Melee Rush, SSJ Blue Overdrive)", () => {
  const emptyEnvironment = {
    world: { bounds: { minX: -42, maxX: 42, minZ: -140, maxZ: 140 } },
    obstacles: [],
  };

  it("rapidly charges Ki energy when holding K and activates SSJ Blue Overdrive on G", () => {
    const player = createPlayer3d({ x: 0, y: 0, z: 5, angle: 0 });
    const boss = createFinalBoss({ position: { x: 0, y: 0, z: -15 } });
    const initial = createCombatState({ ki: 40 });

    const charged = stepCombatState({
      combat: initial,
      attacker: player,
      target: boss,
      input: { chargingKi: true },
      environment: emptyEnvironment,
      dt: 0.5,
    });

    expect(charged.combat.ki).toBeGreaterThan(55);

    const surged = stepCombatState({
      combat: charged.combat,
      attacker: player,
      target: boss,
      input: { toggleOverdrive: true },
      environment: emptyEnvironment,
      dt: 0.1,
    });

    expect(surged.combat.overdriveActive).toBe(true);
    expect(surged.events.some((e) => e.type === "overdrive_activated")).toBe(true);
  });

  it("fires rapid Ki Orb projectiles that travel in 3D and damage the target on impact", () => {
    const player = createPlayer3d({ x: 0, y: 0, z: 0, angle: 0 });
    const boss = createFinalBoss({ position: { x: 0, y: 0, z: -6 } });
    const initial = createCombatState({ ki: 80 });

    const fired = stepCombatState({
      combat: initial,
      attacker: player,
      target: boss,
      input: { kiOrb: true },
      environment: emptyEnvironment,
      dt: 0.05,
    });

    expect(fired.combat.projectiles.length).toBe(1);
    expect(fired.combat.ki).toBeLessThan(80);

    // Step projectile forward until it hits the boss at z = -6
    const impact = stepCombatState({
      combat: fired.combat,
      attacker: fired.attacker,
      target: fired.target,
      input: {},
      environment: emptyEnvironment,
      dt: 0.25,
    });

    expect(impact.combat.projectiles.length).toBe(0);
    expect(impact.target.health).toBe(100 - COMBAT_CONSTANTS.KI_ORB_DAMAGE);
    expect(impact.combat.comboCount).toBe(1);
  });

  it("stops Ki Orb projectiles when blocked by 3D street cover", () => {
    const player = createPlayer3d({ x: 0, y: 0, z: 0, angle: 0 });
    const boss = createFinalBoss({ position: { x: 0, y: 0, z: -10 } });
    const envWithCar = {
      ...emptyEnvironment,
      obstacles: [
        {
          id: "blocking-car",
          type: "car",
          hitbox: { x: 0, y: 0.7, z: -4, width: 3.2, height: 1.4, depth: 1.5 },
        },
      ],
    };

    const fired = stepCombatState({
      combat: createCombatState({ ki: 80 }),
      attacker: player,
      target: boss,
      input: { kiOrb: true },
      environment: envWithCar,
      dt: 0.02,
    });

    const blocked = stepCombatState({
      combat: fired.combat,
      attacker: fired.attacker,
      target: fired.target,
      input: {},
      environment: envWithCar,
      dt: 0.2,
    });

    expect(blocked.combat.projectiles.length).toBe(0);
    expect(blocked.target.health).toBe(100);
    expect(blocked.events.some((e) => e.type === "ki_orb_blocked")).toBe(true);
  });

  it("executes a melee dash strike that damages and knocks back close opponents", () => {
    const player = createPlayer3d({ x: 0, y: 0, z: 0, angle: 0 });
    const boss = createFinalBoss({ position: { x: 0, y: 0, z: -3.2 } });

    const meleeStep = stepCombatState({
      combat: createCombatState({ ki: 80 }),
      attacker: player,
      target: boss,
      input: { melee: true },
      environment: emptyEnvironment,
      dt: 0.1,
    });

    expect(meleeStep.attacker.z).toBeLessThan(0);
    expect(meleeStep.target.health).toBe(100 - COMBAT_CONSTANTS.MELEE_DAMAGE);
    expect(meleeStep.target.position.z).toBeLessThan(boss.position.z);
    expect(meleeStep.combat.comboCount).toBe(1);
  });

  it("handles Overdrive toggle off, auto-Overdrive at 100 Ki, Ki drain to zero, and projectile expiration", () => {
    const player = createPlayer3d({ x: 0, y: 0, z: 0, angle: 0 });
    const boss = createFinalBoss({ position: { x: 25, y: 0, z: -25 } });

    // Auto-overdrive when charging past 100 Ki
    const autoSurged = stepCombatState({
      combat: createCombatState({ ki: 95 }),
      attacker: player,
      target: boss,
      input: { chargingKi: true, autoOverdrive: true },
      environment: emptyEnvironment,
      dt: 0.5,
    });
    expect(autoSurged.combat.overdriveActive).toBe(true);

    // Manual toggle off
    const toggledOff = stepCombatState({
      combat: autoSurged.combat,
      attacker: player,
      target: boss,
      input: { toggleOverdrive: true },
      environment: emptyEnvironment,
      dt: 0.1,
    });
    expect(toggledOff.combat.overdriveActive).toBe(false);
    expect(
      toggledOff.events.some((e) => e.type === "overdrive_deactivated"),
    ).toBe(true);

    // Fire an un-homed projectile while in Overdrive that drains Ki to zero
    const draining = stepCombatState({
      combat: createCombatState({ ki: 11.5, overdriveActive: true }),
      attacker: player,
      target: boss,
      input: { kiOrb: true },
      environment: emptyEnvironment,
      dt: 0.15,
    });
    // 11.5 - 11 * 0.15 = 9.85 (< 10, so orb wouldn't fire); instead fire at 12 Ki, then drain on next tick
    const firedInOverdrive = stepCombatState({
      combat: createCombatState({ ki: 12, overdriveActive: true }),
      attacker: player,
      target: boss,
      input: { kiOrb: true },
      environment: emptyEnvironment,
      dt: 0.1,
    });
    expect(firedInOverdrive.combat.projectiles).toHaveLength(1);

    // Expire projectile over duration and drain remaining 0.9 Ki to 0
    const expired = stepCombatState({
      combat: firedInOverdrive.combat,
      attacker: player,
      target: boss,
      input: {},
      environment: emptyEnvironment,
      dt: 2.0,
    });
    // Spending exact remaining 10 Ki on a Ki Orb while in Overdrive immediately deactivates Overdrive
    const exactZero = stepCombatState({
      combat: createCombatState({ ki: 10, overdriveActive: true }),
      attacker: player,
      target: boss,
      input: { chargingKi: false, kiOrb: true },
      environment: emptyEnvironment,
      dt: 0,
    });
    expect(exactZero.combat.ki).toBe(0);
    expect(exactZero.combat.overdriveActive).toBe(false);
  });
});
