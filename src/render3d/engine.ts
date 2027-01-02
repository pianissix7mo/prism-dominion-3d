import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { gridToWorldX, gridToWorldZ } from '../data/constants';
import { getWaveSpec } from '../data/waves';
import { previewCell, type GameState } from '../sim/state';
import { stepSim } from '../sim/combat';
import { createJewelBoxScene, detectSoftwareGl, MaterialPool } from './materials';
import { FloatingIsland, type SkyThemeId } from './island';
import { CrystalTowerManager } from './crystals';
import { InstancedEntities } from './entities';
import { VfxRenderer } from './vfx';
import { BoardPicker3D } from './picker';
import { TouchTapTracker } from './touch-tap';

export type CameraMode = 'diorama' | 'topdown';
export type QualityMode = 'high' | 'medium' | 'low';

export interface PerfStats {
  fps: number;
  drawCalls: number;
  triangles: number;
}

export interface EngineCallbacks {
  onCellClick: (cell: number) => void;
  onCancelForge: () => void;
  onHudSync: () => void;
  onContextLost?: (lost: boolean) => void;
  onPerfUpdate?: (stats: PerfStats) => void;
}

const FIXED_SIM_DT = 1 / 60;
const MAX_SUB_STEPS = 8;

const DIORAMA_POS = new THREE.Vector3(-2.15, 28.5, 31.5);
const DIORAMA_TARGET = new THREE.Vector3(-2.15, -1.0, 1.2);

const TOPDOWN_POS = new THREE.Vector3(-1.4, 39.8, 2.8);
const TOPDOWN_TARGET = new THREE.Vector3(-1.4, 0, 0);

const SKY_THEMES: Record<
  SkyThemeId,
  {
    bg: THREE.Color;
    fog: THREE.Color;
    hemiSky: THREE.Color;
    hemiGround: THREE.Color;
    key: THREE.Color;
    rim: THREE.Color;
    fogDensity: number;
  }
> = {
  normal: {
    bg: new THREE.Color('#0c1226'),
    fog: new THREE.Color('#101933'),
    hemiSky: new THREE.Color('#9ec4ff'),
    hemiGround: new THREE.Color('#261d3a'),
    key: new THREE.Color('#dbeaff'),
    rim: new THREE.Color('#f7c06a'),
    fogDensity: 0.011,
  },
  fly: {
    bg: new THREE.Color('#0a1b2c'),
    fog: new THREE.Color('#112a40'),
    hemiSky: new THREE.Color('#a4ecff'),
    hemiGround: new THREE.Color('#1d2c3f'),
    key: new THREE.Color('#c2f2ff'),
    rim: new THREE.Color('#5ce4ff'),
    fogDensity: 0.0108,
  },
  boss: {
    bg: new THREE.Color('#210a13'),
    fog: new THREE.Color('#2b0e19'),
    hemiSky: new THREE.Color('#ffb5c4'),
    hemiGround: new THREE.Color('#301420'),
    key: new THREE.Color('#ffe0d6'),
    rim: new THREE.Color('#ff4066'),
    fogDensity: 0.0128,
  },
  frost: {
    bg: new THREE.Color('#0b1a2d'),
    fog: new THREE.Color('#122942'),
    hemiSky: new THREE.Color('#b6ecff'),
    hemiGround: new THREE.Color('#1d2b44'),
    key: new THREE.Color('#ddf7ff'),
    rim: new THREE.Color('#7ee8ff'),
    fogDensity: 0.0118,
  },
  void: {
    bg: new THREE.Color('#140b24'),
    fog: new THREE.Color('#1c1033'),
    hemiSky: new THREE.Color('#cbb2ff'),
    hemiGround: new THREE.Color('#241538'),
    key: new THREE.Color('#e8dcff'),
    rim: new THREE.Color('#b46cff'),
    fogDensity: 0.0124,
  },
};

export function checkWebGLSupport(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export class PrismEngine {
  readonly isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private composer: EffectComposer | null = null;
  private outputPass: OutputPass | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private renderScale = 1;
  private sampleTime = 0;
  private sampleFrames = 0;
  private stableWindows = 0;
  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget;

  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;

  private mats: MaterialPool;
  private island: FloatingIsland;
  private towers: CrystalTowerManager;
  private entities: InstancedEntities;
  private vfx: VfxRenderer;
  private picker: BoardPicker3D;

  private container: HTMLElement;
  private overlayCanvas: HTMLCanvasElement;
  private overlayCtx: CanvasRenderingContext2D;
  private resizeObs: ResizeObserver;

  private state: GameState;
  private callbacks: EngineCallbacks;

  private isTitleMode = true;
  private cameraMode: CameraMode = 'diorama';
  private quality: QualityMode = 'high';
  private transitioningCam = false;
  private desiredPos = DIORAMA_POS.clone();
  private desiredTarget = DIORAMA_TARGET.clone();

  // Immortal/Eternal fusion dramatic camera zoom closeup
  private focusActive = false;
  private focusTimer = 0;
  private focusDuration = 1.25;
  private focusSavedPos = new THREE.Vector3();
  private focusSavedTarget = new THREE.Vector3();
  private focusGoalPos = new THREE.Vector3();
  private focusGoalTarget = new THREE.Vector3();
  private tmpOffset = new THREE.Vector3();

  // Fixed-timestep simulation accumulator + context loss + perf telemetry
  private simAcc = 0;
  private contextLost = false;
  private perfEnabled = false;
  private perfFrames = 0;
  private perfAcc = 0;
  private lastPerf: PerfStats = { fps: 60, drawCalls: 0, triangles: 0 };

  private disposed = false;
  private rafId = 0;
  private softTimer = 0;
  private lastTs = 0;
  private hudAcc = 0;
  private hoverThrottle = 0;
  private downX = 0;
  private downY = 0;
  private downBtn = -1;
  private touchTap = new TouchTapTracker();

  constructor(
    container: HTMLElement,
    overlayCanvas: HTMLCanvasElement,
    state: GameState,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.overlayCanvas = overlayCanvas;
    this.overlayCtx = overlayCanvas.getContext('2d')!;
    this.state = state;
    this.callbacks = callbacks;

    // 1. Renderer & software WebGL detection
    const probeCanvas = document.createElement('canvas');
    const probeRenderer = new THREE.WebGLRenderer({
      canvas: probeCanvas,
      antialias: false,
      powerPreference: 'high-performance',
    });
    const isSoft = detectSoftwareGl(probeRenderer);
    probeRenderer.dispose();
    this.isSoftwareGl = isSoft;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.info.autoReset = false;
    this.renderer.transmissionResolutionScale = 0.5;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    // 2. Scene, Sky/Fog, High-Contrast Studio Jewel-Box IBL Environment
    this.scene = new THREE.Scene();
    this.scene.background = SKY_THEMES.normal.bg.clone();
    this.scene.fog = new THREE.FogExp2(SKY_THEMES.normal.fog.getHex(), SKY_THEMES.normal.fogDensity);

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    const jewelScene = createJewelBoxScene();
    this.envRT = this.pmrem.fromScene(jewelScene, 0.025);
    jewelScene.traverse(obj => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    });
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.88;

    // 3. Camera & OrbitControls (Desktop right-drag rotate, wheel zoom, mid-pan; Touch drag rotate & pinch zoom)
    const w = Math.max(320, container.clientWidth);
    const h = Math.max(240, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(38, w / h, 0.5, 190);
    this.camera.position.copy(DIORAMA_POS);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(DIORAMA_TARGET);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 12;
    this.controls.maxDistance = 54;
    this.controls.maxPolarAngle = Math.PI * 0.46;
    this.controls.minPolarAngle = 0.08;
    this.controls.mouseButtons = {
      LEFT: null as unknown as THREE.MOUSE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    this.controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    this.controls.addEventListener('start', () => {
      this.transitioningCam = false;
    });

    // 4. Three-Point Sanctuary Lighting (cool astral zenith, crisp key, warm gilded rim)
    this.hemiLight = new THREE.HemisphereLight(0xa8ceff, 0x2a1f3f, 0.96);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xe4f0ff, 2.05);
    this.keyLight.position.set(16, 29, 17);
    if (!this.isSoftwareGl) {
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(2048, 2048);
      this.keyLight.shadow.camera.left = -22;
      this.keyLight.shadow.camera.right = 18;
      this.keyLight.shadow.camera.top = 18;
      this.keyLight.shadow.camera.bottom = -18;
      this.keyLight.shadow.camera.near = 4;
      this.keyLight.shadow.camera.far = 70;
      this.keyLight.shadow.bias = -0.0004;
      this.keyLight.shadow.normalBias = 0.02;
    }
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0xfac46e, 1.4);
    this.rimLight.position.set(-20, 15, -18);
    this.scene.add(this.rimLight);

    // 5. Postprocessing (selective high-threshold Bloom on GPU High mode only — never washes out board)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.24, 0.42, 1.06);
      this.composer.addPass(this.bloomPass);
      // Convert the linear HDR composite to display space exactly once.
      this.outputPass = new OutputPass();
      this.composer.addPass(this.outputPass);
    }

    // 6. Scene Subsystems
    this.mats = new MaterialPool(this.isSoftwareGl);
    this.island = new FloatingIsland(this.mats);
    this.towers = new CrystalTowerManager(this.mats);
    this.entities = new InstancedEntities(this.mats);
    this.vfx = new VfxRenderer(this.mats);
    this.picker = new BoardPicker3D();

    this.scene.add(
      this.island.group,
      this.entities.group,
      this.towers.group,
      this.vfx.group,
      this.picker.group,
    );

    // 7. Resize, Context Loss & Pointer Input
    this.resize(w, h);
    this.resizeObs = new ResizeObserver(entries => {
      for (const e of entries) {
        const cw = Math.max(200, Math.floor(e.contentRect.width));
        const ch = Math.max(160, Math.floor(e.contentRect.height));
        this.resize(cw, ch);
      }
    });
    this.resizeObs.observe(container);

    this.bindEvents();
    this.startLoop();
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('pointercancel', this.onPointerCancel);
    dom.addEventListener('lostpointercapture', this.onPointerCancel);
    dom.addEventListener('pointerleave', this.onPointerLeave);
    dom.addEventListener('webglcontextlost', this.onWebglContextLost);
    dom.addEventListener('webglcontextrestored', this.onWebglContextRestored);
  }

  private onWebglContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    this.callbacks.onContextLost?.(true);
  };

  private onWebglContextRestored = (): void => {
    this.contextLost = false;
    this.lastTs = performance.now();
    this.simAcc = 0;
    this.callbacks.onContextLost?.(false);
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      this.touchTap.down(e);
      return;
    }
    this.downX = e.clientX;
    this.downY = e.clientY;
    this.downBtn = e.button;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') this.touchTap.move(e);
    if (this.isTitleMode) return;
    const now = performance.now();
    if (now - this.hoverThrottle < 22) return;
    this.hoverThrottle = now;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const cell = this.picker.pickCell(e.clientX, e.clientY, rect, this.camera);
    if (cell !== this.state.hoverCell) {
      this.state.hoverCell = cell;
      if (cell >= 0 && (this.state.phase === 'PLACE' || this.state.forgeMode)) {
        this.state.hoverPreview = previewCell(this.state, cell, !!this.state.forgeMode);
      } else {
        this.state.hoverPreview = null;
      }
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') {
      const tap = this.touchTap.up(e);
      if (!this.isTitleMode && tap) this.clickBoard(e);
      return;
    }
    const button = this.downBtn;
    this.downBtn = -1;
    if (this.isTitleMode) return;
    const moved = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
    if (button === 2 && moved < 6 && (this.state.forgeMode || this.state.swapMode >= 0 || this.state.terraformMode)) {
      this.callbacks.onCancelForge();
      return;
    }
    if (button === 0 && moved < 7) this.clickBoard(e);
  };

  private clickBoard(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const cell = this.picker.pickCell(e.clientX, e.clientY, rect, this.camera);
    if (cell >= 0) this.callbacks.onCellClick(cell);
  }

  private onPointerCancel = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') this.touchTap.cancel(e);
    else this.downBtn = -1;
  };

  private onPointerLeave = (e: PointerEvent): void => {
    if (e.pointerType === 'touch') this.touchTap.cancel(e);
    this.state.hoverCell = -1;
    this.state.hoverPreview = null;
  };

  setTitleMode(active: boolean): void {
    this.isTitleMode = active;
    if (!active) {
      this.setCameraMode('diorama');
    }
  }

  setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.transitioningCam = true;
    if (mode === 'topdown') {
      this.desiredPos.copy(TOPDOWN_POS);
      this.desiredTarget.copy(TOPDOWN_TARGET);
    } else {
      this.desiredPos.copy(DIORAMA_POS);
      this.desiredTarget.copy(DIORAMA_TARGET);
    }
    if (this.isSoftwareGl) {
      this.camera.position.copy(this.desiredPos);
      this.controls.target.copy(this.desiredTarget);
      this.transitioningCam = false;
      this.controls.update();
    }
  }

  toggleTopDown(): CameraMode {
    const next: CameraMode = this.cameraMode === 'topdown' ? 'diorama' : 'topdown';
    this.setCameraMode(next);
    return next;
  }

  resetCamera(): void {
    this.setCameraMode('diorama');
  }

  setQuality(mode: QualityMode): void {
    this.quality = mode;
    this.mats.setRefraction(mode !== 'low');
    this.renderScale = 1;
    this.stableWindows = this.sampleFrames = this.sampleTime = 0;
    this.renderer.transmissionResolutionScale = mode === 'high' ? 0.5 : 0.25;
    if (!this.isSoftwareGl) {
      const shadows = mode !== 'low';
      this.renderer.shadowMap.enabled = shadows;
      this.keyLight.castShadow = shadows;
      this.renderer.shadowMap.needsUpdate = true;
    }
    this.island.setParticleDensity(mode === 'high' ? 1.0 : mode === 'medium' ? 0.55 : 0.25);
    const w = Math.max(200, this.container.clientWidth);
    const h = Math.max(160, this.container.clientHeight);
    this.resize(w, h);
  }

  setPerfMonitor(enabled: boolean): void {
    this.perfEnabled = enabled;
    this.perfFrames = 0;
    this.perfAcc = 0;
  }

  getPerfStats(): PerfStats {
    return this.lastPerf;
  }

  getQuality(): QualityMode {
    return this.quality;
  }

  getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  // Keep HUD text at native resolution even when the 3D scene is expensive.
  private resizeScene(w: number, h: number): void {
    const cap = this.quality === 'high' ? 1.75 : this.quality === 'medium' ? 1.25 : 1;
    const native = Math.min(window.devicePixelRatio || 1, cap);
    const softwareRatio = this.quality === 'high' ? 1 : this.quality === 'medium' ? 0.85 : 0.7;
    const ratio = this.isSoftwareGl ? softwareRatio : native * this.renderScale;
    this.renderer.setDrawingBufferSize(w, h, ratio);
    // Composer was constructed at pixel ratio 1. Supply physical sizes, including bloom.
    if (this.composer && this.quality === 'high') {
      this.composer.setSize(Math.floor(w * ratio), Math.floor(h * ratio));
    }
  }

  private adaptResolution(elapsed: number): void {
    if (this.isSoftwareGl || document.hidden || elapsed > 0.25) return;
    this.sampleFrames++;
    this.sampleTime += elapsed;
    if (this.sampleTime < 1.5) return;
    const fps = this.sampleFrames / this.sampleTime;
    this.sampleFrames = this.sampleTime = 0;
    // Recover slowly to avoid oscillation around the frame budget.
    this.stableWindows = fps >= 56 ? this.stableWindows + 1 : 0;
    const next = fps < 42 ? Math.max(0.7, this.renderScale - 0.15)
      : this.stableWindows >= 3 ? Math.min(1, this.renderScale + 0.15) : this.renderScale;
    if (next === this.renderScale) return;
    this.stableWindows = 0;
    this.renderScale = next;
    this.resizeScene(Math.max(200, this.container.clientWidth), Math.max(160, this.container.clientHeight));
  }

  private resize(w: number, h: number): void {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.resizeScene(w, h);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.overlayCanvas.width = Math.floor(w * dpr);
    this.overlayCanvas.height = Math.floor(h * dpr);
    this.overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private afterDraw(next: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    if (!sync) {
      this.softTimer = window.setTimeout(next, 80);
      return;
    }
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      if (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) {
        this.softTimer = window.setTimeout(poll, 16);
        return;
      }
      gl.deleteSync(sync);
      this.rafId = requestAnimationFrame(next);
    };
    this.softTimer = window.setTimeout(poll, 16);
  }

  private startLoop(): void {
    this.lastTs = performance.now();
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const elapsed = Math.max(0.001, (now - this.lastTs) / 1000);
      this.lastTs = now;

      if (!this.contextLost) {
        this.adaptResolution(elapsed);
        this.frameStep(Math.min(0.05, elapsed), elapsed);
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.rafId = requestAnimationFrame(tick);
      }
    };
    if (this.isSoftwareGl) {
      this.softTimer = window.setTimeout(tick, 16);
    } else {
      this.rafId = requestAnimationFrame(tick);
    }
  }

  private resolveSkyTheme(wave: number, isBoss: boolean, isFly: boolean): SkyThemeId {
    if (isBoss) return 'boss';
    if (isFly) return 'fly';
    if (wave >= 50 && wave % 10 >= 5) return 'void';
    if (wave >= 25 && wave % 10 >= 6) return 'frost';
    return 'normal';
  }

  private frameStep(rawDt: number, elapsed: number): void {
    const S = this.state;
    let stateChanged = false;

    // 1. Fixed-timestep sub-stepping (prevents projectile tunneling / teleporting at 2x/3x/5x or tab resume)
    if (!S.paused && !this.isTitleMode) {
      this.simAcc = Math.min(this.simAcc + rawDt * S.speed, FIXED_SIM_DT * MAX_SUB_STEPS);
      let steps = 0;
      while (this.simAcc >= FIXED_SIM_DT && steps < MAX_SUB_STEPS) {
        if (stepSim(S, FIXED_SIM_DT)) stateChanged = true;
        this.simAcc -= FIXED_SIM_DT;
        steps++;
      }
    } else {
      this.simAcc = 0;
      S.time += rawDt;
    }

    // 2. Dynamic Wave Sky / Atmosphere Theme (smooth exponential interpolation)
    const waveSpec = getWaveSpec(S.wave);
    const waveTheme = this.resolveSkyTheme(S.wave, !!waveSpec.boss, !!waveSpec.fly);
    const theme = SKY_THEMES[waveTheme];
    const lerpK = 1 - Math.exp(-2.2 * rawDt);
    (this.scene.background as THREE.Color).lerp(theme.bg, lerpK);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.lerp(theme.fog, lerpK);
      this.scene.fog.density += (theme.fogDensity - this.scene.fog.density) * lerpK;
    }
    this.hemiLight.color.lerp(theme.hemiSky, lerpK);
    this.hemiLight.groundColor.lerp(theme.hemiGround, lerpK);
    this.keyLight.color.lerp(theme.key, lerpK);
    this.rimLight.color.lerp(theme.rim, lerpK);

    // 3. Camera updates (Title Tour / Immortal Fusion Closeup / Smooth Presets / Screen Shake)
    if (this.isTitleMode) {
      const ang = -0.24 + Math.sin(S.time * 0.18) * 0.36;
      const radius = 33.5;
      this.camera.position.set(
        Math.sin(ang) * radius - 2.6,
        18.2 + Math.sin(S.time * 0.32) * 1.6,
        Math.cos(ang) * radius,
      );
      this.camera.lookAt(-2.4, -1.8, 0.8);
    } else {
      // Check for newly triggered Immortal/Eternal fusion dramatic camera focus (zero allocation)
      if (S.cameraFocusEvent) {
        const ev = S.cameraFocusEvent;
        S.cameraFocusEvent = null;
        this.focusActive = true;
        this.focusTimer = 0;
        this.focusDuration = ev.duration;
        this.focusSavedPos.copy(this.camera.position);
        this.focusSavedTarget.copy(this.controls.target);
        this.focusGoalTarget.set(gridToWorldX(ev.u), 1.2, gridToWorldZ(ev.v));
        this.tmpOffset
          .subVectors(this.camera.position, this.controls.target)
          .multiplyScalar(ev.zoomScale);
        this.focusGoalPos.copy(this.focusGoalTarget).add(this.tmpOffset);
      }

      if (this.focusActive) {
        this.focusTimer += rawDt;
        const p = Math.min(1, this.focusTimer / this.focusDuration);
        const weight = p < 0.35 ? p / 0.35 : p < 0.65 ? 1 : (1 - p) / 0.35;
        const smoothW = weight * weight * (3 - 2 * weight);
        this.camera.position.lerpVectors(this.focusSavedPos, this.focusGoalPos, smoothW);
        this.controls.target.lerpVectors(this.focusSavedTarget, this.focusGoalTarget, smoothW);
        if (p >= 1) this.focusActive = false;
      } else if (this.transitioningCam) {
        const k = 1 - Math.exp(-6.5 * rawDt);
        this.camera.position.lerp(this.desiredPos, k);
        this.controls.target.lerp(this.desiredTarget, k);
        if (
          this.camera.position.distanceToSquared(this.desiredPos) < 0.0064 &&
          this.controls.target.distanceToSquared(this.desiredTarget) < 0.0064
        ) {
          this.transitioningCam = false;
        }
      }
      this.controls.update();
    }

    // Apply subtle camera shake during Boss kills, Orbital Strike, or Immortal Fusion
    let shakeOffX = 0;
    let shakeOffY = 0;
    if (S.shake > 0.1 && !this.isTitleMode) {
      const mag = S.shake * 0.009;
      shakeOffX = (Math.random() - 0.5) * mag;
      shakeOffY = (Math.random() - 0.5) * mag;
      this.camera.position.x += shakeOffX;
      this.camera.position.y += shakeOffY;
    }

    // 4. Update all 3D subsystems
    const isDarkTheme = waveTheme === 'boss' || waveTheme === 'void';
    this.island.update(S.time, rawDt, S.minerEffLv, waveTheme, S.mapId);
    this.entities.update(S, S.time);
    this.towers.syncAndAnimate(S, S.time, rawDt);
    this.vfx.update(S, S.time, waveTheme === 'fly', isDarkTheme);
    if (!this.isTitleMode) {
      this.picker.update(S, S.time);
    }

    this.renderer.info.reset();
    // 5. Render 3D scene (Composer Bloom on GPU High, direct render on Medium/Low/Software GL)
    if (this.composer && this.quality === 'high' && !this.isSoftwareGl) {
      if (this.bloomPass) this.bloomPass.strength=.21*S.effects;
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (shakeOffX || shakeOffY) {
      this.camera.position.x -= shakeOffX;
      this.camera.position.y -= shakeOffY;
    }

    // 6. Render crisp 2D projected floating text & HP bars overlay
    if (!this.isTitleMode) {
      this.vfx.drawOverlay2D(
        this.overlayCtx,
        this.container.clientWidth,
        this.container.clientHeight,
        this.camera,
        S,
      );
    } else {
      this.overlayCtx.clearRect(0, 0, this.container.clientWidth, this.container.clientHeight);
    }

    // 7. Optional FPS / DrawCalls monitor (throttled to ~2.5Hz)
    if (this.perfEnabled) {
      this.perfFrames++;
      this.perfAcc += elapsed;
      if (this.perfAcc >= 0.4) {
        const info = this.renderer.info.render;
        this.lastPerf = {
          fps: Math.round(this.perfFrames / this.perfAcc),
          drawCalls: info.calls,
          triangles: info.triangles,
        };
        this.perfFrames = 0;
        this.perfAcc = 0;
        this.callbacks.onPerfUpdate?.(this.lastPerf);
      }
    }

    // 8. Throttled React HUD sync (~8 Hz during active combat or immediately on phase transitions)
    this.hudAcc += rawDt;
    if (stateChanged || (S.phase === 'COMBAT' && this.hudAcc >= 0.12)) {
      this.hudAcc = 0;
      this.callbacks.onHudSync();
    }
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    clearTimeout(this.softTimer);
    this.resizeObs.disconnect();

    const dom = this.renderer.domElement;
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('pointercancel', this.onPointerCancel);
    dom.removeEventListener('lostpointercapture', this.onPointerCancel);
    dom.removeEventListener('pointerleave', this.onPointerLeave);
    dom.removeEventListener('webglcontextlost', this.onWebglContextLost);
    dom.removeEventListener('webglcontextrestored', this.onWebglContextRestored);

    this.controls.dispose();
    this.island.dispose();
    this.towers.dispose();
    this.entities.dispose();
    this.vfx.dispose();
    this.picker.dispose();
    this.mats.dispose();
    this.outputPass?.dispose();
    this.bloomPass?.dispose();
    if (this.composer) this.composer.dispose();
    this.envRT.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    if (dom.parentElement) dom.parentElement.removeChild(dom);
  }
}
