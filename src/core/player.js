import { moveCircleEntity } from "./collision.js";

const DEFAULT_PLAYER = {
  x: 180,
  y: 350,
  angle: 0,
  radius: 18,
  walkSpeed: 220,
  sprintMultiplier: 1.85,
  rotationSpeed: 360,
  isJumping: false,
  jumpElapsed: 0,
  jumpDuration: 0.45,
  jumpHeight: 36,
  jumpOffset: 0,
};

export function createPlayer(overrides = {}) {
  return {
    ...DEFAULT_PLAYER,
    ...overrides,
  };
}

export function updatePlayerPhysics(player, input = {}, dt, environment) {
  const next = {
    ...player,
    angle: updateAngle(player.angle, input, dt, player.rotationSpeed),
  };

  const jumped = updateJump(next, input, dt);
  const direction = movementDirection(input);

  if (direction === 0) {
    return jumped;
  }

  const speed = jumped.walkSpeed * (input.sprint ? jumped.sprintMultiplier : 1);
  const radians = degreesToRadians(jumped.angle);
  const delta = {
    x: Math.cos(radians) * speed * direction * dt,
    y: Math.sin(radians) * speed * direction * dt,
  };

  return moveCircleEntity(jumped, delta, environment.obstacles, environment.bounds);
}

export function normalizeAngle(angle) {
  return ((angle % 360) + 360) % 360;
}

function updateAngle(angle, input, dt, rotationSpeed) {
  const rotation =
    (input.rotateRight ? 1 : 0) -
    (input.rotateLeft ? 1 : 0);

  return normalizeAngle(angle + rotation * rotationSpeed * dt);
}

function movementDirection(input) {
  return (input.forward ? 1 : 0) - (input.back ? 1 : 0);
}

function updateJump(player, input, dt) {
  if (input.jump && !player.isJumping) {
    return advanceJump({ ...player, isJumping: true, jumpElapsed: 0 }, dt);
  }

  if (player.isJumping) {
    return advanceJump(player, dt);
  }

  return player;
}

function advanceJump(player, dt) {
  const jumpElapsed = player.jumpElapsed + dt;

  if (jumpElapsed >= player.jumpDuration) {
    return {
      ...player,
      isJumping: false,
      jumpElapsed: 0,
      jumpOffset: 0,
    };
  }

  return {
    ...player,
    isJumping: true,
    jumpElapsed,
    jumpOffset: Math.sin((jumpElapsed / player.jumpDuration) * Math.PI) * player.jumpHeight,
  };
}

function degreesToRadians(degrees) {
  return (degrees * Math.PI) / 180;
}
