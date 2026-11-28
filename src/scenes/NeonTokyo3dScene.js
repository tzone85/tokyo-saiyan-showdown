import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { SoundEngine } from "../audio/soundEngine.js";
import {
  applyFinishingBlastDamageToBoss,
  applyFinishingBlastDamageToPlayer,
  createFinalBoss,
  createPlayerStats,
} from "../core/bossCombat.js";
import {
  createCameraView,
  getCameraRig,
  toggleCameraView,
} from "../core/cameraView.js";
import {
  createVegitaAiState,
  updateVegitaAi,
} from "../core/bossAi.js";
import { createCombatState, stepCombatState } from "../core/combatSystem.js";
import { createNeonTokyoEnvironment3d } from "../core/environment3d.js";
import {
  GAME_PHASES,
  createGameState,
  isGameplayActive,
  transitionGameState,
} from "../core/gameState.js";
import {
  createFinishingBlast,
  finishingBlastHitsTarget,
  triggerFinishingBlast,
  updateFinishingBlast,
} from "../core/finishingBlast.js";
import { createInventory, updateInventory } from "../core/inventory.js";
import { createKiEffects, updateKiEffects } from "../core/kiEffects.js";
import {
  KO_SLOWMO_DELAY,
  MULTIPLAYER_MODES,
  createMultiplayerArena,
  generateRoomCode,
  interpolatePlayerPose,
  serializeArenaSnapshot,
  stepMultiplayerArena,
} from "../core/multiplayerArena.js";
import { createPlayer3d, updatePlayerPhysics3d } from "../core/player3d.js";
import {
  buildHudViewModel,
  buildShareableLanUrl,
  classifyKeyDownEvent,
  computeRadarPoints,
  describeCombatEventFeedback,
} from "../core/sceneController.js";
import { LanMultiplayerClient } from "../net/lanClient.js";

const palette = {
  sky: 0x050c1d,
  fog: 0x0e1830,
  street: 0x1a2232,
  lane: 0xffd54a,
  cyan: 0x0eb8d8,
  cyanBright: 0x36f7ff,
  pink: 0xff6ab8,
  red: 0xe3455f,
  green: 0x45b878,
  yellow: 0xffd54a,
  white: 0xf6f4ff,
  asphalt: 0x3b4352,
  buildingA: 0x1e2a40,
  buildingB: 0x283650,
  moon: 0xd9e7ff,
};

export function startNeonTokyo3dScene(container) {
  const game = new NeonTokyo3dScene(container);
  game.start();
  return game;
}

class NeonTokyo3dScene {
  constructor(container) {
    this.container = container;
    this.environment = createNeonTokyoEnvironment3d();
    this.sound = new SoundEngine();
    this.inventory = createInventory();
    this.kiEffects = createKiEffects({ level: 10 });
    this.combat = createCombatState();
    this.currentLevel = 10;
    this.superSaiyanActive = true;
    this.finishingBlast = createFinishingBlast();
    this.bossFinishingBlast = createFinishingBlast();
    this.playerStats = createPlayerStats();
    this.finalBoss = createFinalBoss();
    this.vegitaAi = createVegitaAiState();
    this.player = createPlayer3d();
    this.cameraView = createCameraView();
    this.gameState = createGameState();
    this.debugMode = detectDebugMode();

    // Multiplayer & Game Mode state
    this.selectedMode = MULTIPLAYER_MODES.SOLO;
    this.mpArena = null;
    this.remoteGuestInput = {};
    this.guestOneShotQueue = {
      jump: false,
      kiOrb: false,
      melee: false,
      overdrive: false,
      finishingBlast: false,
    };
    this.p2OneShotQueue = {
      jump: false,
      kiOrb: false,
      melee: false,
      overdrive: false,
      finishingBlast: false,
    };
    this.lanStatus = {
      connected: false,
      transportType: "none",
      role: null,
      roomCode: generateRoomCode(),
      mode: MULTIPLAYER_MODES.VERSUS,
      peerConnected: false,
      peerName: null,
      pingMs: 0,
      lanUrls: [],
      activeRooms: [],
    };
    this.lanClient = new LanMultiplayerClient({
      onMessage: (msg) => this.handleLanMessage(msg),
      onStatusChange: (status) => {
        this.lanStatus = { ...this.lanStatus, ...status };
        this.syncLanLobbyUi();
      },
    });

    this.keys = new Set();
    this.jumpQueued = false;
    this.torchQueued = false;
    this.kiOrbQueued = false;
    this.meleeQueued = false;
    this.overdriveQueued = false;
    this.finishingBlastQueued = false;
    this.playerBlastDamagePending = false;
    this.playerBlastKeyEvents = 0;
    this.playerBlastShots = 0;
    this.keyUUpEvents = 0;
    this.lastKeyUWasHeld = false;
    this.bossBlastShots = 0;
    this.bossBlastHits = 0;
    this.bossBlastMisses = 0;
    this.bossMeleeHits = 0;
    this.bossFinishingBlastAimOffset = 0;
    this.kiBurstTimer = 0;
    this.koDelayTimer = 0;
    this.pendingEndEvent = null;
    this.vegitaLastActions = [];
    this.projectileMeshes = new Map();
    this.lastTime = 0;
    this.animationFrame = 0;
  }

  start() {
    this.createRenderer();
    this.createScene();
    this.createLights();
    this.createWorld();
    this.createPlayer();
    this.createAllyFighter();
    this.createFinalBoss();
    this.createProjectileLayer();
    this.createAtmosphereParticles();
    this.createPostProcessing();
    this.createInventoryHud();
    this.createActionBar();
    this.createHud();
    this.createOverlays();
    this.bindInput();
    this.registerDebugHooks();
    this.syncOverlays();
    this.resize();
    this.checkUrlRoomJoin();
    window.addEventListener("resize", () => this.resize());
    this.animationFrame = requestAnimationFrame((time) => this.update(time));
  }

  checkUrlRoomJoin() {
    if (typeof window === "undefined") return;
    try {
      const params = new URLSearchParams(window.location.search);
      const roomParam = params.get("room");
      if (roomParam) {
        const cleanCode = roomParam.trim().toUpperCase();
        this.selectGameMode(MULTIPLAYER_MODES.VERSUS);
        if (this.roomCodeInput) {
          this.roomCodeInput.value = cleanCode;
        }
        this.lanClient.joinRoom({ roomCode: cleanCode, playerName: "LAN Fighter" });
      } else {
        this.lanClient.fetchLanInfo().then(() => this.syncLanLobbyUi());
      }
    } catch {
      // ignore URL parse error
    }
  }

  createPostProcessing() {
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    const size = new THREE.Vector2(
      this.container.clientWidth || window.innerWidth,
      this.container.clientHeight || window.innerHeight,
    );
    this.bloomPass = new UnrealBloomPass(size, 0.58, 0.68, 0.58);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  createRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.container.replaceChildren(this.renderer.domElement);
  }

  createScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(palette.sky);
    this.scene.fog = new THREE.Fog(palette.fog, 34, 145);
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 180);
    this.camera.position.set(0, 5.5, 11);
    this.scene.add(this.camera);
  }

  createLights() {
    const ambient = new THREE.HemisphereLight(0x8bb8ff, 0x141629, 0.85);
    this.scene.add(ambient);

    const moon = new THREE.DirectionalLight(0xb8d4ff, 0.95);
    moon.position.set(-10, 18, 12);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    this.scene.add(moon);

    this.scene.add(createPointLight(palette.pink, -8, 3.6, -6, 2.6));
    this.scene.add(createPointLight(palette.cyan, 8, 3.6, 5, 2.6));
    this.scene.add(createPointLight(palette.yellow, 0, 4.8, -10, 2.2));
  }

  createWorld() {
    this.scene.add(createStreet(this.environment.world));
    this.scene.add(createGrassPatches(this.environment.grassPatches));
    this.scene.add(createLaneMarkers(this.environment.world));
    this.scene.add(createStreetLights(this.environment.streetLights));
    this.scene.add(createMoon());
    this.scene.add(createTokyoTowerLandmark());
    this.createBuildings();
    this.createObstacles();
  }

  createBuildings() {
    const sharedMaterials = getBuildingSharedMaterials();
    for (const [index, buildingObstacle] of this.environment.buildings.entries()) {
      const { hitbox } = buildingObstacle;
      const building = createBuilding(
        hitbox.width,
        hitbox.height,
        hitbox.depth,
        index,
        sharedMaterials,
      );

      building.position.set(hitbox.x, hitbox.y, hitbox.z);
      building.rotation.y = hitbox.x > 0 ? Math.PI : 0;
      this.scene.add(building);

      if (this.debugMode) {
        const helper = createHitboxOutline(hitbox);
        helper.position.set(hitbox.x, hitbox.y, hitbox.z);
        this.scene.add(helper);
      }
    }
  }

  createObstacles() {
    this.obstacleMeshes = new Map();

    for (const obstacle of this.environment.obstacles) {
      if (obstacle.type === "building") {
        continue;
      }

      const mesh =
        obstacle.type === "car"
          ? createCar(obstacle.id)
          : createTree(obstacle.id);

      mesh.position.set(obstacle.hitbox.x, 0, obstacle.hitbox.z);
      this.scene.add(mesh);
      this.obstacleMeshes.set(obstacle.id, mesh);

      if (this.debugMode) {
        const helper = createHitboxOutline(obstacle.hitbox);
        helper.position.set(obstacle.hitbox.x, obstacle.hitbox.y, obstacle.hitbox.z);
        this.scene.add(helper);
      }
    }
  }

  createPlayer() {
    this.playerGroup = createAnimePlayer({ primaryColor: 0xff7438, secondaryColor: 0x1d36d8 });
    this.kiRig = createKiRig();
    this.playerGroup.add(this.kiRig.group);
    this.finishingBlastRig = createFinishingBlastRig(palette.yellow, palette.cyanBright);
    this.playerGroup.add(this.finishingBlastRig.group);
    this.meleeWaveRig = createMeleeShockwaveRig(palette.cyanBright);
    this.playerGroup.add(this.meleeWaveRig.group);
    this.torchRig = createTorchRig();
    this.playerGroup.add(this.torchRig.group);
    this.firstPersonArmsRig = createFirstPersonArmsRig();
    this.camera.add(this.firstPersonArmsRig.group);
    this.scene.add(this.playerGroup);
    this.syncPlayerMesh();
    this.syncTorch();
  }

  createAllyFighter() {
    this.allyGroup = createAnimePlayer({ primaryColor: 0x1e60d8, secondaryColor: 0xffd54a });
    this.allyKiRig = createKiRig();
    this.allyGroup.add(this.allyKiRig.group);
    this.allyFinishingBlastRig = createFinishingBlastRig(palette.cyanBright, palette.yellow);
    this.allyGroup.add(this.allyFinishingBlastRig.group);
    this.allyGroup.visible = false;
    this.scene.add(this.allyGroup);
  }

  createFinalBoss() {
    this.finalBossGroup = createVegitaBoss();
    this.bossKiRig = createKiRig(palette.pink);
    this.finalBossGroup.add(this.bossKiRig.group);
    this.bossFinishingBlastRig = createFinishingBlastRig(palette.pink, palette.red);
    this.finalBossGroup.add(this.bossFinishingBlastRig.group);
    this.scene.add(this.finalBossGroup);
    this.syncBoss();
  }

  createProjectileLayer() {
    this.projectileGroup = new THREE.Group();
    this.scene.add(this.projectileGroup);
  }

  createAtmosphereParticles() {
    const count = 180;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const colorChoices = [
      new THREE.Color(palette.cyanBright),
      new THREE.Color(palette.pink),
      new THREE.Color(palette.yellow),
    ];

    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (Math.random() - 0.5) * 64;
      positions[i * 3 + 1] = 0.6 + Math.random() * 14;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 180;
      const c = colorChoices[i % colorChoices.length];
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));

    const material = new THREE.PointsMaterial({
      size: 0.24,
      vertexColors: true,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.atmospherePoints = new THREE.Points(geometry, material);
    this.scene.add(this.atmospherePoints);
  }

  createInventoryHud() {
    this.inventoryHud = document.createElement("div");
    this.inventoryHud.className = "inventory";

    this.torchSlot = document.createElement("div");
    this.torchSlot.className = "inventory-slot";
    this.torchSlot.setAttribute("aria-label", "Torch");
    this.torchSlot.title = "Toggle Torch (T)";
    this.torchSlot.addEventListener("click", () => {
      this.torchQueued = true;
    });

    const torchIcon = document.createElement("div");
    torchIcon.className = "torch-icon";
    this.torchSlot.append(torchIcon);
    this.inventoryHud.append(this.torchSlot);
    this.container.append(this.inventoryHud);
  }

  createActionBar() {
    this.actionBar = document.createElement("div");
    this.actionBar.className = "action-bar";

    const abilities = [
      { id: "orb", key: "J", label: "Ki Orb", onClick: () => { this.kiOrbQueued = true; } },
      { id: "melee", key: "E", label: "Melee", onClick: () => { this.meleeQueued = true; } },
      { id: "ki", key: "K", label: "Charge", onClick: () => { this.kiBurstTimer = 0.6; } },
      { id: "overdrive", key: "G", label: "SSJ Blue", onClick: () => { this.overdriveQueued = true; } },
      { id: "blast", key: "U", label: "Finish", onClick: () => { this.queueFinishingBlast(); } },
      { id: "camera", key: "C", label: "Camera", onClick: () => { this.cameraView = toggleCameraView(this.cameraView); } },
      { id: "audio", key: "M", label: "Audio", onClick: () => { this.toggleAudioMute(); } },
    ];

    this.abilityPills = {};
    for (const item of abilities) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ability-pill ready";
      const keySpan = document.createElement("span");
      keySpan.className = "ability-key";
      keySpan.textContent = item.key;
      const labelSpan = document.createElement("span");
      labelSpan.textContent = item.label;
      btn.append(keySpan, labelSpan);
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        item.onClick();
      });
      this.actionBar.append(btn);
      this.abilityPills[item.id] = { button: btn, labelSpan };
    }

    this.container.append(this.actionBar);
  }

  createHud() {
    this.hud = document.createElement("div");
    this.hud.className = "hud";

    const leftColumn = document.createElement("div");
    leftColumn.className = "hud-column";

    this.playerNameLabel = document.createElement("span");
    this.playerNameLabel.textContent = "You";
    this.playerBadge = document.createElement("span");
    this.playerBadge.className = "fighter-badge";
    this.playerBadge.textContent = "SSJ LV.10";
    this.playerHealthText = document.createElement("span");
    this.playerHealthFill = document.createElement("div");
    this.playerKiFill = document.createElement("div");

    this.playerPanel = createHealthPanel({
      nameElement: this.playerNameLabel,
      badgeElement: this.playerBadge,
      valueElement: this.playerHealthText,
      fillElement: this.playerHealthFill,
      kiFillElement: this.playerKiFill,
    });

    // Optional Co-op Ally Panel
    this.allyNameLabel = document.createElement("span");
    this.allyNameLabel.textContent = "Saiyan Ally";
    this.allyBadge = document.createElement("span");
    this.allyBadge.className = "fighter-badge";
    this.allyBadge.textContent = "CO-OP P2";
    this.allyHealthText = document.createElement("span");
    this.allyHealthFill = document.createElement("div");
    this.allyPanel = createHealthPanel({
      nameElement: this.allyNameLabel,
      badgeElement: this.allyBadge,
      valueElement: this.allyHealthText,
      fillElement: this.allyHealthFill,
    });
    this.allyPanel.classList.add("ally");
    this.allyPanel.style.display = "none";

    leftColumn.append(this.playerPanel, this.allyPanel);

    // Center Tactical Radar + Network Status + Combo Banner
    const centerHud = document.createElement("div");
    centerHud.className = "hud-center";

    this.radarCanvas = document.createElement("canvas");
    this.radarCanvas.width = 84;
    this.radarCanvas.height = 84;
    this.radarCanvas.className = "radar-box";

    this.netPill = document.createElement("div");
    this.netPill.className = "net-pill";
    this.netPill.innerHTML = `<span class="net-dot"></span><span>SOLO ARCADE</span>`;

    this.comboBanner = document.createElement("div");
    this.comboBanner.className = "combo-banner";
    this.comboBanner.textContent = "2x COMBO!";

    centerHud.append(this.radarCanvas, this.netPill, this.comboBanner);

    // Right Column: Boss / Opponent Panel
    const rightColumn = document.createElement("div");
    rightColumn.className = "hud-column";

    this.bossNameLabel = document.createElement("span");
    this.bossNameLabel.textContent = "Vegita";
    this.bossBadge = document.createElement("span");
    this.bossBadge.className = "fighter-badge";
    this.bossBadge.textContent = "BOSS LV.10";
    this.bossHealthText = document.createElement("span");
    this.bossHealthFill = document.createElement("div");
    this.bossKiFill = document.createElement("div");

    this.bossPanel = createHealthPanel({
      nameElement: this.bossNameLabel,
      badgeElement: this.bossBadge,
      valueElement: this.bossHealthText,
      fillElement: this.bossHealthFill,
      kiFillElement: this.bossKiFill,
    });
    this.bossPanel.classList.add("boss");
    rightColumn.append(this.bossPanel);

    this.hud.append(leftColumn, centerHud, rightColumn);
    this.container.append(this.hud);

    this.combatFeed = document.createElement("div");
    this.combatFeed.className = "combat-feed";
    this.container.append(this.combatFeed);

    this.syncHud();
  }

  pushCombatToast(text, color = "#ffd54a") {
    if (!this.combatFeed) return;
    const toast = document.createElement("div");
    toast.className = "combat-toast";
    toast.style.color = color;
    toast.style.borderColor = color;
    toast.textContent = text;
    this.combatFeed.append(toast);
    setTimeout(() => toast.remove(), 980);
  }

  createOverlays() {
    this.overlays = {
      title: this.createTitleOverlay(),
      paused: createOverlay({
        title: "Paused",
        subtitle: "Catch your breath, Saiyan.",
        buttonLabel: "Press Esc to Resume",
      }),
      won: createOverlay({
        title: "Vegita Defeated",
        subtitle: "Earth is safe — for now. Press Enter for a rematch.",
        buttonLabel: "Press Enter to Replay",
      }),
      lost: createOverlay({
        title: "You Were Defeated",
        subtitle: "Vegita lets out a smirk. Press Enter to try again.",
        buttonLabel: "Press Enter to Retry",
      }),
    };

    this.overlays.title.button.addEventListener("click", () => this.startSelectedMode());
    this.overlays.paused.button.addEventListener("click", () => this.dispatchGameEvent({ type: "resume" }));
    this.overlays.won.button.addEventListener("click", () => this.restartMatch());
    this.overlays.lost.button.addEventListener("click", () => this.restartMatch());

    for (const overlay of Object.values(this.overlays)) {
      this.container.append(overlay.root);
    }
  }

  createTitleOverlay() {
    const base = createOverlay({
      title: "Tokyo Saiyan Showdown",
      subtitle:
        "Vegita has descended on neon-lit Tokyo. Charge Ki, unleash rapid Ki Orbs, clash in melee, or battle a friend on the same Wi-Fi / LAN!",
      buttonLabel: "Press Enter to Start",
      controls: GAME_CONTROLS,
    });

    // Mode Selector Tabs
    const modeTabs = document.createElement("div");
    modeTabs.className = "mode-tabs";

    const modes = [
      { id: MULTIPLAYER_MODES.SOLO, label: "⚡ Solo vs. Vegita AI" },
      { id: MULTIPLAYER_MODES.VERSUS, label: "🌐 LAN 1v1 Versus (Wi-Fi)" },
      { id: MULTIPLAYER_MODES.COOP, label: "🔥 LAN 2P Co-op Raid (Wi-Fi)" },
      { id: MULTIPLAYER_MODES.LOCAL_2P, label: "🎮 Same-Keyboard 2P" },
    ];

    this.modeTabButtons = {};
    for (const m of modes) {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = `mode-tab ${m.id === this.selectedMode ? "active" : ""}`;
      tab.textContent = m.label;
      tab.addEventListener("click", () => this.selectGameMode(m.id));
      modeTabs.append(tab);
      this.modeTabButtons[m.id] = tab;
    }

    // LAN Multiplayer Lobby Card
    this.lanCard = document.createElement("div");
    this.lanCard.className = "lan-card";

    const hostRow = document.createElement("div");
    hostRow.className = "lan-row";

    const hostBtn = document.createElement("button");
    hostBtn.type = "button";
    hostBtn.className = "overlay-button";
    hostBtn.style.marginTop = "0";
    hostBtn.style.padding = "9px 16px";
    hostBtn.style.fontSize = "13px";
    hostBtn.textContent = "Host LAN Room";
    hostBtn.addEventListener("click", () => {
      const code = this.roomCodeInput.value.trim().toUpperCase() || generateRoomCode();
      this.roomCodeInput.value = code;
      this.lanClient.hostRoom({
        roomCode: code,
        mode: this.selectedMode,
        playerName: "Saiyan Host",
      });
    });

    const joinWrap = document.createElement("div");
    joinWrap.style.display = "flex";
    joinWrap.style.gap = "8px";
    joinWrap.style.alignItems = "center";

    this.roomCodeInput = document.createElement("input");
    this.roomCodeInput.type = "text";
    this.roomCodeInput.maxLength = 6;
    this.roomCodeInput.value = this.lanStatus.roomCode;
    this.roomCodeInput.placeholder = "CODE";
    this.roomCodeInput.className = "lan-input";

    const joinBtn = document.createElement("button");
    joinBtn.type = "button";
    joinBtn.className = "overlay-button secondary";
    joinBtn.style.marginTop = "0";
    joinBtn.style.padding = "9px 16px";
    joinBtn.style.fontSize = "13px";
    joinBtn.textContent = "Join Room";
    joinBtn.addEventListener("click", () => {
      this.lanClient.joinRoom({
        roomCode: this.roomCodeInput.value.trim().toUpperCase() || "AUTO",
        playerName: "Player 2",
      });
    });

    joinWrap.append(this.roomCodeInput, joinBtn);
    hostRow.append(hostBtn, joinWrap);

    const urlRow = document.createElement("div");
    urlRow.className = "lan-row";
    this.lanUrlBox = document.createElement("div");
    this.lanUrlBox.className = "lan-url-box";
    this.lanUrlBox.textContent = "Click 'Host LAN Room' to generate a shareable same-network link.";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "overlay-button secondary";
    copyBtn.style.marginTop = "0";
    copyBtn.style.padding = "8px 14px";
    copyBtn.style.fontSize = "12px";
    copyBtn.textContent = "Copy LAN Link";
    copyBtn.addEventListener("click", () => {
      const shareUrl = this.getShareableLanUrl();
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(shareUrl).then(() => {
          copyBtn.textContent = "Copied!";
          setTimeout(() => {
            copyBtn.textContent = "Copy LAN Link";
          }, 1500);
        });
      }
    });
    urlRow.append(this.lanUrlBox, copyBtn);

    this.lanStatusText = document.createElement("div");
    this.lanStatusText.className = "lan-status-text";
    this.lanStatusText.textContent =
      "Same-Network Tip: Player 2 can open the LAN URL on any device on your Wi-Fi or enter the 4-letter Room Code.";

    this.lanCard.append(hostRow, urlRow, this.lanStatusText);

    // Insert mode tabs and LAN card right above the main Start button
    base.root.insertBefore(modeTabs, base.button);
    base.root.insertBefore(this.lanCard, base.button);

    return base;
  }

  selectGameMode(mode) {
    this.selectedMode = mode;
    for (const [id, tab] of Object.entries(this.modeTabButtons || {})) {
      tab.classList.toggle("active", id === mode);
    }

    const isLanMode =
      mode === MULTIPLAYER_MODES.VERSUS || mode === MULTIPLAYER_MODES.COOP;
    if (this.lanCard) {
      this.lanCard.classList.toggle("visible", isLanMode);
    }

    if (isLanMode) {
      this.lanClient.connect().then(() => {
        this.lanClient.fetchLanInfo().then(() => this.syncLanLobbyUi());
      });
      if (this.lanStatus.role === "host") {
        this.lanClient.sendModeChange(mode);
      }
    }
    this.syncLanLobbyUi();
  }

  getShareableLanUrl() {
    const code = this.lanStatus.roomCode || this.roomCodeInput?.value || "SAJN";
    const fallbackOrigin =
      typeof window !== "undefined" ? window.location.origin : "http://localhost:5173";
    return buildShareableLanUrl({
      roomCode: code,
      lanUrls: this.lanStatus.lanUrls,
      fallbackOrigin,
    });
  }

  syncLanLobbyUi() {
    if (!this.lanUrlBox || !this.lanStatusText) return;
    const shareUrl = this.getShareableLanUrl();
    this.lanUrlBox.textContent = `Share on Wi-Fi: ${shareUrl}`;

    if (this.lanStatus.role === "host") {
      if (this.lanStatus.peerConnected) {
        this.lanStatusText.textContent = `✅ ${this.lanStatus.peerName || "Player 2"} connected to Room ${this.lanStatus.roomCode}! Press Start / Enter to launch!`;
      } else {
        this.lanStatusText.textContent = `📡 Hosting Room [${this.lanStatus.roomCode}] (${this.selectedMode.toUpperCase()}). Waiting for Player 2 on Wi-Fi (or press Start now)...`;
      }
    } else if (this.lanStatus.role === "guest") {
      this.lanStatusText.textContent = `⚡ Connected to Room [${this.lanStatus.roomCode}] as Player 2! Waiting for Host to start (or click Start)...`;
    }
  }

  handleLanMessage(msg) {
    switch (msg.type) {
      case "room_error": {
        if (this.lanStatusText) {
          this.lanStatusText.textContent = `⚠️ ${msg.message}`;
        }
        break;
      }

      case "peer_joined": {
        this.pushCombatToast(`${msg.guestName || "PLAYER 2"} JOINED LAN!`, "#36f7ff");
        if (this.gameState.phase === GAME_PHASES.PLAYING && this.mpArena) {
          this.lanClient.sendMatchStart(serializeArenaSnapshot(this.mpArena));
        }
        break;
      }

      case "room_joined": {
        this.selectedMode = msg.mode || MULTIPLAYER_MODES.VERSUS;
        this.selectGameMode(this.selectedMode);
        break;
      }

      case "match_start": {
        if (msg.mode) {
          this.selectedMode = msg.mode;
        }
        this.mpArena = createMultiplayerArena({
          mode: this.selectedMode,
          roomCode: this.lanStatus.roomCode,
        });
        if (msg.snapshot) {
          this.applyRemoteSnapshot(msg.snapshot);
        }
        this.sound.startBgm();
        this.dispatchGameEvent({ type: "start" });
        break;
      }

      case "guest_input": {
        if (this.lanStatus.role === "host" && msg.input) {
          this.remoteGuestInput = msg.input;
          if (msg.input.jump) this.guestOneShotQueue.jump = true;
          if (msg.input.kiOrb) this.guestOneShotQueue.kiOrb = true;
          if (msg.input.melee) this.guestOneShotQueue.melee = true;
          if (msg.input.overdrive) this.guestOneShotQueue.overdrive = true;
          if (msg.input.finishingBlast) this.guestOneShotQueue.finishingBlast = true;
        }
        break;
      }

      case "state_snapshot": {
        if (this.lanStatus.role === "guest" && msg.snapshot) {
          if (this.gameState.phase === GAME_PHASES.TITLE) {
            this.dispatchGameEvent({ type: "start" });
          }
          this.applyRemoteSnapshot(msg.snapshot);
        }
        break;
      }

      case "rematch": {
        this.restartMatch({ fromNetwork: true });
        if (msg.snapshot) {
          this.applyRemoteSnapshot(msg.snapshot);
        }
        break;
      }

      default:
        break;
    }
  }

  applyRemoteSnapshot(snapshot) {
    if (!this.mpArena) {
      this.mpArena = createMultiplayerArena({
        mode: snapshot.mode || this.selectedMode,
        roomCode: snapshot.roomCode || this.lanStatus.roomCode,
      });
    }

    this.mpArena.mode = snapshot.mode || this.mpArena.mode;
    this.mpArena.tick = snapshot.tick;
    this.mpArena.winner = snapshot.winner;
    this.mpArena.koTimer = snapshot.koTimer;
    this.mpArena.matchEnded = snapshot.matchEnded;

    if (snapshot.host) {
      this.mpArena.host = {
        ...this.mpArena.host,
        player: interpolatePlayerPose(
          this.mpArena.host.player,
          snapshot.host.player,
          0.55,
        ),
        stats: { ...this.mpArena.host.stats, ...snapshot.host.stats },
        kiEffects: { ...this.mpArena.host.kiEffects, ...snapshot.host.kiEffects },
        combat: { ...this.mpArena.host.combat, ...snapshot.host.combat },
        finishingBlast: { ...snapshot.host.finishingBlast },
      };
    }

    if (snapshot.guest) {
      this.mpArena.guest = {
        ...this.mpArena.guest,
        player: interpolatePlayerPose(
          this.mpArena.guest.player,
          snapshot.guest.player,
          0.6,
        ),
        stats: { ...this.mpArena.guest.stats, ...snapshot.guest.stats },
        kiEffects: { ...this.mpArena.guest.kiEffects, ...snapshot.guest.kiEffects },
        combat: { ...this.mpArena.guest.combat, ...snapshot.guest.combat },
        finishingBlast: { ...snapshot.guest.finishingBlast },
      };
    }

    if (snapshot.raidBoss && this.mpArena.raidBoss) {
      this.mpArena.raidBoss = {
        ...this.mpArena.raidBoss,
        ...snapshot.raidBoss,
      };
    }
    if (snapshot.raidBossBlast) {
      this.mpArena.raidBossBlast = { ...snapshot.raidBossBlast };
      this.mpArena.raidBossAimOffset = snapshot.raidBossAimOffset || 0;
    }

    if (Array.isArray(snapshot.events) && snapshot.events.length > 0) {
      this.handleCombatEvents(snapshot.events);
    }
  }

  startSelectedMode() {
    this.sound.startBgm();
    if (this.selectedMode !== MULTIPLAYER_MODES.SOLO) {
      this.mpArena = createMultiplayerArena({
        mode: this.selectedMode,
        roomCode: this.lanStatus.roomCode,
      });
      if (this.lanStatus.role === "host") {
        this.lanClient.sendMatchStart(serializeArenaSnapshot(this.mpArena));
      }
    } else {
      this.mpArena = null;
    }
    this.dispatchGameEvent({ type: "start" });
  }

  syncOverlays() {
    const phase = this.gameState.phase;
    for (const [key, overlay] of Object.entries(this.overlays)) {
      overlay.root.classList.toggle("visible", key === phase);
    }
  }

  dispatchGameEvent(event) {
    const previous = this.gameState;
    this.gameState = transitionGameState(previous, event);
    if (this.gameState !== previous) {
      this.syncOverlays();
    }
  }

  restartMatch({ fromNetwork = false } = {}) {
    this.playerStats = createPlayerStats();
    this.finalBoss = createFinalBoss();
    this.vegitaAi = createVegitaAiState();
    this.player = createPlayer3d();
    this.kiEffects = createKiEffects({ level: 10 });
    this.combat = createCombatState();
    this.inventory = createInventory();
    this.finishingBlast = createFinishingBlast();
    this.bossFinishingBlast = createFinishingBlast();
    this.playerBlastDamagePending = false;
    this.koDelayTimer = 0;
    this.pendingEndEvent = null;
    this.jumpQueued = false;
    this.kiOrbQueued = false;
    this.meleeQueued = false;
    this.overdriveQueued = false;
    this.finishingBlastQueued = false;

    if (this.selectedMode !== MULTIPLAYER_MODES.SOLO) {
      this.mpArena = createMultiplayerArena({
        mode: this.selectedMode,
        roomCode: this.lanStatus.roomCode,
      });
      if (!fromNetwork && this.lanStatus.peerConnected) {
        this.lanClient.sendRematch(serializeArenaSnapshot(this.mpArena));
      }
    } else {
      this.mpArena = null;
    }

    this.clearProjectileMeshes();
    this.syncPlayerMesh();
    this.syncTorch();
    this.syncKiEffects();
    this.syncBoss();
    this.syncFinishingBlast();
    this.syncBossFinishingBlast();
    this.syncHud();
    this.dispatchGameEvent({ type: "restart" });
  }

  toggleAudioMute() {
    const muted = this.sound.toggleMute();
    if (this.abilityPills?.audio) {
      this.abilityPills.audio.labelSpan.textContent = muted ? "Muted" : "Audio";
      this.abilityPills.audio.button.classList.toggle("active", !muted);
    }
  }

  queueFinishingBlast() {
    if (!this.finishingBlast.active && !this.finishingBlastQueued) {
      this.finishingBlastQueued = true;
      this.playerBlastKeyEvents += 1;
    }
  }

  bindInput() {
    window.addEventListener("keydown", (event) => {
      const wasKeyAlreadyDown = this.keys.has(event.code);
      const decision = classifyKeyDownEvent({
        code: event.code,
        repeat: Boolean(event.repeat),
        wasKeyAlreadyDown,
        targetTagName: event.target?.tagName || "DIV",
        phase: this.gameState.phase,
        selectedMode: this.selectedMode,
        finishingBlastActive: this.finishingBlast.active,
        finishingBlastQueued: this.finishingBlastQueued,
      });

      if (decision.action === "ignore_input" || decision.action === "noop") {
        return;
      }
      if (decision.action === "pause") {
        this.dispatchGameEvent({ type: "pause" });
        return;
      }
      if (decision.action === "resume") {
        this.dispatchGameEvent({ type: "resume" });
        return;
      }
      if (decision.action === "start_match") {
        this.startSelectedMode();
        return;
      }
      if (decision.action === "restart_match") {
        this.restartMatch();
        return;
      }
      if (decision.action === "toggle_mute") {
        this.toggleAudioMute();
        return;
      }

      if (decision.preventDefault) {
        event.preventDefault();
      }
      if (decision.recordKeyDown) {
        this.keys.add(event.code);
      }

      if (decision.jump) {
        this.jumpQueued = true;
        this.sound.playJump();
      }
      if (decision.torch) {
        this.torchQueued = true;
      }
      if (decision.kiBurst) {
        this.kiBurstTimer = 0.45;
      }
      if (decision.kiOrb) {
        this.kiOrbQueued = true;
      }
      if (decision.melee) {
        this.meleeQueued = true;
      }
      if (decision.overdrive) {
        this.overdriveQueued = true;
      }
      if (decision.toggleCamera) {
        this.cameraView = toggleCameraView(this.cameraView);
      }
      if (decision.finishingBlast) {
        this.finishingBlastQueued = true;
        this.playerBlastKeyEvents += 1;
        this.lastKeyUWasHeld = wasKeyAlreadyDown;
      }

      if (decision.p2Jump) this.p2OneShotQueue.jump = true;
      if (decision.p2KiOrb) this.p2OneShotQueue.kiOrb = true;
      if (decision.p2Melee) this.p2OneShotQueue.melee = true;
      if (decision.p2Overdrive) this.p2OneShotQueue.overdrive = true;
      if (decision.p2FinishingBlast) this.p2OneShotQueue.finishingBlast = true;
    });

    window.addEventListener("keyup", (event) => {
      this.keys.delete(event.code);
      if (event.code === "KeyU") {
        this.keyUUpEvents += 1;
      }
    });
  }

  readInput() {
    const input = {
      forward: this.keys.has("KeyW"),
      back: this.keys.has("KeyS"),
      rotateLeft: this.keys.has("KeyA"),
      rotateRight: this.keys.has("KeyD"),
      sprint: this.keys.has("ShiftLeft") || this.keys.has("ShiftRight"),
      jump: this.jumpQueued,
      fly: this.keys.has("KeyF"),
      ki: this.keys.has("KeyK") || this.kiBurstTimer > 0,
      kiOrb: this.kiOrbQueued,
      melee: this.meleeQueued,
      overdrive: this.overdriveQueued,
      finishingBlast: this.finishingBlastQueued,
    };

    this.jumpQueued = false;
    this.kiOrbQueued = false;
    this.meleeQueued = false;
    this.overdriveQueued = false;
    return input;
  }

  readLocalPlayer2Input() {
    const input = {
      forward: this.keys.has("ArrowUp"),
      back: this.keys.has("ArrowDown"),
      rotateLeft: this.keys.has("ArrowLeft"),
      rotateRight: this.keys.has("ArrowRight"),
      sprint: this.keys.has("ShiftRight"),
      fly: this.keys.has("KeyN"),
      ki: this.keys.has("KeyK"),
      jump: this.p2OneShotQueue.jump,
      kiOrb: this.p2OneShotQueue.kiOrb,
      melee: this.p2OneShotQueue.melee,
      overdrive: this.p2OneShotQueue.overdrive,
      finishingBlast: this.p2OneShotQueue.finishingBlast,
    };

    this.p2OneShotQueue = {
      jump: false,
      kiOrb: false,
      melee: false,
      overdrive: false,
      finishingBlast: false,
    };
    return input;
  }

  update(time) {
    const rawDt = Math.min((time - this.lastTime) / 1000 || 0, 0.033);
    this.lastTime = time;

    this.updateAtmosphere(rawDt);

    if (!isGameplayActive(this.gameState)) {
      this.sound.updateChargeLoop(false);
      this.updateCamera(rawDt);
      (this.composer ?? this.renderer).render(this.scene, this.camera);
      this.animationFrame = requestAnimationFrame((nextTime) => this.update(nextTime));
      return;
    }

    if (this.selectedMode !== MULTIPLAYER_MODES.SOLO && this.mpArena) {
      this.updateMultiplayerMatch(rawDt);
    } else {
      this.updateSoloMatch(rawDt);
    }

    (this.composer ?? this.renderer).render(this.scene, this.camera);
    this.animationFrame = requestAnimationFrame((nextTime) => this.update(nextTime));
  }

  updateSoloMatch(rawDt) {
    // Handle dramatic slow-motion KO window before showing Won/Lost overlay
    const dt = this.koDelayTimer > 0 ? rawDt * 0.32 : rawDt;
    if (this.koDelayTimer > 0) {
      this.koDelayTimer = Math.max(0, this.koDelayTimer - rawDt);
      this.finishingBlast = updateFinishingBlast(this.finishingBlast, dt);
      this.bossFinishingBlast = updateFinishingBlast(this.bossFinishingBlast, dt);
      this.syncFinishingBlast();
      this.syncBossFinishingBlast();
      this.syncBoss();
      this.updateCamera(rawDt);
      if (this.koDelayTimer <= 0 && this.pendingEndEvent) {
        const endEvt = this.pendingEndEvent;
        this.pendingEndEvent = null;
        this.dispatchGameEvent(endEvt);
      }
      return;
    }

    const input = this.readInput();
    let playerBlastTriggered = false;

    const speedMultiplier = this.combat.overdriveActive ? 1.25 : 1;
    const tunedPlayer = {
      ...this.player,
      walkSpeed: 5.8 * speedMultiplier,
    };

    this.player = updatePlayerPhysics3d(
      tunedPlayer,
      input,
      dt,
      this.environment,
    );
    this.inventory = updateInventory(this.inventory, { torch: this.torchQueued });
    this.kiBurstTimer = Math.max(0, this.kiBurstTimer - dt);
    this.kiEffects = updateKiEffects(
      this.kiEffects,
      { ki: input.ki || this.combat.overdriveActive },
      dt,
    );
    this.sound.updateChargeLoop(
      this.keys.has("KeyK") || this.kiBurstTimer > 0,
      this.kiEffects.charge,
    );

    // Step new Ki Orbs, Melee Rush, and Overdrive combat system
    const combatStep = stepCombatState({
      combat: this.combat,
      attacker: this.player,
      attackerId: "player",
      target: this.finalBoss,
      targetStats: null,
      input: {
        chargingKi: input.ki,
        kiOrb: input.kiOrb,
        melee: input.melee,
        toggleOverdrive: input.overdrive,
      },
      environment: this.environment,
      dt,
    });
    this.combat = combatStep.combat;
    this.player = combatStep.attacker;
    this.finalBoss = combatStep.target;
    this.handleCombatEvents(combatStep.events);

    if (this.finishingBlastQueued && !this.finishingBlast.active) {
      this.finishingBlast = triggerFinishingBlast(this.finishingBlast, {
        level: this.currentLevel,
        ssjActive: this.superSaiyanActive,
      });
      playerBlastTriggered = this.finishingBlast.triggered;
      this.playerBlastDamagePending = playerBlastTriggered;
      if (playerBlastTriggered) {
        this.playerBlastShots += 1;
        this.sound.playFinishingBlast(false);
      }
    } else {
      this.finishingBlast = updateFinishingBlast(this.finishingBlast, dt);
      if (!this.finishingBlast.active) {
        this.playerBlastDamagePending = false;
      }
    }

    const bossAiResult = updateVegitaAi({
      boss: this.finalBoss,
      player: this.player,
      playerStats: this.playerStats,
      ai: this.vegitaAi,
      incomingBlast: this.finishingBlast,
      environment: this.environment,
      dt,
    });
    this.finalBoss = bossAiResult.boss;
    this.playerStats = bossAiResult.playerStats;
    this.vegitaAi = bossAiResult.ai;
    this.vegitaLastActions = bossAiResult.actions;
    if (bossAiResult.actions.includes("dodge")) {
      this.pushCombatToast("VEGITA DODGED!", "#36f7ff");
    }
    if (bossAiResult.actions.includes("finishingBlast")) {
      this.bossBlastShots += 1;
      this.sound.playFinishingBlast(true);
    }
    if (bossAiResult.actions.includes("melee")) {
      this.bossMeleeHits += 1;
      this.combat.screenShake = Math.max(this.combat.screenShake, 0.35);
      this.sound.playHitImpact(false);
      this.pushCombatToast("VEGITA MELEE -10 HP", "#ff6ab8");
    }

    const playerBlastHit =
      !bossAiResult.dodgedIncomingAttack &&
      finishingBlastHitsTarget({
        blast: this.finishingBlast,
        attacker: this.player,
        target: this.finalBoss,
        environment: this.environment,
      });

    if (playerBlastTriggered && this.playerBlastDamagePending) {
      this.finalBoss = applyFinishingBlastDamageToBoss(
        this.finalBoss,
        this.finishingBlast,
        { hit: playerBlastHit },
      );
      this.playerBlastDamagePending = false;
      if (playerBlastHit) {
        this.combat.screenShake = Math.max(this.combat.screenShake, 0.65);
        this.combat.comboCount += 1;
        this.combat.comboTimer = 2.8;
        this.sound.playHitImpact(true);
        this.pushCombatToast("FINISHING BLAST -50 HP!", "#ffd54a");
      }
    }

    if (bossAiResult.bossFinishingBlastTriggered) {
      this.bossFinishingBlastAimOffset = bossAiResult.bossFinishingBlastAimOffset;
      this.bossFinishingBlast = triggerFinishingBlast(this.bossFinishingBlast, {
        level: this.finalBoss.level,
        ssjActive: true,
      });
      const bossBlastHit =
        !bossAiResult.bossFinishingBlastWillMiss &&
        finishingBlastHitsTarget({
          blast: this.bossFinishingBlast,
          attacker: createBossBlastAttacker(this.finalBoss, this.player),
          target: this.player,
          environment: this.environment,
          angleOffset: this.bossFinishingBlastAimOffset,
        });

      this.playerStats = applyFinishingBlastDamageToPlayer(
        this.playerStats,
        this.bossFinishingBlast,
        { hit: bossBlastHit },
      );
      if (bossBlastHit) {
        this.bossBlastHits += 1;
        this.combat.screenShake = Math.max(this.combat.screenShake, 0.6);
        this.sound.playHitImpact(true);
        this.pushCombatToast("GALICK GUN HIT -50 HP!", "#e3455f");
      } else {
        this.bossBlastMisses += 1;
      }
    } else {
      this.bossFinishingBlast = updateFinishingBlast(this.bossFinishingBlast, dt);
    }

    this.torchQueued = false;
    this.finishingBlastQueued = false;
    this.allyGroup.visible = false;
    this.syncPlayerMesh();
    this.syncTorch();
    this.syncKiEffects();
    this.syncFinishingBlast();
    this.syncBoss();
    this.syncBossFinishingBlast();
    this.syncProjectiles(this.combat.projectiles);
    this.syncHud();
    this.checkEndConditions();
    this.updateCamera(dt);
  }

  updateMultiplayerMatch(dt) {
    const localInput = this.readInput();
    this.finishingBlastQueued = false;
    this.inventory = updateInventory(this.inventory, { torch: this.torchQueued });
    this.torchQueued = false;

    const isGuest =
      this.selectedMode !== MULTIPLAYER_MODES.LOCAL_2P &&
      this.lanStatus.role === "guest";

    if (isGuest) {
      this.lanClient.sendGuestInput(localInput);
      // Client-side prediction for smooth local movement between host snapshots
      this.mpArena.guest.player = updatePlayerPhysics3d(
        this.mpArena.guest.player,
        localInput,
        dt,
        this.environment,
      );
    } else {
      const guestInput =
        this.selectedMode === MULTIPLAYER_MODES.LOCAL_2P
          ? this.readLocalPlayer2Input()
          : {
              ...this.remoteGuestInput,
              ...this.guestOneShotQueue,
            };
      this.guestOneShotQueue = {
        jump: false,
        kiOrb: false,
        melee: false,
        overdrive: false,
        finishingBlast: false,
      };

      this.mpArena = stepMultiplayerArena({
        arena: this.mpArena,
        hostInput: localInput,
        guestInput,
        environment: this.environment,
        dt,
      });

      this.handleCombatEvents(this.mpArena.events);
      if (this.lanStatus.peerConnected) {
        this.lanClient.sendSnapshot(serializeArenaSnapshot(this.mpArena));
      }
    }

    // Map multiplayer arena state to primary scene meshes & HUD
    const hostFighter = this.mpArena.host;
    const guestFighter = this.mpArena.guest;
    const controlledFighter = isGuest ? guestFighter : hostFighter;

    this.player = hostFighter.player;
    this.playerStats = hostFighter.stats;
    this.kiEffects = hostFighter.kiEffects;
    this.combat = controlledFighter.combat;
    this.finishingBlast = hostFighter.finishingBlast;

    if (this.mpArena.mode === MULTIPLAYER_MODES.COOP) {
      // Render P2 as Saiyan Ally & Raid Boss Vegita
      this.allyGroup.visible = true;
      this.allyGroup.position.set(
        guestFighter.player.x,
        guestFighter.player.y,
        guestFighter.player.z,
      );
      this.allyGroup.rotation.y = -THREE.MathUtils.degToRad(guestFighter.player.angle);
      syncKiRigMesh(this.allyKiRig, guestFighter.kiEffects, guestFighter.combat.overdriveActive);
      syncFinishingBlastRig(this.allyFinishingBlastRig, guestFighter.finishingBlast);

      this.finalBoss = this.mpArena.raidBoss;
      this.bossFinishingBlast = this.mpArena.raidBossBlast;
      this.bossFinishingBlastAimOffset = this.mpArena.raidBossAimOffset;
      this.syncBoss();
      this.syncBossFinishingBlast();
    } else {
      // 1v1 Versus: Guest controls Prince Vegita!
      this.allyGroup.visible = false;
      this.finalBoss = {
        ...this.finalBoss,
        name: guestFighter.name,
        health: guestFighter.stats.health,
        maxHealth: guestFighter.stats.maxHealth,
        defeated: guestFighter.stats.health <= 0,
        position: {
          x: guestFighter.player.x,
          y: guestFighter.player.y,
          z: guestFighter.player.z,
        },
      };
      this.bossFinishingBlast = guestFighter.finishingBlast;
      this.bossFinishingBlastAimOffset = 0;
      this.finalBossGroup.position.set(
        guestFighter.player.x,
        guestFighter.player.y,
        guestFighter.player.z,
      );
      this.finalBossGroup.rotation.y = -THREE.MathUtils.degToRad(guestFighter.player.angle);
      this.finalBossGroup.scale.setScalar(this.finalBoss.defeated ? 0.82 : 1);
      syncKiRigMesh(this.bossKiRig, guestFighter.kiEffects, guestFighter.combat.overdriveActive);
      syncFinishingBlastRig(this.bossFinishingBlastRig, guestFighter.finishingBlast);
      this.bossFinishingBlastRig.group.rotation.y = 0;
    }

    const allProjectiles = [
      ...hostFighter.combat.projectiles,
      ...guestFighter.combat.projectiles,
    ];

    this.syncPlayerMesh();
    this.syncTorch();
    this.syncKiEffects();
    this.syncFinishingBlast();
    this.syncProjectiles(allProjectiles);
    this.syncHud();

    if (this.mpArena.matchEnded) {
      const localWon =
        this.mpArena.mode === MULTIPLAYER_MODES.COOP
          ? this.mpArena.winner === "coop_team"
          : (isGuest && this.mpArena.winner === "guest") ||
            (!isGuest && this.mpArena.winner === "host");
      this.dispatchGameEvent({
        type: localWon ? "bossDefeated" : "playerDied",
      });
    }

    // Point camera at whichever fighter this client controls
    this.updateCamera(dt, controlledFighter.player, isGuest);
  }

  handleCombatEvents(events = []) {
    for (const evt of events) {
      const feedback = describeCombatEventFeedback(evt);
      if (!feedback) continue;

      if (feedback.sound === "ki_orb") {
        this.sound.playKiOrb(feedback.overdrive);
      } else if (feedback.sound === "hit_light") {
        this.sound.playHitImpact(false);
      } else if (feedback.sound === "hit_heavy") {
        this.sound.playHitImpact(true);
      } else if (feedback.sound === "melee_swing") {
        this.sound.playMeleeSwing();
      } else if (feedback.sound === "overdrive") {
        this.sound.playOverdriveSurge();
      } else if (feedback.sound === "finishing_blast") {
        this.sound.playFinishingBlast(feedback.isBoss);
      } else if (feedback.sound === "ko_fanfare") {
        this.sound.playKoFanfare(feedback.victory);
      }

      if (feedback.toast) {
        this.pushCombatToast(feedback.toast.text, feedback.toast.color);
      }
    }
  }

  checkEndConditions() {
    if (this.pendingEndEvent) return;

    if (this.finalBoss.defeated) {
      // Wait for finishing blast visual if currently active; otherwise transition immediately
      if (this.finishingBlast.active && this.finishingBlast.elapsed < 0.4) {
        this.koDelayTimer = KO_SLOWMO_DELAY;
        this.pendingEndEvent = { type: "bossDefeated" };
        this.sound.playKoFanfare(true);
        this.pushCombatToast("💥 DRAMATIC FINISH!", "#ffd54a");
      } else {
        this.sound.playKoFanfare(true);
        this.dispatchGameEvent({ type: "bossDefeated" });
      }
    } else if (this.playerStats.health <= 0) {
      this.sound.playKoFanfare(false);
      this.dispatchGameEvent({ type: "playerDied" });
    }
  }

  updateAtmosphere(dt) {
    if (!this.atmospherePoints) return;
    const posAttr = this.atmospherePoints.geometry.getAttribute("position");
    for (let i = 0; i < posAttr.count; i += 1) {
      let y = posAttr.getY(i) + dt * 0.9;
      if (y > 15) y = 0.5;
      posAttr.setY(i, y);
    }
    posAttr.needsUpdate = true;
  }

  syncPlayerMesh() {
    this.playerGroup.position.set(this.player.x, this.player.y, this.player.z);
    this.playerGroup.rotation.y = -THREE.MathUtils.degToRad(this.player.angle);

    if (this.meleeWaveRig) {
      const active = this.combat.meleeVisualTimer > 0;
      this.meleeWaveRig.group.visible = active;
      if (active) {
        const progress = 1 - this.combat.meleeVisualTimer / 0.26;
        this.meleeWaveRig.ring.scale.setScalar(0.8 + progress * 1.9);
        this.meleeWaveRig.ring.material.opacity = (1 - progress) * 0.85;
      }
    }
  }

  syncTorch() {
    const torchActive = this.inventory.items.torch.active;

    this.torchRig.flame.visible = torchActive;
    this.torchRig.beam.visible = torchActive;
    this.torchRig.light.intensity = torchActive ? 16 : 0;
    this.torchSlot?.classList.toggle("active", torchActive);
  }

  syncKiEffects() {
    syncKiRigMesh(this.kiRig, this.kiEffects, this.combat.overdriveActive);
  }

  syncFinishingBlast() {
    syncFinishingBlastRig(this.finishingBlastRig, this.finishingBlast);
  }

  syncBossFinishingBlast() {
    syncFinishingBlastRig(this.bossFinishingBlastRig, this.bossFinishingBlast);
    this.bossFinishingBlastRig.group.rotation.y = THREE.MathUtils.degToRad(
      this.bossFinishingBlastAimOffset,
    );
  }

  syncBoss() {
    const { position, defeated } = this.finalBoss;
    const aimAngle = Math.atan2(
      this.finalBoss.position.x - this.player.x,
      this.finalBoss.position.z - this.player.z,
    );

    this.finalBossGroup.position.set(position.x, position.y, position.z);
    this.finalBossGroup.rotation.y = aimAngle;
    this.finalBossGroup.visible = true;
    this.finalBossGroup.scale.setScalar(defeated ? 0.82 : 1);
    const hitFlash = this.combat.hitFlashTimer > 0;
    this.finalBossGroup.traverse((child) => {
      if (child.material?.transparent) {
        child.material.opacity = defeated ? 0.35 : 1;
      }
      if (child.material?.emissive && child !== this.bossFinishingBlastRig?.core) {
        child.material.emissiveIntensity = hitFlash ? 0.85 : 0;
      }
    });
  }

  syncProjectiles(projectiles = []) {
    const activeIds = new Set();

    for (const proj of projectiles) {
      activeIds.add(proj.id);
      let mesh = this.projectileMeshes.get(proj.id);
      if (!mesh) {
        mesh = createKiOrbMesh(proj.owner === "guest", proj.overdrive);
        this.projectileGroup.add(mesh);
        this.projectileMeshes.set(proj.id, mesh);
      }
      mesh.position.set(proj.x, proj.y, proj.z);
      mesh.rotation.y += 0.25;
      mesh.rotation.z += 0.18;
    }

    for (const [id, mesh] of this.projectileMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.projectileGroup.remove(mesh);
        this.projectileMeshes.delete(id);
      }
    }
  }

  clearProjectileMeshes() {
    for (const mesh of this.projectileMeshes.values()) {
      this.projectileGroup.remove(mesh);
    }
    this.projectileMeshes.clear();
  }

  syncHud() {
    const vm = buildHudViewModel({
      playerStats: this.playerStats,
      finalBoss: this.finalBoss,
      combat: this.combat,
      selectedMode: this.selectedMode,
      lanStatus: this.lanStatus,
      mpArena: this.mpArena,
    });

    this.playerHealthText.textContent = vm.playerHealthLabel;
    this.bossHealthText.textContent = vm.bossHealthLabel;
    this.playerHealthFill.style.transform = `scaleX(${vm.playerRatio})`;
    this.bossHealthFill.style.transform = `scaleX(${vm.bossRatio})`;
    if (this.playerKiFill) {
      this.playerKiFill.style.transform = `scaleX(${vm.kiRatio})`;
    }

    if (this.playerBadge) {
      this.playerBadge.textContent = vm.playerBadgeText;
    }
    this.playerPanel?.classList.toggle("overdrive", this.combat.overdriveActive);

    if (this.bossNameLabel) {
      this.bossNameLabel.textContent = vm.bossName;
    }

    if (this.allyPanel) {
      this.allyPanel.style.display = vm.showAlly ? "block" : "none";
      if (vm.showAlly) {
        this.allyHealthText.textContent = vm.allyHealthLabel;
        this.allyHealthFill.style.transform = `scaleX(${vm.allyRatio})`;
      }
    }

    if (this.comboBanner) {
      this.comboBanner.classList.toggle("active", vm.showCombo);
      if (vm.showCombo) {
        this.comboBanner.textContent = vm.comboText;
      }
    }

    if (this.netPill) {
      this.netPill.innerHTML = `<span class="net-dot"></span><span>${vm.netLabel}</span>`;
    }

    if (this.abilityPills) {
      this.abilityPills.overdrive?.button.classList.toggle(
        "active",
        this.combat.overdriveActive,
      );
      this.abilityPills.blast?.button.classList.toggle(
        "active",
        this.finishingBlast.active,
      );
    }

    this.drawTacticalRadar();

    this.container.dataset.debugState = JSON.stringify({
      playerHealth: this.playerStats.health,
      bossHealth: this.finalBoss.health,
      playerKi: Math.round(this.combat.ki),
      overdriveActive: this.combat.overdriveActive,
      comboCount: this.combat.comboCount,
      activeProjectiles: this.combat.projectiles.length,
      gameMode: this.selectedMode,
      playerBlastKeyEvents: this.playerBlastKeyEvents,
      playerBlastShots: this.playerBlastShots,
      keyUUpEvents: this.keyUUpEvents,
      keyUDown: this.keys.has("KeyU"),
      lastKeyUWasHeld: this.lastKeyUWasHeld,
      bossBlastShots: this.bossBlastShots,
      bossBlastHits: this.bossBlastHits,
      bossBlastMisses: this.bossBlastMisses,
      bossMeleeHits: this.bossMeleeHits,
      bossFinishingBlastAimOffset: this.bossFinishingBlastAimOffset,
      bossFinishingBlastCooldown: this.vegitaAi.finishingBlastCooldown,
      cameraView: this.cameraView.mode,
      vegitaActions: this.vegitaLastActions,
    });
  }

  drawTacticalRadar() {
    if (!this.radarCanvas) return;
    const ctx = this.radarCanvas.getContext("2d");
    if (!ctx) return;

    const w = this.radarCanvas.width;
    const h = this.radarCanvas.height;
    const { playerDot, bossDot, coverDots } = computeRadarPoints({
      player: this.player,
      finalBoss: this.finalBoss,
      obstacles: this.environment.obstacles,
      width: w,
      height: h,
      scale: 1.25,
    });

    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = "rgba(54, 247, 255, 0.22)";
    ctx.lineWidth = 1;
    for (const r of [16, 32]) {
      ctx.beginPath();
      ctx.arc(playerDot.x, playerDot.y, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = "rgba(154, 169, 198, 0.45)";
    for (const dot of coverDots) {
      ctx.fillRect(dot.x - 2, dot.y - 2, 4, 4);
    }

    ctx.fillStyle = "#e3455f";
    ctx.beginPath();
    ctx.arc(bossDot.x, bossDot.y, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#36f7ff";
    ctx.beginPath();
    ctx.arc(playerDot.x, playerDot.y, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  updateCamera(dt, trackedPlayer = this.player, isTrackingBossMesh = false) {
    const rig = getCameraRig({
      cameraView: this.cameraView,
      player: trackedPlayer,
    });
    const shake = this.combat.screenShake || 0;
    const shakeX = shake > 0 ? (Math.random() - 0.5) * shake * 0.45 : 0;
    const shakeY = shake > 0 ? (Math.random() - 0.5) * shake * 0.45 : 0;

    const target = new THREE.Vector3(
      rig.target.x + shakeX,
      rig.target.y + shakeY,
      rig.target.z,
    );
    const desiredPosition = new THREE.Vector3(
      rig.position.x + shakeX,
      rig.position.y + shakeY,
      rig.position.z,
    );

    if (this.camera.fov !== rig.fov) {
      this.camera.fov = rig.fov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.lerp(desiredPosition, Math.min(1, dt * 8));
    this.camera.lookAt(target);

    // Fix 1st-person bug: only hide the character body mesh so child rigs
    // (finishingBlastRig, kiRig, torchRig) remain visible in 1st-person view!
    this.playerGroup.visible = true;
    if (this.playerGroup.userData.bodyGroup) {
      this.playerGroup.userData.bodyGroup.visible = isTrackingBossMesh
        ? true
        : rig.showFullPlayerModel;
    }
    if (this.finalBossGroup.userData.bodyGroup) {
      this.finalBossGroup.userData.bodyGroup.visible = isTrackingBossMesh
        ? rig.showFullPlayerModel
        : true;
    }
    this.firstPersonArmsRig.group.visible = !rig.showFullPlayerModel;
  }

  resize() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
  }

  registerDebugHooks() {
    window.__TOKYO_SAIYAN_DEBUG__ = {
      getState: () => ({
        player: {
          x: this.player.x,
          y: this.player.y,
          z: this.player.z,
          angle: this.player.angle,
          radius: this.player.radius,
          hitboxHeight: this.player.hitboxHeight,
          health: this.playerStats.health,
          maxHealth: this.playerStats.maxHealth,
        },
        finalBoss: {
          name: this.finalBoss.name,
          health: this.finalBoss.health,
          maxHealth: this.finalBoss.maxHealth,
          defeated: this.finalBoss.defeated,
          x: this.finalBoss.position.x,
          z: this.finalBoss.position.z,
          radius: this.finalBoss.radius,
          hitboxHeight: this.finalBoss.hitboxHeight,
        },
        inventory: {
          activeItem: this.inventory.activeItem,
          torchActive: this.inventory.items.torch.active,
        },
        ki: {
          charge: this.kiEffects.charge,
          visualActive: this.kiEffects.visualActive,
          projectileReady: this.kiEffects.projectileReady,
          energy: this.combat.ki,
          overdriveActive: this.combat.overdriveActive,
        },
        combat: {
          comboCount: this.combat.comboCount,
          activeProjectiles: this.combat.projectiles.length,
        },
        multiplayer: {
          mode: this.selectedMode,
          roomCode: this.lanStatus.roomCode,
          role: this.lanStatus.role,
          peerConnected: this.lanStatus.peerConnected,
        },
        finishingBlast: {
          active: this.finishingBlast.active,
          beamLength: this.finishingBlast.beamLength,
          damagePending: this.playerBlastDamagePending,
          canUse: this.currentLevel === 10 && this.superSaiyanActive,
        },
        bossFinishingBlast: {
          active: this.bossFinishingBlast.active,
          beamLength: this.bossFinishingBlast.beamLength,
          aimOffset: this.bossFinishingBlastAimOffset,
        },
        cameraView: {
          mode: this.cameraView.mode,
        },
        vegitaAi: {
          attackCooldown: this.vegitaAi.attackCooldown,
          dodgeCooldown: this.vegitaAi.dodgeCooldown,
          finishingBlastCooldown: this.vegitaAi.finishingBlastCooldown,
          lastActions: this.vegitaLastActions,
        },
        obstacleCount: this.environment.obstacles.length,
        buildingCount: this.environment.buildings.length,
        renderer: {
          width: this.renderer.domElement.width,
          height: this.renderer.domElement.height,
        },
        sceneChildren: this.scene.children.length,
      }),
      sampleCanvas: () => this.sampleCanvasPixels(),
    };
  }

  sampleCanvasPixels() {
    (this.composer ?? this.renderer).render(this.scene, this.camera);

    const gl = this.renderer.getContext();
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;
    const pixel = new Uint8Array(4);
    const uniqueColors = new Set();
    let nonDarkSamples = 0;
    let opaqueSamples = 0;

    for (let xIndex = 0; xIndex < 16; xIndex += 1) {
      for (let yIndex = 0; yIndex < 16; yIndex += 1) {
        const x = Math.round((xIndex / 15) * (width - 1));
        const y = Math.round((yIndex / 15) * (height - 1));
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        const brightness = pixel[0] + pixel[1] + pixel[2];

        if (pixel[3] > 0) {
          opaqueSamples += 1;
        }
        if (brightness > 42) {
          nonDarkSamples += 1;
        }
        uniqueColors.add(`${pixel[0]},${pixel[1]},${pixel[2]},${pixel[3]}`);
      }
    }

    return {
      width,
      height,
      samples: 256,
      nonDarkSamples,
      opaqueSamples,
      uniqueColorCount: uniqueColors.size,
    };
  }
}

function createBossBlastAttacker(boss, player) {
  const position = boss.position;

  return {
    x: position.x,
    y: position.y,
    z: position.z,
    angle: angleToward(position, player),
  };
}

function angleToward(from, to) {
  return THREE.MathUtils.radToDeg(
    Math.atan2(to.x - from.x, -(to.z - from.z)),
  );
}

function syncKiRigMesh(kiRig, kiEffects, overdriveActive = false) {
  if (!kiRig) return;
  const { visualActive, auraScale, ringOpacity, charge } = kiEffects;
  const show = visualActive || overdriveActive;

  kiRig.group.visible = show;
  if (!show) return;

  const boost = overdriveActive ? 1.25 : 1;
  kiRig.aura.scale.setScalar(auraScale * boost);
  kiRig.ring.scale.setScalar((1 + charge * 0.55) * boost);
  kiRig.aura.material.color.setHex(overdriveActive ? palette.cyanBright : palette.cyan);
  kiRig.aura.material.opacity = (0.2 + charge * 0.32) * (overdriveActive ? 1.25 : 1);
  kiRig.ring.material.opacity = Math.max(ringOpacity, overdriveActive ? 0.55 : 0);
  kiRig.light.intensity = show ? 4 + charge * 12 + (overdriveActive ? 6 : 0) : 0;
}

function syncFinishingBlastRig(rig, blast) {
  const { active, beamLength, opacity } = blast;
  const length = Math.max(beamLength, 0.01);

  rig.group.visible = active;
  rig.beam.scale.y = length;
  rig.beam.position.z = -1.1 - length / 2;
  rig.core.material.opacity = opacity;
  rig.beam.material.opacity = opacity * 0.65;
  rig.impact.position.z = -1.1 - length;
  rig.impact.scale.setScalar(0.55 + opacity * 1.4);
  rig.impact.material.opacity = opacity * 0.9;
  rig.light.intensity = active ? 28 * opacity : 0;
  rig.light.position.z = -1.1 - Math.min(length, 10);
}

function createStreet(world) {
  const group = new THREE.Group();
  const streetWidth = world.streetWidth;
  const streetLength = world.streetLength + 4;
  const street = new THREE.Mesh(
    new THREE.PlaneGeometry(streetWidth, streetLength),
    new THREE.MeshStandardMaterial({
      color: palette.street,
      metalness: 0.32,
      roughness: 0.34,
    }),
  );
  street.rotation.x = -Math.PI / 2;
  street.receiveShadow = true;
  group.add(street);

  const sidewalkMaterial = new THREE.MeshStandardMaterial({
    color: 0x9aa4b4,
    metalness: 0.1,
    roughness: 0.52,
  });

  for (const x of [-(streetWidth / 2 + 1.15), streetWidth / 2 + 1.15]) {
    const sidewalk = new THREE.Mesh(
      new THREE.BoxGeometry(2.3, 0.16, streetLength),
      sidewalkMaterial,
    );
    sidewalk.position.set(x, 0.08, 0);
    sidewalk.receiveShadow = true;
    group.add(sidewalk);
  }

  return group;
}

function createGrassPatches(grassPatches) {
  const group = new THREE.Group();
  const grassMaterial = new THREE.MeshStandardMaterial({
    color: 0x3b8f4e,
    roughness: 0.82,
    metalness: 0.02,
  });
  const bladeMaterial = new THREE.MeshBasicMaterial({
    color: 0x67d46f,
    transparent: true,
    opacity: 0.55,
  });

  for (const patch of grassPatches) {
    const grass = new THREE.Mesh(
      new THREE.PlaneGeometry(patch.width, patch.depth),
      grassMaterial,
    );
    grass.rotation.x = -Math.PI / 2;
    grass.position.set(patch.x, 0.045, patch.z);
    grass.receiveShadow = true;
    group.add(grass);

    for (let index = 0; index < 4; index += 1) {
      const blade = new THREE.Mesh(
        new THREE.PlaneGeometry(patch.width * 0.86, 0.08),
        bladeMaterial,
      );
      blade.rotation.x = -Math.PI / 2;
      blade.rotation.z = index % 2 === 0 ? 0.04 : -0.04;
      blade.position.set(
        patch.x,
        0.06,
        patch.z - patch.depth * 0.32 + index * patch.depth * 0.22,
      );
      group.add(blade);
    }
  }

  return group;
}

function createLaneMarkers(world) {
  const group = new THREE.Group();
  const geometry = new THREE.BoxGeometry(0.12, 0.03, 1.15);
  const material = new THREE.MeshStandardMaterial({
    color: palette.lane,
    emissive: palette.lane,
    emissiveIntensity: 0.65,
  });

  for (let z = world.bounds.minZ + 2; z <= world.bounds.maxZ - 2; z += 3.2) {
    const marker = new THREE.Mesh(geometry, material);
    marker.position.set(0, 0.035, z);
    group.add(marker);
  }

  return group;
}

function createStreetLights(streetLights) {
  const group = new THREE.Group();
  const poleMaterial = new THREE.MeshStandardMaterial({
    color: 0x30394e,
    metalness: 0.45,
    roughness: 0.34,
  });
  const bulbMaterial = new THREE.MeshBasicMaterial({
    color: 0xfff3b8,
  });
  const poolGeometry = new THREE.CircleGeometry(2.8, 20);
  const poolMaterial = new THREE.MeshBasicMaterial({
    color: 0xffdf8a,
    transparent: true,
    opacity: 0.12,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const armGeometry = new THREE.BoxGeometry(1.35, 0.08, 0.08);
  const bulbGeometry = new THREE.SphereGeometry(0.2, 12, 10);

  // Only allocate 6 dynamic PointLights near the main combat street to keep GPU shaders fast
  let dynamicLightCount = 0;

  for (const [idx, streetLight] of streetLights.entries()) {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.08, streetLight.height, 8),
      poleMaterial,
    );
    pole.position.set(streetLight.x, streetLight.height / 2, streetLight.z);
    pole.castShadow = true;
    group.add(pole);

    const armDirection = streetLight.x < 0 ? 1 : -1;
    const arm = new THREE.Mesh(armGeometry, poleMaterial);
    arm.position.set(
      streetLight.x + armDirection * 0.62,
      streetLight.height - 0.22,
      streetLight.z,
    );
    group.add(arm);

    const bulb = new THREE.Mesh(bulbGeometry, bulbMaterial);
    bulb.position.set(
      streetLight.x + armDirection * 1.25,
      streetLight.height - 0.34,
      streetLight.z,
    );
    group.add(bulb);

    // Emissive ground light pool decal
    const pool = new THREE.Mesh(poolGeometry, poolMaterial);
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(bulb.position.x, 0.03, bulb.position.z);
    group.add(pool);

    if (idx % 4 === 0 && dynamicLightCount < 6) {
      const light = new THREE.PointLight(0xffdf8a, 2.4, streetLight.radius * 1.3, 1.4);
      light.position.copy(bulb.position);
      group.add(light);
      dynamicLightCount += 1;
    }
  }

  return group;
}

function createMoon() {
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(1.35, 28, 28),
    new THREE.MeshBasicMaterial({ color: palette.moon }),
  );
  moon.position.set(-14, 22, -38);
  return moon;
}

function createTokyoTowerLandmark() {
  const group = new THREE.Group();
  group.position.set(0, 0, -146);

  const redNeon = new THREE.MeshStandardMaterial({
    color: 0xff3b4e,
    emissive: 0xff3b4e,
    emissiveIntensity: 1.4,
    roughness: 0.35,
  });
  const whiteNeon = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xffe9c7,
    emissiveIntensity: 1.2,
    roughness: 0.3,
  });

  const lower = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 4.4, 14, 4), redNeon);
  lower.position.y = 7;
  lower.rotation.y = Math.PI / 4;
  group.add(lower);

  const midDeck = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.4, 4.2), whiteNeon);
  midDeck.position.y = 14.5;
  group.add(midDeck);

  const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 1.5, 13, 4), redNeon);
  upper.position.y = 21.5;
  upper.rotation.y = Math.PI / 4;
  group.add(upper);

  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.35, 7, 8), whiteNeon);
  spire.position.y = 31.5;
  group.add(spire);

  const beacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.45, 12, 12),
    new THREE.MeshBasicMaterial({ color: palette.cyanBright }),
  );
  beacon.position.y = 35.2;
  group.add(beacon);

  return group;
}

function getBuildingSharedMaterials() {
  const signColors = [palette.pink, palette.cyan, palette.green, palette.yellow];
  return {
    buildingA: new THREE.MeshStandardMaterial({
      color: palette.buildingA,
      roughness: 0.68,
      metalness: 0.14,
    }),
    buildingB: new THREE.MeshStandardMaterial({
      color: palette.buildingB,
      roughness: 0.68,
      metalness: 0.14,
    }),
    windowGeom: new THREE.BoxGeometry(0.18, 0.2, 0.045),
    windowMatCyan: new THREE.MeshStandardMaterial({
      color: palette.cyan,
      emissive: palette.cyan,
      emissiveIntensity: 0.9,
    }),
    windowMatGold: new THREE.MeshStandardMaterial({
      color: palette.yellow,
      emissive: palette.yellow,
      emissiveIntensity: 0.85,
    }),
    signMats: signColors.map(
      (c) =>
        new THREE.MeshStandardMaterial({
          color: c,
          emissive: c,
          emissiveIntensity: 2.0,
        }),
    ),
  };
}

function createBuilding(width, height, depth, index, shared) {
  const group = new THREE.Group();
  const building = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    index % 2 === 0 ? shared.buildingA : shared.buildingB,
  );
  building.castShadow = true;
  building.receiveShadow = true;
  group.add(building);

  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.75, 0.42, 0.06),
    shared.signMats[index % shared.signMats.length],
  );
  sign.position.set(0, height * 0.25, -depth / 2 - 0.04);
  group.add(sign);

  // Add vertical neon sidebar blade on every 3rd building
  if (index % 3 === 0) {
    const verticalSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, height * 0.48, 0.28),
      shared.signMats[(index + 1) % shared.signMats.length],
    );
    verticalSign.position.set(width * 0.42, height * 0.06, -depth / 2 - 0.16);
    group.add(verticalSign);
  }

  const windows = new THREE.InstancedMesh(
    shared.windowGeom,
    index % 3 === 0 ? shared.windowMatGold : shared.windowMatCyan,
    36,
  );
  let instance = 0;
  const dummy = new THREE.Object3D();
  for (let row = 0; row < 6; row += 1) {
    for (let column = 0; column < 6; column += 1) {
      if ((row + column + index) % 3 === 0) {
        continue;
      }
      dummy.position.set(
        -width * 0.34 + column * width * 0.13,
        -height * 0.32 + row * height * 0.11,
        -depth / 2 - 0.055,
      );
      dummy.updateMatrix();
      windows.setMatrixAt(instance, dummy.matrix);
      instance += 1;
    }
  }
  windows.count = instance;
  group.add(windows);

  return group;
}

function createCar(id) {
  const group = new THREE.Group();
  const isTaxi = id.includes("taxi");
  const bodyColor = isTaxi ? palette.yellow : palette.red;
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: bodyColor,
    metalness: 0.55,
    roughness: 0.22,
  });
  const glassMaterial = new THREE.MeshStandardMaterial({
    color: 0x14243d,
    emissive: palette.cyan,
    emissiveIntensity: 0.35,
    metalness: 0.3,
    roughness: 0.08,
  });

  const body = new THREE.Mesh(new THREE.BoxGeometry(3.25, 0.68, 1.35), bodyMaterial);
  body.position.y = 0.45;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.55, 1.05), glassMaterial);
  cabin.position.set(0.1, 0.98, -0.05);
  cabin.castShadow = true;
  group.add(cabin);

  const headlightMaterial = new THREE.MeshStandardMaterial({
    color: palette.white,
    emissive: palette.white,
    emissiveIntensity: 1.8,
  });
  for (const x of [-1.1, 1.1]) {
    const light = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.08), headlightMaterial);
    light.position.set(x, 0.46, -0.72);
    group.add(light);
  }

  const wheelMaterial = new THREE.MeshStandardMaterial({ color: 0x05060a, roughness: 0.6 });
  for (const x of [-1.05, 1.05]) {
    for (const z of [-0.67, 0.67]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.22, 18), wheelMaterial);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.24, z);
      group.add(wheel);
    }
  }

  return group;
}

function createTree() {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.2, 1.55, 12),
    new THREE.MeshStandardMaterial({ color: 0x5c3a32, roughness: 0.65 }),
  );
  trunk.position.y = 0.82;
  trunk.castShadow = true;
  group.add(trunk);

  const leafMaterial = new THREE.MeshStandardMaterial({
    color: palette.green,
    emissive: 0x0b422e,
    emissiveIntensity: 0.35,
    roughness: 0.5,
  });
  const blossomMaterial = new THREE.MeshStandardMaterial({
    color: palette.pink,
    emissive: palette.pink,
    emissiveIntensity: 0.55,
    roughness: 0.4,
  });

  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.68, 18, 16), leafMaterial);
  crown.position.y = 2.1;
  crown.castShadow = true;
  group.add(crown);

  for (const [x, y, z] of [
    [-0.42, 2.0, 0.14],
    [0.34, 2.2, -0.16],
    [0.1, 2.45, 0.3],
  ]) {
    const blossom = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), blossomMaterial);
    blossom.position.set(x, y, z);
    group.add(blossom);
  }

  const planter = new THREE.Mesh(
    new THREE.BoxGeometry(1.25, 0.36, 1.25),
    new THREE.MeshStandardMaterial({ color: 0x2a2438, metalness: 0.2, roughness: 0.4 }),
  );
  planter.position.y = 0.18;
  planter.castShadow = true;
  planter.receiveShadow = true;
  group.add(planter);

  return group;
}

function createHitboxOutline(hitbox) {
  const geometry = new THREE.BoxGeometry(hitbox.width, hitbox.height, hitbox.depth);
  const edges = new THREE.EdgesGeometry(geometry);
  return new THREE.LineSegments(
    edges,
    new THREE.LineBasicMaterial({
      color: palette.cyan,
      transparent: true,
      opacity: 0.38,
    }),
  );
}

const GAME_CONTROLS = [
  ["W / S", "move forward / back"],
  ["A / D", "rotate left / right"],
  ["Shift", "sprint"],
  ["Space", "jump"],
  ["F (hold)", "fly over cars & trees"],
  ["J", "rapid Ki Orb blast"],
  ["E", "melee dash combo"],
  ["K (hold)", "charge Ki gauge"],
  ["G", "SSJ Blue Overdrive"],
  ["U", "Finishing Blast (50 DMG)"],
  ["C / T / M", "camera / torch / audio"],
  ["Esc", "pause"],
];

function detectDebugMode() {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    const params = new URLSearchParams(window.location.search);
    return params.has("debug");
  } catch {
    return false;
  }
}

function createOverlay({ title, subtitle, buttonLabel, controls } = {}) {
  const root = document.createElement("div");
  root.className = "overlay";

  const heading = document.createElement("h1");
  heading.className = "overlay-title";
  heading.textContent = title;
  root.append(heading);

  if (subtitle) {
    const sub = document.createElement("p");
    sub.className = "overlay-subtitle";
    sub.textContent = subtitle;
    root.append(sub);
  }

  const button = document.createElement("button");
  button.className = "overlay-button";
  button.type = "button";
  button.textContent = buttonLabel;
  root.append(button);

  if (controls && controls.length > 0) {
    const list = document.createElement("dl");
    list.className = "overlay-controls";
    for (const [key, label] of controls) {
      const dt = document.createElement("dt");
      dt.textContent = key;
      const dd = document.createElement("dd");
      dd.textContent = label;
      list.append(dt, dd);
    }
    root.append(list);
  }

  return { root, button };
}

function createHealthPanel({
  nameElement,
  badgeElement,
  valueElement,
  fillElement,
  kiFillElement,
}) {
  const panel = document.createElement("div");
  panel.className = "health-panel";

  const labelRow = document.createElement("div");
  labelRow.className = "health-label";

  const titleWrap = document.createElement("div");
  titleWrap.className = "fighter-title-wrap";
  titleWrap.append(nameElement);
  if (badgeElement) {
    titleWrap.append(badgeElement);
  }

  labelRow.append(titleWrap, valueElement);

  const track = document.createElement("div");
  track.className = "health-track";
  fillElement.className = "health-fill";
  track.append(fillElement);

  panel.append(labelRow, track);

  if (kiFillElement) {
    const kiRow = document.createElement("div");
    kiRow.className = "ki-row";
    const kiLabel = document.createElement("span");
    kiLabel.className = "ki-label";
    kiLabel.textContent = "KI";
    const kiTrack = document.createElement("div");
    kiTrack.className = "ki-track";
    kiFillElement.className = "ki-fill";
    kiTrack.append(kiFillElement);
    kiRow.append(kiLabel, kiTrack);
    panel.append(kiRow);
  }

  return panel;
}

function createAnimePlayer({ primaryColor = 0xff7438, secondaryColor = 0x1d36d8 } = {}) {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);
  group.userData.bodyGroup = bodyGroup;

  const giMaterial = new THREE.MeshStandardMaterial({ color: primaryColor, roughness: 0.42 });
  const blueMaterial = new THREE.MeshStandardMaterial({ color: secondaryColor, roughness: 0.45 });
  const skinMaterial = new THREE.MeshStandardMaterial({ color: 0xf1b58d, roughness: 0.5 });
  const hairMaterial = new THREE.MeshStandardMaterial({
    color: 0xffd84d,
    emissive: 0xffc93a,
    emissiveIntensity: 0.45,
    roughness: 0.4,
  });

  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.82, 0.38), blueMaterial);
  legs.position.y = 0.42;
  legs.castShadow = true;
  bodyGroup.add(legs);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.82, 0.46), giMaterial);
  torso.position.y = 1.12;
  torso.castShadow = true;
  bodyGroup.add(torso);

  for (const side of [-1, 1]) {
    const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.58, 0.22), giMaterial);
    upperArm.position.set(side * 0.52, 1.18, -0.06);
    upperArm.rotation.z = side * -0.18;
    upperArm.castShadow = true;
    bodyGroup.add(upperArm);

    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.62), skinMaterial);
    forearm.position.set(side * 0.48, 1.05, -0.42);
    forearm.rotation.x = -0.34;
    forearm.rotation.z = side * -0.12;
    forearm.castShadow = true;
    bodyGroup.add(forearm);

    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12), skinMaterial);
    fist.position.set(side * 0.48, 0.98, -0.78);
    fist.castShadow = true;
    bodyGroup.add(fist);
  }

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 18), skinMaterial);
  head.position.y = 1.74;
  head.castShadow = true;
  bodyGroup.add(head);

  for (let index = 0; index < 5; index += 1) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.48, 8), hairMaterial);
    spike.position.set((index - 2) * 0.12, 2.0, -0.03 + Math.abs(index - 2) * 0.04);
    spike.rotation.z = (index - 2) * -0.22;
    spike.castShadow = true;
    bodyGroup.add(spike);
  }

  const aura = new THREE.Mesh(
    new THREE.RingGeometry(0.72, 0.8, 36),
    new THREE.MeshBasicMaterial({
      color: palette.cyan,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
    }),
  );
  aura.rotation.x = Math.PI / 2;
  aura.position.y = 0.04;
  bodyGroup.add(aura);

  const facing = new THREE.Mesh(
    new THREE.ConeGeometry(0.16, 0.46, 16),
    new THREE.MeshStandardMaterial({
      color: palette.white,
      emissive: palette.cyan,
      emissiveIntensity: 0.9,
    }),
  );
  facing.rotation.x = -Math.PI / 2;
  facing.position.set(0, 1.18, -0.55);
  bodyGroup.add(facing);

  return group;
}

function createFirstPersonArmsRig() {
  const group = new THREE.Group();
  group.visible = false;
  group.position.set(0, -0.5, -0.95);

  const sleeveMaterial = new THREE.MeshStandardMaterial({
    color: 0xff7438,
    roughness: 0.42,
  });
  const skinMaterial = new THREE.MeshStandardMaterial({
    color: 0xf1b58d,
    roughness: 0.5,
  });

  for (const side of [-1, 1]) {
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.54), sleeveMaterial);
    sleeve.position.set(side * 0.34, -0.08, 0);
    sleeve.rotation.x = -0.28;
    sleeve.rotation.z = side * 0.2;
    group.add(sleeve);

    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.58), skinMaterial);
    forearm.position.set(side * 0.32, -0.1, -0.42);
    forearm.rotation.x = -0.22;
    forearm.rotation.z = side * 0.16;
    group.add(forearm);

    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 12), skinMaterial);
    fist.position.set(side * 0.3, -0.11, -0.78);
    group.add(fist);
  }

  return { group };
}

function createVegitaBoss() {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);
  group.userData.bodyGroup = bodyGroup;

  const armorMaterial = new THREE.MeshStandardMaterial({
    color: 0xf3f4f6,
    roughness: 0.36,
    metalness: 0.12,
  });
  const suitMaterial = new THREE.MeshStandardMaterial({
    color: 0x17308f,
    roughness: 0.44,
  });
  const gloveMaterial = new THREE.MeshStandardMaterial({
    color: 0xf6f4ff,
    roughness: 0.38,
  });
  const skinMaterial = new THREE.MeshStandardMaterial({
    color: 0xf0b28c,
    roughness: 0.5,
  });
  const hairMaterial = new THREE.MeshStandardMaterial({
    color: 0x101321,
    roughness: 0.56,
  });

  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.94, 0.48), suitMaterial);
  legs.position.y = 0.48;
  legs.castShadow = true;
  bodyGroup.add(legs);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.9, 0.58), suitMaterial);
  torso.position.y = 1.25;
  torso.castShadow = true;
  bodyGroup.add(torso);

  const armor = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.78, 0.66), armorMaterial);
  armor.position.y = 1.32;
  armor.castShadow = true;
  bodyGroup.add(armor);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 18), skinMaterial);
  head.position.y = 1.92;
  head.castShadow = true;
  bodyGroup.add(head);

  for (let index = 0; index < 7; index += 1) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.72, 8), hairMaterial);
    spike.position.set((index - 3) * 0.1, 2.22, -0.02 + Math.abs(index - 3) * 0.035);
    spike.rotation.z = (index - 3) * -0.18;
    spike.castShadow = true;
    bodyGroup.add(spike);
  }

  for (const x of [-0.68, 0.68]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 0.24), suitMaterial);
    arm.position.set(x, 1.26, 0);
    arm.castShadow = true;
    bodyGroup.add(arm);

    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), gloveMaterial);
    glove.position.set(x, 0.84, -0.03);
    glove.castShadow = true;
    bodyGroup.add(glove);
  }

  const aura = new THREE.Mesh(
    new THREE.RingGeometry(0.88, 1.05, 36),
    new THREE.MeshBasicMaterial({
      color: palette.red,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
    }),
  );
  aura.rotation.x = Math.PI / 2;
  aura.position.y = 0.06;
  bodyGroup.add(aura);

  return group;
}

function createKiRig(auraColor = palette.cyan) {
  const group = new THREE.Group();
  group.visible = false;

  const aura = new THREE.Mesh(
    new THREE.SphereGeometry(0.92, 28, 20),
    new THREE.MeshBasicMaterial({
      color: auraColor,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  aura.position.y = 1.05;
  group.add(aura);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.72, 0.94, 40),
    new THREE.MeshBasicMaterial({
      color: palette.yellow,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  group.add(ring);

  const sparks = new THREE.Group();
  const sparkMaterial = new THREE.MeshBasicMaterial({
    color: palette.white,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
  });

  for (let index = 0; index < 10; index += 1) {
    const spark = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), sparkMaterial);
    const angle = (index / 10) * Math.PI * 2;
    spark.position.set(Math.cos(angle) * 0.72, 0.55 + (index % 5) * 0.24, Math.sin(angle) * 0.72);
    sparks.add(spark);
  }
  group.add(sparks);

  const light = new THREE.PointLight(auraColor, 0, 7, 1.8);
  light.position.set(0, 1.05, 0);
  group.add(light);

  return { group, aura, ring, light };
}

function createMeleeShockwaveRig(color = palette.cyanBright) {
  const group = new THREE.Group();
  group.visible = false;
  group.position.set(0, 1.08, -0.95);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.35, 0.65, 32),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  group.add(ring);
  return { group, ring };
}

function createKiOrbMesh(isEnemy = false, overdrive = false) {
  const group = new THREE.Group();
  const mainColor = isEnemy
    ? palette.pink
    : overdrive
      ? palette.cyanBright
      : palette.yellow;

  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 16, 12),
    new THREE.MeshBasicMaterial({
      color: palette.white,
      blending: THREE.AdditiveBlending,
    }),
  );
  group.add(core);

  const halo = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 16, 12),
    new THREE.MeshBasicMaterial({
      color: mainColor,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  group.add(halo);

  return group;
}

function createFinishingBlastRig(beamColor = palette.yellow, impactColor = palette.cyan) {
  const group = new THREE.Group();
  group.visible = false;
  group.position.set(0, 1.22, -0.58);

  const core = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 24, 18),
    new THREE.MeshBasicMaterial({
      color: palette.white,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  group.add(core);

  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.18, 1, 36, 1, true),
    new THREE.MeshBasicMaterial({
      color: beamColor,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  beam.rotation.x = Math.PI / 2;
  group.add(beam);

  const impact = new THREE.Mesh(
    new THREE.SphereGeometry(0.6, 28, 18),
    new THREE.MeshBasicMaterial({
      color: impactColor,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  group.add(impact);

  const light = new THREE.PointLight(beamColor, 0, 20, 1.7);
  group.add(light);

  return { group, core, beam, impact, light };
}

function createTorchRig() {
  const group = new THREE.Group();
  group.position.set(0.42, 1.12, -0.22);

  const handle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.075, 0.62, 12),
    new THREE.MeshStandardMaterial({
      color: 0x4a5568,
      metalness: 0.25,
      roughness: 0.38,
    }),
  );
  handle.rotation.x = Math.PI / 2;
  handle.position.z = -0.18;
  group.add(handle);

  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.16, 0.14),
    new THREE.MeshStandardMaterial({
      color: 0x151a2a,
      metalness: 0.35,
      roughness: 0.32,
    }),
  );
  head.position.z = -0.52;
  group.add(head);

  const flame = new THREE.Mesh(
    new THREE.SphereGeometry(0.14, 16, 12),
    new THREE.MeshBasicMaterial({ color: palette.yellow }),
  );
  flame.position.z = -0.68;
  group.add(flame);

  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(1.05, 5.2, 32, 1, true),
    new THREE.MeshBasicMaterial({
      color: palette.yellow,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  beam.rotation.x = -Math.PI / 2;
  beam.position.z = -3.0;
  group.add(beam);

  const light = new THREE.SpotLight(palette.yellow, 0, 18, Math.PI / 5, 0.45, 1.4);
  light.position.set(0, 0, -0.58);
  group.add(light);

  const target = new THREE.Object3D();
  target.position.set(0, -0.2, -6.2);
  group.add(target);
  light.target = target;

  return { group, flame, beam, light };
}

function createPointLight(color, x, y, z, intensity) {
  const light = new THREE.PointLight(color, intensity, 12, 1.8);
  light.position.set(x, y, z);
  return light;
}
