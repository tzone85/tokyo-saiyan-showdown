import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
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
import { createPlayer3d, updatePlayerPhysics3d } from "../core/player3d.js";

const palette = {
  sky: 0x061023,
  fog: 0x101a32,
  street: 0x202837,
  lane: 0xffd54a,
  cyan: 0x0eb8d8,
  pink: 0xff6ab8,
  red: 0xe3455f,
  green: 0x45b878,
  yellow: 0xffd54a,
  white: 0xf6f4ff,
  asphalt: 0x3b4352,
  buildingA: 0x27344c,
  buildingB: 0x334159,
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
    this.inventory = createInventory();
    this.kiEffects = createKiEffects({ level: 1 });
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
    this.keys = new Set();
    this.jumpQueued = false;
    this.torchQueued = false;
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
    this.vegitaLastActions = [];
    this.lastTime = 0;
    this.animationFrame = 0;
  }

  start() {
    this.createRenderer();
    this.createScene();
    this.createLights();
    this.createWorld();
    this.createPlayer();
    this.createFinalBoss();
    this.createPostProcessing();
    this.createInventoryHud();
    this.createHud();
    this.createOverlays();
    this.bindInput();
    this.registerDebugHooks();
    this.syncOverlays();
    this.resize();
    window.addEventListener("resize", () => this.resize());
    this.animationFrame = requestAnimationFrame((time) => this.update(time));
  }

  createPostProcessing() {
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    const size = new THREE.Vector2(
      this.container.clientWidth || window.innerWidth,
      this.container.clientHeight || window.innerHeight,
    );
    this.bloomPass = new UnrealBloomPass(size, 0.55, 0.7, 0.6);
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
    this.renderer.toneMappingExposure = 1.15;
    this.container.replaceChildren(this.renderer.domElement);
  }

  createScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(palette.sky);
    this.scene.fog = new THREE.Fog(palette.fog, 30, 126);
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 150);
    this.camera.position.set(0, 5.5, 11);
    this.scene.add(this.camera);
  }

  createLights() {
    const ambient = new THREE.HemisphereLight(0x8bb8ff, 0x141629, 0.78);
    this.scene.add(ambient);

    const moon = new THREE.DirectionalLight(0xb8d4ff, 0.9);
    moon.position.set(-8, 16, 11);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    this.scene.add(moon);

    this.scene.add(createPointLight(palette.pink, -8, 3.2, -5, 2.5));
    this.scene.add(createPointLight(palette.cyan, 8, 3.2, 4, 2.5));
    this.scene.add(createPointLight(palette.yellow, 0, 4.5, -8, 2));
  }

  createWorld() {
    this.scene.add(createStreet(this.environment.world));
    this.scene.add(createGrassPatches(this.environment.grassPatches));
    this.scene.add(createLaneMarkers(this.environment.world));
    this.scene.add(createStreetLights(this.environment.streetLights));
    this.scene.add(createMoon());
    this.createBuildings();
    this.createObstacles();
  }

  createBuildings() {
    for (const [index, buildingObstacle] of this.environment.buildings.entries()) {
      const { hitbox } = buildingObstacle;
      const building = createBuilding(
        hitbox.width,
        hitbox.height,
        hitbox.depth,
        index,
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
    this.playerGroup = createAnimePlayer();
    this.kiRig = createKiRig();
    this.playerGroup.add(this.kiRig.group);
    this.finishingBlastRig = createFinishingBlastRig();
    this.playerGroup.add(this.finishingBlastRig.group);
    this.torchRig = createTorchRig();
    this.playerGroup.add(this.torchRig.group);
    this.firstPersonArmsRig = createFirstPersonArmsRig();
    this.camera.add(this.firstPersonArmsRig.group);
    this.scene.add(this.playerGroup);
    this.syncPlayerMesh();
    this.syncTorch();
  }

  createFinalBoss() {
    this.finalBossGroup = createVegitaBoss();
    this.bossFinishingBlastRig = createFinishingBlastRig();
    this.finalBossGroup.add(this.bossFinishingBlastRig.group);
    this.scene.add(this.finalBossGroup);
    this.syncBoss();
  }

  createInventoryHud() {
    this.inventoryHud = document.createElement("div");
    this.inventoryHud.className = "inventory";

    this.torchSlot = document.createElement("div");
    this.torchSlot.className = "inventory-slot";
    this.torchSlot.setAttribute("aria-label", "Torch");

    const torchIcon = document.createElement("div");
    torchIcon.className = "torch-icon";
    this.torchSlot.append(torchIcon);
    this.inventoryHud.append(this.torchSlot);
    this.container.append(this.inventoryHud);
  }

  createHud() {
    this.hud = document.createElement("div");
    this.hud.className = "hud";

    this.playerHealthText = document.createElement("span");
    this.playerHealthFill = document.createElement("div");
    const playerPanel = createHealthPanel("You", this.playerHealthText, this.playerHealthFill);

    this.bossHealthText = document.createElement("span");
    this.bossHealthFill = document.createElement("div");
    const bossPanel = createHealthPanel("Vegita", this.bossHealthText, this.bossHealthFill);
    bossPanel.classList.add("boss");

    this.hud.append(playerPanel, bossPanel);
    this.container.append(this.hud);
    this.syncHud();
  }

  createOverlays() {
    this.overlays = {
      title: createOverlay({
        title: "Tokyo Saiyan Showdown",
        subtitle: "Vegita has descended on neon-lit Tokyo. Power up, fly, and end him with a finishing blast.",
        buttonLabel: "Press Enter to Start",
        controls: GAME_CONTROLS,
      }),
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

    this.overlays.title.button.addEventListener("click", () => this.dispatchGameEvent({ type: "start" }));
    this.overlays.paused.button.addEventListener("click", () => this.dispatchGameEvent({ type: "resume" }));
    this.overlays.won.button.addEventListener("click", () => this.restartMatch());
    this.overlays.lost.button.addEventListener("click", () => this.restartMatch());

    for (const overlay of Object.values(this.overlays)) {
      this.container.append(overlay.root);
    }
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

  restartMatch() {
    this.playerStats = createPlayerStats();
    this.finalBoss = createFinalBoss();
    this.vegitaAi = createVegitaAiState();
    this.player = createPlayer3d();
    this.finishingBlast = createFinishingBlast();
    this.bossFinishingBlast = createFinishingBlast();
    this.playerBlastDamagePending = false;
    this.syncPlayerMesh();
    this.syncBoss();
    this.syncFinishingBlast();
    this.syncBossFinishingBlast();
    this.syncHud();
    this.dispatchGameEvent({ type: "restart" });
  }

  bindInput() {
    window.addEventListener("keydown", (event) => {
      const wasKeyAlreadyDown = this.keys.has(event.code);

      if (event.code === "Escape" && !event.repeat) {
        const phase = this.gameState.phase;
        if (phase === GAME_PHASES.PLAYING) {
          this.dispatchGameEvent({ type: "pause" });
        } else if (phase === GAME_PHASES.PAUSED) {
          this.dispatchGameEvent({ type: "resume" });
        }
        return;
      }

      if ((event.code === "Enter" || event.code === "NumpadEnter") && !event.repeat) {
        const phase = this.gameState.phase;
        if (phase === GAME_PHASES.TITLE) {
          this.dispatchGameEvent({ type: "start" });
        } else if (phase === GAME_PHASES.WON || phase === GAME_PHASES.LOST) {
          this.restartMatch();
        }
        return;
      }

      if (
        ["KeyW", "KeyA", "KeyS", "KeyC", "KeyD", "KeyF", "KeyK", "KeyT", "KeyU", "ShiftLeft", "ShiftRight", "Space"].includes(
          event.code,
        )
      ) {
        event.preventDefault();
      }
      this.keys.add(event.code);
      if (event.code === "Space") {
        this.jumpQueued = true;
      }
      if (event.code === "KeyT" && !event.repeat) {
        this.torchQueued = true;
      }
      if (event.code === "KeyK" && !event.repeat) {
        this.kiBurstTimer = 0.45;
      }
      if (event.code === "KeyC" && !event.repeat && !wasKeyAlreadyDown) {
        this.cameraView = toggleCameraView(this.cameraView);
      }
      if (
        event.code === "KeyU" &&
        !event.repeat &&
        !wasKeyAlreadyDown &&
        !this.finishingBlast.active &&
        !this.finishingBlastQueued
      ) {
        this.finishingBlastQueued = true;
        this.playerBlastKeyEvents += 1;
        this.lastKeyUWasHeld = wasKeyAlreadyDown;
      }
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
    };

    this.jumpQueued = false;
    return input;
  }

  update(time) {
    const dt = Math.min((time - this.lastTime) / 1000 || 0, 0.033);
    this.lastTime = time;

    if (!isGameplayActive(this.gameState)) {
      this.updateCamera(dt);
      (this.composer ?? this.renderer).render(this.scene, this.camera);
      this.animationFrame = requestAnimationFrame((nextTime) => this.update(nextTime));
      return;
    }

    let playerBlastTriggered = false;

    this.player = updatePlayerPhysics3d(
      this.player,
      this.readInput(),
      dt,
      this.environment,
    );
    this.inventory = updateInventory(this.inventory, { torch: this.torchQueued });
    this.kiBurstTimer = Math.max(0, this.kiBurstTimer - dt);
    this.kiEffects = updateKiEffects(
      this.kiEffects,
      { ki: this.keys.has("KeyK") || this.kiBurstTimer > 0 },
      dt,
    );
    if (this.finishingBlastQueued && !this.finishingBlast.active) {
      this.finishingBlast = triggerFinishingBlast(this.finishingBlast, {
        level: this.currentLevel,
        ssjActive: this.superSaiyanActive,
      });
      playerBlastTriggered = this.finishingBlast.triggered;
      this.playerBlastDamagePending = playerBlastTriggered;
      if (playerBlastTriggered) {
        this.playerBlastShots += 1;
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
    if (bossAiResult.actions.includes("finishingBlast")) {
      this.bossBlastShots += 1;
    }
    if (bossAiResult.actions.includes("melee")) {
      this.bossMeleeHits += 1;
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
      } else {
        this.bossBlastMisses += 1;
      }
    } else {
      this.bossFinishingBlast = updateFinishingBlast(this.bossFinishingBlast, dt);
    }

    this.torchQueued = false;
    this.finishingBlastQueued = false;
    this.syncPlayerMesh();
    this.syncTorch();
    this.syncKiEffects();
    this.syncFinishingBlast();
    this.syncBoss();
    this.syncBossFinishingBlast();
    this.syncHud();
    this.checkEndConditions();
    this.updateCamera(dt);
    (this.composer ?? this.renderer).render(this.scene, this.camera);
    this.animationFrame = requestAnimationFrame((nextTime) => this.update(nextTime));
  }

  checkEndConditions() {
    if (this.finalBoss.defeated) {
      this.dispatchGameEvent({ type: "bossDefeated" });
    } else if (this.playerStats.health <= 0) {
      this.dispatchGameEvent({ type: "playerDied" });
    }
  }

  syncPlayerMesh() {
    this.playerGroup.position.set(this.player.x, this.player.y, this.player.z);
    this.playerGroup.rotation.y = -THREE.MathUtils.degToRad(this.player.angle);
  }

  syncTorch() {
    const torchActive = this.inventory.items.torch.active;

    this.torchRig.flame.visible = torchActive;
    this.torchRig.beam.visible = torchActive;
    this.torchRig.light.intensity = torchActive ? 16 : 0;
    this.torchSlot?.classList.toggle("active", torchActive);
  }

  syncKiEffects() {
    const { visualActive, auraScale, ringOpacity, charge } = this.kiEffects;

    this.kiRig.group.visible = visualActive;
    this.kiRig.aura.scale.setScalar(auraScale);
    this.kiRig.ring.scale.setScalar(1 + charge * 0.55);
    this.kiRig.aura.material.opacity = 0.18 + charge * 0.3;
    this.kiRig.ring.material.opacity = ringOpacity;
    this.kiRig.light.intensity = visualActive ? 3 + charge * 12 : 0;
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
    this.finalBossGroup.traverse((child) => {
      if (child.material?.transparent) {
        child.material.opacity = defeated ? 0.35 : 1;
      }
    });
  }

  syncHud() {
    const playerRatio = this.playerStats.health / this.playerStats.maxHealth;
    const bossRatio = this.finalBoss.health / this.finalBoss.maxHealth;

    this.playerHealthText.textContent = `${this.playerStats.health}/${this.playerStats.maxHealth}`;
    this.bossHealthText.textContent = `${this.finalBoss.health}/${this.finalBoss.maxHealth}`;
    this.playerHealthFill.style.transform = `scaleX(${playerRatio})`;
    this.bossHealthFill.style.transform = `scaleX(${bossRatio})`;
    this.container.dataset.debugState = JSON.stringify({
      playerHealth: this.playerStats.health,
      bossHealth: this.finalBoss.health,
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

  updateCamera(dt) {
    const rig = getCameraRig({
      cameraView: this.cameraView,
      player: this.player,
    });
    const target = new THREE.Vector3(rig.target.x, rig.target.y, rig.target.z);
    const desiredPosition = new THREE.Vector3(
      rig.position.x,
      rig.position.y,
      rig.position.z,
    );

    if (this.camera.fov !== rig.fov) {
      this.camera.fov = rig.fov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.lerp(desiredPosition, Math.min(1, dt * 8));
    this.camera.lookAt(target);
    this.playerGroup.visible = rig.showFullPlayerModel;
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

function syncFinishingBlastRig(rig, blast) {
  const { active, beamLength, opacity } = blast;
  const length = Math.max(beamLength, 0.01);

  rig.group.visible = active;
  rig.beam.scale.y = length;
  rig.beam.position.z = -1.1 - length / 2;
  rig.core.material.opacity = opacity;
  rig.beam.material.opacity = opacity * 0.58;
  rig.impact.position.z = -1.1 - length;
  rig.impact.scale.setScalar(0.5 + opacity * 1.3);
  rig.impact.material.opacity = opacity * 0.85;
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
      metalness: 0.18,
      roughness: 0.48,
    }),
  );
  street.rotation.x = -Math.PI / 2;
  street.receiveShadow = true;
  group.add(street);

  const sidewalkMaterial = new THREE.MeshStandardMaterial({
    color: 0xb8c0ca,
    metalness: 0.05,
    roughness: 0.56,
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
    color: 0x5dbb63,
    roughness: 0.82,
    metalness: 0.02,
  });
  const bladeMaterial = new THREE.MeshBasicMaterial({
    color: 0x7edb76,
    transparent: true,
    opacity: 0.65,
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

    for (let index = 0; index < 5; index += 1) {
      const blade = new THREE.Mesh(
        new THREE.PlaneGeometry(patch.width * 0.86, 0.08),
        bladeMaterial,
      );
      blade.rotation.x = -Math.PI / 2;
      blade.rotation.z = index % 2 === 0 ? 0.04 : -0.04;
      blade.position.set(
        patch.x,
        0.06,
        patch.z - patch.depth * 0.36 + index * patch.depth * 0.18,
      );
      group.add(blade);
    }
  }

  return group;
}

function createLaneMarkers(world) {
  const group = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({
    color: palette.lane,
    emissive: palette.lane,
    emissiveIntensity: 0.45,
  });

  for (let z = world.bounds.minZ + 2; z <= world.bounds.maxZ - 2; z += 3.2) {
    const marker = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.03, 1.15), material);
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
    color: 0xfff1ad,
  });

  for (const streetLight of streetLights) {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.08, streetLight.height, 10),
      poleMaterial,
    );
    pole.position.set(streetLight.x, streetLight.height / 2, streetLight.z);
    pole.castShadow = true;
    group.add(pole);

    const armDirection = streetLight.x < 0 ? 1 : -1;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.08, 0.08), poleMaterial);
    arm.position.set(
      streetLight.x + armDirection * 0.62,
      streetLight.height - 0.22,
      streetLight.z,
    );
    group.add(arm);

    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), bulbMaterial);
    bulb.position.set(
      streetLight.x + armDirection * 1.25,
      streetLight.height - 0.34,
      streetLight.z,
    );
    group.add(bulb);

    const light = new THREE.PointLight(0xffdf8a, 2.15, streetLight.radius, 1.35);
    light.position.copy(bulb.position);
    group.add(light);
  }

  return group;
}

function createMoon() {
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(1.05, 32, 32),
    new THREE.MeshBasicMaterial({ color: palette.moon }),
  );
  moon.position.set(-10, 15, -18);
  return moon;
}

function createBuilding(width, height, depth, index) {
  const group = new THREE.Group();
  const building = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    new THREE.MeshStandardMaterial({
      color: index % 2 === 0 ? palette.buildingA : palette.buildingB,
      roughness: 0.7,
      metalness: 0.1,
    }),
  );
  building.castShadow = true;
  building.receiveShadow = true;
  group.add(building);

  const signColor = [palette.pink, palette.cyan, palette.green, palette.yellow][index % 4];
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.75, 0.36, 0.06),
    new THREE.MeshStandardMaterial({
      color: signColor,
      emissive: signColor,
      emissiveIntensity: 1.9,
    }),
  );
  sign.position.set(0, height * 0.25, -depth / 2 - 0.04);
  group.add(sign);

  const windows = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.16, 0.18, 0.045),
    new THREE.MeshStandardMaterial({
      color: palette.cyan,
      emissive: palette.cyan,
      emissiveIntensity: 0.8,
    }),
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
    emissiveIntensity: 0.45,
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
  ["F (hold)", "fly"],
  ["K", "ki burst"],
  ["U", "finishing blast"],
  ["C", "toggle camera view"],
  ["T", "torch on / off"],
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

function createHealthPanel(label, valueElement, fillElement) {
  const panel = document.createElement("div");
  panel.className = "health-panel";

  const labelRow = document.createElement("div");
  labelRow.className = "health-label";

  const name = document.createElement("span");
  name.textContent = label;
  labelRow.append(name, valueElement);

  const track = document.createElement("div");
  track.className = "health-track";
  fillElement.className = "health-fill";
  track.append(fillElement);

  panel.append(labelRow, track);
  return panel;
}

function createAnimePlayer() {
  const group = new THREE.Group();
  const giMaterial = new THREE.MeshStandardMaterial({ color: 0xff7438, roughness: 0.42 });
  const blueMaterial = new THREE.MeshStandardMaterial({ color: 0x1d36d8, roughness: 0.45 });
  const skinMaterial = new THREE.MeshStandardMaterial({ color: 0xf1b58d, roughness: 0.5 });
  const hairMaterial = new THREE.MeshStandardMaterial({
    color: 0xffd84d,
    emissive: 0xffc93a,
    emissiveIntensity: 0.35,
    roughness: 0.45,
  });

  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.82, 0.38), blueMaterial);
  legs.position.y = 0.42;
  legs.castShadow = true;
  group.add(legs);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.82, 0.46), giMaterial);
  torso.position.y = 1.12;
  torso.castShadow = true;
  group.add(torso);

  for (const side of [-1, 1]) {
    const upperArm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.58, 0.22), giMaterial);
    upperArm.position.set(side * 0.52, 1.18, -0.06);
    upperArm.rotation.z = side * -0.18;
    upperArm.castShadow = true;
    group.add(upperArm);

    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.62), skinMaterial);
    forearm.position.set(side * 0.48, 1.05, -0.42);
    forearm.rotation.x = -0.34;
    forearm.rotation.z = side * -0.12;
    forearm.castShadow = true;
    group.add(forearm);

    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12), skinMaterial);
    fist.position.set(side * 0.48, 0.98, -0.78);
    fist.castShadow = true;
    group.add(fist);
  }

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 18), skinMaterial);
  head.position.y = 1.74;
  head.castShadow = true;
  group.add(head);

  for (let index = 0; index < 5; index += 1) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.48, 8), hairMaterial);
    spike.position.set((index - 2) * 0.12, 2.0, -0.03 + Math.abs(index - 2) * 0.04);
    spike.rotation.z = (index - 2) * -0.22;
    spike.castShadow = true;
    group.add(spike);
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
  group.add(aura);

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
  group.add(facing);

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
  group.add(legs);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.9, 0.58), suitMaterial);
  torso.position.y = 1.25;
  torso.castShadow = true;
  group.add(torso);

  const armor = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.78, 0.66), armorMaterial);
  armor.position.y = 1.32;
  armor.castShadow = true;
  group.add(armor);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 18), skinMaterial);
  head.position.y = 1.92;
  head.castShadow = true;
  group.add(head);

  for (let index = 0; index < 7; index += 1) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.72, 8), hairMaterial);
    spike.position.set((index - 3) * 0.1, 2.22, -0.02 + Math.abs(index - 3) * 0.035);
    spike.rotation.z = (index - 3) * -0.18;
    spike.castShadow = true;
    group.add(spike);
  }

  for (const x of [-0.68, 0.68]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 0.24), suitMaterial);
    arm.position.set(x, 1.26, 0);
    arm.castShadow = true;
    group.add(arm);

    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), gloveMaterial);
    glove.position.set(x, 0.84, -0.03);
    glove.castShadow = true;
    group.add(glove);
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
  group.add(aura);

  return group;
}

function createKiRig() {
  const group = new THREE.Group();
  group.visible = false;

  const aura = new THREE.Mesh(
    new THREE.SphereGeometry(0.92, 32, 24),
    new THREE.MeshBasicMaterial({
      color: palette.cyan,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  aura.position.y = 1.05;
  group.add(aura);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.72, 0.94, 48),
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

  const light = new THREE.PointLight(palette.cyan, 0, 7, 1.8);
  light.position.set(0, 1.05, 0);
  group.add(light);

  return { group, aura, ring, light };
}

function createFinishingBlastRig() {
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
      color: palette.yellow,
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
      color: palette.cyan,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  group.add(impact);

  const light = new THREE.PointLight(palette.yellow, 0, 20, 1.7);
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
