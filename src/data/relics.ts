import type { ElementId } from './elements';
import type { SpecialDef, SpecialCat } from './specials';

// Each upgrade retains its aura and gains an independent combat specialty.
export const sigils = [
  'cup',
  'ice',
  'eye',
  'tree',
  'idol',
  'compass',
  'lava',
  'glass',
  'abyss',
  'prism',
  'storm',
  'soul',
] as const;
export type Sigil = (typeof sigils)[number];
type Branch = [string, string, string, string, ElementId, ElementId, ElementId, string, SpecialCat, string];
const branches: Record<Sigil, Branch> = {
  cup: [
    '战争圣杯',
    '赤焰战鼓',
    '每轮对邻敌溅射 28%',
    '额外攻击一个目标',
    'ruby',
    'amber',
    'topaz',
    'crimson_supernova',
    'burst',
    '#f76956',
  ],
  ice: [
    '冰霜王冠',
    '凛冬禁卫',
    '减速时间 +40%',
    '命中 1.5 格寒潮减速 50% 持续 2 秒',
    'sapphire',
    'amethyst',
    'opal',
    'glacial_monolith',
    'ctrl',
    '#65d8ff',
  ],
  eye: [
    '虚空之眼',
    '幽夜猎手',
    '识破潜影，魔免期纯伤穿透 50%',
    '对精英与首领造成双倍伤害',
    'amethyst',
    'opal',
    'onyx',
    'siphon_eclipse',
    'burst',
    '#b88aff',
  ],
  tree: [
    '翡翠圣树',
    '森之守望',
    '全局生命上限 +6，每波恢复 2',
    '召唤 4 架守卫机',
    'emerald',
    'sapphire',
    'amber',
    'swarm_hive',
    'summon',
    '#54db94',
  ],
  idol: [
    '黄金神像',
    '万金商会',
    '击杀金 +30%',
    '额外获得本波基础赏金的 30%',
    'amber',
    'pearl',
    'diamond',
    'midas_chalice',
    'econ',
    '#ffbf45',
  ],
  compass: [
    '星辰罗盘',
    '银河舰队',
    '射程 +1，攻击额外弹射',
    '召唤 5 架对空三倍伤害战机',
    'pearl',
    'topaz',
    'diamond',
    'swarm_hive',
    'summon',
    '#91cbff',
  ],
  lava: [
    '地火圣徽',
    '地火熔炉',
    '命中持续破甲 12，持续 4 秒',
    '附加 3 秒灼烧',
    'ruby',
    'amber',
    'pearl',
    'magma_heart',
    'burst',
    '#ff8c43',
  ],
  glass: [
    '时空沙漏',
    '岁月回廊',
    '全局主动技能冷却加速 25%',
    '命中 1.5 格时空震荡并击退目标 1.2 格',
    'diamond',
    'sapphire',
    'pearl',
    'void_rift',
    'ctrl',
    '#5adcc9',
  ],
  abyss: [
    '深渊祭坛',
    '裂甲弩台',
    '精英与首领伤害 +25%',
    '对护盾造成三倍伤害，附加 2% 碎魂',
    'onyx',
    'opal',
    'amber',
    'obsidian_hammer',
    'burst',
    '#ae82ee',
  ],
  prism: [
    '棱镜共鸣',
    '万象之镜',
    '周围每种塔增伤 3%，最多 8 种',
    '命中附加 35% 易伤，持续 3 秒',
    'opal',
    'pearl',
    'amber',
    'harmonic_spire',
    'ctrl',
    '#ff97db',
  ],
  storm: [
    '雷霆图腾',
    '风暴哨塔',
    '每轮 22% 概率连锁三敌',
    '对空四倍伤害，优先拦截飞行',
    'topaz',
    'emerald',
    'onyx',
    'voltaic_core',
    'burst',
    '#f6df74',
  ],
  soul: [
    '灵魂圣殿',
    '不灭壁垒',
    '全局每 40 秒抵消一次漏怪，最多存一次',
    '命中 1.5 格震魂冲击并眩晕 0.8 秒',
    'pearl',
    'emerald',
    'amethyst',
    'aegis_bastion',
    'ctrl',
    '#ff9db9',
  ],
};

export const relics: Record<string, SpecialDef> = {};
for (const sigil of sigils) {
  const [base, upgrade, aura, skill, a, b, c, partner, cat, hex] = branches[sigil];
  for (const plus of [false, true]) {
    const id = (plus ? 'order_' : 'relic_') + sigil;
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as SpecialDef['rgb'];
    const drones = plus ? (sigil === 'tree' ? 4 : sigil === 'compass' ? 5 : 0) : 0;
    relics[id] = {
      id,
      sigil,
      name: plus ? upgrade : base,
      tier: plus ? 'mythic' : 'legendary',
      roleTag: plus ? '进阶光环' : '辅助光环',
      cat,
      cut: plus ? 'brilliant' : 'emerald',
      rgb,
      rgb2: [237, 235, 212],
      hex,
      hi: '#fff7ea',
      dark: '#192138',
      ringCol: hex,
      need: plus
        ? [
            { kind: 'spec', specId: 'relic_' + sigil },
            { kind: 'spec', specId: partner },
            { kind: 'anyFlawless' },
          ]
        : [
            { kind: 'elem', elem: a, minQ: 2 },
            { kind: 'elem', elem: b, minQ: 1 },
            { kind: 'elem', elem: c, minQ: 0 },
          ],
      dmg: plus ? 540 : 180,
      rate: plus ? 1.65 : 1.44,
      range: plus ? 6 : 5.0,
      buffAuraR: plus ? 7 : 5,
      drones,
      droneDmg: 105,
      droneRate: 2,
      airBonus: sigil === 'compass' ? 3 : 1,
      multi: plus && sigil === 'cup' ? 2 : 1,
      brief: plus ? skill + ' · ' + aura : aura,
      desc:
        aura +
        '。' +
        (plus ? skill + '。' : '可升华为' + upgrade + '。') +
        (plus && sigil !== 'abyss' ? '无尽命中追加当前生命 0.4% 纯伤，首领 0.1%，受百分比上限限制。' : '') +
        '同类前三座依次生效 100% / 40% / 15%。',
    };
  }
}
