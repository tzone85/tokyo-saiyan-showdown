import Phaser from "phaser";
import { createNeonTokyoEnvironment } from "../core/environment.js";
import { createPlayer, updatePlayerPhysics } from "../core/player.js";

const color = {
  sky: 0x090a1f,
  deepSky: 0x111135,
  buildingFar: 0x171b3e,
  buildingNear: 0x202744,
  street: 0x121723,
  lane: 0xffd166,
  cyan: 0x37f7ff,
  pink: 0xff3fb4,
  red: 0xff385c,
  green: 0x5cffb1,
  yellow: 0xffd44a,
  white: 0xf8f7ff,
  shadow: 0x000000,
};

export class NeonTokyoScene extends Phaser.Scene {
  constructor() {
    super("NeonTokyoScene");
  }

  create() {
    const { width, height } = this.scale;
    this.environment = createNeonTokyoEnvironment(width, height);
    this.player = createPlayer({
      x: width * 0.46,
      y: height * 0.78,
      angle: 0,
    });

    this.backgroundGraphics = this.add.graphics();
    this.obstacleGraphics = this.add.graphics();
    this.shadowGraphics = this.add.graphics();
    this.playerGraphics = this.add.graphics();

    this.keys = this.input.keyboard.addKeys({
      forward: "W",
      back: "S",
      rotateLeft: "A",
      rotateRight: "D",
      sprint: "SHIFT",
      jump: "SPACE",
    });

    this.drawBackground();
    this.drawObstacles();
    this.drawHud();
    this.renderPlayer();
  }

  update(_time, deltaMs) {
    const dt = Math.min(deltaMs / 1000, 0.033);
    this.player = updatePlayerPhysics(this.player, this.readInput(), dt, this.environment);
    this.renderPlayer();
  }

  readInput() {
    return {
      forward: this.keys.forward.isDown,
      back: this.keys.back.isDown,
      rotateLeft: this.keys.rotateLeft.isDown,
      rotateRight: this.keys.rotateRight.isDown,
      sprint: this.keys.sprint.isDown,
      jump: Phaser.Input.Keyboard.JustDown(this.keys.jump),
    };
  }

  drawBackground() {
    const { width, height } = this.scale;
    const g = this.backgroundGraphics;
    const horizon = height * 0.53;

    g.clear();
    g.fillStyle(color.sky, 1);
    g.fillRect(0, 0, width, height);
    g.fillStyle(color.deepSky, 0.72);
    g.fillRect(0, height * 0.22, width, height * 0.35);

    this.drawMoon(g, width, height);
    this.drawSkyline(g, width, height, horizon);
    this.drawStorefronts(g, width, height, horizon);
    this.drawStreet(g, width, height, horizon);
  }

  drawMoon(g, width, height) {
    g.fillStyle(0xe7ecff, 0.9);
    g.fillCircle(width * 0.82, height * 0.14, 30);
    g.fillStyle(color.sky, 0.86);
    g.fillCircle(width * 0.835, height * 0.13, 25);
  }

  drawSkyline(g, width, height, horizon) {
    const buildings = [
      [0.02, 0.23, 0.09, 0.3],
      [0.12, 0.14, 0.08, 0.39],
      [0.23, 0.19, 0.1, 0.34],
      [0.36, 0.1, 0.08, 0.43],
      [0.48, 0.18, 0.13, 0.35],
      [0.64, 0.12, 0.1, 0.41],
      [0.78, 0.2, 0.09, 0.33],
      [0.9, 0.15, 0.08, 0.38],
    ];

    for (const [xRatio, yRatio, wRatio, hRatio] of buildings) {
      const x = width * xRatio;
      const y = height * yRatio;
      const w = width * wRatio;
      const h = height * hRatio;
      g.fillStyle(color.buildingFar, 1);
      g.fillRect(x, y, w, Math.min(h, horizon - y));
      this.drawWindowGrid(g, x + 9, y + 14, w - 18, Math.min(h, horizon - y) - 22);
    }
  }

  drawWindowGrid(g, x, y, width, height) {
    const columns = Math.max(2, Math.floor(width / 18));
    const rows = Math.max(3, Math.floor(height / 22));

    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const lit = (row + column) % 3 !== 0;
        g.fillStyle(lit ? color.cyan : color.pink, lit ? 0.55 : 0.25);
        g.fillRect(x + column * 18, y + row * 22, 7, 10);
      }
    }
  }

  drawStorefronts(g, width, height, horizon) {
    const storefronts = [
      { x: 0, w: 155, sign: color.pink, front: 0x222946 },
      { x: 155, w: 190, sign: color.cyan, front: 0x1a2545 },
      { x: 345, w: 150, sign: color.yellow, front: 0x242136 },
      { x: 495, w: 200, sign: color.green, front: 0x1d2b3f },
      { x: 695, w: 265, sign: color.red, front: 0x251b33 },
    ];

    for (const shop of storefronts) {
      g.fillStyle(shop.front, 1);
      g.fillRect(shop.x, horizon - 22, shop.w, height * 0.22);
      g.fillStyle(shop.sign, 0.92);
      g.fillRect(shop.x + 16, horizon - 8, shop.w - 32, 12);
      g.fillStyle(color.white, 0.9);
      g.fillRect(shop.x + 36, horizon + 25, shop.w - 72, 42);
      g.lineStyle(4, shop.sign, 0.48);
      g.strokeRect(shop.x + 36, horizon + 25, shop.w - 72, 42);
    }
  }

  drawStreet(g, width, height, horizon) {
    g.fillStyle(color.street, 1);
    g.fillRect(0, horizon + 56, width, height - horizon);

    g.lineStyle(2, color.cyan, 0.34);
    for (let y = horizon + 78; y < height; y += 34) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(width, y + 16);
      g.strokePath();
    }

    g.lineStyle(5, color.lane, 0.75);
    for (let x = -60; x < width; x += 170) {
      g.beginPath();
      g.moveTo(x, height * 0.83);
      g.lineTo(x + 82, height * 0.83);
      g.strokePath();
    }

    g.lineStyle(12, color.pink, 0.12);
    g.beginPath();
    g.moveTo(0, height - 48);
    g.lineTo(width, height - 28);
    g.strokePath();
  }

  drawObstacles() {
    const g = this.obstacleGraphics;

    g.clear();
    for (const obstacle of this.environment.obstacles) {
      if (obstacle.type === "car") {
        this.drawCar(g, obstacle);
      } else {
        this.drawTree(g, obstacle);
      }

      g.lineStyle(2, color.cyan, 0.42);
      g.strokeRect(
        obstacle.hitbox.x,
        obstacle.hitbox.y,
        obstacle.hitbox.width,
        obstacle.hitbox.height,
      );
    }
  }

  drawCar(g, obstacle) {
    const { x, y, width, height } = obstacle.hitbox;

    g.fillStyle(obstacle.id === "neon-taxi" ? color.yellow : color.red, 1);
    g.fillRoundedRect(x, y + height * 0.22, width, height * 0.58, 7);
    g.fillStyle(0x151a2a, 1);
    g.fillRoundedRect(x + width * 0.22, y, width * 0.48, height * 0.42, 6);
    g.fillStyle(color.cyan, 0.7);
    g.fillRect(x + width * 0.29, y + 7, width * 0.32, height * 0.2);
    g.fillStyle(0x050713, 1);
    g.fillCircle(x + width * 0.22, y + height * 0.82, 11);
    g.fillCircle(x + width * 0.78, y + height * 0.82, 11);
    g.fillStyle(color.white, 0.85);
    g.fillCircle(x + width * 0.1, y + height * 0.5, 5);
  }

  drawTree(g, obstacle) {
    const { x, y, width, height } = obstacle.hitbox;
    const trunkWidth = width * 0.25;
    const trunkX = x + width * 0.5 - trunkWidth * 0.5;

    g.fillStyle(0x5b3b36, 1);
    g.fillRect(trunkX, y + height * 0.28, trunkWidth, height * 0.52);
    g.fillStyle(color.green, 0.95);
    g.fillCircle(x + width * 0.5, y + height * 0.22, width * 0.48);
    g.fillStyle(color.pink, 0.7);
    g.fillCircle(x + width * 0.28, y + height * 0.28, width * 0.27);
    g.fillCircle(x + width * 0.7, y + height * 0.32, width * 0.23);
    g.fillStyle(0x242136, 1);
    g.fillRoundedRect(x, y + height * 0.76, width, height * 0.2, 5);
  }

  drawHud() {
    this.add
      .text(24, 18, "TOKYO SAIYAN SHOWDOWN", {
        fontFamily: "Inter, Arial, sans-serif",
        fontSize: "20px",
        fontStyle: "700",
        color: "#f8f7ff",
      })
      .setShadow(0, 0, "#37f7ff", 10, true, true);

    this.add
      .text(24, 44, "LV 1", {
        fontFamily: "Inter, Arial, sans-serif",
        fontSize: "14px",
        color: "#ffd44a",
      })
      .setShadow(0, 0, "#ff3fb4", 8, true, true);
  }

  renderPlayer() {
    const { x, y, angle, radius, jumpOffset } = this.player;

    this.shadowGraphics.clear();
    this.shadowGraphics.fillStyle(color.shadow, 0.32);
    this.shadowGraphics.fillEllipse(x, y + radius * 0.62, radius * 1.85, radius * 0.68);

    const g = this.playerGraphics;
    g.clear();
    g.setPosition(x, y - jumpOffset);
    g.setRotation(Phaser.Math.DegToRad(angle));

    g.lineStyle(2, color.cyan, 0.28);
    g.strokeCircle(0, 0, radius);
    g.fillStyle(0x2232d6, 1);
    g.fillRoundedRect(-11, -8, 24, 16, 5);
    g.fillStyle(0xff6f3f, 1);
    g.fillRoundedRect(-3, -17, 20, 17, 5);
    g.fillStyle(0xf4c29d, 1);
    g.fillCircle(15, -21, 8);
    g.fillStyle(0x14151f, 1);
    g.fillTriangle(12, -30, 22, -24, 15, -19);
    g.fillTriangle(17, -30, 26, -23, 18, -19);
    g.fillStyle(color.white, 1);
    g.fillTriangle(24, -4, 42, 0, 24, 4);
    g.fillStyle(0x111522, 1);
    g.fillRoundedRect(-12, 7, 12, 12, 4);
    g.fillRoundedRect(3, 7, 12, 12, 4);
  }
}
