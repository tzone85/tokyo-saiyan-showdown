const PLAYER_MAX_HEALTH = 200;
const FINAL_BOSS_MAX_HEALTH = 100;
const FINISHING_BLAST_DAMAGE = 50;

export function createPlayerStats(overrides = {}) {
  return {
    maxHealth: PLAYER_MAX_HEALTH,
    health: PLAYER_MAX_HEALTH,
    radius: 0.55,
    hitboxHeight: 2.2,
    ...overrides,
  };
}

export function createFinalBoss(overrides = {}) {
  return {
    id: "final-boss-vegita",
    name: "Vegita",
    level: 10,
    maxHealth: FINAL_BOSS_MAX_HEALTH,
    health: FINAL_BOSS_MAX_HEALTH,
    defeated: false,
    isFinalBoss: true,
    position: { x: 0, y: 0, z: -18 },
    radius: 0.7,
    hitboxHeight: 2.35,
    lastDamageTaken: 0,
    ...overrides,
  };
}

export function applyFinishingBlastDamageToBoss(boss, blast, { hit = true } = {}) {
  if (!hit || !blast.active || !blast.triggered || boss.defeated) {
    return { ...boss, lastDamageTaken: 0 };
  }

  const health = Math.max(0, boss.health - FINISHING_BLAST_DAMAGE);

  return {
    ...boss,
    health,
    defeated: health === 0,
    lastDamageTaken: FINISHING_BLAST_DAMAGE,
  };
}

export function applyFinishingBlastDamageToPlayer(playerStats, blast, { hit = true } = {}) {
  if (!hit || !blast.active || !blast.triggered || playerStats.health <= 0) {
    return playerStats;
  }

  return {
    ...playerStats,
    health: Math.max(0, playerStats.health - FINISHING_BLAST_DAMAGE),
  };
}
