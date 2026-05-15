import * as THREE from "three";
import { createNeonTokyoEnvironment3d } from "../core/environment3d.js";
import { createInventory, updateInventory } from "../core/inventory.js";
import { createKiEffects, updateKiEffects } from "../core/kiEffects.js";
import { createPlayer3d, updatePlayerPhysics3d } from "../core/player3d.js";

const palette = {
  sky: 0x08091d,
  fog: 0x10132d,
  street: 0x11151d,
  lane: 0xffd54a,
  cyan: 0x36f7ff,
  pink: 0xff3fb4,
  red: 0xff385c,
  green: 0x58ffaf,
  yellow: 0xffd54a,
  white: 0xf6f4ff,
  asphalt: 0x151925,
  buildingA: 0x171b33,
  buildingB: 0x20243e,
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
    this.player = createPlayer3d();
    this.keys = new Set();
    this.jumpQueued = false;
    this.torchQueued = false;
    this.kiBurstTimer = 0;
    this.lastTime = 0;
    this.animationFrame = 0;
  }

  start() {
    this.createRenderer();
    this.createScene();
    this.createLights();
    this.createWorld();
    this.createPlayer();
    this.createInventoryHud();
    this.bindInput();
    this.registerDebugHooks();
    this.resize();
    window.addEventListener("resize", () => this.resize());
    this.animationFrame = requestAnimationFrame((time) => this.update(time));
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
    this.container.replaceChildren(this.renderer.domElement);
  }

  createScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(palette.sky);
    this.scene.fog = new THREE.Fog(palette.fog, 18, 72);
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 150);
    this.camera.position.set(0, 5.5, 11);
  }

  createLights() {
    const ambient = new THREE.HemisphereLight(0x445dff, 0x130816, 1.8);
    this.scene.add(ambient);

    const moon = new THREE.DirectionalLight(0xdce8ff, 1.4);
    moon.position.set(7, 12, 7);
    moon.castShadow = true;
    moon.shadow.mapSize.set(2048, 2048);
    this.scene.add(moon);

    this.scene.add(createPointLight(palette.pink, -8, 3.2, -5, 8));
    this.scene.add(createPointLight(palette.cyan, 8, 3.2, 4, 8));
    this.scene.add(createPointLight(palette.yellow, 0, 4.5, -8, 6));
  }

  createWorld() {
    this.scene.add(createStreet(this.environment.world));
    this.scene.add(createLaneMarkers(this.environment.world));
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

      const helper = createHitboxOutline(hitbox);
      helper.position.set(hitbox.x, hitbox.y, hitbox.z);
      this.scene.add(helper);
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

      const helper = createHitboxOutline(obstacle.hitbox);
      helper.position.set(obstacle.hitbox.x, obstacle.hitbox.y, obstacle.hitbox.z);
      this.scene.add(helper);
    }
  }

  createPlayer() {
    this.playerGroup = createAnimePlayer();
    this.kiRig = createKiRig();
    this.playerGroup.add(this.kiRig.group);
    this.torchRig = createTorchRig();
    this.playerGroup.add(this.torchRig.group);
    this.scene.add(this.playerGroup);
    this.syncPlayerMesh();
    this.syncTorch();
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

  bindInput() {
    window.addEventListener("keydown", (event) => {
      if (
        ["KeyW", "KeyA", "KeyS", "KeyD", "KeyK", "KeyT", "ShiftLeft", "ShiftRight", "Space"].includes(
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
    });

    window.addEventListener("keyup", (event) => {
      this.keys.delete(event.code);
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
    };

    this.jumpQueued = false;
    return input;
  }

  update(time) {
    const dt = Math.min((time - this.lastTime) / 1000 || 0, 0.033);
    this.lastTime = time;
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
    this.torchQueued = false;
    this.syncPlayerMesh();
    this.syncTorch();
    this.syncKiEffects();
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
    this.animationFrame = requestAnimationFrame((nextTime) => this.update(nextTime));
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

  updateCamera(dt) {
    const angle = THREE.MathUtils.degToRad(this.player.angle);
    const forward = new THREE.Vector3(Math.sin(angle), 0, -Math.cos(angle));
    const target = new THREE.Vector3(
      this.player.x + forward.x * 1.4,
      1.35 + this.player.y * 0.35,
      this.player.z + forward.z * 1.4,
    );
    const desiredPosition = new THREE.Vector3(
      this.player.x - forward.x * 5.8,
      4.2 + this.player.y * 0.25,
      this.player.z - forward.z * 5.8,
    );

    this.camera.position.lerp(desiredPosition, Math.min(1, dt * 8));
    this.camera.lookAt(target);
  }

  resize() {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  registerDebugHooks() {
    window.__TOKYO_SAIYAN_DEBUG__ = {
      getState: () => ({
        player: {
          x: this.player.x,
          y: this.player.y,
          z: this.player.z,
          angle: this.player.angle,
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
    this.renderer.render(this.scene, this.camera);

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

function createStreet(world) {
  const group = new THREE.Group();
  const streetWidth = world.streetWidth;
  const streetLength = world.streetLength + 4;
  const street = new THREE.Mesh(
    new THREE.PlaneGeometry(streetWidth, streetLength),
    new THREE.MeshStandardMaterial({
      color: palette.street,
      metalness: 0.42,
      roughness: 0.18,
    }),
  );
  street.rotation.x = -Math.PI / 2;
  street.receiveShadow = true;
  group.add(street);

  const sidewalkMaterial = new THREE.MeshStandardMaterial({
    color: 0x22283a,
    metalness: 0.2,
    roughness: 0.35,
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

function createMoon() {
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(0.85, 32, 32),
    new THREE.MeshBasicMaterial({ color: 0xe7ecff }),
  );
  moon.position.set(7.5, 10.5, -12);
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

function createAnimePlayer() {
  const group = new THREE.Group();
  const giMaterial = new THREE.MeshStandardMaterial({ color: 0xff7438, roughness: 0.42 });
  const blueMaterial = new THREE.MeshStandardMaterial({ color: 0x1d36d8, roughness: 0.45 });
  const skinMaterial = new THREE.MeshStandardMaterial({ color: 0xf1b58d, roughness: 0.5 });
  const hairMaterial = new THREE.MeshStandardMaterial({ color: 0x08090f, roughness: 0.6 });

  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.82, 0.38), blueMaterial);
  legs.position.y = 0.42;
  legs.castShadow = true;
  group.add(legs);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.82, 0.46), giMaterial);
  torso.position.y = 1.12;
  torso.castShadow = true;
  group.add(torso);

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
