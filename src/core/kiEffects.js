const MIN_KI_BLAST_LEVEL = 5;
const CHARGE_RATE = 1.4;
const FADE_RATE = 1.8;

export function createKiEffects(overrides = {}) {
  return {
    level: 1,
    charge: 0,
    pulseTime: 0,
    visualActive: false,
    auraScale: 1,
    ringOpacity: 0,
    projectileReady: false,
    ...overrides,
  };
}

export function canUseKiBlast(level) {
  return level >= MIN_KI_BLAST_LEVEL;
}

export function updateKiEffects(ki, input = {}, dt) {
  const charge = input.ki
    ? clamp(ki.charge + CHARGE_RATE * dt, 0, 1)
    : clamp(ki.charge - FADE_RATE * dt, 0, 1);
  const visualActive = charge > 0.01;
  const pulseTime = visualActive ? ki.pulseTime + dt : 0;
  const pulse = visualActive ? (Math.sin(pulseTime * 12) + 1) / 2 : 0;

  return {
    ...ki,
    charge,
    pulseTime,
    visualActive,
    auraScale: 1 + charge * 0.72 + pulse * 0.08,
    ringOpacity: charge * (0.45 + pulse * 0.28),
    projectileReady: canUseKiBlast(ki.level) && charge >= 0.85,
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
