import { moveDiscEntity3d } from "./collision3d.js";

const DEFAULT_PLAYER = {
  x: 0,
  y: 0,
  z: 5.8,
  angle: 0,
  radius: 0.55,
  walkSpeed: 5.8,
  sprintMultiplier: 1.85,
  rotationSpeed: 360,
  isFlying: false,
  flySpeed: 5.8,
  fallSpeed: 5.2,
  maxFlightHeight: 8,
  hitboxHeight: 2.2,
  isJumping: false,
  jumpElapsed: 0,
  jumpDuration: 0.45,
  jumpHeight: 1.25,
};

export function createPlayer3d(overrides = {}) {
  return {
    ...DEFAULT_PLAYER,
    ...overrides,
  };
}

export function updatePlayerPhysics3d(player, input = {}, dt, environment) {
  const rotated = {
    ...player,
    angle: updateAngle(player.angle, input, dt, player.rotationSpeed),
  };
  const vertical = updateVertical(rotated, input, dt);
  const direction = movementDirection(input);

  if (direction === 0) {
    return vertical;
  }

  const speed = vertical.walkSpeed * (input.sprint ? vertical.sprintMultiplier : 1);
  const radians = degreesToRadians(vertical.angle);
  const delta = {
    x: Math.sin(radians) * speed * direction * dt,
    z: -Math.cos(radians) * speed * direction * dt,
  };

  return moveDiscEntity3d(
    vertical,
    delta,
    environment.obstacles,
    environment.world.bounds,
  );
}

export function normalizeAngle(angle) {
  return ((angle % 360) + 360) % 360;
}

function updateAngle(angle, input, dt, rotationSpeed) {
  const rotation = (input.rotateRight ? 1 : 0) - (input.rotateLeft ? 1 : 0);
  return normalizeAngle(angle + rotation * rotationSpeed * dt);
}

function movementDirection(input) {
  return (input.forward ? 1 : 0) - (input.back ? 1 : 0);
}

function updateVertical(player, input, dt) {
  if (input.fly) {
    return {
      ...player,
      y: Math.min(player.maxFlightHeight, player.y + player.flySpeed * dt),
      isFlying: true,
      isJumping: false,
      jumpElapsed: 0,
    };
  }

  if (player.isFlying || (!player.isJumping && player.y > 0)) {
    return descend(player, dt);
  }

  return updateJump(player, input, dt);
}

function descend(player, dt) {
  const y = Math.max(0, player.y - player.fallSpeed * dt);

  return {
    ...player,
    y,
    isFlying: y > 0,
    isJumping: false,
    jumpElapsed: 0,
  };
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
      y: 0,
      isJumping: false,
      jumpElapsed: 0,
    };
  }

  return {
    ...player,
    y: Math.sin((jumpElapsed / player.jumpDuration) * Math.PI) * player.jumpHeight,
    isJumping: true,
    jumpElapsed,
  };
}

function degreesToRadians(degrees) {
  return (degrees * Math.PI) / 180;
}
