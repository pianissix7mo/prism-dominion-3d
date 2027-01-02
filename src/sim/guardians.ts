export type GuardianId = 'none' | 'architect' | 'alchemist' | 'prospector' | 'sovereign';

export interface GuardianDef {
  id: GuardianId;
  name: string;
  title: string;
  icon: string;
  col: string;
  perk: string;
  tradeoff: string;
}

export const GUARDIANS: Record<GuardianId, GuardianDef> = {
  none: {
    id: 'none',
    name: '星辉均衡',
    title: '标准圣坛',
    icon: '✦',
    col: '#b8d8ff',
    perk: '无特殊法则修正，体验原汁原味的标准棱镜防线',
    tradeoff: '无负面代价',
  },
  architect: {
    id: 'architect',
    name: '筑城大匠',
    title: '迷宫宗师',
    icon: '🏛',
    col: '#6be8ff',
    perk: '开局 +2 相位换位 · 凿墙免费 · 路线 ≥180 步全塔伤害 +18% 且射程 +0.4',
    tradeoff: '前期依赖筑阵拉长路径',
  },
  alchemist: {
    id: 'alchemist',
    name: '炼金赌圣',
    title: '手牌狂徒',
    icon: '🎲',
    col: '#ffd86b',
    perk: '每波发 6 颗原石 · 重铸半价 · 双连/三连直合额外 +1★精炼',
    tradeoff: '禁用定向铸晶',
  },
  prospector: {
    id: 'prospector',
    name: '星界矿王',
    title: '灵金霸主',
    icon: '⛏',
    col: '#5ef2a8',
    perk: '开局 2 名矿工 · 矿产 +35% · 利息上限 +30% · 每 4 波挖出灵脉金箱与 1 次换位',
    tradeoff: '所有敌军生命 +15%',
  },
  sovereign: {
    id: 'sovereign',
    name: '万象主宰',
    title: '精兵神塔',
    icon: '👑',
    col: '#d99eff',
    perk: '配方原石品质要求 −1 阶 · 融合神塔伤害额外 +12%',
    tradeoff: '场上已留晶塔上限 16 座',
  },
};

export const GUARDIAN_IDS: GuardianId[] = ['none', 'architect', 'alchemist', 'prospector', 'sovereign'];
export const PICKABLE_GUARDIAN_IDS: GuardianId[] = ['architect', 'alchemist', 'prospector', 'sovereign'];

export const SOVEREIGN_TOWER_CAP = 16;

export function isGuardianId(v: unknown): v is GuardianId {
  return typeof v === 'string' && v in GUARDIANS;
}
