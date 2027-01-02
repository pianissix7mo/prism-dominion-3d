export type BossSignatureId = 'colossus' | 'arbiter' | 'starwatcher' | 'primordial';

export interface BossSignatureDef {
  id: BossSignatureId;
  name: string;
  icon: string;
  col: string;
  cd: number;
  brief: string;
}

export const BOSS_SIGNATURES: Record<BossSignatureId, BossSignatureDef> = {
  colossus: {
    id: 'colossus',
    name: '岩甲脉冲',
    icon: '🪨',
    col: '#ffb86b',
    cd: 7.0,
    brief: '周期获得 +8 临时护甲(3s)并震晕最近 1 座塔 0.7s',
  },
  arbiter: {
    id: 'arbiter',
    name: '虚空跃迁',
    icon: '🌀',
    col: '#c98aff',
    cd: 8.0,
    brief: '沿迷宫向前相位闪烁 2.2 格并净化自身减速',
  },
  starwatcher: {
    id: 'starwatcher',
    name: '星盾重构',
    icon: '💠',
    col: '#6ce8ff',
    cd: 9.0,
    brief: '重构 6% 最大生命护盾并加速周围 3.2 格友军',
  },
  primordial: {
    id: 'primordial',
    name: '极性脉冲',
    icon: '☢',
    col: '#ff6e94',
    cd: 6.5,
    brief: '释放全域脉冲：临时压制 4.5 格内晶塔 20% 攻速并短暂加甲',
  },
};

const CYCLE: BossSignatureId[] = ['colossus', 'arbiter', 'starwatcher', 'primordial'];

export function bossSignatureForWave(wave: number): BossSignatureDef {
  const idx = Math.max(0, Math.floor(wave / 5) - 1) % CYCLE.length;
  return BOSS_SIGNATURES[CYCLE[idx]];
}
