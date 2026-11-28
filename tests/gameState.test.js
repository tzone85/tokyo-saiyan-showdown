import { describe, expect, it } from "vitest";
import {
  createGameState,
  isGameplayActive,
  transitionGameState,
} from "../src/core/gameState.js";

describe("gameState", () => {
  it("starts on the title screen", () => {
    const state = createGameState();
    expect(state.phase).toBe("title");
    expect(isGameplayActive(state)).toBe(false);
  });

  it("transitions title -> playing on start", () => {
    const next = transitionGameState(createGameState(), { type: "start" });
    expect(next.phase).toBe("playing");
    expect(isGameplayActive(next)).toBe(true);
  });

  it("transitions playing -> paused on pause and back on resume", () => {
    const playing = transitionGameState(createGameState(), { type: "start" });
    const paused = transitionGameState(playing, { type: "pause" });
    expect(paused.phase).toBe("paused");
    expect(isGameplayActive(paused)).toBe(false);

    const resumed = transitionGameState(paused, { type: "resume" });
    expect(resumed.phase).toBe("playing");
    expect(isGameplayActive(resumed)).toBe(true);
  });

  it("transitions playing -> won when boss is defeated", () => {
    const playing = transitionGameState(createGameState(), { type: "start" });
    const won = transitionGameState(playing, { type: "bossDefeated" });
    expect(won.phase).toBe("won");
    expect(isGameplayActive(won)).toBe(false);
  });

  it("transitions playing -> lost when player dies", () => {
    const playing = transitionGameState(createGameState(), { type: "start" });
    const lost = transitionGameState(playing, { type: "playerDied" });
    expect(lost.phase).toBe("lost");
    expect(isGameplayActive(lost)).toBe(false);
  });

  it("ignores pause events outside playing", () => {
    const title = createGameState();
    expect(transitionGameState(title, { type: "pause" }).phase).toBe("title");

    const won = transitionGameState(
      transitionGameState(title, { type: "start" }),
      { type: "bossDefeated" },
    );
    expect(transitionGameState(won, { type: "pause" }).phase).toBe("won");
  });

  it("restart from any end-state goes back to playing", () => {
    const lost = transitionGameState(
      transitionGameState(createGameState(), { type: "start" }),
      { type: "playerDied" },
    );
    const restarted = transitionGameState(lost, { type: "restart" });
    expect(restarted.phase).toBe("playing");
    expect(isGameplayActive(restarted)).toBe(true);
  });

  it("once won, further damage does not flip to lost", () => {
    const won = transitionGameState(
      transitionGameState(createGameState(), { type: "start" }),
      { type: "bossDefeated" },
    );
    const stillWon = transitionGameState(won, { type: "playerDied" });
    expect(stillWon.phase).toBe("won");
    expect(transitionGameState(won, { type: "start" }).phase).toBe("won");
    expect(transitionGameState(won, { type: "resume" }).phase).toBe("won");
    expect(transitionGameState(won, { type: "bossDefeated" }).phase).toBe("won");
    expect(transitionGameState(won, { type: "unknownEvent" }).phase).toBe("won");
  });
});
