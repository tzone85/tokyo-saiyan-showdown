import { clamp } from "./collision3d.js";
import { GAME_PHASES } from "./gameState.js";
import { MULTIPLAYER_MODES } from "./multiplayerArena.js";

const PREVENT_DEFAULT_KEYS = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyC",
  "KeyD",
  "KeyE",
  "KeyF",
  "KeyG",
  "KeyJ",
  "KeyK",
  "KeyT",
  "KeyU",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ShiftLeft",
  "ShiftRight",
  "Space",
]);

export function classifyKeyDownEvent({
  code,
  repeat = false,
  wasKeyAlreadyDown = false,
  targetTagName = "DIV",
  phase = GAME_PHASES.PLAYING,
  selectedMode = MULTIPLAYER_MODES.SOLO,
  finishingBlastActive = false,
  finishingBlastQueued = false,
}) {
  if (targetTagName === "INPUT") {
    return { action: "ignore_input", preventDefault: false };
  }

  if (code === "Escape" && !repeat) {
    if (phase === GAME_PHASES.PLAYING) {
      return { action: "pause", preventDefault: false };
    }
    if (phase === GAME_PHASES.PAUSED) {
      return { action: "resume", preventDefault: false };
    }
    return { action: "noop", preventDefault: false };
  }

  if ((code === "Enter" || code === "NumpadEnter") && !repeat) {
    if (phase === GAME_PHASES.TITLE) {
      return { action: "start_match", preventDefault: false };
    }
    if (phase === GAME_PHASES.WON || phase === GAME_PHASES.LOST) {
      return { action: "restart_match", preventDefault: false };
    }
    return { action: "noop", preventDefault: false };
  }

  if (
    code === "KeyM" &&
    !repeat &&
    selectedMode !== MULTIPLAYER_MODES.LOCAL_2P
  ) {
    return { action: "toggle_mute", preventDefault: false };
  }

  const preventDefault = PREVENT_DEFAULT_KEYS.has(code);
  const effects = {
    action: "gameplay_key",
    preventDefault,
    recordKeyDown: true,
    jump: code === "Space",
    torch: code === "KeyT" && !repeat,
    kiBurst: code === "KeyK" && !repeat,
    kiOrb: code === "KeyJ" && !repeat,
    melee: code === "KeyE" && !repeat,
    overdrive: code === "KeyG" && !repeat,
    toggleCamera: code === "KeyC" && !repeat && !wasKeyAlreadyDown,
    finishingBlast:
      code === "KeyU" &&
      !repeat &&
      !wasKeyAlreadyDown &&
      !finishingBlastActive &&
      !finishingBlastQueued,
    p2Jump:
      selectedMode === MULTIPLAYER_MODES.LOCAL_2P && !repeat && code === "KeyM",
    p2KiOrb:
      selectedMode === MULTIPLAYER_MODES.LOCAL_2P && !repeat && code === "KeyI",
    p2Melee:
      selectedMode === MULTIPLAYER_MODES.LOCAL_2P && !repeat && code === "KeyO",
    p2Overdrive:
      selectedMode === MULTIPLAYER_MODES.LOCAL_2P && !repeat && code === "KeyL",
    p2FinishingBlast:
      selectedMode === MULTIPLAYER_MODES.LOCAL_2P && !repeat && code === "KeyP",
  };

  return effects;
}

export function buildHudViewModel({
  playerStats,
  finalBoss,
  combat,
  selectedMode,
  lanStatus,
  mpArena,
}) {
  const playerRatio = clamp(
    playerStats.health / Math.max(1, playerStats.maxHealth),
    0,
    1,
  );
  const bossRatio = clamp(
    finalBoss.health / Math.max(1, finalBoss.maxHealth),
    0,
    1,
  );
  const kiRatio = clamp(combat.ki / Math.max(1, combat.maxKi), 0, 1);

  const isCoop = Boolean(mpArena && mpArena.mode === MULTIPLAYER_MODES.COOP);
  const allyStats = isCoop ? mpArena.guest.stats : null;
  const allyRatio = allyStats
    ? clamp(allyStats.health / Math.max(1, allyStats.maxHealth), 0, 1)
    : 0;

  let netLabel = "SOLO ARCADE";
  if (selectedMode === MULTIPLAYER_MODES.LOCAL_2P) {
    netLabel = "LOCAL 2P VERSUS";
  } else if (selectedMode !== MULTIPLAYER_MODES.SOLO) {
    const roleLabel = (lanStatus.role || "LAN").toUpperCase();
    const pingLabel = lanStatus.pingMs ? ` • ${lanStatus.pingMs}ms` : "";
    netLabel = `LAN ${lanStatus.roomCode} • ${roleLabel}${pingLabel}`;
  }

  const showCombo = combat.comboCount >= 2 && combat.comboTimer > 0;

  return {
    playerHealthLabel: `${playerStats.health}/${playerStats.maxHealth}`,
    bossHealthLabel: `${finalBoss.health}/${finalBoss.maxHealth}`,
    playerRatio,
    bossRatio,
    kiRatio,
    playerBadgeText: combat.overdriveActive ? "⚡ SSJ BLUE" : "SSJ LV.10",
    bossName: finalBoss.name || "Vegita",
    showAlly: isCoop,
    allyHealthLabel: allyStats
      ? `${allyStats.health}/${allyStats.maxHealth}`
      : "0/200",
    allyRatio,
    showCombo,
    comboText: showCombo ? `${combat.comboCount}x SAIYAN COMBO!` : "",
    netLabel,
  };
}

export function computeRadarPoints({
  player,
  finalBoss,
  obstacles = [],
  width = 84,
  height = 84,
  scale = 1.25,
}) {
  const cx = width / 2;
  const cy = height / 2;

  const coverDots = obstacles
    .filter((obs) => obs.type !== "building")
    .map((obs) => ({
      x: cx + (obs.hitbox.x - player.x) * scale,
      y: cy + (obs.hitbox.z - player.z) * scale,
    }));

  const bossDot = {
    x: clamp(cx + (finalBoss.position.x - player.x) * scale, 6, width - 6),
    y: clamp(cy + (finalBoss.position.z - player.z) * scale, 6, height - 6),
  };

  return {
    playerDot: { x: cx, y: cy },
    bossDot,
    coverDots,
  };
}

export function describeCombatEventFeedback(evt) {
  switch (evt.type) {
    case "ki_orb_fired":
      return { sound: "ki_orb", overdrive: Boolean(evt.overdrive), toast: null };
    case "ki_orb_hit":
      return {
        sound: "hit_light",
        toast: {
          text: `KI ORB -${evt.damage} HP! (${evt.comboCount}x)`,
          color: "#36f7ff",
        },
      };
    case "melee_swing":
      return { sound: "melee_swing", toast: null };
    case "melee_hit":
      return {
        sound: "hit_heavy",
        toast: {
          text: `MELEE RUSH -${evt.damage} HP! (${evt.comboCount}x)`,
          color: "#ffd54a",
        },
      };
    case "overdrive_activated":
      return {
        sound: "overdrive",
        toast: { text: "⚡ SSJ BLUE OVERDRIVE!", color: "#36f7ff" },
      };
    case "finishing_blast_fired":
      return {
        sound: "finishing_blast",
        isBoss: evt.owner !== "host",
        toast: null,
      };
    case "finishing_blast_hit":
      return {
        sound: "hit_heavy",
        toast: {
          text: `FINISHING BLAST -${evt.damage} HP!`,
          color: "#ff6ab8",
        },
      };
    case "ko":
      return {
        sound: "ko_fanfare",
        victory: evt.winner === "host" || evt.winner === "coop_team",
        toast: { text: "💥 DRAMATIC FINISH!", color: "#ffd54a" },
      };
    default:
      return null;
  }
}

export function buildShareableLanUrl({
  roomCode = "SAJN",
  lanUrls = [],
  fallbackOrigin = "http://localhost:5173",
}) {
  const code = String(roomCode || "SAJN").trim().toUpperCase();
  const firstUrl = (lanUrls[0] ? lanUrls[0].split("?")[0] : fallbackOrigin).replace(
    /\/+$/,
    "",
  );
  return `${firstUrl}/?room=${code}`;
}
