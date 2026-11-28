import { describe, expect, it } from "vitest";
import { GAME_PHASES } from "../src/core/gameState.js";
import { MULTIPLAYER_MODES } from "../src/core/multiplayerArena.js";
import {
  buildHudViewModel,
  buildShareableLanUrl,
  classifyKeyDownEvent,
  computeRadarPoints,
  describeCombatEventFeedback,
} from "../src/core/sceneController.js";

describe("sceneController (pure HUD view-model, radar, input classifier, and event feedback)", () => {
  it("classifies keyboard events across title, playing, paused, end states, and Local 2P", () => {
    expect(
      classifyKeyDownEvent({ code: "KeyW", targetTagName: "INPUT" }).action,
    ).toBe("ignore_input");

    expect(
      classifyKeyDownEvent({ code: "Escape", phase: GAME_PHASES.PLAYING }).action,
    ).toBe("pause");
    expect(
      classifyKeyDownEvent({ code: "Escape", phase: GAME_PHASES.PAUSED }).action,
    ).toBe("resume");
    expect(
      classifyKeyDownEvent({ code: "Escape", phase: GAME_PHASES.TITLE }).action,
    ).toBe("noop");

    expect(
      classifyKeyDownEvent({ code: "Enter", phase: GAME_PHASES.TITLE }).action,
    ).toBe("start_match");
    expect(
      classifyKeyDownEvent({ code: "NumpadEnter", phase: GAME_PHASES.WON }).action,
    ).toBe("restart_match");
    expect(
      classifyKeyDownEvent({ code: "Enter", phase: GAME_PHASES.PLAYING }).action,
    ).toBe("noop");

    expect(
      classifyKeyDownEvent({
        code: "KeyM",
        selectedMode: MULTIPLAYER_MODES.SOLO,
      }).action,
    ).toBe("toggle_mute");

    // In Local 2P, KeyM is P2 Jump rather than mute
    const p2Jump = classifyKeyDownEvent({
      code: "KeyM",
      selectedMode: MULTIPLAYER_MODES.LOCAL_2P,
    });
    expect(p2Jump.action).toBe("gameplay_key");
    expect(p2Jump.p2Jump).toBe(true);

    const p1Blast = classifyKeyDownEvent({
      code: "KeyU",
      phase: GAME_PHASES.PLAYING,
    });
    expect(p1Blast.finishingBlast).toBe(true);
    expect(p1Blast.preventDefault).toBe(true);
  });

  it("builds HUD view-models for Solo, LAN Versus, Local 2P, and 2P Co-op Raid", () => {
    const soloVm = buildHudViewModel({
      playerStats: { health: 150, maxHealth: 200 },
      finalBoss: { name: "Vegita", health: 50, maxHealth: 100 },
      combat: {
        ki: 80,
        maxKi: 100,
        overdriveActive: true,
        comboCount: 3,
        comboTimer: 1.5,
      },
      selectedMode: MULTIPLAYER_MODES.SOLO,
      lanStatus: {},
      mpArena: null,
    });

    expect(soloVm.playerRatio).toBe(0.75);
    expect(soloVm.bossRatio).toBe(0.5);
    expect(soloVm.kiRatio).toBe(0.8);
    expect(soloVm.playerBadgeText).toBe("⚡ SSJ BLUE");
    expect(soloVm.showCombo).toBe(true);
    expect(soloVm.comboText).toBe("3x SAIYAN COMBO!");
    expect(soloVm.netLabel).toBe("SOLO ARCADE");

    const local2pVm = buildHudViewModel({
      playerStats: { health: 200, maxHealth: 200 },
      finalBoss: { name: "", health: 100, maxHealth: 100 },
      combat: { ki: 50, maxKi: 100, overdriveActive: false, comboCount: 1, comboTimer: 0 },
      selectedMode: MULTIPLAYER_MODES.LOCAL_2P,
      lanStatus: {},
      mpArena: null,
    });
    expect(local2pVm.netLabel).toBe("LOCAL 2P VERSUS");
    expect(local2pVm.bossName).toBe("Vegita");

    const coopVm = buildHudViewModel({
      playerStats: { health: 200, maxHealth: 200 },
      finalBoss: { name: "Raid Vegita", health: 200, maxHealth: 260 },
      combat: { ki: 50, maxKi: 100, overdriveActive: false, comboCount: 0, comboTimer: 0 },
      selectedMode: MULTIPLAYER_MODES.COOP,
      lanStatus: { role: "host", roomCode: "RAID", pingMs: 9 },
      mpArena: {
        mode: MULTIPLAYER_MODES.COOP,
        guest: { stats: { health: 120, maxHealth: 200 } },
      },
    });
    expect(coopVm.showAlly).toBe(true);
    expect(coopVm.allyRatio).toBe(0.6);
    expect(coopVm.netLabel).toBe("LAN RAID • HOST • 9ms");
  });

  it("computes tactical radar points and formats shareable LAN URLs and combat feedback", () => {
    const radar = computeRadarPoints({
      player: { x: 0, z: 0 },
      finalBoss: { position: { x: 0, z: -10 } },
      obstacles: [
        { type: "car", hitbox: { x: -4, z: -2 } },
        { type: "building", hitbox: { x: -24, z: -15 } },
      ],
    });
    expect(radar.playerDot).toEqual({ x: 42, y: 42 });
    expect(radar.coverDots).toHaveLength(1);
    expect(radar.bossDot.y).toBeLessThan(42);

    expect(
      buildShareableLanUrl({
        roomCode: "toky",
        lanUrls: ["http://192.168.1.10:5173/?room=OLD"],
      }),
    ).toBe("http://192.168.1.10:5173/?room=TOKY");

    expect(
      buildShareableLanUrl({ roomCode: "", lanUrls: [] }),
    ).toBe("http://localhost:5173/?room=SAJN");

    expect(
      describeCombatEventFeedback({ type: "ki_orb_fired", overdrive: true }).sound,
    ).toBe("ki_orb");
    expect(
      describeCombatEventFeedback({ type: "ki_orb_hit", damage: 15, comboCount: 2 }).toast.text,
    ).toContain("KI ORB -15 HP!");
    expect(describeCombatEventFeedback({ type: "melee_swing" }).sound).toBe("melee_swing");
    expect(
      describeCombatEventFeedback({ type: "melee_hit", damage: 20, comboCount: 3 }).sound,
    ).toBe("hit_heavy");
    expect(describeCombatEventFeedback({ type: "overdrive_activated" }).sound).toBe("overdrive");
    expect(
      describeCombatEventFeedback({ type: "finishing_blast_fired", owner: "guest" }).isBoss,
    ).toBe(true);
    expect(
      describeCombatEventFeedback({ type: "finishing_blast_hit", damage: 50 }).sound,
    ).toBe("hit_heavy");
    expect(
      describeCombatEventFeedback({ type: "ko", winner: "host" }).victory,
    ).toBe(true);
    expect(describeCombatEventFeedback({ type: "other" })).toBeNull();
  });
});
