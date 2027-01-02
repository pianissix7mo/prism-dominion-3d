export type ContractId = 'none' | 'haste_bounty' | 'iron_trial' | 'swarm_surge' | 'elite_hunt';

export interface ContractDef {
  id: ContractId;
  name: string;
  short: string;
  icon: string;
  col: string;
  challenge: string;
  reward: string;
  cooldown: number; // waves before this contract can be picked again after clearing
}

export const CONTRACTS: Record<ContractId, ContractDef> = {
  none: {
    id: 'none',
    name: '无契约',
    short: '常规',
    icon: '—',
    col: '#9aa7c4',
    challenge: '按正常规则出兵',
    reward: '无额外赏金',
    cooldown: 0,
  },
  haste_bounty: {
    id: 'haste_bounty',
    name: '疾风猎赏',
    short: '疾风契约',
    icon: '⚡',
    col: '#6be8ff',
    challenge: '本波敌军移速 +25%',
    reward: '通关额外 +35% 波次赏金并回复 1 命',
    cooldown: 1,
  },
  iron_trial: {
    id: 'iron_trial',
    name: '重甲试炼',
    short: '重甲契约',
    icon: '🛡',
    col: '#ffd86b',
    challenge: '本波敌军护甲 +14',
    reward: '通关额外获得 +1 次相位换位',
    cooldown: 2,
  },
  swarm_surge: {
    id: 'swarm_surge',
    name: '群潮悬赏',
    short: '群潮契约',
    icon: '🌊',
    col: '#5ef2a8',
    challenge: '敌军数量 +40%（单怪血量 −15%）',
    reward: '通关随机 1 座主力塔免费 +1★精炼',
    cooldown: 2,
  },
  elite_hunt: {
    id: 'elite_hunt',
    name: '精英讨伐',
    short: '讨伐契约',
    icon: '☠',
    col: '#d99eff',
    challenge: '每 4 敌必出 1 名词条精英（全波次生效）',
    reward: '永久全塔伤害 +2% 战勋并赏金 +150g 起',
    cooldown: 2,
  },
};

export const PICKABLE_CONTRACT_IDS: Exclude<ContractId, 'none'>[] = [
  'haste_bounty',
  'iron_trial',
  'swarm_surge',
  'elite_hunt',
];

export function isContractId(v: unknown): v is ContractId {
  return typeof v === 'string' && v in CONTRACTS;
}

export function freshContractCds(): Record<Exclude<ContractId, 'none'>, number> {
  return {
    haste_bounty: 0,
    iron_trial: 0,
    swarm_surge: 0,
    elite_hunt: 0,
  };
}
