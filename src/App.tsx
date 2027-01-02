import { lifeCap, milestones } from './sim/formation';
import { castDecree } from './sim/combat';
import { bossSignatureForWave } from './sim/bossSkills';
import { CONTRACTS, PICKABLE_CONTRACT_IDS } from './sim/contracts';
import { GUARDIANS, GUARDIAN_IDS, SOVEREIGN_TOWER_CAP, type GuardianId } from './sim/guardians';
import { TERRAIN_DEFS, countTerrain } from './sim/terrain';
import { FormationPanel } from './ui/RunPanels';
import { invasion, traits } from './sim/invasion';
import { AutoMine, BlessingDraft, Evolution, RunIntel } from './ui/RunPanels';
import { bossSkill, ruleFor } from './sim/progression';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Gem, Coins, ScrollText,
  Activity,
  Camera,
  ChevronDown,
  ChevronUp,
  Compass,
  Flame,
  Hammer,
  Heart,
  Lock,
  Mountain,
  Orbit,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Unlock,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { ECO, QUAL, coordLabel, fmtNum } from './data/constants';
import { ELEMENTS, ELEM_KEYS, type ElementId } from './data/elements';
import { ALL_SPEC_IDS, SPECIALS, type RecipeReq } from './data/specials';
import { BP_LIST } from './data/blueprints';
import { BASE_WAVES, getWaveSpec } from './data/waves';
import { Sound } from './audio/sound';
import {
  MAX_TERRAFORM_HIGHLANDS,
  allGems,
  candGems,
  comboSteps,
  createInitialState,
  currentHand,
  effectiveExcavateCost,
  effectiveRerollCost,
  evaluateThreat,
  gemCoverage,
  gemStat,
  interestPreview,
  keptGems,
  matchRecipe,
  recipeLamps,
  recipeQualityDiscount,
  rollQFromU,
  selectedGem,
  swapBuyCost,
  terraformBuyCost,
  totalWaveClearIncome,
  towerAuraInfo,
  type GameState,
  type TargetMode,
} from './sim/state';
import { MAPS, MAP_IDS, type MapChoice } from './sim/maps';
import {
  TECH_BASES,
  armDirectForge,
  armSwap,
  armTerraform,
  ascendBaseGem,
  autoPlaceBlueprint,
  buyHealLives,
  buyMiner,
  buyMinerEff,
  buySwapCharge,
  buyTech,
  buyTerraformCharge,
  canUndo,
  castOrbitalStrike,
  castOverdrive,
  castSingularity,
  demolishGem,
  discardAllCandidates,
  enterEndless,
  excavateWall,
  executeSwap,
  executeTerraform,
  fuseSpecial,
  initGame,
  pickCandidate,
  placeAt,
  rerollHand,
  selectContract,
  sellRefund,
  starInfuseGem,
  startWave,
  toggleLockGem,
  undoAction,
  undoAllPlaced,
  upgradeQuality,
} from './sim/actions';
import { computeCoachAdvice } from './sim/coach';
import {
  clearSave,
  loadSaveMeta,
  restoreSavedGame,
  saveGame,
  type SaveMeta,
} from './sim/storage';
import {
  checkWebGLSupport,
  PrismEngine,
  type CameraMode,
  type PerfStats,
  type QualityMode,
} from './render3d/engine';
import { GemSvgIcon, PrismCrestLogo } from './ui/icons';

function reqLabel(r: RecipeReq, discount = 0): string {
  if (r.kind === 'anyEternal') return '任意永恒';
  if (r.kind === 'anyFlawless') return discount > 0 ? `任意${QUAL[Math.max(0, 3 - discount)].name}+` : '任意完美';
  if (r.kind === 'spec') return SPECIALS[r.specId].name;
  return `${QUAL[Math.max(0, r.minQ - discount)].name}${ELEMENTS[r.elem].name}`;
}

export default function App() {
  const stateRef = useRef<GameState | null>(null);
  if (!stateRef.current) {
    const s = createInitialState((Date.now() ^ 0x5f3759df) >>> 0);
    initGame(s, 1, 'none', 'random');
    stateRef.current = s;
  }
  const S = stateRef.current;
  useEffect(() => {
    try {
      const value = Number(localStorage.getItem('prism_fx'));
      if ([.3,.65,1].includes(value)) { S.effects=value; setTick(t=>t+1); }
    } catch { /* storage unavailable */ }
  }, [S]);

  const webglMountRef = useRef<HTMLDivElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<PrismEngine | null>(null);

  const [started, setStarted] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  });
  const [pickedGuardian, setPickedGuardian] = useState<GuardianId>('none');
  const [pickedMap, setPickedMap] = useState<MapChoice>('random');
  const [tick, setTick] = useState(0);
  const [camMode, setCamMode] = useState<CameraMode>('diorama');
  const [quality, setQuality] = useState<QualityMode>('high');
  const [muted, setMuted] = useState<boolean>(() => Sound.isMuted());
  const [visibleToastId, setVisibleToastId] = useState<number>(0);
  const [saveError, setSaveError] = useState(false);
  const [saveMeta, setSaveMeta] = useState<SaveMeta | null>(() => loadSaveMeta());
  const [webglError, setWebglError] = useState<string | null>(null);
  const [contextLost, setContextLost] = useState(false);
  const [showPerf, setShowPerf] = useState(false);
  const [perfStats, setPerfStats] = useState<PerfStats>({ fps: 60, drawCalls: 0, triangles: 0 });

  const sync = useCallback(() => {
    setTick(t => t + 1);
  }, []);

  // Auto-hide toast after 3.2s
  useEffect(() => {
    if (!S.toast) return;
    setVisibleToastId(S.toast.id);
    const id = S.toast.id;
    const timer = window.setTimeout(() => {
      setVisibleToastId(cur => (cur === id ? 0 : cur));
    }, 3200);
    return () => clearTimeout(timer);
  }, [S.toast?.id]);

  // Global first-gesture Web Audio unlock
  useEffect(() => {
    const unlock = () => {
      Sound.init();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Auto-pause when switching browser tabs / minimizing window
  useEffect(() => {
    const onVis = () => {
      if (document.hidden && started && !S.paused && S.phase === 'COMBAT') {
        S.paused = true;
        sync();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [started, S, sync]);

  // Auto-save progress to localStorage on wave/phase/board changes + beforeunload
  useEffect(() => {
    if (!started) return;
    if (S.phase === 'DEFEAT') {
      clearSave();
      setSaveMeta(null);
      return;
    }
    if (S.phase === 'PLACE' || S.phase === 'PICK' || S.phase === 'READY' || S.phase === 'VICTORY') {
      saveGame(S);
      setSaveMeta(loadSaveMeta());
    }
  }, [started, S, S.phase, S.wave, S.boardVersion, S.gold, S.risk, S.activeBpId, tick]);

  useEffect(() => {
    if (!started) return;
    const onBeforeUnload = () => {
      if (S.phase !== 'DEFEAT') saveGame(S);
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [started, S]);

  // Keep body[data-state] synced for clean state transitions & testing
  useEffect(() => {
    if (!started) {
      document.body.dataset.state = 'title';
    } else if (S.phase === 'VICTORY') {
      document.body.dataset.state = 'victory';
    } else if (S.phase === 'DEFEAT') {
      document.body.dataset.state = 'defeat';
    } else if (S.paused) {
      document.body.dataset.state = 'paused';
    } else {
      document.body.dataset.state = 'playing';
    }
  }, [started, S.phase, S.paused, tick]);

  const handleBoardClick = useCallback(
    (cell: number) => {
      Sound.init();
      const cur = stateRef.current!;
      if (cur.terraformMode) {
        executeTerraform(cur, cell);
        sync();
        return;
      }
      if (cur.swapMode >= 0) {
        if (cell === cur.swapMode) {
          cur.swapMode = -1;
          computeCoachAdvice(cur);
        } else {
          executeSwap(cur, cur.swapMode, cell);
        }
        sync();
        return;
      }
      if (cur.forgeMode) {
        placeAt(cur, cell);
        sync();
        return;
      }
      if (cur.phase === 'PLACE') {
        const existing = cur.cells[cell];
        if (existing && existing.type === 'GEM') {
          cur.selectedCell = cell;
          sync();
          return;
        }
        if (cur.terrain[cell] === 'rift') {
          cur.selectedCell = cell;
          sync();
          return;
        }
        placeAt(cur, cell);
        sync();
        return;
      }
      if (cur.phase === 'PICK') {
        const existing = cur.cells[cell];
        if (existing && existing.type === 'GEM') {
          cur.selectedCell = cell;
          sync();
          return;
        }
      }
      const existing = cur.cells[cell];
      cur.selectedCell = existing || cur.terrain[cell] ? cell : -1;
      cur.confirmDemolishId = null;
      sync();
    },
    [sync],
  );

  // Mount Three.js engine once outside React HUD re-renders
  useEffect(() => {
    if (!webglMountRef.current || !overlayCanvasRef.current) return;
    if (!checkWebGLSupport()) {
      setWebglError('当前浏览器或设备未开启 WebGL 硬件加速，请启用 WebGL 后刷新页面。');
      return;
    }
    try {
      const eng = new PrismEngine(webglMountRef.current, overlayCanvasRef.current, S, {
        onCellClick: handleBoardClick,
        onCancelForge: () => {
          S.forgeMode = null;
          S.swapMode = -1;
          S.terraformMode = null;
          computeCoachAdvice(S);
          sync();
        },
        onHudSync: sync,
        onContextLost: lost => setContextLost(lost),
        onPerfUpdate: stats => setPerfStats(stats),
      });
      engineRef.current = eng;
      eng.setTitleMode(!started);
      return () => {
        eng.dispose();
        engineRef.current = null;
      };
    } catch (err) {
      setWebglError(
        err instanceof Error ? `WebGL 3D 渲染初始化失败：${err.message}` : 'WebGL 3D 渲染初始化失败',
      );
      return undefined;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync title mode when started changes
  useEffect(() => {
    engineRef.current?.setTitleMode(!started);
  }, [started]);

  const handleStartGame = useCallback(
    (e?: React.MouseEvent<HTMLButtonElement>) => {
      e?.currentTarget.blur();
      Sound.init();
      initGame(S, S.diff, pickedGuardian, pickedMap);
      saveGame(S);
      setSaveMeta(loadSaveMeta());
      setStarted(true);
      sync();
    },
    [S, pickedGuardian, pickedMap, sync],
  );

  const handleContinueSave = useCallback(
    (e?: React.MouseEvent<HTMLButtonElement>) => {
      e?.currentTarget.blur();
      Sound.init();
      if (restoreSavedGame(S)) {
        setPickedGuardian(S.run.guardian);
        setStarted(true);
        sync();
      } else {
        setSaveError(true);
      }
    },
    [S, sync],
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (S.run.offers.length) return;
      if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLElement &&
          (e.target.isContentEditable || e.target.closest('input, textarea, select'))) return;
      const k = e.key.toLowerCase();
      if (!started) {
        if (k === 'enter' || k === ' ') {
          e.preventDefault();
          Sound.init();
          initGame(S, S.diff, pickedGuardian, pickedMap);
          saveGame(S);
          setSaveMeta(loadSaveMeta());
          setStarted(true);
          sync();
        }
        return;
      }
      if (k === 'd' || k === 'e') {
        if (e.repeat || S.phase === 'VICTORY' || S.phase === 'DEFEAT' || contextLost || webglError) return;
        const purchase = k === 'd' ? buyMiner : buyMinerEff;
        purchase(S, e.shiftKey ? 5 : 1);
        sync();
      } else if (k === 'a') {
        if (S.phase === 'PLACE' && !S.forgeMode && S.swapMode < 0 && !S.terraformMode) {
          autoPlaceBlueprint(S);
          sync();
        }
      } else if (k === 's') {
        if (S.phase === 'READY') {
          startWave(S);
          sync();
        }
      } else if (k === 'z') {
        if (canUndo(S)) {
          undoAction(S);
          sync();
        }
      } else if (k === 'r') {
        if (S.phase === 'PLACE' && !S.forgeMode && S.swapMode < 0 && !S.terraformMode) {
          rerollHand(S);
          sync();
        }
      } else if (k === 'x') {
        if (S.phase === 'VICTORY' || S.phase === 'DEFEAT') return;
        if (S.swapMode >= 0) {
          S.swapMode = -1;
          computeCoachAdvice(S);
          sync();
        } else if (S.selectedCell >= 0) {
          armSwap(S, S.selectedCell);
          sync();
        }
      } else if (k === 'q') {
        castOverdrive(S);
        sync();
      } else if (k === 'w') {
        castOrbitalStrike(S);
        sync();
      } else if (k === 'f') {
        castSingularity(S);
        sync();
      } else if (k === 'm') {
        setMuted(Sound.toggleMute());
      } else if (k === 'v') {
        if (engineRef.current) {
          setCamMode(engineRef.current.toggleTopDown());
        }
      } else if (k === 'c') {
        if (engineRef.current) {
          engineRef.current.resetCamera();
          setCamMode('diorama');
        }
      } else if (k === ' ') {
        e.preventDefault();
        if (S.phase !== 'VICTORY' && S.phase !== 'DEFEAT') {
          S.paused = !S.paused;
          sync();
        }
      } else if (k === '1' || k === '2' || k === '3' || k === '5') {
        S.speed = Number(k);
        sync();
      } else if (k === 'escape') {
        if (S.swapMode >= 0 || S.forgeMode || S.terraformMode) {
          S.swapMode = -1;
          S.forgeMode = null;
          S.terraformMode = null;
          computeCoachAdvice(S);
          sync();
        } else if (S.paused) {
          S.paused = false;
          sync();
        } else {
          S.selectedCell = -1;
          sync();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [started, S, pickedGuardian, pickedMap, sync, contextLost, webglError]);

  // Derived HUD data (cheap per-sync calculations)
  const rule = ruleFor(S);
  const elite = invasion(S);
  const waveSpec = getWaveSpec(S.wave);
  const selG = selectedGem(S);
  const selCellObj = S.selectedCell >= 0 ? S.cells[S.selectedCell] : null;
  const selWall = selCellObj && selCellObj.type === 'WALL' ? selCellObj : null;
  const selTerrain = S.selectedCell >= 0 ? S.terrain[S.selectedCell] : null;
  const hand = currentHand(S);
  const threat = evaluateThreat(S);
  const activeBoss = S.enemies.find(e => !e.dead && e.isBoss) || null;
  const kept = keptGems(S);
  const cands = candGems(S);
  const activeGuard = GUARDIANS[S.run.guardian];
  const rerollCost = effectiveRerollCost(S);
  const excavateCost = effectiveExcavateCost(S);
  const recipeDiscount = recipeQualityDiscount(S);
  const atSovereignCap = S.run.guardian === 'sovereign' && kept.length >= SOVEREIGN_TOWER_CAP;

  // Owned count map for all recipes
  const ownedSpecCount = useMemo(() => {
    const map: Record<string, number> = {};
    for (const g of allGems(S)) {
      if (g.specId) map[g.specId] = (map[g.specId] || 0) + 1;
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);

  // Combat HUD refreshes ~8 times/sec. Only board edits can change ingredients
  // mid-wave. Outside combat, also refresh on actions such as undo or load.
  const recipeTick = S.phase === 'COMBAT' ? -1 : tick;
  const recipes = useMemo(() => {
    return ALL_SPEC_IDS.map(id => {
      const match = matchRecipe(S, id);
      return {
        id,
        match,
        ready: selG ? !!matchRecipe(S, id, selG) : !!match,
        lamps: recipeLamps(S, id),
      };
    });
  }, [S, S.cells, S.boardVersion, S.phase, selG, recipeTick]);
  const readyRecipeCount = recipes.filter(r => r.match).length;
  const filteredRecipes = recipes.filter(({ id, match }) =>
    S.recFilter === 'aura' ? !!SPECIALS[id].buffAuraR : S.recFilter === 'ready' ? !!match : S.recFilter === 'all' || SPECIALS[id].tier === S.recFilter,
  );

  const topTowers = useMemo(() => {
    return [...kept].sort((a, b) => b.dmg - a.dmg).slice(0, 8);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick]);

  const qNext = S.qLv < ECO.qLevels.length ? ECO.qLevels[S.qLv] : null;
  const qCur = ECO.qLevels[S.qLv - 1];

  return (
    <div className={`app-shell ${!started ? 'is-title' : ''}`}>
      {/* === TOP BAR === */}
      {started && (
      <header className="topbar">
        <div className="topbar-group">
          <div className="flex items-center gap-2 pr-1 shrink-0 whitespace-nowrap">
            <PrismCrestLogo size={26} />
            <div className="leading-tight">
              <div className="text-[13px] font-extrabold tracking-wide text-[#fff0be]">
                棱镜霸权 3D
              </div>
              <div className="topbar-sub text-[10px] text-[#9aa7c4]">星辉圣城</div>
            </div>
          </div>

          <div className="stat-chip">
            <span className="text-[#9aa7c4]">波次</span>
            <span className="tabular text-[#fff0b8] font-extrabold">
              W{S.wave}
              {!S.endless ? '/20' : ' ∞'}
              {S.endless && S.wave >= 25 && <small title={rule.detail}> · {rule.name}</small>}
            </span>
            <span
              className="px-1.5 py-0.5 rounded text-[10px] font-bold"
              style={{
                background: waveSpec.boss
                  ? 'rgba(255,76,106,0.22)'
                  : waveSpec.fly
                    ? 'rgba(107,232,255,0.2)'
                    : 'rgba(240,201,110,0.16)',
                color: waveSpec.boss ? '#ff8e9e' : waveSpec.fly ? '#8ceeff' : '#f0c96e',
              }}
            >
              {waveSpec.tag}
            </span>
          </div>

          <div className="stat-chip">
            <Heart className="w-3.5 h-3.5 text-[#ff6b7a]" />
            <span className="tabular text-[#ffadb7]">{S.lives}/{lifeCap(S)}</span>
          </div>

          <div className="stat-chip">
            <Sparkles className="w-3.5 h-3.5 text-[#f0c96e]" />
            <span className="tabular text-[#ffe99e]">{fmtNum(S.gold)}</span>
          </div>

          <div className="stat-chip">
            <Compass className="w-3.5 h-3.5 text-[#6be8ff]" />
            <span className="tabular text-[#b8f4ff]">{S.route ? S.route.steps : 0}步</span>
          </div>

          <button
            type="button"
            className={`stat-chip cursor-pointer shrink-0 whitespace-nowrap ${
              S.swapMode >= 0 ? 'border-[#52f2ff] bg-[#153042] text-[#9ff8ff]' : ''
            }`}
            title="相位换位次数：选中任意塔或墙后按 X 与另一格互换（不改路径），点击前往灵金商店购买"
            onClick={() => {
              if (S.swapMode >= 0) {
                S.swapMode = -1;
                computeCoachAdvice(S);
              } else if (S.selectedCell >= 0 && S.cells[S.selectedCell] && S.swapCharges > 0) {
                armSwap(S, S.selectedCell);
              } else {
                S.activeTab = 'economy';
              }
              sync();
            }}
          >
            <ArrowLeftRight className="w-3.5 h-3.5 text-[#6be8ff]" />
            <span className="tabular text-[#b8f4ff]">{S.swapCharges}</span>
          </button>

          {S.terraformCharges > 0 && (
            <button
              type="button"
              className={`stat-chip cursor-pointer shrink-0 whitespace-nowrap ${
                S.terraformMode ? 'border-[#79f2c8] bg-[#14332d] text-[#a6ffe0]' : ''
              }`}
              title="星界地脉令：可在灵金商店用来升起高台或净化虚空裂隙"
              onClick={() => {
                S.activeTab = 'economy';
                sync();
              }}
            >
              <Mountain className="w-3.5 h-3.5 text-[#79f2c8]" />
              <span className="tabular text-[#a6ffe0]">{S.terraformCharges}</span>
            </button>
          )}

          {S.run.contract !== 'none' && (
            <button
              type="button"
              className="stat-chip cursor-pointer shrink-0 whitespace-nowrap"
              style={{
                borderColor: `${CONTRACTS[S.run.contract].col}88`,
                color: CONTRACTS[S.run.contract].col,
                background: 'rgba(34,20,58,0.78)',
              }}
              title={`本波赏金契约：${CONTRACTS[S.run.contract].challenge} → ${CONTRACTS[S.run.contract].reward}`}
              onClick={() => {
                S.activeTab = 'economy';
                sync();
              }}
            >
              <span>
                {CONTRACTS[S.run.contract].icon} {CONTRACTS[S.run.contract].short}
              </span>
            </button>
          )}

          <button
            type="button"
            className="stat-chip cursor-pointer shrink-0 whitespace-nowrap"
            style={{ borderColor: `${MAPS[S.mapId].col}66`, color: MAPS[S.mapId].col }}
            title={`当前地图：${MAPS[S.mapId].name}（${MAPS[S.mapId].short}）· ${MAPS[S.mapId].brief}`}
            onClick={() => {
              S.activeTab = 'intel';
              sync();
            }}
          >
            <span>{MAPS[S.mapId].icon} {MAPS[S.mapId].name}</span>
          </button>

          {S.run.guardian !== 'none' && (
            <button
              type="button"
              className="stat-chip cursor-pointer shrink-0 whitespace-nowrap"
              style={{ borderColor: `${activeGuard.col}66`, color: activeGuard.col }}
              title={`${activeGuard.name} · 增益：${activeGuard.perk} / 代价：${activeGuard.tradeoff}`}
              onClick={() => {
                S.activeTab = 'intel';
                sync();
              }}
            >
              <span>{activeGuard.icon} {activeGuard.name}</span>
              {S.run.guardian === 'sovereign' && (
                <span className="tabular text-[10px] text-[#ffe599]">
                  {kept.length}/{SOVEREIGN_TOWER_CAP}塔
                </span>
              )}
            </button>
          )}

          <div className="stat-chip hidden xl:inline-flex">
            <Swords className="w-3.5 h-3.5 text-[#c89eff]" />
            <span className="tabular text-[#e2ccff]">{fmtNum(S.totalDmg)}</span>
          </div>

          {S.risk > 0 && (
            <button
              type="button"
              className="stat-chip cursor-pointer shrink-0 whitespace-nowrap border-[rgba(255,148,108,0.55)] bg-[rgba(88,28,24,0.75)] text-[#ffd18f]"
              title="波次赏金风险（跨波次保持，点击前往经济面板调整）"
              onClick={() => {
                S.activeTab = 'economy';
                sync();
              }}
            >
              <span>🎲 {ECO.risks[S.risk].name}</span>
              <span className="tabular text-[10px] text-[#ff9aa8]">
                ×{ECO.risks[S.risk].goldMult}
              </span>
            </button>
          )}
        </div>

        <div className="topbar-group">
          {/* Difficulty Selector */}
          <div className="flex items-center shrink-0 bg-[#12192d] border border-[rgba(154,174,214,0.2)] rounded-md p-0.5">
            {ECO.diff.map((d, idx) => (
              <button
                key={d.name}
                type="button"
                className={`px-1.5 py-0.5 text-[11px] font-bold rounded cursor-pointer border-0 whitespace-nowrap ${
                  S.diff === idx
                    ? 'bg-[#e2b85c] text-[#161004]'
                    : 'bg-transparent text-[#9aa7c4] hover:text-white'
                }`}
                onClick={() => {
                  initGame(S, idx, S.run.guardian, pickedMap);
                  sync();
                }}
              >
                {d.name}
              </button>
            ))}
          </div>

          {/* Speed Buttons */}
          <div className="flex items-center bg-[#12192d] border border-[rgba(154,174,214,0.2)] rounded-md p-0.5">
            {[1, 2, 3, 5].map(sp => (
              <button
                key={sp}
                type="button"
                className={`px-1.5 py-0.5 text-[11px] font-bold rounded cursor-pointer border-0 tabular ${
                  S.speed === sp
                    ? 'bg-[#56c7e8] text-[#051822]'
                    : 'bg-transparent text-[#9aa7c4] hover:text-white'
                }`}
                onClick={() => {
                  S.speed = sp;
                  sync();
                }}
              >
                {sp}x
              </button>
            ))}
          </div>

          {/* Camera Top-Down (V) & Reset (C) */}
          <button
            type="button"
            className={`btn-ui ${camMode === 'topdown' ? 'btn-active' : ''}`}
            title="切换俯视摆阵模式 (V)"
            onClick={() => {
              if (engineRef.current) setCamMode(engineRef.current.toggleTopDown());
            }}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{camMode === 'topdown' ? '斜视' : '俯视'} (V)</span>
          </button>

          <button
            type="button"
            className="btn-ui"
            title="视角复位 (C)"
            onClick={() => {
              engineRef.current?.resetCamera();
              setCamMode('diorama');
            }}
          >
            复位 (C)
          </button>

          <button type="button" className="btn-ui" title="切换战斗特效强度，独立于渲染画质"
            onClick={()=>{
              S.effects=S.effects===1 ? .3 : S.effects===.3 ? .65 : 1;
              try { localStorage.setItem('prism_fx',String(S.effects)); } catch { /* session only */ }
              sync();
            }}>特效·{S.effects===1?'全':S.effects===.3?'简':'中'}</button>
          {/* Quality Mode Toggle (High / Medium / Low) */}
          <button
            type="button"
            className={`btn-ui ${quality === 'high' ? 'btn-active' : ''}`}
            title="切换画质档位（高：辉光+阴影 / 中：阴影 / 低：流畅，3D 分辨率随帧率调整）"
            onClick={() => {
              const next: QualityMode =
                quality === 'high' ? 'medium' : quality === 'medium' ? 'low' : 'high';
              setQuality(next);
              engineRef.current?.setQuality(next);
            }}
          >
            画质：{quality === 'high' ? '高' : quality === 'medium' ? '中' : '低'}
          </button>

          {/* Optional FPS / DrawCalls Performance Monitor */}
          <button
            type="button"
            className={`btn-ui ${showPerf ? 'btn-active' : ''}`}
            title="切换 FPS / DrawCalls 性能监控"
            onClick={() => {
              const next = !showPerf;
              setShowPerf(next);
              engineRef.current?.setPerfMonitor(next);
            }}
          >
            <Activity className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            className="btn-ui"
            title="暂停 / 继续 (Space)"
            onClick={() => {
              S.paused = !S.paused;
              sync();
            }}
          >
            {S.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            className="btn-ui"
            title="静音开关 (M)"
            onClick={() => setMuted(Sound.toggleMute())}
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            className="btn-ui"
            title="重新开局（按当前地图模式重抽）"
            onClick={() => {
              initGame(S, S.diff, S.run.guardian, pickedMap);
              sync();
            }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>
      )}

      {/* === MAIN BODY: 3D STAGE + RIGHT SIDEBAR === */}
      <div className="app-body">
        <div className="stage-col">
          {/* 3D Floating Altar Viewport */}
          <div className="stage-viewport">
            <div ref={webglMountRef} className="webgl-mount" />
            <canvas ref={overlayCanvasRef} className="overlay-2d" />

            {webglError && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#090d1a]/95 p-6 text-center">
                <div className="max-w-sm rounded-xl border border-[rgba(235,198,118,0.45)] bg-[#11182c] p-5">
                  <div className="text-base font-extrabold text-[#ffe49e] mb-2">
                    3D 渲染暂不可用
                  </div>
                  <div className="text-xs text-[#9eb0d4] leading-relaxed mb-4">{webglError}</div>
                  <button
                    type="button"
                    className="btn-ui btn-gold px-4 py-1.5 text-xs"
                    onClick={() => window.location.reload()}
                  >
                    刷新重试
                  </button>
                </div>
              </div>
            )}

            {contextLost && !webglError && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#090d1a]/88 p-4 text-center">
                <div className="rounded-xl border border-[#f0c96e]/50 bg-[#121a30] px-5 py-4">
                  <div className="text-sm font-bold text-[#ffe599]">显卡上下文已暂停，正在恢复…</div>
                  <div className="text-[11px] text-[#9aa7c4] mt-1">
                    对局已自动存档，如未恢复可点击刷新继续
                  </div>
                </div>
              </div>
            )}

            {started && showPerf && (
              <div className="perf-badge tabular">
                {perfStats.fps} FPS · {perfStats.drawCalls} DC ·{' '}
                {(perfStats.triangles / 1000).toFixed(1)}k Tri
              </div>
            )}

            {started && elite && !showPerf && !activeBoss && (
              <button className="elite-seal" title={traits[elite][1]} onClick={() => {
                S.activeTab = 'intel';
                sync();
              }}>
                <Shield size={14} /> {traits[elite][0]}精英
              </button>
            )}
            {/* Floating Toast */}
            {started && S.toast && visibleToastId === S.toast.id && (
              <div className={`toast-banner ${S.toast.kind}`}>{S.toast.msg}</div>
            )}

            {/* Boss HP Bar */}
            {started && activeBoss && (() => {
              const sig = bossSignatureForWave(S.wave);
              return (
                <div className="absolute top-12 left-1/2 -translate-x-1/2 z-20 w-[min(440px,72%)] bg-[#140b15]/95 border border-[#ff5475] rounded-lg px-3 py-2 shadow-xl">
                  <div className="flex items-center justify-between text-xs font-bold mb-1 gap-2">
                    <span className="text-[#ff94a8] truncate">
                      ☠ {activeBoss.name} · {activeBoss.invulnerable > 0 ? '无敌 ' + activeBoss.invulnerable.toFixed(1) + 's'
                        : activeBoss.lastStand ? '决死' : activeBoss.enraged ? '狂暴' : bossSkill(S.wave)}
                    </span>
                    <span className="tabular text-[#ffe0e6] shrink-0">
                      <strong className="text-base text-[#fff0a9]">{(100*activeBoss.hp/activeBoss.maxHp).toFixed(1)}%</strong> · {fmtNum(activeBoss.hp)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[10.5px] mb-1 gap-2">
                    <span style={{ color: sig.col }} title={sig.brief}>
                      {sig.icon} 专属技：{sig.name}（{Math.max(0, activeBoss.bossAbilityCd).toFixed(1)}s）
                    </span>
                    {!!activeBoss.shield && (
                      <span className="text-[#8beaff] tabular">◆ 护盾 {fmtNum(activeBoss.shield)}</span>
                    )}
                  </div>
                  <div className="w-full h-2 rounded bg-[#2d1320] overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-[#ff3860] to-[#ff9472]"
                      style={{ width: `${Math.max(0, (activeBoss.hp / activeBoss.maxHp) * 100)}%` }}
                    />
                  </div>
                </div>
              );
            })()}

            {/* Terraform Mode Active Banner */}
            {started && S.terraformMode && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 px-4 py-2 rounded-lg bg-[#0f2924]/95 border border-[#5ef2a8] shadow-lg">
                <Mountain className="w-4 h-4 text-[#79f2c8]" />
                <div className="text-xs">
                  <span className="font-bold text-[#8ef7ce]">
                    {S.terraformMode === 'raise_highland' ? '升起星辉高台：' : '净化虚空裂隙：'}
                  </span>
                  {S.terraformMode === 'raise_highland'
                    ? '点击任意普通地块（可直接在晶塔下方升起！）获得 +1.5 射程 / +22% 伤害'
                    : '点击紫色虚空裂隙，将其转化为 +45% 击杀灵金的晶脉聚能区'}
                </div>
                <button
                  type="button"
                  className="btn-ui text-[11px] py-1"
                  onClick={() => {
                    S.terraformMode = null;
                    computeCoachAdvice(S);
                    sync();
                  }}
                >
                  取消 (Esc)
                </button>
              </div>
            )}

            {/* Phase Swap Mode Active Banner */}
            {started && S.swapMode >= 0 && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 px-4 py-2 rounded-lg bg-[#102638]/95 border border-[#52f2ff] shadow-lg">
                <ArrowLeftRight className="w-4 h-4 text-[#7ef8ff]" />
                <div className="text-xs">
                  <span className="font-bold text-[#8ef6ff]">相位换位就绪：</span>
                  点击另一座已建造的塔或石墙互换位置（不改变路径 · 剩余 {S.swapCharges} 次）
                </div>
                <button
                  type="button"
                  className="btn-ui text-[11px] py-1"
                  onClick={() => {
                    S.swapMode = -1;
                    computeCoachAdvice(S);
                    sync();
                  }}
                >
                  取消 (Esc)
                </button>
              </div>
            )}

            {/* Direct Forge Mode Active Banner */}
            {started && S.forgeMode && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 px-4 py-2 rounded-lg bg-[#162238]/95 border border-[#6be8ff] shadow-lg">
                <GemSvgIcon elem={S.forgeMode.elem} size={22} />
                <div className="text-xs">
                  <span className="font-bold text-[#8ef2ff]">定向铸晶就绪：</span>
                  点击棋盘空地或金色 ★ 石墙落子【{QUAL[S.forgeMode.q].name}
                  {ELEMENTS[S.forgeMode.elem].name}】（{fmtNum(S.forgeMode.cost)}g）
                </div>
                <button
                  type="button"
                  className="btn-ui text-[11px] py-1"
                  onClick={() => {
                    S.forgeMode = null;
                    computeCoachAdvice(S);
                    sync();
                  }}
                >
                  取消 (右键)
                </button>
              </div>
            )}

            {/* Left Collapsible Tactical Coach & 8-Blueprint HUD */}
            {started && (
              <aside className={`coach-panel ${S.coachCollapsed ? 'collapsed' : ''}`}>
                <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#131b32] border-b border-[rgba(232,192,108,0.25)]">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#ffe9a8]">
                    <Compass className="w-3.5 h-3.5 text-[#6be8ff]" />
                    <button className="cursor-pointer" onClick={() => {
                      S.coachCollapsed = !S.coachCollapsed;
                      sync();
                    }}>战术蓝图 · {S.coachCollapsed ? (BP_LIST.find(bp => bp.id === S.activeBpId)?.name ?? '8阵') : '8阵'}</button>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className={`px-1.5 py-0.5 text-[10px] rounded border cursor-pointer ${
                        S.coachOn
                          ? 'bg-[#1c3648] border-[#6be8ff] text-[#9ff4ff]'
                          : 'bg-[#171f33] border-[rgba(154,174,214,0.2)] text-[#8895b2]'
                      }`}
                      onClick={() => {
                        S.coachOn = !S.coachOn;
                        sync();
                      }}
                    >
                      虚影{S.coachOn ? '开' : '关'}
                    </button>
                    <button
                      type="button"
                      className="p-0.5 bg-transparent border-0 text-[#9aa7c4] hover:text-white cursor-pointer"
                      onClick={() => {
                        S.coachCollapsed = !S.coachCollapsed;
                        sync();
                      }}
                    >
                      {S.coachCollapsed ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronUp className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {!S.coachCollapsed && (
                  <div className="p-2.5 flex flex-col gap-2 overflow-y-auto custom-scroll">
                    <div className="text-[11px] leading-relaxed text-[#d7e2fc] bg-[#16203b] border border-[rgba(107,232,255,0.22)] rounded-md px-2.5 py-1.5">
                      {S.advice.text || '右键旋转 · 滚轮缩放 · 中键平移 · 左键落子'}
                    </div>

                    <div className="grid grid-cols-1 gap-1">
                      {BP_LIST.map(bp => {
                        const isAct = S.activeBpId === bp.id;
                        return (
                          <button
                            key={bp.id}
                            type="button"
                            className={`w-full text-left px-2.5 py-1.5 rounded-md border transition cursor-pointer ${
                              isAct
                                ? 'bg-[#212c4d] border-[#f0c96e] text-[#fff2c2]'
                                : 'bg-[#131b30] border-[rgba(154,174,214,0.16)] text-[#c8d4f0] hover:border-[#6be8ff]'
                            }`}
                            onMouseEnter={() => {
                              S.previewBpId = bp.id;
                            }}
                            onMouseLeave={() => {
                              if (S.previewBpId === bp.id) S.previewBpId = null;
                            }}
                            onClick={() => {
                              S.activeBpId = isAct ? null : bp.id;
                              computeCoachAdvice(S);
                              sync();
                            }}
                          >
                            <div className="flex items-center justify-between text-[11px] font-bold">
                              <span className="flex items-center gap-1">
                                {bp.isDiag && (
                                  <span className="px-1 rounded text-[9px] bg-[#2a3b68] text-[#7beeff]">
                                    斜阵
                                  </span>
                                )}
                                {bp.name}
                              </span>
                              <span className="tabular text-[10px] text-[#f0c96e]">
                                {bp.targetSteps}步
                              </span>
                            </div>
                            <div className="text-[10px] text-[#8d9cb8] mt-0.5">{bp.sub}</div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9.5px] text-[#9eb0d4] pt-1 border-t border-[rgba(154,174,214,0.14)]">
                      <span className="inline-flex items-center gap-1">
                        <span className="inline-block w-2 h-2 rounded-xs bg-[#47d7ff]" />
                        空墙
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="inline-block w-2 h-2 rounded-xs bg-[#ffe070]" />
                        ★主塔
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="inline-block w-2 h-2 rounded-xs bg-[#4ee89e]" />
                        可复用
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="inline-block w-2 h-2 rounded-xs bg-[#ff5470]" />
                        冲突跳过
                      </span>
                    </div>
                    <div className="text-[10px] text-[#8392b0]">
                      高台+射程/伤害 · 晶脉+45%击杀金 · 裂隙可净化
                    </div>
                  </div>
                )}
              </aside>
            )}

            {/* Bottom-Left Active Spells Bar */}
            {started && (
              <div className="spells-dock">
                {(S.field.lord?.level || 0)>=41 && <button type="button" className="spell-btn"
                  title="全塔增伤 45%，持续 6 秒，冷却 32 秒" disabled={S.phase!=='COMBAT'||S.paused||S.decreeCd>0}
                  onClick={()=>{castDecree(S);sync()}}>帝令 · {S.decreeT>0 ? '生效 '+Math.ceil(S.decreeT)+'s' : S.decreeCd>0 ? Math.ceil(S.decreeCd)+'s' : '+45% 伤害'}</button>}
                <button
                  type="button"
                  className="spell-btn"
                  disabled={
                    S.phase !== 'COMBAT' ||
                    S.spellCd.overdrive > 0 ||
                    S.gold < ECO.spells.overdrive.cost
                  }
                  onClick={() => {
                    castOverdrive(S);
                    sync();
                  }}
                >
                  <Zap className="w-4 h-4 text-[#ffe078]" />
                  <div className="text-left leading-tight">
                    <div className="text-[11px] font-bold">
                      棱镜超频 (Q)
                      {S.overdriveT > 0 && (
                        <span className="ml-1 text-[#7ef7c9] tabular">
                          {S.overdriveT.toFixed(1)}s
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-[#9aa7c4] tabular">
                      {S.spellCd.overdrive > 0
                        ? `冷却 ${Math.ceil(S.spellCd.overdrive)}s`
                        : `${ECO.spells.overdrive.cost}g · 攻速+45%`}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  className="spell-btn"
                  disabled={
                    S.phase !== 'COMBAT' ||
                    S.spellCd.orbital > 0 ||
                    S.gold < ECO.spells.orbital.cost
                  }
                  onClick={() => {
                    castOrbitalStrike(S);
                    sync();
                  }}
                >
                  <Flame className="w-4 h-4 text-[#7ee8ff]" />
                  <div className="text-left leading-tight">
                    <div className="text-[11px] font-bold">天穹光陨 (W)</div>
                    <div className="text-[10px] text-[#9aa7c4] tabular">
                      {S.spellCd.orbital > 0
                        ? `冷却 ${Math.ceil(S.spellCd.orbital)}s`
                        : `${ECO.spells.orbital.cost}g · 全屏极寒轰击`}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  className="spell-btn"
                  disabled={
                    S.phase !== 'COMBAT' ||
                    S.spellCd.singularity > 0 ||
                    S.gold < ECO.spells.singularity.cost ||
                    S.enemies.length === 0
                  }
                  onClick={() => {
                    castSingularity(S);
                    sync();
                  }}
                >
                  <Orbit className="w-4 h-4 text-[#d69eff]" />
                  <div className="text-left leading-tight">
                    <div className="text-[11px] font-bold">时空奇点 (F)</div>
                    <div className="text-[10px] text-[#9aa7c4] tabular">
                      {S.spellCd.singularity > 0
                        ? `冷却 ${Math.ceil(S.spellCd.singularity)}s`
                        : `${ECO.spells.singularity.cost}g · 牵引+易伤+反应共振`}
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>

          {/* === BOTTOM HAND DOCK & PHASE CONTROLS === */}
          {started && (
          <footer className="hand-dock">
            <div className="flex items-center gap-1.5 overflow-x-auto custom-scroll py-0.5">
              {S.slots.map((sl, idx) => {
                const q = rollQFromU(S, sl.u);
                const el = ELEMENTS[sl.elem];
                const isNext = hand && !hand.isForge && hand.slot === idx;
                const candMatch = S.phase === 'PICK' ? cands.find(cg => cg.slot === idx) : null;
                const isSelectedCand = !!(candMatch && S.selectedCell === candMatch.c);
                return (
                  <button
                    key={idx}
                    type="button"
                    className={`slot-card ${isNext || isSelectedCand ? 'active' : ''} ${sl.placed && S.phase === 'PLACE' ? 'placed' : ''}`}
                    style={{
                      borderColor: isNext || isSelectedCand ? QUAL[q].text : q >= 2 ? QUAL[q].rim + '88' : undefined,
                    }}
                    onClick={() => {
                      if (candMatch) {
                        S.selectedCell = candMatch.c;
                        sync();
                      }
                    }}
                  >
                    <GemSvgIcon elem={sl.elem} q={q} size={26} />
                    <div className="leading-tight text-left min-w-0">
                      <div className="flex items-center gap-1 whitespace-nowrap">
                        <span
                          className="px-1 rounded text-[9px] font-extrabold shrink-0"
                          style={{
                            background: QUAL[q].rim + '33',
                            color: QUAL[q].text,
                            border: `1px solid ${QUAL[q].rim}88`,
                          }}
                        >
                          {QUAL[q].name[0]}
                        </span>
                        <span className="text-[11px] font-bold truncate" style={{ color: QUAL[q].text }}>
                          {el.name}
                        </span>
                      </div>
                      <div className="text-[9.5px] text-[#95a8c4] whitespace-nowrap mt-0.5">
                        {isSelectedCand
                          ? '已选中保留'
                          : candMatch
                            ? `${coordLabel(candMatch.c)} · 点选`
                            : sl.placed
                              ? '已落子'
                              : isNext
                                ? '当前手牌'
                                : `第 ${idx + 1} 颗 · ${el.role}`}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {S.phase === 'PLACE' && (
                <>
                  <button
                    type="button"
                    className="btn-ui btn-gold"
                    disabled={!!S.forgeMode || S.swapMode >= 0}
                    onClick={() => {
                      autoPlaceBlueprint(S);
                      sync();
                    }}
                  >
                    <Zap className="w-3.5 h-3.5" />
                    一键摆满 (A)
                  </button>
                  <button
                    type="button"
                    className="btn-ui"
                    disabled={!canUndo(S)}
                    onClick={() => {
                      undoAction(S);
                      sync();
                    }}
                  >
                    撤回 (Z)
                  </button>
                  <button
                    type="button"
                    className="btn-ui"
                    disabled={S.gold < rerollCost || !!S.forgeMode || S.swapMode >= 0}
                    onClick={() => {
                      rerollHand(S);
                      sync();
                    }}
                  >
                    重铸 ({rerollCost}g)
                  </button>
                </>
              )}

              {S.phase === 'PICK' && (
                <>
                  {selG && selG.cand ? (
                    <>
                      <button
                        type="button"
                        className="btn-ui btn-gold"
                        disabled={atSovereignCap}
                        title={atSovereignCap ? `万象主宰已达 ${SOVEREIGN_TOWER_CAP} 塔上限，请先融合神塔或全化为墙` : undefined}
                        onClick={() => {
                          pickCandidate(S, selG, false);
                          sync();
                        }}
                      >
                        ✦ 保留 {gemStat(S, selG).name}
                      </button>
                      {comboSteps(S, selG) > 0 && (
                        <button
                          type="button"
                          className="btn-ui btn-emerald"
                          onClick={() => {
                            pickCandidate(S, selG, true);
                            sync();
                          }}
                        >
                          ✨ {comboSteps(S, selG) >= 2 ? '三连' : '双连'} +{comboSteps(S, selG)}阶
                        </button>
                      )}
                    </>
                  ) : (
                    <span className="text-xs text-[#ffe599] font-bold">
                      {atSovereignCap ? `已达 ${SOVEREIGN_TOWER_CAP} 塔上限：融合神塔或全化为墙` : '点选 1 颗候选宝石保留'}
                    </span>
                  )}
                  {atSovereignCap && (
                    <button
                      type="button"
                      className="btn-ui btn-active"
                      onClick={() => {
                        discardAllCandidates(S);
                        sync();
                      }}
                    >
                      全化为墙
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-ui"
                    onClick={() => {
                      undoAllPlaced(S);
                      sync();
                    }}
                  >
                    重摆
                  </button>
                </>
              )}

              {S.phase === 'READY' && (
                <>
                  <span
                    className="px-2 py-1 rounded text-[11px] font-bold border"
                    style={{
                      color: threat.color,
                      borderColor: `${threat.color}66`,
                      background: `${threat.color}18`,
                    }}
                  >
                    {threat.label}
                  </span>
                  <button
                    type="button"
                    className="btn-ui btn-emerald px-4 py-1.5 text-[13px]"
                    onClick={() => {
                      startWave(S);
                      sync();
                    }}
                  >
                    <Swords className="w-4 h-4" />
                    开始第 {S.wave} 波 (S)
                  </button>
                </>
              )}

              {S.phase === 'COMBAT' && (
                <div className="flex items-center gap-2 text-xs font-bold text-[#9beeff]">
                  <span>激战中</span>
                  <span className="stat-chip tabular">
                    剩余敌人 {S.enemies.length + S.queue.length}
                  </span>
                </div>
              )}
            </div>
          </footer>
          )}
        </div>

        {/* === RIGHT SIDEBAR === */}
        {started && (
        <aside className="sidebar">
          {/* Quick Economy Strip */}
          <div className="grid grid-cols-3 gap-1.5 p-2.5 bg-[#0c1121] border-b border-[rgba(154,174,214,0.18)] shrink-0">
            <button
              type="button"
              className="flex flex-col items-start px-2 py-1.5 rounded-md bg-[#141c33] border border-[rgba(232,192,108,0.26)] hover:border-[#f0c96e] cursor-pointer text-left"
              title="雇矿工 (D) · 批量 ×5 (Shift+D)"
              aria-keyshortcuts="D Shift+D"
              onClick={() => {
                buyMiner(S, 1);
                sync();
              }}
            >
              <span className="text-[10px] text-[#9aa7c4]">
                矿工 {S.miners}/{ECO.minerMax} · D
              </span>
              <span className="text-[11px] font-bold text-[#ffe599] tabular">
                {S.miners >= ECO.minerMax ? '已满员' : `+1 (${fmtNum(ECO.minerCost(S.miners))}g)`}
              </span>
            </button>

            <button
              type="button"
              className="flex flex-col items-start px-2 py-1.5 rounded-md bg-[#141c33] border border-[rgba(107,232,255,0.28)] hover:border-[#6be8ff] cursor-pointer text-left"
              title="升矿效 (E) · 批量 ×5 (Shift+E)"
              aria-keyshortcuts="E Shift+E"
              onClick={() => {
                buyMinerEff(S, 1);
                sync();
              }}
            >
              <span className="text-[10px] text-[#9aa7c4]">
                矿效 Lv.{S.minerEffLv} · E
              </span>
              <span className="text-[11px] font-bold text-[#8ef2ff] tabular">
                {S.minerEffLv >= ECO.minerEffMax
                  ? '已满级'
                  : `+1 (${fmtNum(ECO.minerEffCost(S.minerEffLv))}g)`}
              </span>
            </button>

            <button
              type="button"
              className="flex flex-col items-start px-2 py-1.5 rounded-md bg-[#141c33] border border-[rgba(196,144,255,0.28)] hover:border-[#d49eff] cursor-pointer text-left"
              onClick={() => {
                upgradeQuality(S);
                sync();
              }}
            >
              <span className="text-[10px] text-[#9aa7c4]">锻炉 Lv.{S.qLv}/9</span>
              <span className="text-[11px] font-bold text-[#e2c2ff] tabular">
                {qNext ? `升阶 (${fmtNum(qNext.cost)}g)` : '完美100%'}
              </span>
            </button>
          </div>

          {/* Selected Tower / Wall / Terrain Inspector */}
          {(selG || selWall || selTerrain) && (
            <div className="mobile-inspector shrink-0 p-2 max-h-[38vh] overflow-y-auto custom-scroll bg-[#121a30] border-b border-[rgba(232,192,108,0.28)]">
              {selG ? (
                (() => {
                  const st = gemStat(S, selG);
                  const starCost = ECO.starCost(st.tier, selG.star || 0);
                  const aura = towerAuraInfo(selG);
                  const readyFusions = !selG.cand
                    ? recipes
                        .filter(r => r.match?.gems.some(cell => cell.id === selG.id))
                        .map(r => r.id)
                    : [];
                  return (
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <GemSvgIcon elem={selG.elem} specId={selG.specId} q={selG.specId ? undefined : selG.q} size={28} />
                          <div className="min-w-0">
                            <div className="text-[13px] font-extrabold text-[#fff4cf] truncate flex items-center gap-1">
                              <span className="truncate">{st.name}</span>
                              {selG.locked && (
                                <span
                                  className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-[#2d2514] border border-[#f0c96e]/60 text-[9px] font-bold text-[#ffe599] shrink-0"
                                  title="已锁定，防误卖"
                                >
                                  <Lock className="w-2.5 h-2.5" />
                                  已锁
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-[#9aa7c4] flex items-center gap-1.5 flex-wrap">
                              <span>{coordLabel(selG.c)}</span>
                              <span>·</span>
                              <span style={{ color: st.hi }}>{st.tierName}</span>
                              {selTerrain && (
                                <span
                                  className="px-1 rounded text-[9px] font-bold"
                                  style={{
                                    background: `${TERRAIN_DEFS[selTerrain].col}22`,
                                    color: TERRAIN_DEFS[selTerrain].col,
                                  }}
                                  title={TERRAIN_DEFS[selTerrain].desc}
                                >
                                  {TERRAIN_DEFS[selTerrain].short}
                                </span>
                              )}
                              {selG.mvp > 0 && (
                                <span className="text-[#ffe078] font-bold">
                                  MVP×{selG.mvp} (+{selG.mvp * 10}%)
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <div className="text-right">
                            <div className="text-[12px] font-extrabold text-[#79f2c8] tabular">
                              {fmtNum(st.dps)} DPS
                            </div>
                            <div className="text-[10px] text-[#9aa7c4] tabular">
                              覆盖 {gemCoverage(S, selG)} 步
                            </div>
                          </div>
                          <button
                            type="button"
                            className="w-5 h-5 flex items-center justify-center rounded bg-[#0d1524] border border-[rgba(154,174,214,0.25)] text-[#9aa7c4] hover:text-white cursor-pointer text-xs leading-none"
                            title="关闭详情 (Esc)"
                            onClick={() => {
                              S.selectedCell = -1;
                              S.confirmDemolishId = null;
                              sync();
                            }}
                          >
                            ×
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-4 gap-1 text-[10px] bg-[#0d1324] rounded px-2 py-1.5 tabular">
                        <div>
                          <span className="text-[#7e8ca8]">伤害</span>
                          <div className="font-bold text-[#edf2ff]">{fmtNum(st.dmg)}</div>
                        </div>
                        <div>
                          <span className="text-[#7e8ca8]">攻速</span>
                          <div className="font-bold text-[#edf2ff]">{st.rate}/s</div>
                        </div>
                        <div>
                          <span className="text-[#7e8ca8]">射程</span>
                          <div className="font-bold text-[#edf2ff]">{st.range}</div>
                        </div>
                        <div>
                          <span className="text-[#7e8ca8]">总伤</span>
                          <div className="font-bold text-[#ffe599]">{fmtNum(selG.dmg)}</div>
                        </div>
                      </div>

                      <div className="text-[10px] leading-snug text-[#b5c2de]">{st.desc}</div>

                      <Evolution S={S} sync={sync} g={selG} />
                      {selG.level && <div className="flex flex-wrap gap-1 text-[10px]">
                        {milestones.map(([lv,label])=><span key={lv} className={selG.level!>=lv?'text-[#ffe08e]':'text-[#98acc4]'}>Lv.{lv} {label}</span>)}
                      </div>}
                      {aura && selG.specId && SPECIALS[selG.specId].sigil ?
                        <div className="text-[11px] text-[#87e4ce]">{['tree','soul','glass'].includes(SPECIALS[selG.specId].sigil!) ? '全局光环' : '光环 '+aura.r.toFixed(1)+' 格 · 支援 '+selG.beneficiaries+' 座友塔'}</div>
                       : aura && (
                        <div className="text-[10px] px-2 py-1 rounded bg-[#182738] border border-[#5ce4ff]/40 text-[#9ff4ff]">
                          ✦ 范围 {aura.r.toFixed(1)} 光环：攻速+{Math.round(aura.spd * 100)}% 伤害+
                          {Math.round(aura.dmg * 100)}% 暴击+{Math.round(aura.crit * 100)}%
                        </div>
                      )}

                      {readyFusions.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 bg-[#192039] border border-[#6be8ff]/35 rounded px-2 py-1.5">
                          <span className="text-[10px] font-bold text-[#9beeff]">可一键合成:</span>
                          {readyFusions.map(sid => {
                            const sp = SPECIALS[sid];
                            return (
                              <button
                                key={sid}
                                type="button"
                                className="btn-ui btn-emerald text-[10px] py-0.5 px-2"
                                onMouseEnter={() => {
                                  S.hoverSpecId = sid;
                                }}
                                onMouseLeave={() => {
                                  if (S.hoverSpecId === sid) S.hoverSpecId = null;
                                }}
                                onClick={() => {
                                  S.hoverSpecId = null;
                                  fuseSpecial(S, sid);
                                  sync();
                                }}
                              >
                                ✨ {sp.name}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {!selG.cand && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            className="btn-ui btn-gold text-[11px] py-1 px-2"
                            disabled={S.gold < starCost}
                            onClick={() => {
                              starInfuseGem(S, selG);
                              sync();
                            }}
                          >
                            ★ 精炼 ({fmtNum(starCost)}g)
                          </button>

                          {!selG.specId && selG.q < 3 && (
                            <button
                              type="button"
                              className="btn-ui text-[11px] py-1 px-2"
                              disabled={S.gold < QUAL[selG.q].ascendCost}
                              onClick={() => {
                                ascendBaseGem(S, selG);
                                sync();
                              }}
                            >
                              ⬆ 升阶 ({QUAL[selG.q].ascendCost}g)
                            </button>
                          )}

                          <button
                            type="button"
                            className={`btn-ui text-[11px] py-1 px-2 ${
                              S.swapMode === selG.c ? 'btn-active' : ''
                            }`}
                            disabled={S.swapCharges <= 0 && S.swapMode !== selG.c}
                            title="与另一座已建塔或石墙互换位置（不改路径，战中可用 · 快捷键 X）"
                            onClick={() => {
                              armSwap(S, selG.c);
                              sync();
                            }}
                          >
                            <ArrowLeftRight className="w-3 h-3" />
                            {S.swapMode === selG.c ? '换位中' : `换位 (${S.swapCharges})`}
                          </button>

                          <select
                            className="bg-[#0e1528] border border-[rgba(154,174,214,0.26)] rounded px-1.5 py-1 text-[11px] text-[#dfe8ff] cursor-pointer"
                            value={selG.mode}
                            onChange={e => {
                              selG.mode = e.target.value as TargetMode;
                              sync();
                            }}
                          >
                            <option value="first">目标: 最前</option>
                            <option value="strong">目标: 最强</option>
                            <option value="close">目标: 最近</option>
                          </select>

                          <button
                            type="button"
                            className={`btn-ui text-[11px] py-1 px-2 ${
                              selG.locked ? 'btn-gold' : ''
                            }`}
                            title={selG.locked ? '解除锁定' : '锁定高阶胚子塔防误卖'}
                            onClick={() => {
                              toggleLockGem(S, selG);
                              sync();
                            }}
                          >
                            {selG.locked ? (
                              <>
                                <Lock className="w-3 h-3" />
                                已锁
                              </>
                            ) : (
                              <>
                                <Unlock className="w-3 h-3" />
                                锁定
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            className={`btn-ui text-[11px] py-1 px-2 ml-auto ${
                              S.confirmDemolishId === selG.id ? 'btn-crimson' : ''
                            }`}
                            disabled={!!selG.locked}
                            title={selG.locked ? '塔已锁定，请先解锁再拆除' : '拆除并返还部分金币'}
                            onClick={() => {
                              if (selG.locked) return;
                              if (S.confirmDemolishId === selG.id) {
                                demolishGem(S, selG);
                              } else {
                                S.confirmDemolishId = selG.id;
                              }
                              sync();
                            }}
                          >
                            <Hammer className="w-3 h-3" />
                            {S.confirmDemolishId === selG.id
                              ? `确认 (+${fmtNum(sellRefund(selG))}g)`
                              : '拆除'}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : selWall ? (
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#dfe8ff] flex items-center gap-1.5 flex-wrap">
                      <span>玄武岩迷宫墙 · {coordLabel(selWall.c)}</span>
                      {selTerrain && (
                        <span
                          className="px-1 rounded text-[9px] font-bold"
                          style={{
                            background: `${TERRAIN_DEFS[selTerrain].col}22`,
                            color: TERRAIN_DEFS[selTerrain].col,
                          }}
                        >
                          {TERRAIN_DEFS[selTerrain].short}
                        </span>
                      )}
                      {selWall.elem && (S.run.ranks.elem_wall || 0) > 0 && (
                        <span
                          className="px-1 rounded text-[9px] font-bold bg-[#281b44] text-[#e6c2ff]"
                          title="废石点睛激活：经过相邻格的敌人受到元素效果"
                        >
                          ◈ {ELEMENTS[selWall.elem].name}余韵
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-[#8d9cb8]">
                      可阻挡地面敌人、定向铸晶覆写，或与主力塔相位换位
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      className={`btn-ui text-[11px] ${S.swapMode === selWall.c ? 'btn-active' : ''}`}
                      disabled={S.swapCharges <= 0 && S.swapMode !== selWall.c}
                      title="与任意晶塔互换位置 (X)"
                      onClick={() => {
                        armSwap(S, selWall.c);
                        sync();
                      }}
                    >
                      <ArrowLeftRight className="w-3 h-3" />
                      换位
                    </button>
                    <button
                      type="button"
                      className="btn-ui text-[11px]"
                      disabled={S.phase === 'COMBAT' || S.gold < excavateCost}
                      onClick={() => {
                        excavateWall(S, selWall.c);
                        sync();
                      }}
                    >
                      ⛏ 凿除 ({excavateCost === 0 ? '免费' : `${excavateCost}g`})
                    </button>
                  </div>
                </div>
              ) : (
                selTerrain && (
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-bold flex items-center gap-1.5" style={{ color: TERRAIN_DEFS[selTerrain].col }}>
                        <span>{TERRAIN_DEFS[selTerrain].name} · {coordLabel(S.selectedCell)}</span>
                      </div>
                      <div className="text-[10px] text-[#b5c2de] mt-0.5">
                        {TERRAIN_DEFS[selTerrain].desc}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="w-5 h-5 flex items-center justify-center rounded bg-[#0d1524] border border-[rgba(154,174,214,0.25)] text-[#9aa7c4] hover:text-white cursor-pointer text-xs leading-none shrink-0"
                      onClick={() => {
                        S.selectedCell = -1;
                        sync();
                      }}
                    >
                      ×
                    </button>
                  </div>
                )
              )}
            </div>
          )}

          {/* 3 Sidebar Tabs */}
          <nav className="side-tabs">
            <button
              type="button"
              className={`side-tab ${S.activeTab === 'recipes' ? 'active' : ''}`}
              onClick={() => {
                S.activeTab = 'recipes';
                sync();
              }}
            >
              <Gem size={15} /> 合成树 {readyRecipeCount > 0 ? `(${readyRecipeCount})` : ''}
            </button>
            <button
              type="button"
              className={`side-tab ${S.activeTab === 'economy' ? 'active' : ''}`}
              onClick={() => {
                S.activeTab = 'economy';
                sync();
              }}
            >
              <Coins size={15} /> 灵金商店
            </button>
            <button
              type="button"
              className={`side-tab ${S.activeTab === 'intel' ? 'active' : ''}`}
              onClick={() => {
                S.activeTab = 'intel';
                sync();
              }}
            >
              <ScrollText size={15} /> 波次战报
            </button>
          </nav>

          {/* Tab Body */}
          <div key={S.activeTab} className="flex-1 overflow-y-auto custom-scroll p-2.5 flex flex-col gap-2">
            {/* TAB 1: 60-TOWER RECIPE TREE */}
            {S.activeTab === 'recipes' && (
              <>
                <div className="flex flex-wrap gap-1">
                  {[
                    { id: 'all', label: '全部'+ALL_SPEC_IDS.length },
                    { id: 'ready', label: `可融合(${readyRecipeCount})` },
                    { id: 'legendary', label: '传奇32' },
                    { id: 'mythic', label: '神话22' },
                    { id: 'eternal', label: '永恒5' },
                    { id: 'immortal', label: '不朽1' },
                    { id: 'aura', label: '光环' },
                  ].map(f => (
                    <button
                      key={f.id}
                      type="button"
                      className={`px-2 py-1 rounded text-[11px] font-bold border cursor-pointer ${
                        S.recFilter === f.id
                          ? 'bg-[#243154] border-[#f0c96e] text-[#fff0be]'
                          : 'bg-[#12192d] border-[rgba(154,174,214,0.18)] text-[#9aa7c4]'
                      }`}
                      onClick={() => {
                        S.recFilter = f.id;
                        sync();
                      }}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <FormationPanel S={S} />
                {filteredRecipes.map(({ id, ready, lamps }) => {
                  const sp = SPECIALS[id];
                  const owned = ownedSpecCount[id] || 0;
                  const tierCol =
                    sp.tier === 'immortal'
                      ? '#ffe48a'
                      : sp.tier === 'eternal'
                        ? '#7aefff'
                        : sp.tier === 'mythic'
                          ? '#d69cff'
                          : '#f0c96e';

                  return (
                    <div
                      key={id}
                      className="recipe-panel rounded-lg p-2 border transition"
                      style={{
                        borderColor: ready ? tierCol : 'rgba(154,174,214,0.16)',
                        boxShadow: ready ? `0 0 12px ${tierCol}33` : undefined,
                      }}
                      onMouseEnter={() => {
                        S.hoverSpecId = id;
                      }}
                      onMouseLeave={() => {
                        if (S.hoverSpecId === id) S.hoverSpecId = null;
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="recipe-stone" style={{ color: tierCol }}>
                            <GemSvgIcon specId={id} size={30} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="text-[12px] font-extrabold truncate"
                                style={{ color: tierCol }}
                              >
                                {sp.name}
                              </span>
                              {owned > 0 && (
                                <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-[#1d3a32] text-[#7df7c8]">
                                  已有 {owned}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#a6b9be] truncate" title={sp.desc}>{sp.brief || sp.desc}</div>
                          </div>
                        </div>

                        {ready && (
                          <button
                            type="button"
                            className="btn-ui btn-gold text-[11px] py-1 px-2.5 shrink-0"
                            onClick={() => {
                              S.hoverSpecId = null;
                              fuseSpecial(S, id, selG);
                              sync();
                            }}
                          >
                            {sp.tier==='immortal' && S.field.lord ? '主塔 +10 级' : '融合'}
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {sp.need.map((req, ri) => (
                          <span
                            key={ri}
                            className="px-1.5 py-0.5 rounded text-[10px] font-semibold border"
                            style={{
                              background: lamps[ri] ? 'rgba(82,217,168,0.18)' : 'rgba(12,17,32,0.7)',
                              borderColor: lamps[ri]
                                ? 'rgba(82,217,168,0.6)'
                                : 'rgba(154,174,214,0.18)',
                              color: lamps[ri] ? '#9effdc' : '#8593b0',
                            }}
                          >
                            {lamps[ri] ? '✓ ' : ''}
                            {reqLabel(req, recipeDiscount)}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </>
            )}

            {/* TAB 2: ECONOMY & DIRECT FORGE SHOP */}
            {S.activeTab === 'economy' && (
              <>
                <div className="rounded-lg p-2.5 bg-[#141c33] border border-[rgba(232,192,108,0.28)]">
                  <div className="flex items-center justify-between text-xs font-extrabold text-[#ffe9a8] mb-1.5">
                    <span>⛏ 采矿分岛经济</span>
                    <span className="tabular text-[#79f2c8]">
                      每波预计 +{fmtNum(totalWaveClearIncome(S))}g
                    </span>
                  </div>
                  <div className="text-[11px] text-[#9aa7c4] mb-2 tabular">
                    单矿产出 {fmtNum(ECO.minerYield(S.minerEffLv))}g · 利息上限{' '}
                    {fmtNum(ECO.interestCap(S.minerEffLv))}g (本波利息 +{fmtNum(interestPreview(S))}g)
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      className="btn-ui text-[11px]"
                      disabled={S.miners >= ECO.minerMax || S.gold < ECO.minerCost(S.miners)}
                      onClick={() => {
                        buyMiner(S, 1);
                        sync();
                      }}
                    >
                      [D] 雇矿工 +1 ({fmtNum(ECO.minerCost(S.miners))}g)
                    </button>
                    <button
                      type="button"
                      className="btn-ui text-[11px]"
                      disabled={S.miners >= ECO.minerMax || S.gold < ECO.minerCost(S.miners)}
                      onClick={() => {
                        buyMiner(S, 5);
                        sync();
                      }}
                    >
                      雇矿工 ×5 (Shift+D)
                    </button>
                    <button
                      type="button"
                      className="btn-ui text-[11px]"
                      disabled={
                        S.minerEffLv >= ECO.minerEffMax || S.gold < ECO.minerEffCost(S.minerEffLv)
                      }
                      onClick={() => {
                        buyMinerEff(S, 1);
                        sync();
                      }}
                    >
                      [E] 矿效 +1 ({fmtNum(ECO.minerEffCost(S.minerEffLv))}g)
                    </button>
                    <button
                      type="button"
                      className="btn-ui text-[11px]"
                      disabled={
                        S.minerEffLv >= ECO.minerEffMax || S.gold < ECO.minerEffCost(S.minerEffLv)
                      }
                      onClick={() => {
                        buyMinerEff(S, 5);
                        sync();
                      }}
                    >
                      升矿效 ×5 (Shift+E)
                    </button>
                  </div>
                </div>

                <AutoMine S={S} sync={sync} />

                {/* Quality Forge Lv 1 -> 9 */}
                <div className="rounded-lg p-2.5 bg-[#141c33] border border-[rgba(154,174,214,0.2)]">
                  <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                    <span className="text-[#e2c2ff]">🔥 原石品质锻炉 Lv.{S.qLv}/9</span>
                    {qNext && (
                      <button
                        type="button"
                        className="btn-ui btn-gold text-[11px] py-0.5 px-2"
                        disabled={S.gold < qNext.cost}
                        onClick={() => {
                          upgradeQuality(S);
                          sync();
                        }}
                      >
                        升级 ({fmtNum(qNext.cost)}g)
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-4 gap-1 text-center text-[10px] tabular">
                    {QUAL.map((q, i) => (
                      <div key={q.id} className="rounded bg-[#0d1324] py-1">
                        <div style={{ color: q.text }}>{q.name}</div>
                        <div className="font-bold text-white">{qCur.odds[i]}%</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Risk Mode (Persists across waves until manually changed) */}
                <div className="rounded-lg p-2.5 bg-[#141c33] border border-[rgba(154,174,214,0.2)]">
                  <div className="flex items-center justify-between text-xs font-bold text-[#ffe599] mb-1.5">
                    <span>🎲 波次赏金风险</span>
                    <span className="text-[10px] font-normal text-[#8ef2ff]">跨波次保持</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {ECO.risks.map((rk, i) => (
                      <button
                        key={rk.name}
                        type="button"
                        disabled={S.phase === 'COMBAT'}
                        className={`btn-ui flex-col py-1.5 text-[11px] ${S.risk === i ? 'btn-active' : ''}`}
                        onClick={() => {
                          S.risk = i;
                          sync();
                        }}
                      >
                        <span>{rk.name}</span>
                        <span className="text-[9px] text-[#9aa7c4]">
                          血×{rk.hpMult} 金×{rk.goldMult}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Wave Bounty Contracts (Phase 2) */}
                <div className="rounded-lg p-2.5 bg-[#141c33] border border-[rgba(255,176,120,0.3)]">
                  <div className="flex items-center justify-between text-xs font-bold text-[#ffcf8b] mb-1">
                    <span>📜 波次赏金契约</span>
                    <span className="text-[10px] font-normal text-[#9aa7c4]">
                      {S.run.contract !== 'none'
                        ? `已签：${CONTRACTS[S.run.contract].name}`
                        : `已完成 ${S.run.contractWins} 次`}
                    </span>
                  </div>
                  <div className="text-[10px] text-[#8fa0c0] mb-1.5">
                    开波前可选 1 项战术挑战，通波兑现高额赏金（再次点击取消）
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PICKABLE_CONTRACT_IDS.map(cid => {
                      const def = CONTRACTS[cid];
                      const active = S.run.contract === cid;
                      const cd = S.run.contractCds[cid] || 0;
                      const disabled = S.phase === 'COMBAT' || (cd > 0 && !active);
                      return (
                        <button
                          key={cid}
                          type="button"
                          disabled={disabled}
                          className={`btn-ui flex-col items-start text-left py-1.5 px-2 transition ${
                            active ? 'btn-active' : ''
                          }`}
                          style={
                            active
                              ? { borderColor: def.col, boxShadow: `0 0 10px ${def.col}44` }
                              : undefined
                          }
                          onClick={() => {
                            selectContract(S, active ? 'none' : cid);
                            sync();
                          }}
                        >
                          <div className="w-full flex items-center justify-between gap-1 text-[11px] font-extrabold" style={{ color: active ? '#fff' : def.col }}>
                            <span>
                              {def.icon} {def.name}
                            </span>
                            {cd > 0 && !active && (
                              <span className="text-[9px] text-[#ffadbb] tabular">CD {cd}波</span>
                            )}
                            {active && (
                              <span className="text-[9px] px-1 rounded bg-white/15 text-white">已签</span>
                            )}
                          </div>
                          <div className="text-[9.5px] text-[#ffadbb]/90 leading-snug mt-0.5">
                            {def.challenge}
                          </div>
                          <div className="text-[9.5px] text-[#7df7c8] leading-snug">
                            {def.reward}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 10-Element Direct Forge */}
                <div className="rounded-lg p-2.5 bg-[#141c33] border border-[rgba(107,232,255,0.24)]">
                  <div className="text-xs font-bold text-[#8ef2ff] mb-1.5">
                    ✨ 定向铸晶（选元素直接落子）
                  </div>
                  {S.run.guardian === 'alchemist' ? (
                    <div className="text-[11px] text-[#ffadbb] bg-[#2a1724] border border-[#ff6b8a]/35 rounded px-2.5 py-2">
                      ⚗ 炼金赌圣禁用定向铸晶（改为 6 格抽牌、半价重铸与连击额外 +1★）。
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-5 gap-1 mb-2">
                        {ELEM_KEYS.map(ek => (
                          <button
                            key={ek}
                            type="button"
                            className={`flex flex-col items-center p-1 rounded border cursor-pointer ${
                              S.forgePickElem === ek
                                ? 'bg-[#213054] border-[#6be8ff]'
                                : 'bg-[#0e1527] border-[rgba(154,174,214,0.16)]'
                            }`}
                            onClick={() => {
                              S.forgePickElem = ek;
                              sync();
                            }}
                          >
                            <GemSvgIcon elem={ek} size={20} />
                            <span className="text-[9px] text-[#d5e2ff]">{ELEMENTS[ek].short}</span>
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {[2, 3].map(q => {
                          const cost = ECO.directForgeCost(q, S.directForgeBuys[q] || 0);
                          const armed =
                            S.forgeMode?.elem === S.forgePickElem && S.forgeMode?.q === q;
                          return (
                            <button
                              key={q}
                              type="button"
                              className={`btn-ui text-[11px] ${armed ? 'btn-active' : ''}`}
                              disabled={(S.gold < cost && !armed) || atSovereignCap}
                              onClick={() => {
                                armDirectForge(S, S.forgePickElem, q);
                                sync();
                              }}
                            >
                              {armed ? '已就绪(点棋盘)' : `铸${QUAL[q].name} (${fmtNum(cost)}g)`}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>

                {/* Active Terraforming (Phase 2) */}
                <div className="rounded-lg p-2.5 bg-[#141c33] border border-[rgba(125,247,200,0.28)]">
                  <div className="flex items-center justify-between text-xs font-bold text-[#7df7c8] mb-1">
                    <span>⛰ 星界地形改造</span>
                    <span className="text-[10px] tabular text-[#ffe599]">
                      剩余改造 {S.terraformCharges} 次
                    </span>
                  </div>
                  <div className="text-[10px] text-[#9aa7c4] mb-1.5">
                    W8/W15 及无尽每 10 波免费赠 1 次 · 每 6 波触发地脉潮汐
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      className={`btn-ui flex-col items-start text-left py-1.5 px-2 ${
                        S.terraformMode === 'raise_highland' ? 'btn-active' : ''
                      }`}
                      disabled={
                        (S.terraformCharges <= 0 && S.terraformMode !== 'raise_highland') ||
                        (S.terraformHighlandsUsed >= MAX_TERRAFORM_HIGHLANDS &&
                          S.terraformMode !== 'raise_highland')
                      }
                      onClick={() => {
                        armTerraform(S, 'raise_highland');
                        sync();
                      }}
                    >
                      <span className="text-[11px] font-bold text-[#ffdf8a]">
                        {S.terraformMode === 'raise_highland'
                          ? '取消：升起高台'
                          : `⛰ 升起高台 (${S.terraformHighlandsUsed}/${MAX_TERRAFORM_HIGHLANDS})`}
                      </span>
                      <span className="text-[9.5px] text-[#a6b9be]">
                        平地/塔下→高台 (+22%伤/+1.5射程)
                      </span>
                    </button>

                    <button
                      type="button"
                      className={`btn-ui flex-col items-start text-left py-1.5 px-2 ${
                        S.terraformMode === 'seal_rift' ? 'btn-active' : ''
                      }`}
                      disabled={
                        S.phase === 'COMBAT' ||
                        (S.terraformCharges <= 0 && S.terraformMode !== 'seal_rift') ||
                        (countTerrain(S.terrain, 'rift') <= 0 && S.terraformMode !== 'seal_rift')
                      }
                      onClick={() => {
                        armTerraform(S, 'seal_rift');
                        sync();
                      }}
                    >
                      <span className="text-[11px] font-bold text-[#7df7c8]">
                        {S.terraformMode === 'seal_rift'
                          ? '取消：净化裂隙'
                          : `◈ 净化裂隙 (${countTerrain(S.terrain, 'rift')}处)`}
                      </span>
                      <span className="text-[9.5px] text-[#a6b9be]">
                        备战期裂隙→晶脉 (+45%击杀金/可筑塔)
                      </span>
                    </button>

                    <button
                      type="button"
                      className="btn-ui col-span-2 flex-row items-center justify-between py-1.5 px-2.5"
                      disabled={S.gold < terraformBuyCost(S.terraformBuys)}
                      onClick={() => {
                        buyTerraformCharge(S);
                        sync();
                      }}
                    >
                      <span className="text-[11px] font-bold text-[#8ef6ff]">
                        ⛰ 购买星界改造 +1（当前 {S.terraformCharges} 次）
                      </span>
                      <span className="text-[10px] text-[#ffe599] tabular">
                        {fmtNum(terraformBuyCost(S.terraformBuys))}g
                      </span>
                    </button>
                  </div>
                </div>

                {/* Infinite Tech, Phase Swap & Repair */}
                <div className="rounded-lg p-2.5 bg-[#141c33] border border-[rgba(154,174,214,0.2)]">
                  <div className="text-xs font-bold text-[#ffe599] mb-1.5">⚡ 无限祭坛科技与战术</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { k: 'dmg', name: '棱镜增幅', sub: '全塔伤害' },
                        { k: 'spd', name: '星轨加速', sub: '全塔攻速' },
                        { k: 'crit', name: '致命折射', sub: '暴击/破甲' },
                      ] as const
                    ).map(t => {
                      const lv = S.tech[t.k];
                      const cost = ECO.techCost(TECH_BASES[t.k], lv);
                      return (
                        <button
                          key={t.k}
                          type="button"
                          className="btn-ui flex-col items-start text-left py-1.5"
                          disabled={S.gold < cost}
                          onClick={() => {
                            buyTech(S, t.k);
                            sync();
                          }}
                        >
                          <span className="text-[11px] font-bold">
                            {t.name} Lv.{lv}
                          </span>
                          <span className="text-[10px] text-[#ffe599] tabular">
                            {t.sub} · {fmtNum(cost)}g
                          </span>
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      className="btn-ui flex-col items-start text-left py-1.5"
                      disabled={S.lives >= lifeCap(S) || S.gold < ECO.healCost(S.tech.healBuys)}
                      onClick={() => {
                        buyHealLives(S);
                        sync();
                      }}
                    >
                      <span className="text-[11px] font-bold text-[#ffadb7]">修复圣坛 +3命</span>
                      <span className="text-[10px] text-[#ffe599] tabular">
                        {fmtNum(ECO.healCost(S.tech.healBuys))}g
                      </span>
                    </button>

                    <button
                      type="button"
                      className="btn-ui col-span-2 flex-row items-center justify-between py-1.5 px-2.5"
                      disabled={S.gold < swapBuyCost(S.swapBuys)}
                      onClick={() => {
                        buySwapCharge(S);
                        sync();
                      }}
                    >
                      <span className="text-[11px] font-bold text-[#8ef6ff] flex items-center gap-1.5">
                        <ArrowLeftRight className="w-3.5 h-3.5" />
                        相位换位 +1（当前 {S.swapCharges} 次）
                      </span>
                      <span className="text-[10px] text-[#ffe599] tabular">
                        {fmtNum(swapBuyCost(S.swapBuys))}g
                      </span>
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* TAB 3: WAVE INTEL & LEADERBOARD */}
            {S.activeTab === 'intel' && (
              <>
                <div className="rounded-lg p-2.5 bg-[#141c33] border border-[rgba(232,192,108,0.28)]">
                  <div className="flex items-center justify-between text-xs font-extrabold text-[#ffe9a8] mb-1">
                    <span>
                      第 {S.wave} 波 · {waveSpec.name}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#232f52]">
                      {waveSpec.tag}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 text-[11px] tabular text-[#c8d4f0] mb-1.5">
                    <div>数量: {waveSpec.count}</div>
                    <div>血量: {fmtNum(waveSpec.hp * ECO.diff[S.diff].hpMult * ECO.risks[S.risk].hpMult)}</div>
                    <div>护甲: {waveSpec.armor + rule.armor}</div>
                  </div>
                  {S.run.contract !== 'none' && (
                    <div
                      className="text-[11px] font-bold mb-1 px-2 py-1 rounded border"
                      style={{
                        color: CONTRACTS[S.run.contract].col,
                        background: 'rgba(13,19,36,0.75)',
                        borderColor: `${CONTRACTS[S.run.contract].col}66`,
                      }}
                    >
                      {CONTRACTS[S.run.contract].icon} 契约：{CONTRACTS[S.run.contract].name}（
                      {CONTRACTS[S.run.contract].challenge} → {CONTRACTS[S.run.contract].reward}）
                    </div>
                  )}
                  {elite && <div className="text-[11px] text-[#ffce87] mb-1">
                    {traits[elite][0]}精英 · {traits[elite][1]} · 生命 ×1.45，漏过扣 2 命
                  </div>}
                  {waveSpec.boss && (() => {
                    const bSig = bossSignatureForWave(S.wave);
                    return (
                      <div className="text-[11px] text-[#ff99a8] font-bold">
                        ☠ 首领：{waveSpec.boss.name}（HP {fmtNum(waveSpec.boss.hp * ECO.diff[S.diff].hpMult * ECO.risks[S.risk].hpMult)}，甲{' '}
                        {waveSpec.boss.armor + rule.armor}）
                        <div>连续受控后免控 5 秒 · {S.endless && S.wave % 25 === 0 ? '泰坦 2.5% 斩杀上限，半血与 22% 血量短暂无敌' : '首领斩杀上限 6%'}</div>
                        <div>10% 护盾 · 半血移速 +25% · {bossSkill(S.wave) === '召唤' ? '半血召唤双卫' : '阵亡分裂为双卫'}</div>
                        <div className="text-[#ffd28e] mt-0.5">
                          {bSig.icon} 专属技：{bSig.name}（每 {bSig.cd}s · {bSig.brief}）
                        </div>
                      </div>
                    );
                  })()}
                  <div className="text-[10px] text-[#9aa7c4] mt-1">
                    {waveSpec.boss
                      ? '建议保留破甲/百分比压血/魔镜爆发神塔，善用 Q 超频、W 光陨与 F 时空奇点集火首领。'
                      : waveSpec.fly
                        ? '飞行单位无视迷宫石墙，建议配置浮游星巢、苍穹母舰或月华圣轮防空。'
                        : waveSpec.kind === 'regen'
                          ? '自愈单位持续回血，紫晶毒素可削减 80% 回复效率。'
                          : waveSpec.armor >= 10
                            ? '重甲波次建议搭配黄晶/雷核/天界仲裁者大幅破甲。'
                            : '善用斜阵迷宫拉长敌人行进路程，配合光环塔集中输出。'}
                  </div>
                </div>

                <RunIntel S={S} sync={sync} />

                {/* 20-Wave Campaign Strip */}
                <div className="rounded-lg p-2.5 bg-[#141c33] border border-[rgba(154,174,214,0.2)]">
                  <div className="text-xs font-bold text-[#b8f4ff] mb-1.5">
                    战役 20 波总览（W21~100+ 开放无尽泰坦）
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {BASE_WAVES.map((bw, idx) => {
                      const wn = idx + 1;
                      const isCur = S.wave === wn;
                      return (
                        <div
                          key={wn}
                          className="text-center py-1 rounded text-[10px] font-bold border tabular"
                          style={{
                            background: isCur
                              ? 'rgba(240,201,110,0.26)'
                              : wn < S.wave
                                ? 'rgba(82,217,168,0.14)'
                                : '#0d1324',
                            borderColor: isCur
                              ? '#ffe082'
                              : bw.boss
                                ? 'rgba(255,107,122,0.5)'
                                : 'rgba(154,174,214,0.16)',
                            color: bw.boss ? '#ff9aa8' : bw.fly ? '#8ef2ff' : '#d5e0f7',
                          }}
                        >
                          W{wn}
                          {bw.boss ? '☠' : bw.fly ? '🪽' : ''}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Top Damage Tower Leaderboard */}
                <div className="rounded-lg p-2.5 bg-[#141c33] border border-[rgba(154,174,214,0.2)]">
                  <div className="text-xs font-bold text-[#ffe599] mb-1.5">
                    🏆 祭坛输出榜（总伤 {fmtNum(S.totalDmg)}）
                  </div>
                  {topTowers.length === 0 ? (
                    <div className="text-[11px] text-[#8392b0]">尚未保留主力晶塔</div>
                  ) : (
                    <div className="flex flex-col gap-1">
                      {topTowers.map((g, idx) => {
                        const st = gemStat(S, g);
                        return (
                          <button
                            key={g.id}
                            type="button"
                            className="flex items-center justify-between px-2 py-1 rounded bg-[#0e1528] hover:bg-[#1a2442] border-0 cursor-pointer text-left"
                            onClick={() => {
                              S.selectedCell = g.c;
                              sync();
                            }}
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-[10px] text-[#8d9cb8] tabular w-4">
                                #{idx + 1}
                              </span>
                              <GemSvgIcon elem={g.elem} specId={g.specId} size={18} />
                              <span className="text-[11px] font-bold text-[#edf2ff] truncate">
                                {st.name}
                              </span>
                            </div>
                            <span className="text-[11px] font-bold text-[#ffe599] tabular">
                              {fmtNum(g.dmg)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </aside>
        )}
      </div>

      {/* === LIVE WORLD CAMERA TOUR TITLE OVERLAY === */}
      {!started && (
        <div className="title-overlay">
          <div className="flex flex-col items-center text-center gap-2 mt-2">
            <PrismCrestLogo size={74} />
            <h1 className="title-heading">棱镜霸权 3D</h1>
            <div className="px-4 py-1 rounded-full bg-[#070f1a]/75 border border-[#e6be70]/35 text-xs sm:text-sm font-bold tracking-[0.26em] text-[#ccf4ff] uppercase shadow-lg">
              星辉圣城 · 无尽围攻
            </div>
          </div>

          <div className="flex flex-col items-center gap-2.5 w-full max-w-4xl px-3">
            {/* Starting Map Selector (Random by default + 5 live-previewable maps) */}
            <div className="w-full rounded-xl bg-[#070f1d]/82 border border-[#7ce8ff]/30 p-2.5 backdrop-blur-md shadow-xl">
              <div className="flex items-center justify-between text-[11px] font-bold text-[#9ff4ff] px-1 mb-1.5">
                <span>选择开局地图格局（默认每局随机抽取）</span>
                <span className="text-[10px] font-normal text-[#9eb4d8]">
                  {pickedMap === 'random'
                    ? `🎲 随机地图（当前预览：${MAPS[S.mapId].icon}${MAPS[S.mapId].name}）`
                    : `${MAPS[pickedMap].icon} ${MAPS[pickedMap].name} · ${MAPS[pickedMap].short}`}
                </span>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                {( ['random', ...MAP_IDS] as MapChoice[] ).map(mc => {
                  const isRnd = mc === 'random';
                  const active = pickedMap === mc;
                  const col = isRnd ? '#7df7c8' : MAPS[mc].col;
                  return (
                    <button
                      key={mc}
                      type="button"
                      className="text-left rounded-lg px-2 py-1.5 border transition cursor-pointer flex flex-col gap-0.5"
                      style={{
                        background: active ? 'rgba(22,42,68,0.94)' : 'rgba(10,16,32,0.75)',
                        borderColor: active ? col : 'rgba(154,174,214,0.22)',
                        boxShadow: active ? `0 0 10px ${col}44` : undefined,
                      }}
                      title={isRnd ? '每次开局随机抽取 5 套战术地图之一' : MAPS[mc].brief}
                      onClick={() => {
                        setPickedMap(mc);
                        initGame(S, S.diff, pickedGuardian, mc);
                        sync();
                      }}
                    >
                      <div className="flex items-center justify-between gap-1 text-[11px] font-extrabold" style={{ color: col }}>
                        <span>{isRnd ? '🎲 随机地图' : `${MAPS[mc].icon} ${MAPS[mc].name}`}</span>
                      </div>
                      <div className="text-[9.5px] text-[#b4c5e4] leading-tight truncate">
                        {isRnd ? '5 套地图随机' : MAPS[mc].short}
                      </div>
                    </button>
                  );
                })}
              </div>
              <div className="text-[10px] text-[#b8cae8] px-1 mt-1.5">
                {pickedMap === 'random'
                  ? '每局自动在 5 套不同路径与地形格局中随机抽取；再点一次「随机地图」可实时切换背景预览。'
                  : MAPS[pickedMap].brief}
              </div>
            </div>

            {/* Starting Guardian Selector */}
            <div className="w-full rounded-xl bg-[#070f1d]/82 border border-[#e6be70]/30 p-2.5 backdrop-blur-md shadow-xl">
              <div className="flex items-center justify-between text-[11px] font-bold text-[#ffe599] px-1 mb-2">
                <span>选择开局守护灵（不同玩法规则与构筑流派）</span>
                <span className="text-[10px] font-normal text-[#9eb4d8]">
                  已选：{GUARDIANS[pickedGuardian].icon} {GUARDIANS[pickedGuardian].name}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                {GUARDIAN_IDS.map(gid => {
                  const g = GUARDIANS[gid];
                  const active = pickedGuardian === gid;
                  return (
                    <button
                      key={gid}
                      type="button"
                      className="text-left rounded-lg p-2 border transition cursor-pointer flex flex-col gap-0.5"
                      style={{
                        background: active ? 'rgba(26,42,74,0.92)' : 'rgba(10,16,32,0.75)',
                        borderColor: active ? g.col : 'rgba(154,174,214,0.22)',
                        boxShadow: active ? `0 0 12px ${g.col}44` : undefined,
                      }}
                      onClick={() => setPickedGuardian(gid)}
                    >
                      <div className="flex items-center justify-between gap-1 text-xs font-extrabold" style={{ color: g.col }}>
                        <span>{g.icon} {g.name}</span>
                        {active && <span className="text-[9px] px-1 rounded bg-white/15 text-white">已选</span>}
                      </div>
                      <div className="text-[10px] text-[#8ef7ce] leading-snug">{g.perk}</div>
                      <div className="text-[9.5px] text-[#ffadbb]/90 leading-snug">{g.tradeoff}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {saveError && <p role="alert" className="text-rose-200">无法安全备份或读取进度，原存档已保留。请检查浏览器存储空间后重试。</p>}
            {saveMeta ? (
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  data-continue="true"
                  className="title-cta"
                  onClick={handleContinueSave}
                >
                  继续上次征程（第 {saveMeta.wave} 波{saveMeta.mapName ? ` · ${saveMeta.mapName}` : ''} · {saveMeta.diffName}）
                </button>
                <button
                  type="button"
                  data-start="true"
                  className="title-cta-secondary"
                  onClick={handleStartGame}
                >
                  以「{GUARDIANS[pickedGuardian].name}」开新局
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-start="true"
                className="title-cta"
                onClick={handleStartGame}
              >
                开启圣坛防线
              </button>
            )}
            <div className="px-3.5 py-1 rounded-full bg-[#070e19]/75 border border-[#567486]/40 text-xs text-[#dce9ff] tracking-wider shadow text-center">
              5 套随机地图 · 动态高台地形改造 · 4 大守护灵 · 波次赏金契约 · 首领专属技 · 时空奇点
            </div>
          </div>
        </div>
      )}

      {/* === PAUSE MODAL === */}
      {started && S.run.offers.length > 0 && <BlessingDraft S={S} sync={sync} />}

      {started && S.paused && S.phase !== 'VICTORY' && S.phase !== 'DEFEAT' && (
        <div className="modal-backdrop">
          <div className="modal-card text-center">
            <Shield className="w-10 h-10 text-[#f0c96e] mx-auto mb-2" />
            <h2 className="text-xl font-extrabold text-[#fff0be] mb-1">圣坛已暂停</h2>
            <p className="text-xs text-[#9aa7c4] mb-5">
              {MAPS[S.mapId].icon} {MAPS[S.mapId].name} · {activeGuard.icon} {activeGuard.name} · 当前第 {S.wave} 波 · 迷宫 {S.route?.steps || 0} 步 · 累计输出 {fmtNum(S.totalDmg)}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                className="btn-ui btn-gold px-5 py-2 text-sm"
                onClick={() => {
                  S.paused = false;
                  sync();
                }}
              >
                继续战斗 (Space)
              </button>
              <button
                type="button"
                className="btn-ui px-4 py-2 text-sm"
                onClick={() => {
                  initGame(S, S.diff, S.run.guardian, pickedMap);
                  sync();
                }}
              >
                重新开局
              </button>
              <button
                type="button"
                className="btn-ui px-4 py-2 text-sm"
                onClick={() => {
                  S.paused = false;
                  setPickedGuardian(S.run.guardian);
                  setStarted(false);
                }}
              >
                更换地图/守护灵
              </button>
            </div>
          </div>
        </div>
      )}

      {/* === VICTORY / DEFEAT MODAL === */}
      {started && (S.phase === 'VICTORY' || S.phase === 'DEFEAT') && S.endSnapshot && (
        <div className="modal-backdrop">
          <div className="modal-card text-center">
            <div className="text-3xl mb-2">{S.endSnapshot.win ? '👑' : '💀'}</div>
            <h2 className="text-2xl font-extrabold text-[#fff0be] mb-1">
              {S.endSnapshot.win ? '浮空圣坛全胜通关！' : '圣坛防线失守'}
            </h2>
            <p className="text-xs text-[#9aa7c4] mb-4">
              {MAPS[S.mapId].icon} {MAPS[S.mapId].name} ·{' '}
              {S.endSnapshot.guardianName ? `守护灵：${S.endSnapshot.guardianName} · ` : ''}
              难度：{S.endSnapshot.diffName} · 抵达第 {S.endSnapshot.wave} 波 · 最长迷宫{' '}
              {S.endSnapshot.maxSteps} 步
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs text-left bg-[#0b101e] rounded-lg p-3 mb-5 tabular">
              <div>
                累计总伤：<span className="text-[#ffe599] font-bold">{fmtNum(S.endSnapshot.totalDmg)}</span>
              </div>
              <div>
                累计灵金：<span className="text-[#79f2c8] font-bold">{fmtNum(S.endSnapshot.earnedGold)}</span>
              </div>
              <div>
                采矿规模：<span className="text-white font-bold">{S.endSnapshot.miners}矿 / Lv.{S.endSnapshot.minerEffLv}</span>
              </div>
              <div>
                全场 MVP：<span className="text-[#d49eff] font-bold">{S.endSnapshot.topTowerName}</span>
              </div>
              <div className="col-span-2 text-[11px] text-[#9aa7c4]">
                神塔战绩：传奇 {S.endSnapshot.legCount} · 神话 {S.endSnapshot.mythCount} · 永恒{' '}
                {S.endSnapshot.eternalCount} · 不朽 {S.endSnapshot.immortalCount}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {S.endSnapshot.win && (
                <button
                  type="button"
                  className="btn-ui btn-gold px-5 py-2 text-sm"
                  onClick={() => {
                    enterEndless(S);
                    sync();
                  }}
                >
                  🌌 踏入无尽圣域 (W21~100+)
                </button>
              )}
              <button
                type="button"
                className="btn-ui px-5 py-2 text-sm"
                onClick={() => {
                  initGame(S, S.diff, S.run.guardian, pickedMap);
                  sync();
                }}
              >
                开启新战局
              </button>
              <button
                type="button"
                className="btn-ui px-4 py-2 text-sm"
                onClick={() => {
                  setPickedGuardian(S.run.guardian);
                  setStarted(false);
                }}
              >
                更换地图/守护灵
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
