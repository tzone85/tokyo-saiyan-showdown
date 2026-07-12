export const GAME_PHASES = Object.freeze({
  TITLE: "title",
  PLAYING: "playing",
  PAUSED: "paused",
  WON: "won",
  LOST: "lost",
});

export function createGameState(overrides = {}) {
  return {
    phase: GAME_PHASES.TITLE,
    ...overrides,
  };
}

export function isGameplayActive(state) {
  return state.phase === GAME_PHASES.PLAYING;
}

export function transitionGameState(state, event) {
  switch (event.type) {
    case "start":
      return state.phase === GAME_PHASES.TITLE ? toPhase(state, GAME_PHASES.PLAYING) : state;
    case "pause":
      return state.phase === GAME_PHASES.PLAYING ? toPhase(state, GAME_PHASES.PAUSED) : state;
    case "resume":
      return state.phase === GAME_PHASES.PAUSED ? toPhase(state, GAME_PHASES.PLAYING) : state;
    case "bossDefeated":
      return state.phase === GAME_PHASES.PLAYING ? toPhase(state, GAME_PHASES.WON) : state;
    case "playerDied":
      return state.phase === GAME_PHASES.PLAYING ? toPhase(state, GAME_PHASES.LOST) : state;
    case "restart":
      return toPhase(state, GAME_PHASES.PLAYING);
    default:
      return state;
  }
}

function toPhase(state, phase) {
  return { ...state, phase };
}
