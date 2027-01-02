import { relics, sigils, type Sigil } from './relics';
import type { ElementId } from './elements';

export type SpecialTier = 'legendary' | 'mythic' | 'eternal' | 'immortal';
export type SpecialCat = 'burst' | 'ctrl' | 'econ' | 'summon';

export type RecipeReq =
  | { kind: 'elem'; elem: ElementId; minQ: number }
  | { kind: 'spec'; specId: string }
  | { kind: 'anyFlawless' }
  | { kind: 'anyEternal' };

export interface SpecialDef {
  sigil?: Sigil;
  id: string;
  tier: SpecialTier;
  cat: SpecialCat;
  roleTag: string;
  name: string;
  cut: string;
  rgb: [number, number, number];
  rgb2: [number, number, number];
  hex: string;
  hi: string;
  dark: string;
  ringCol: string;
  need: RecipeReq[];
  dmg: number;
  rate: number;
  range: number;
  brief: string;
  desc: string;
  refract?: number;
  refractK?: number;
  critC?: number;
  critX?: number;
  chain?: number;
  shred?: number;
  aura?: boolean;
  slow?: number;
  amp?: number;
  splashR?: number;
  burnDps?: number;
  poisonDps?: number;
  deathBurst?: number;
  pierce?: boolean;
  bossBonus?: number;
  multi?: number;
  airBonus?: number;
  blackHole?: boolean;
  bhR?: number;
  bhDur?: number;
  bhDps?: number;
  midasMult?: number;
  bossCoin?: number;
  greedPerKill?: number;
  buffAuraR?: number;
  buffSpd?: number;
  buffDmg?: number;
  buffCrit?: number;
  buffCritDmg?: number;
  crushPct?: number;
  stunT?: number;
  eclipseStep?: number;
  maxHpDrain?: number;
  kbDist?: number;
  waveHeal?: number;
  waveGold?: number;
  drones?: number;
  droneDmg?: number;
  droneRate?: number;
  stormCloud?: boolean;
  doomCloud?: boolean;
  cloudR?: number;
  cloudDur?: number;
  cloudZapDmg?: number;
  mirrorPct?: number;
  mirrorDur?: number;
  mirrorRad?: number;
  mirrorBase?: number;
  bounces?: number;
  bounceGrow?: number;
  lunarCrit?: number;
  echoBoss?: boolean;
  execScale?: number;
  execPct?: number;
  execBoss?: number;
  solarMeteor?: boolean;
  zoneDur?: number;
  timeWarp?: boolean;
  rewindDist?: number;
  treasuryPct?: number;
  treasuryCap?: number;
  rainEvery?: number;
  bhEvery?: number;
  exileEvery?: number;
  exileDist?: number;
  cataclysmEvery?: number;
}

export const SPECIALS: Record<string, SpecialDef> = {
  ...relics,
  // === TIER 1: LEGENDARY (20) ===
  astral_prism: {
    id: 'astral_prism', tier: 'legendary', cat: 'burst', roleTag: '棱光暴击', name: '星辰棱镜', cut: 'leg_prism',
    rgb: [152, 192, 250], rgb2: [246, 202, 108], hex: '#98c0fa', hi: '#ffffff', dark: '#283d66', ringCol: '#f2d37c',
    need: [{ kind: 'elem', elem: 'diamond', minQ: 1 }, { kind: 'elem', elem: 'ruby', minQ: 1 }, { kind: 'elem', elem: 'emerald', minQ: 0 }],
    dmg: 175, rate: 1.35, range: 5.5, refract: 3, refractK: 0.68, critC: 0.35, critX: 3.0,
    brief: '折射分裂 3 道彩虹棱光 + 35% 三倍暴击', desc: '瞬发棱镜光束命中主目标并向周边 3 敌折射 68% 伤害，35% 暴击（3.0x）。[可升华：天穹审判]',
  },
  voltaic_core: {
    id: 'voltaic_core', tier: 'legendary', cat: 'burst', roleTag: '连锁破甲', name: '连锁雷核', cut: 'leg_core',
    rgb: [238, 190, 74], rgb2: [118, 212, 255], hex: '#eebe4a', hi: '#fff6cc', dark: '#5e420b', ringCol: '#8fd8ff',
    need: [{ kind: 'elem', elem: 'topaz', minQ: 1 }, { kind: 'elem', elem: 'emerald', minQ: 1 }, { kind: 'elem', elem: 'sapphire', minQ: 0 }],
    dmg: 132, rate: 1.6, range: 5.2, chain: 6, shred: 12,
    brief: '6 目标高压连锁电弧 + 12 点全员破甲', desc: '瞬发高压雷弧连跳 6 目标并削减全员 12 点护甲。[可升华：天穹审判]',
  },
  glacial_monolith: {
    id: 'glacial_monolith', tier: 'legendary', cat: 'ctrl', roleTag: '极寒易伤', name: '极寒领域', cut: 'leg_frost',
    rgb: [78, 168, 240], rgb2: [195, 242, 255], hex: '#4ea8f0', hi: '#ebfbff', dark: '#14385c', ringCol: '#a6e4ff',
    need: [{ kind: 'elem', elem: 'sapphire', minQ: 2 }, { kind: 'elem', elem: 'amethyst', minQ: 1 }, { kind: 'elem', elem: 'diamond', minQ: 0 }],
    dmg: 128, rate: 1.25, range: 4.7, aura: true, slow: 0.55, amp: 0.3,
    brief: '领域寒潮：55% 强减速 + 全伤易伤 30%', desc: '周期释放 4.7 格寒潮，施加真伤、55% 减速与 30% 易伤。[可升华：永冬灾厄]',
  },
  magma_heart: {
    id: 'magma_heart', tier: 'legendary', cat: 'burst', roleTag: '陨焰灼烧', name: '熔火之心', cut: 'leg_magma',
    rgb: [232, 94, 52], rgb2: [250, 198, 86], hex: '#e85e34', hi: '#ffe0b0', dark: '#591a0b', ringCol: '#f5b656',
    need: [{ kind: 'elem', elem: 'ruby', minQ: 2 }, { kind: 'elem', elem: 'topaz', minQ: 1 }, { kind: 'elem', elem: 'amethyst', minQ: 0 }],
    dmg: 215, rate: 1.05, range: 5.0, splashR: 2.2, burnDps: 98,
    brief: '2.2 格陨焰大溅射 + 焦土持续灼烧', desc: '投射熔岩晶核引发 2.2 格大范围溅射与 98/秒灼烧。[可升华：太阳神陨]',
  },
  plague_crown: {
    id: 'plague_crown', tier: 'legendary', cat: 'ctrl', roleTag: '瘟疫毒爆', name: '蚀骨毒冠', cut: 'leg_plague',
    rgb: [154, 88, 224], rgb2: [94, 218, 158], hex: '#9a58e0', hi: '#eed9ff', dark: '#30144f', ringCol: '#7ce8b5',
    need: [{ kind: 'elem', elem: 'amethyst', minQ: 2 }, { kind: 'elem', elem: 'emerald', minQ: 1 }, { kind: 'elem', elem: 'ruby', minQ: 0 }],
    dmg: 108, rate: 1.45, range: 5.0, splashR: 1.9, poisonDps: 190, deathBurst: 270,
    brief: '溅射真伤剧毒 + 阵亡 2.4 格毒爆传染', desc: '施加 190/秒剧毒抑制自愈；中毒者阵亡引发 270 真实毒爆。[可升华：永冬灾厄]',
  },
  crimson_supernova: {
    id: 'crimson_supernova', tier: 'legendary', cat: 'burst', roleTag: '贯通激光', name: '绯红超新星', cut: 'leg_nova',
    rgb: [242, 68, 96], rgb2: [255, 212, 122], hex: '#f24460', hi: '#ffe5ea', dark: '#630e1e', ringCol: '#ff9675',
    need: [{ kind: 'elem', elem: 'diamond', minQ: 2 }, { kind: 'elem', elem: 'ruby', minQ: 1 }, { kind: 'elem', elem: 'topaz', minQ: 0 }],
    dmg: 245, rate: 0.96, range: 5.6, pierce: true, critC: 0.3, critX: 2.8, bossBonus: 1.25,
    brief: '贯通炽白激光炮：穿透直线全敌 + 首领 +25%', desc: '瞬发贯穿 7.4 格直线所有敌人并可 2.8x 暴击，对首领 +25%。[可升华：太阳神陨]',
  },
  emerald_tempest: {
    id: 'emerald_tempest', tier: 'legendary', cat: 'burst', roleTag: '防空风暴', name: '翡翠风暴眼', cut: 'leg_tempest',
    rgb: [48, 206, 148], rgb2: [148, 240, 255], hex: '#30ce94', hi: '#d6fff0', dark: '#0b4731', ringCol: '#7ef5cb',
    need: [{ kind: 'elem', elem: 'emerald', minQ: 2 }, { kind: 'elem', elem: 'sapphire', minQ: 1 }, { kind: 'elem', elem: 'topaz', minQ: 0 }],
    dmg: 86, rate: 2.35, range: 5.4, multi: 4, airBonus: 1.85, slow: 0.24,
    brief: '4 道极速回旋风刃 + 防空 +85% 霸主', desc: '超高攻速齐射 4 道追踪风刃并减速，对空 +85%。[可升华：时空织者]',
  },
  void_rift: {
    id: 'void_rift', tier: 'legendary', cat: 'ctrl', roleTag: '黑洞内爆', name: '虚空裂隙塔', cut: 'leg_void',
    rgb: [122, 74, 232], rgb2: [78, 210, 245], hex: '#7a4ae8', hi: '#dfd1ff', dark: '#210e4a', ringCol: '#9982ff',
    need: [{ kind: 'elem', elem: 'sapphire', minQ: 2 }, { kind: 'elem', elem: 'diamond', minQ: 1 }, { kind: 'elem', elem: 'amethyst', minQ: 1 }],
    dmg: 145, rate: 0.82, range: 5.2, blackHole: true, bhR: 2.1, bhDur: 2.3, bhDps: 115,
    brief: '持续旋转黑洞：46% 引力减速 + 坍缩内爆', desc: '撕开 2.1 格虚空黑洞持续真伤与减速，结束引发坍缩内爆。[可升华：时空织者]',
  },
  midas_chalice: {
    id: 'midas_chalice', tier: 'legendary', cat: 'econ', roleTag: '点金暴富', name: '点金圣杯', cut: 'leg_midas',
    rgb: [245, 198, 72], rgb2: [255, 240, 178], hex: '#f5c648', hi: '#fff9de', dark: '#6b4a08', ringCol: '#ffe68a',
    need: [{ kind: 'elem', elem: 'topaz', minQ: 2 }, { kind: 'elem', elem: 'opal', minQ: 1 }, { kind: 'elem', elem: 'diamond', minQ: 0 }],
    dmg: 182, rate: 1.48, range: 5.3, midasMult: 0.8, bossCoin: 7, greedPerKill: 6, critC: 0.26, critX: 2.5,
    brief: '点金诅咒 +80% 赏金 + 击杀永久叠 +6 攻', desc: '点金诅咒赏金 +80%，打 Boss 掉金币；每次击杀永久叠 +6 贪婪攻击力。[可升华：黄金神殿]',
  },
  harmonic_spire: {
    id: 'harmonic_spire', tier: 'legendary', cat: 'econ', roleTag: '超级光环', name: '谐振增幅塔', cut: 'leg_harmonic',
    rgb: [122, 238, 224], rgb2: [242, 186, 255], hex: '#7aeee0', hi: '#f2fffe', dark: '#1a6661', ringCol: '#9efff3',
    need: [{ kind: 'elem', elem: 'opal', minQ: 2 }, { kind: 'elem', elem: 'emerald', minQ: 1 }, { kind: 'elem', elem: 'topaz', minQ: 0 }],
    dmg: 112, rate: 1.85, range: 5.1, multi: 3, buffAuraR: 4.8, buffSpd: 0.38, buffDmg: 0.22, buffCrit: 0.1,
    brief: '4.8 格超级光环：速 +38% · 伤 +22% · 暴 +10%', desc: '核心指挥光环塔，大幅强化 4.8 格内所有友军并三发高频声波。[可升华：黄金神殿]',
  },
  obsidian_hammer: {
    id: 'obsidian_hammer', tier: 'legendary', cat: 'ctrl', roleTag: '群体眩晕', name: '震岳曜锤', cut: 'leg_hammer',
    rgb: [108, 78, 138], rgb2: [240, 108, 72], hex: '#8f69b8', hi: '#e6d4ff', dark: '#1f132e', ringCol: '#ff906b',
    need: [{ kind: 'elem', elem: 'onyx', minQ: 2 }, { kind: 'elem', elem: 'ruby', minQ: 1 }, { kind: 'elem', elem: 'topaz', minQ: 0 }],
    dmg: 205, rate: 0.85, range: 4.8, splashR: 2.2, crushPct: 0.045, stunT: 0.9, shred: 10,
    brief: '2.2 格震岳群晕 0.9 秒 + 4.5% 碎魂真伤', desc: '暗曜巨锤引发冲击波群晕 0.9 秒、4.5% 当前生命碎魂真伤并破甲。[可升华：深渊裁决者]',
  },
  siphon_eclipse: {
    id: 'siphon_eclipse', tier: 'legendary', cat: 'burst', roleTag: '叠层融Boss', name: '蚀魂日食', cut: 'leg_eclipse',
    rgb: [134, 62, 184], rgb2: [248, 186, 86], hex: '#9c4fd6', hi: '#f2d9ff', dark: '#210a38', ringCol: '#ffd078',
    need: [{ kind: 'elem', elem: 'onyx', minQ: 2 }, { kind: 'elem', elem: 'amethyst', minQ: 1 }, { kind: 'elem', elem: 'diamond', minQ: 0 }],
    dmg: 140, rate: 1.7, range: 5.8, eclipseStep: 0.18, maxHpDrain: 0.015, critC: 0.24, critX: 2.4,
    brief: '锁头无限叠层：每层伤害 +18% + 1.5% 侵蚀', desc: '瞬发日食射线叠加【蚀魂死印】（每层 +18%，最高 35 层）与暗影侵蚀。[可升华：深渊裁决者]',
  },
  aegis_bastion: {
    id: 'aegis_bastion', tier: 'legendary', cat: 'ctrl', roleTag: '击退回血', name: '圣盾方尖碑', cut: 'leg_aegis',
    rgb: [128, 198, 245], rgb2: [242, 232, 188], hex: '#80c6f5', hi: '#ffffff', dark: '#1c4063', ringCol: '#ffe8a8',
    need: [{ kind: 'elem', elem: 'opal', minQ: 1 }, { kind: 'elem', elem: 'sapphire', minQ: 2 }, { kind: 'elem', elem: 'onyx', minQ: 0 }],
    dmg: 178, rate: 1.38, range: 5.3, splashR: 1.6, kbDist: 0.62, amp: 0.25, waveHeal: 1,
    brief: '圣光击退 0.62 格 + 1.6 格 25% 易伤 + 每波回 +1 命', desc: '圣光冲击波击退主目标并令 1.6 格敌军承受 25% 易伤；每守住 1 波基地自动回复 +1 命。[可升华：苍穹母舰]',
  },
  swarm_hive: {
    id: 'swarm_hive', tier: 'legendary', cat: 'summon', roleTag: '自律机群', name: '浮游星巢', cut: 'leg_hive',
    rgb: [72, 224, 178], rgb2: [188, 248, 255], hex: '#48e0b2', hi: '#e6fff7', dark: '#0d4d3a', ringCol: '#99ffdf',
    need: [{ kind: 'elem', elem: 'emerald', minQ: 2 }, { kind: 'elem', elem: 'opal', minQ: 1 }, { kind: 'elem', elem: 'diamond', minQ: 0 }],
    dmg: 82, rate: 1.85, range: 7.2, drones: 4, droneDmg: 56, droneRate: 2.45, airBonus: 1.45,
    brief: '部署 4 架自律浮游晶刃：7.2 格巡航猎杀', desc: '4 架高速晶刃在 7.2 格范围内自主追击，对空 +45%。[可升华：苍穹母舰]',
  },
  storm_beacon: {
    id: 'storm_beacon', tier: 'legendary', cat: 'summon', roleTag: '跟踪雷云', name: '雷暴气象仪', cut: 'leg_storm',
    rgb: [94, 184, 250], rgb2: [255, 224, 112], hex: '#5eb8fa', hi: '#eef8ff', dark: '#153a5e', ringCol: '#ffe585',
    need: [{ kind: 'elem', elem: 'topaz', minQ: 2 }, { kind: 'elem', elem: 'sapphire', minQ: 1 }, { kind: 'elem', elem: 'opal', minQ: 0 }],
    dmg: 120, rate: 0.78, range: 7.8, stormCloud: true, cloudR: 2.3, cloudDur: 3.6, cloudZapDmg: 82, slow: 0.35, stunT: 0.25,
    brief: '7.8 格召唤跟踪雷暴云：自动漂移落雷 + 麻痹', desc: '在敌群上空召唤 3.6 秒移动雷暴云持续降雷麻痹减速。[可升华：劫雷灾镜]',
  },
  blood_prism: {
    id: 'blood_prism', tier: 'legendary', cat: 'burst', roleTag: '伤害镜爆', name: '猩红魔镜', cut: 'leg_blood',
    rgb: [232, 48, 88], rgb2: [188, 92, 232], hex: '#e83058', hi: '#ffd4df', dark: '#540a1c', ringCol: '#ff789c',
    need: [{ kind: 'elem', elem: 'ruby', minQ: 2 }, { kind: 'elem', elem: 'onyx', minQ: 1 }, { kind: 'elem', elem: 'amethyst', minQ: 0 }],
    dmg: 152, rate: 1.4, range: 5.3, mirrorPct: 0.28, mirrorDur: 2.8, mirrorRad: 2.3, mirrorBase: 185,
    brief: '猩红镜印：储存 2.8 秒全队 28% 伤害真伤核爆', desc: '刻下魔镜印记记录期间全队 28% 伤害，到期/阵亡化作 2.3 格真伤爆裂！[可升华：劫雷灾镜]',
  },
  lunar_ricochet: {
    id: 'lunar_ricochet', tier: 'legendary', cat: 'burst', roleTag: '递增弹射', name: '月华圣轮', cut: 'leg_lunar',
    rgb: [236, 198, 250], rgb2: [148, 218, 255], hex: '#ecc6fa', hi: '#ffffff', dark: '#593373', ringCol: '#f2d9ff',
    need: [{ kind: 'elem', elem: 'pearl', minQ: 1 }, { kind: 'elem', elem: 'emerald', minQ: 1 }, { kind: 'elem', elem: 'diamond', minQ: 0 }],
    dmg: 92, rate: 1.32, range: 5.4, bounces: 5, bounceGrow: 0.14, lunarCrit: 0.16, critC: 0.2, critX: 2.4, echoBoss: true,
    brief: '月轮弹射 5 次（递增 +14%/跳，孤立首领月影回响）', desc: '月轮高速弹射 5 次每次增伤 +14% 并挂【月蚀】+16% 受暴率；单 Boss 触发月影连击！[可升华：太阴星环]',
  },
  celestial_pearl_shrine: {
    id: 'celestial_pearl_shrine', tier: 'legendary', cat: 'econ', roleTag: '暴伤光环', name: '沧溟珠阁', cut: 'leg_pearl_shrine',
    rgb: [198, 234, 255], rgb2: [242, 194, 248], hex: '#c6eaff', hi: '#ffffff', dark: '#2c5378', ringCol: '#e3f4ff',
    need: [{ kind: 'elem', elem: 'pearl', minQ: 2 }, { kind: 'elem', elem: 'opal', minQ: 1 }, { kind: 'elem', elem: 'sapphire', minQ: 0 }],
    dmg: 92, rate: 1.45, range: 5.2, bounces: 3, bounceGrow: 0.12, slow: 0.32, lunarCrit: 0.16,
    buffAuraR: 4.8, buffSpd: 0.26, buffDmg: 0.12, buffCrit: 0.15, buffCritDmg: 0.35,
    brief: '4.8 格暴击光环(+15%暴率/+35%暴伤/+26%速) + 寒月弹射', desc: '暴击专精光环塔，大幅提升友塔暴击与暴伤，同时寒月弹射减速敌军。[可升华：太阴星环]',
  },
  amber_guillotine: {
    id: 'amber_guillotine', tier: 'legendary', cat: 'burst', roleTag: '残血处决', name: '焚天琥珀戟', cut: 'leg_amber_axe',
    rgb: [250, 122, 42], rgb2: [255, 224, 118], hex: '#fa7a2a', hi: '#fff0c2', dark: '#6e2305', ringCol: '#ffc266',
    need: [{ kind: 'elem', elem: 'amber', minQ: 2 }, { kind: 'elem', elem: 'ruby', minQ: 1 }, { kind: 'elem', elem: 'onyx', minQ: 0 }],
    dmg: 190, rate: 1.08, range: 5.2, splashR: 2.0, execScale: 2.4, execPct: 0.1, execBoss: 0.035, midasMult: 0.32, critC: 0.24, critX: 2.5,
    brief: '最高 +240% 残血斩杀 + 10% 血线处决 + 32% 赏金', desc: '熔焰琥珀戟按敌人已损生命最高增伤 +240%，直接处决 10% 血以下敌人（Boss 3.5%、泰坦 2.5%）。[可升华：赤阳熔金殿]',
  },
  molten_amber_vault: {
    id: 'molten_amber_vault', tier: 'legendary', cat: 'econ', roleTag: '熔金破甲', name: '流金琥珀炉', cut: 'leg_amber_vault',
    rgb: [255, 168, 54], rgb2: [255, 238, 148], hex: '#ffa836', hi: '#fff7d4', dark: '#733b05', ringCol: '#ffdf82',
    need: [{ kind: 'elem', elem: 'amber', minQ: 1 }, { kind: 'elem', elem: 'topaz', minQ: 2 }, { kind: 'elem', elem: 'opal', minQ: 0 }],
    dmg: 124, rate: 1.14, range: 5.2, splashR: 1.75, execScale: 1.1, midasMult: 0.45, bossCoin: 4, shred: 10, slow: 0.32, burnDps: 68,
    brief: '熔金封印：+45% 赏金 + 10 破甲减速 + 灼烧辅助', desc: '给敌群浇灌流金琥珀：+45% 赏金、减速 32%、破甲 10 与灼烧支援。[可升华：赤阳熔金殿]',
  },

  // === TIER 2: MYTHIC (10) ===
  celestial_arbiter: {
    id: 'celestial_arbiter', tier: 'mythic', cat: 'burst', roleTag: '天柱连雷', name: '天穹审判', cut: 'myth_arbiter',
    rgb: [248, 224, 148], rgb2: [158, 214, 255], hex: '#f8e094', hi: '#ffffff', dark: '#6e5214', ringCol: '#fff0b8',
    need: [{ kind: 'spec', specId: 'astral_prism' }, { kind: 'spec', specId: 'voltaic_core' }, { kind: 'anyFlawless' }],
    dmg: 540, rate: 1.65, range: 6.6, chain: 5, shred: 22, critC: 0.45, critX: 3.5,
    brief: '【神话】6.6 格暴击天柱 + 5 连锁天雷 + 22 破甲', desc: '主目标暴击降下苍穹光柱与 5 连锁天雷，剥离 22 点护甲。[可升华：创世棱镜]',
  },
  permafrost_calamity: {
    id: 'permafrost_calamity', tier: 'mythic', cat: 'ctrl', roleTag: '绝零斩杀', name: '永冬灾厄', cut: 'myth_calamity',
    rgb: [176, 134, 248], rgb2: [122, 230, 255], hex: '#b086f8', hi: '#f4ebff', dark: '#361a66', ringCol: '#9ee8ff',
    need: [{ kind: 'spec', specId: 'glacial_monolith' }, { kind: 'spec', specId: 'plague_crown' }, { kind: 'anyFlawless' }],
    dmg: 350, rate: 1.4, range: 5.2, aura: true, slow: 0.62, amp: 0.42, poisonDps: 320, execPct: 0.12, execBoss: 0.05, deathBurst: 520,
    brief: '【神话】绝零瘟疫：62% 冻滞 + 42% 易伤 + 12% 斩杀', desc: '5.2 格绝零灾厄：强减速、全伤易伤 42%、真伤剧毒与 12% 冰碎斩杀（Boss 5%、泰坦 2.5%）。[可升华：终焉奇点]',
  },
  solar_cataclysm: {
    id: 'solar_cataclysm', tier: 'mythic', cat: 'burst', roleTag: '烈日焦域', name: '太阳神陨', cut: 'myth_solar',
    rgb: [255, 134, 48], rgb2: [255, 232, 132], hex: '#ff8630', hi: '#fff7d6', dark: '#732506', ringCol: '#ffd06b',
    need: [{ kind: 'spec', specId: 'magma_heart' }, { kind: 'spec', specId: 'crimson_supernova' }, { kind: 'anyFlawless' }],
    dmg: 620, rate: 1.15, range: 6.0, solarMeteor: true, splashR: 3.1, zoneDur: 3.4, burnDps: 290, shred: 18, critC: 0.32, critX: 2.8,
    brief: '【神话】陨落微型烈日：3.1 格爆裂 + 烈日焦域焚烧', desc: '掷出微型恒星引发日冕轰击，留下 3.4 秒【烈日焦域】持续灼烧破甲。[可升华：创世棱镜]',
  },
  chrono_weaver: {
    id: 'chrono_weaver', tier: 'mythic', cat: 'ctrl', roleTag: '时停回溯', name: '时空织者', cut: 'myth_chrono',
    rgb: [82, 232, 214], rgb2: [188, 136, 255], hex: '#52e8d6', hi: '#ecfffe', dark: '#104a4d', ringCol: '#8efce8',
    need: [{ kind: 'spec', specId: 'emerald_tempest' }, { kind: 'spec', specId: 'void_rift' }, { kind: 'anyFlawless' }],
    dmg: 225, rate: 2.2, range: 6.0, multi: 6, airBonus: 2.0, timeWarp: true, rewindDist: 1.6,
    brief: '【神话】6 芒星刃(对空2倍) + 时停回溯敌人 1.6 格', desc: '极速齐射 6 道棱光星刃，每 4 击展开【时停力场】回溯敌人 1.6 格！[可升华：终焉奇点]',
  },
  sovereign_treasury: {
    id: 'sovereign_treasury', tier: 'mythic', cat: 'econ', roleTag: '帝王光环', name: '黄金神殿', cut: 'myth_treasury',
    rgb: [255, 214, 92], rgb2: [152, 245, 236], hex: '#ffd65c', hi: '#fffbe0', dark: '#785006', ringCol: '#fff0a6',
    need: [{ kind: 'spec', specId: 'midas_chalice' }, { kind: 'spec', specId: 'harmonic_spire' }, { kind: 'anyFlawless' }],
    dmg: 375, rate: 1.75, range: 6.0, multi: 2,
    buffAuraR: 5.8, buffSpd: 0.52, buffDmg: 0.35, buffCrit: 0.16,
    midasMult: 0.85, bossCoin: 10, treasuryPct: 0.08, treasuryCap: 1.6, critC: 0.32, critX: 2.6,
    brief: '【神话】5.8 格帝王光环(+52%速/+35%伤) + 85% 赏金', desc: '顶级经济光环神塔：友塔速+52%/伤+35%/暴+16%，85% 赏金加成，持金增伤！[可升华：天帝星穹]',
  },
  abyssal_judge: {
    id: 'abyssal_judge', tier: 'mythic', cat: 'ctrl', roleTag: '碎魂裁决', name: '深渊裁决者', cut: 'myth_judge',
    rgb: [158, 74, 214], rgb2: [255, 112, 82], hex: '#9e4ad6', hi: '#f2dbff', dark: '#270b42', ringCol: '#ff9675',
    need: [{ kind: 'spec', specId: 'obsidian_hammer' }, { kind: 'spec', specId: 'siphon_eclipse' }, { kind: 'anyFlawless' }],
    dmg: 470, rate: 1.25, range: 6.0, splashR: 2.7, crushPct: 0.07, stunT: 1.15, eclipseStep: 0.25, shred: 18, execPct: 0.09, execBoss: 0.04,
    brief: '【神话】2.7 格群晕 1.15 秒 + 7% 碎魂 + 死印叠伤', desc: '深渊巨锤群晕与 7% 碎魂真伤，叠加【深渊死印】每层 +25%，斩杀残血。[可升华：诸神黄昏]',
  },
  valkyrie_carrier: {
    id: 'valkyrie_carrier', tier: 'mythic', cat: 'summon', roleTag: '星际母舰', name: '苍穹母舰', cut: 'myth_valkyrie',
    rgb: [112, 228, 250], rgb2: [255, 226, 138], hex: '#70e4fa', hi: '#ffffff', dark: '#154463', ringCol: '#ffe69c',
    need: [{ kind: 'spec', specId: 'aegis_bastion' }, { kind: 'spec', specId: 'swarm_hive' }, { kind: 'anyFlawless' }],
    dmg: 210, rate: 1.9, range: 10.5, drones: 7, droneDmg: 120, droneRate: 2.8, airBonus: 2.0, kbDist: 0.65, shred: 14, waveHeal: 2, waveGold: 45,
    brief: '【神话】7 架星际战机 10.5 格猎杀 + 每波回 2 命', desc: '7 架截击机 10.5 格范围巡航齐射（对空 2 倍、击退破甲），每波回 +2 命 +45 金。[可升华：天帝星穹]',
  },
  cataclysm_mirror: {
    id: 'cataclysm_mirror', tier: 'mythic', cat: 'summon', roleTag: '灾雷镜爆', name: '劫雷灾镜', cut: 'myth_mirror',
    rgb: [248, 66, 118], rgb2: [122, 212, 255], hex: '#f84276', hi: '#ffe3ec', dark: '#5e0c29', ringCol: '#8ce0ff',
    need: [{ kind: 'spec', specId: 'storm_beacon' }, { kind: 'spec', specId: 'blood_prism' }, { kind: 'anyFlawless' }],
    dmg: 360, rate: 1.1, range: 8.5, doomCloud: true, cloudR: 2.8, cloudDur: 4.0, cloudZapDmg: 225, slow: 0.45, stunT: 0.35,
    mirrorPct: 0.4, mirrorDur: 2.6, mirrorRad: 2.9, mirrorBase: 420,
    brief: '【神话】8.5 格猩红灾雷云 + 存 40% 全队伤镜爆', desc: '召唤跟踪猩红灾雷云电击麻痹，刻下【灾厄镜印】储存全队 40% 伤害真伤核爆。[可升华：诸神黄昏]',
  },
  lunar_eclipse_halo: {
    id: 'lunar_eclipse_halo', tier: 'mythic', cat: 'burst', roleTag: '月轮暴光', name: '太阴星环', cut: 'myth_lunar',
    rgb: [236, 204, 255], rgb2: [148, 228, 255], hex: '#e8ccff', hi: '#ffffff', dark: '#3f2263', ringCol: '#f0dcff',
    need: [{ kind: 'spec', specId: 'lunar_ricochet' }, { kind: 'spec', specId: 'celestial_pearl_shrine' }, { kind: 'anyFlawless' }],
    dmg: 205, rate: 1.55, range: 6.2, multi: 2, bounces: 6, bounceGrow: 0.15, lunarCrit: 0.22, slow: 0.4, critC: 0.32, critX: 2.8, echoBoss: true,
    buffAuraR: 6.0, buffSpd: 0.4, buffDmg: 0.24, buffCrit: 0.2, buffCritDmg: 0.55,
    brief: '【神话】6.0 格暴伤光环(+20%暴/+55%暴伤) + 双月轮 6 弹射', desc: '双发星月轮各弹射 6 次（+15%/跳，孤立首领触发月影连击），并赋予友塔高额暴击与暴伤！[可升华：日月同辉]',
  },
  solar_amber_dynasty: {
    id: 'solar_amber_dynasty', tier: 'mythic', cat: 'econ', roleTag: '熔金斩杀', name: '赤阳熔金殿', cut: 'myth_amber',
    rgb: [255, 148, 44], rgb2: [255, 232, 124], hex: '#ff942c', hi: '#fff4cc', dark: '#732b05', ringCol: '#ffd878',
    need: [{ kind: 'spec', specId: 'amber_guillotine' }, { kind: 'spec', specId: 'molten_amber_vault' }, { kind: 'anyFlawless' }],
    dmg: 415, rate: 1.25, range: 6.1, splashR: 2.75, execScale: 2.8, execPct: 0.14, execBoss: 0.055,
    midasMult: 0.75, bossCoin: 12, shred: 20, slow: 0.42, burnDps: 200, critC: 0.3, critX: 2.8, waveGold: 40,
    brief: '【神话】+280% 残血斩杀 + 14% 处决 + 75% 熔金赏金', desc: '投射熔金神戟大范围斩杀，14% 血直接处决（Boss 5.5%、泰坦 2.5%），75% 赏金加成与破甲灼烧。[可升华：日月同辉]',
  },

  // === TIER 3: ETERNAL (5) ===
  genesis_omniprism: {
    id: 'genesis_omniprism', tier: 'eternal', cat: 'burst', roleTag: '永恒光雨', name: '创世棱镜·万象归元', cut: 'trans_genesis',
    rgb: [158, 238, 255], rgb2: [255, 224, 138], hex: '#9eeeff', hi: '#ffffff', dark: '#274f73', ringCol: '#fff0b5',
    need: [{ kind: 'spec', specId: 'celestial_arbiter' }, { kind: 'spec', specId: 'solar_cataclysm' }, { kind: 'elem', elem: 'diamond', minQ: 3 }],
    dmg: 1550, rate: 1.85, range: 9.2, chain: 6, splashR: 2.9, shred: 32, critC: 0.52, critX: 4.5, rainEvery: 4,
    brief: '【永恒】9.2 格彩虹圣柱：4.5x 暴击 + 6 连锁 + 全屏光雨', desc: '永恒输出神塔：彩虹圣柱触发 2.9 格超新星溅射与 6 连锁雷弧，每 4 击降全屏光雨。[任意4永恒→不朽]',
  },
  singularity_oblivion: {
    id: 'singularity_oblivion', tier: 'eternal', cat: 'ctrl', roleTag: '永恒熵灭', name: '终焉奇点·熵灭之渊', cut: 'trans_oblivion',
    rgb: [194, 118, 255], rgb2: [94, 240, 236], hex: '#c276ff', hi: '#ffffff', dark: '#1e0b36', ringCol: '#8cf7f0',
    need: [{ kind: 'spec', specId: 'permafrost_calamity' }, { kind: 'spec', specId: 'chrono_weaver' }, { kind: 'elem', elem: 'amethyst', minQ: 3 }],
    dmg: 980, rate: 1.6, range: 6.5, aura: true, slow: 0.72, amp: 0.58, poisonDps: 780, execPct: 0.18, execBoss: 0.08, deathBurst: 1200, rewindDist: 2.0, bhEvery: 3,
    brief: '【永恒】6.5 格熵灭领域：72% 冻滞 + 58% 易伤 + 黑洞斩杀', desc: '永恒控场真伤神塔：剧毒、时空回溯、18% 血线湮灭（Boss 6%、泰坦 2.5%）与周期深渊黑洞。[任意4永恒→不朽]',
  },
  emperor_aurelia: {
    id: 'emperor_aurelia', tier: 'eternal', cat: 'econ', roleTag: '永恒星舰', name: '天帝星穹·万界圣辉', cut: 'trans_emperor',
    rgb: [255, 228, 128], rgb2: [148, 248, 255], hex: '#ffe480', hi: '#ffffff', dark: '#6e4a05', ringCol: '#fff3b8',
    need: [{ kind: 'spec', specId: 'sovereign_treasury' }, { kind: 'spec', specId: 'valkyrie_carrier' }, { kind: 'elem', elem: 'opal', minQ: 3 }],
    dmg: 880, rate: 2.05, range: 13.0,
    buffAuraR: 11.5, buffSpd: 0.75, buffDmg: 0.55, buffCrit: 0.24, buffCritDmg: 0.55,
    drones: 10, droneDmg: 260, droneRate: 3.2, airBonus: 2.2, kbDist: 0.75, shred: 26,
    midasMult: 1.15, bossCoin: 20, treasuryPct: 0.1, treasuryCap: 2.2, waveHeal: 3, waveGold: 75, critC: 0.44, critX: 3.4,
    brief: '【永恒】11.5 格帝皇光环 + 10 架神圣星舰 + 115% 点金', desc: '永恒统帅神塔：几乎全图友塔狂暴增幅，10 架星舰追杀点金击退，每波回 3 命 +75 金。[任意4永恒→不朽]',
  },
  ragnarok_monolith: {
    id: 'ragnarok_monolith', tier: 'eternal', cat: 'burst', roleTag: '永恒放逐', name: '诸神黄昏·末日审判碑', cut: 'trans_ragnarok',
    rgb: [255, 72, 108], rgb2: [172, 104, 255], hex: '#ff486c', hi: '#ffe5ec', dark: '#300614', ringCol: '#ff8ea6',
    need: [{ kind: 'spec', specId: 'abyssal_judge' }, { kind: 'spec', specId: 'cataclysm_mirror' }, { kind: 'elem', elem: 'onyx', minQ: 3 }],
    dmg: 1380, rate: 1.4, range: 9.2, splashR: 3.5, crushPct: 0.09, stunT: 1.4, eclipseStep: 0.34, shred: 30,
    doomCloud: true, cloudR: 3.2, cloudDur: 4.4, cloudZapDmg: 520, slow: 0.55,
    mirrorPct: 0.55, mirrorDur: 2.5, mirrorRad: 3.5, mirrorBase: 1050,
    execPct: 0.14, execBoss: 0.06, exileEvery: 5, exileDist: 3.8,
    brief: '【永恒】末日群晕 + 9% 碎魂 + 55% 镜爆 + 放逐传送', desc: '永恒毁灭神塔：末日雷云、无限死印、55% 全队伤害镜爆，每 5 击放逐敌军回溯 3.8 格！[任意4永恒→不朽]',
  },
  primordial_eclipse: {
    id: 'primordial_eclipse', tier: 'eternal', cat: 'burst', roleTag: '永恒双星', name: '日月同辉·太初星轮', cut: 'eternal_eclipse',
    rgb: [255, 198, 118], rgb2: [224, 186, 255], hex: '#ffc676', hi: '#ffffff', dark: '#6b3214', ringCol: '#ffe8b8',
    need: [{ kind: 'spec', specId: 'lunar_eclipse_halo' }, { kind: 'spec', specId: 'solar_amber_dynasty' }, { kind: 'elem', elem: 'pearl', minQ: 3 }],
    dmg: 740, rate: 1.75, range: 9.6, multi: 2, bounces: 8, bounceGrow: 0.16, lunarCrit: 0.3, echoBoss: true,
    execScale: 3.6, execPct: 0.18, execBoss: 0.07, midasMult: 1.15, bossCoin: 22, shred: 26, slow: 0.48,
    buffAuraR: 10.5, buffSpd: 0.6, buffDmg: 0.42, buffCrit: 0.26, buffCritDmg: 0.75, critC: 0.48, critX: 3.8, waveGold: 80,
    brief: '【永恒】日月光环(+26%暴/+75%暴伤) + 8 弹射 + 18% 处决', desc: '日月双星永恒神塔：8 跳递增神轮 + 360% 残血斩杀 + 115% 赏金 + 全场暴击神光环！[任意4永恒→不朽]',
  },

  // === TIER 4: IMMORTAL (1 ULTIMATE GOD — ANY 4 ETERNALS!) ===
  immortal_sovereign: {
    id: 'immortal_sovereign', tier: 'immortal', cat: 'burst', roleTag: '不朽至高', name: '不朽原初·鸿蒙主宰', cut: 'immortal_sovereign',
    rgb: [255, 216, 120], rgb2: [255, 98, 148], hex: '#ffd878', hi: '#ffffff', dark: '#4a1228', ringCol: '#fff3c4',
    need: [{ kind: 'anyEternal' }, { kind: 'anyEternal' }, { kind: 'anyEternal' }, { kind: 'anyEternal' }],
    dmg: 18500, rate: 3.1, range: 18.0,
    buffAuraR: 16.5, buffSpd: 1.5, buffDmg: 1.2, buffCrit: 0.4, buffCritDmg: 1.5,
    drones: 16, droneDmg: 2400, droneRate: 4.0, airBonus: 3.0,
    chain: 12, splashR: 4.4, shred: 60, slow: 0.68, amp: 0.85, stunT: 1.5, kbDist: 0.85,
    crushPct: 0.12, execScale: 6.5, execPct: 0.25, execBoss: 0.12,
    mirrorPct: 0.8, mirrorDur: 2.2, mirrorRad: 4.5, mirrorBase: 12000,
    eclipseStep: 0.45, lunarCrit: 0.45, midasMult: 2.2, bossCoin: 80,
    critC: 0.75, critX: 7.5, waveHeal: 5, waveGold: 260, cataclysmEvery: 3,
    brief: '【唯一 · 任意4永恒 · 重复+10级】18格全图主宰 · 16神舰 · 16格帝皇光环 · 25%斩杀 · 全图鸿蒙湮灭！',
    desc: '凌驾万界的四阶不朽真神：全场唯一，重复融合升10级。继承最高星与累计MVP、贪婪。自带16格逆天全图光环(+150%速/+120%伤/+40%暴/+150%暴伤)、16架鸿蒙神舰、12连锁超新星棱柱、碎魂+80%镜爆+残血斩杀，每3击触发全图鸿蒙湮灭(25%斩杀/Boss 6%、泰坦 2.5%、回溯放逐、深渊奇点+猩红灾雷)，每波+5命+260金！',
  },
};

export const LEGEND_IDS = [
  ...sigils.map(s => 'relic_' + s),
  'astral_prism', 'voltaic_core', 'glacial_monolith', 'magma_heart', 'plague_crown', 'crimson_supernova',
  'emerald_tempest', 'void_rift', 'midas_chalice', 'harmonic_spire', 'obsidian_hammer', 'siphon_eclipse',
  'aegis_bastion', 'swarm_hive', 'storm_beacon', 'blood_prism',
  'lunar_ricochet', 'celestial_pearl_shrine', 'amber_guillotine', 'molten_amber_vault',
];

export const MYTHIC_IDS = [
  ...sigils.map(s => 'order_' + s),
  'celestial_arbiter', 'permafrost_calamity', 'solar_cataclysm', 'chrono_weaver', 'sovereign_treasury',
  'abyssal_judge', 'valkyrie_carrier', 'cataclysm_mirror', 'lunar_eclipse_halo', 'solar_amber_dynasty',
];

export const ETERNAL_IDS = [
  'genesis_omniprism', 'singularity_oblivion', 'emperor_aurelia', 'ragnarok_monolith', 'primordial_eclipse',
];

export const IMMORTAL_IDS = ['immortal_sovereign'];

export const ALL_SPEC_IDS = [...IMMORTAL_IDS, ...ETERNAL_IDS, ...MYTHIC_IDS, ...LEGEND_IDS];
