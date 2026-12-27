import type { EnemyUnit, GameState } from './state';

export const traits = {
  veil: ['潜影', '周期隐身 1.2 秒，范围攻击可命中'],
  rush: ['冲锋', '每 5 秒疾冲 1 秒'],
  ward: ['魔免', '每 6 秒抵挡纯伤与法术 1.4 秒'],
  thorns: ['反震', '每 3 秒反击一次，令攻击塔停火 0.45 秒'],
} as const;
export type Trait = keyof typeof traits;
const keys = Object.keys(traits) as Trait[];

// A saved campaign seed keeps the ten-wave draw stable across reloads.
export function invasion(S: GameState) {
  const tier = Math.floor(S.wave / 10);
  if (!tier) return null;
  const offset = (S.run.seed >>> 0) % 4;
  const index = (offset + tier + 2 * ((S.run.seed >>> (tier % 31)) & 1)) % 4;
  return keys[index];
}

export function concealed(e: EnemyUnit) {
  return e.trait === 'veil' && e.age % 5 < 1.2;
}

export function warded(e: EnemyUnit) {
  return e.trait === 'ward' && e.age % 6 < 1.4;
}

// Limit health-proportional damage independently of armor and hit frequency.
// A short burst allowance lets slow towers use their proc without banking idle time.
export function fractionRate(e: EnemyUnit) {
  if (e.titan) return 0.041;
  if (e.isBoss) return 0.052;
  return e.trait ? 0.095 : 0.18;
}

export function controlled(e: EnemyUnit) {
  if (e.resolve >= 1) return;
  e.resolve += (e.isBoss ? 0.55 : 0.34) * (e.controlScale ?? 1);
  if (e.resolve >= 1) {
    e.resolve = 1;
    e.unstoppable = e.isBoss ? 5 : 2.5;
    e.slow = e.slowT = e.stunT = 0;
  }
}
