import { N, QUAL, at, coordLabel, gxOf, gyOf } from '../data/constants';
import { ELEMENTS } from '../data/elements';
import { ALL_SPEC_IDS, SPECIALS } from '../data/specials';
import { BLUEPRINTS } from '../data/blueprints';
import { getWaveSpec } from '../data/waves';
import { MAPS } from './maps';
import {
  candGems,
  cellCoverage,
  comboSteps,
  currentHand,
  gemCoverage,
  gemStat,
  matchRecipe,
  previewCell,
  stateWaySet,
  type CoachAdvice,
  type GameState,
} from './state';

export function computeCoachAdvice(S: GameState): void {
  const adv: CoachAdvice = {
    nextBpCells: [],
    bestWallCell: -1,
    bestWallDelta: 0,
    bestTowerCell: -1,
    bestTowerCov: 0,
    pickRecId: -1,
    text: '',
  };

  const waySet = stateWaySet(S);
  const bp = S.activeBpId && MAPS[S.mapId]?.classicBlueprints ? BLUEPRINTS[S.activeBpId] : null;
  if (bp) {
    for (const c of bp.order) {
      if (S.cells[c] === null && previewCell(S, c)?.ok) {
        adv.nextBpCells.push(c);
        if (adv.nextBpCells.length >= 5) break;
      }
    }
  }

  if (S.terraformMode) {
    adv.text =
      S.terraformMode === 'raise_highland'
        ? '地形改造·升起高台：点击任意普通地块（可直接在晶塔下方升起！）赋予 +1.5 射程与 +22% 伤害。'
        : '地形改造·净化裂隙：点击紫色虚空裂隙，将其转化为 +45% 击杀灵金的晶脉聚能区。';
    S.advice = adv;
    return;
  }

  if (S.swapMode >= 0) {
    adv.text = `相位换位中：点击另一座塔或石墙互换位置（不改路径），再点原格或按 Esc 取消。`;
    S.advice = adv;
    return;
  }

  if (S.forgeMode) {
    adv.text = `定向铸晶：点击空地或金色 ★ 石墙直接落子【${QUAL[S.forgeMode.q].name}${ELEMENTS[S.forgeMode.elem].name}】。`;
    S.advice = adv;
    return;
  }

  if (S.phase === 'PLACE') {
    const h = currentHand(S);
    if (!h) {
      S.advice = adv;
      return;
    }
    const E = ELEMENTS[h.elem];
    const Q = QUAL[h.q];
    const range = E.range + Q.rangeAdd;
    if (adv.nextBpCells.length > 0) {
      const c0 = adv.nextBpCells[0];
      const pv0 = previewCell(S, c0);
      adv.bestWallCell = c0;
      adv.bestWallDelta = pv0?.ok && pv0.route && S.route ? pv0.route.steps - S.route.steps : 0;
    } else if (S.route) {
      const seen = new Set<number>();
      let bestC = -1;
      let bestD = -1;
      for (const c of S.route.cells) {
        if (seen.has(c) || waySet.has(c) || S.cells[c] !== null) continue;
        seen.add(c);
        const pv = previewCell(S, c);
        if (pv?.ok && pv.route) {
          const d = pv.route.steps - S.route.steps;
          if (d > bestD) {
            bestD = d;
            bestC = c;
          }
        }
      }
      adv.bestWallCell = bestC;
      adv.bestWallDelta = Math.max(0, bestD);
    }

    let bestTC = -1;
    let bestScore = -1;
    let bestCov = 0;
    const evalRoute = bp?.finalRoute || S.route;
    const cands = new Set<number>();
    if (bp) {
      for (const tc of bp.towerOrder) cands.add(tc);
      for (const nc of adv.nextBpCells) cands.add(nc);
    }
    for (let y = 3; y <= N - 4; y++) {
      for (let x = 4; x <= N - 5; x++) {
        const c = at(x, y);
        const cell = S.cells[c];
        if (!waySet.has(c) && S.terrain[c] !== 'rift' && (!cell || cell.type === 'WALL')) {
          if (!bp || bp.cellSet.has(c) || S.terrain[c] === 'highland') cands.add(c);
        }
      }
    }
    for (const c of cands) {
      if (waySet.has(c) || S.terrain[c] === 'rift' || S.cells[c]?.type === 'GEM') continue;
      const pv = previewCell(S, c);
      if (!pv?.ok || !pv.route) continue;
      const effRange = range + (S.terrain[c] === 'highland' ? 1.5 : 0);
      const covCur = cellCoverage(c, effRange, pv.route);
      const covFin = cellCoverage(c, effRange, evalRoute);
      const flyDist = Math.abs(gxOf(c) + gyOf(c) - (N - 1));
      const score =
        covCur * 0.7 +
        covFin * 0.6 +
        (S.terrain[c] === 'highland' ? 16 : 0) +
        (bp?.towerSet.has(c) ? 18 : bp?.cellSet.has(c) ? 5 : 0) +
        (h.elem === 'emerald' || h.elem === 'diamond' || h.elem === 'pearl'
          ? Math.max(0, 7 - flyDist) * 1.4
          : 0);
      if (score > bestScore) {
        bestScore = score;
        bestTC = c;
        bestCov = covCur;
      }
    }
    adv.bestTowerCell = bestTC;
    adv.bestTowerCov = bestCov;

    if (bp) {
      adv.text = `已选【${bp.name}】！点击下方「⚡ 一键摆满 (A)」自动主力放 ★、其余砌墙。`;
    } else {
      adv.text = `自由摆阵：点 ${coordLabel(adv.bestWallCell >= 0 ? adv.bestWallCell : Math.max(0, bestTC))} 拉长路径 +${adv.bestWallDelta} 步，或按 A 智能摆满。`;
    }
  } else if (S.phase === 'PICK') {
    const cands = candGems(S);
    for (const id of ALL_SPEC_IDS) {
      const m = matchRecipe(S, id);
      if (m && m.gems.some(g => g.cand)) {
        const cg = m.gems.find(g => g.cand)!;
        adv.pickRecId = cg.id;
        adv.text = `绝佳合成！用 ${coordLabel(cg.c)} 可直接融合【${SPECIALS[id].name}】！`;
        S.advice = adv;
        return;
      }
    }
    let bestDup: (typeof cands)[number] | null = null;
    let bestUp = 0;
    for (const cg of cands) {
      const up = comboSteps(S, cg);
      if (up > bestUp || (up === bestUp && bestDup && gemCoverage(S, cg) > gemCoverage(S, bestDup))) {
        bestUp = up;
        bestDup = cg;
      }
    }
    if (bestDup && bestUp > 0) {
      adv.pickRecId = bestDup.id;
      adv.text = `触发${bestUp >= 2 ? '三连' : '双连'}！选中 ${coordLabel(bestDup.c)} 点击「直合 +${bestUp} 级」！`;
    } else {
      const best = [...cands].sort(
        (a, b) =>
          (gemStat(S, b).dps + (b.elem === 'opal' ? 95 : 0)) * (0.45 + gemCoverage(S, b) / 34) -
          (gemStat(S, a).dps + (a.elem === 'opal' ? 95 : 0)) * (0.45 + gemCoverage(S, a) / 34),
      )[0];
      if (best) {
        adv.pickRecId = best.id;
        adv.text = `推荐保留 ${coordLabel(best.c)} 【${gemStat(S, best).name}】（覆盖 ${gemCoverage(S, best)} 步）。`;
      }
    }
  } else if (S.phase === 'READY') {
    const w = getWaveSpec(S.wave);
    if (w.fly) adv.text = '下波飞行波次！浮游星巢 / 苍穹母舰 / 月华圣轮防空极稳。';
    else if (w.boss) adv.text = '下波首领来袭！焚天琥珀戟 / 蚀魂日食 / 猩红魔镜融 Boss 神效。';
    else adv.text = '准备就绪按 S 开战！别忘了同步升矿工数量与矿工效率。';
  } else if (S.phase === 'COMBAT') {
    adv.text = `第 ${S.wave} 波激战中 · 战中可随时融合神塔、买矿效，或按 Q / W 释放大招！`;
  }
  S.advice = adv;
}
