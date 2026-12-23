import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { gridToWorldX, gridToWorldZ } from '../data/constants';
import { getWaveSpec } from '../data/waves';
import { previewCell, type GameState } from '../sim/state';
import { stepSim } from '../sim/combat';
import { detectSoftwareGl, MaterialPool } from './materials';
import { FloatingIsland } from './island';
import { CrystalTowerManager } from './crystals';
import { InstancedEntities } from './entities';
import { VfxRenderer } from './vfx';
import { BoardPicker3D } from './picker';

export type CameraMode = 'diorama' | 'topdown';
export type QualityMode = 'ultra' | 'smooth';

export interface EngineCallbacks {
  onCellClick: (cell: number) => void;
  onCancelForge: () => void;
  onHudSync: () => void;
}

const DIORAMA_POS = new THREE.Vector3(-4.2, 27.2, 29.8);
const DIORAMA_TARGET = new THREE.Vector3(-3.0, -1.6, 1.2);

const TOPDOWN_POS = new THREE.Vector3(-1.4, 39.8, 2.8);
const TOPDOWN_TARGET = new THREE.Vector3(-1.4, 0, 0);

const SKY_THEMES = {
  normal: {
    bg: new THREE.Color('#0c1226'),
    fog: new THREE.Color('#101933'),
    key: new THREE.Color('#dbeaff'),
    rim: new THREE.Color('#f7c06a'),
  },
  fly: {
    bg: new THREE.Color('#0a1b2c'),
    fog: new THREE.Color('#112a40'),
    key: new THREE.Color('#b8f0ff'),
    rim: new THREE.Color('#5ce4ff'),
  },
  boss: {
    bg: new THREE.Color('#210a13'),
    fog: new THREE.Color('#2b0e19'),
    key: new THREE.Color('#ffd0c4'),
    rim: new THREE.Color('#ff4066'),
  },
};

export class PrismEngine {
  readonly isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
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
  private quality: QualityMode = 'ultra';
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

  private disposed = false;
  private rafId = 0;
  private softTimer = 0;
  private lastTs = 0;
  private hudAcc = 0;
  private hoverThrottle = 0;
  private downX = 0;
  private downY = 0;
  private downBtn = -1;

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
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);

    // 2. Scene, Sky/Fog, Studio IBL Environment (RoomEnvironment)
    this.scene = new THREE.Scene();
    this.scene.background = SKY_THEMES.normal.bg.clone();
    this.scene.fog = new THREE.FogExp2(SKY_THEMES.normal.fog.getHex(), 0.0115);

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;

    // 3. Camera & OrbitControls (Right-drag rotate, Wheel zoom, Middle-drag pan, Left-click board interact)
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
    this.controls.addEventListener('start', () => {
      this.transitioningCam = false;
    });

    // 4. Lighting
    this.hemiLight = new THREE.HemisphereLight(0x9ec4ff, 0x261d3a, 0.85);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xdbeaff, 1.9);
    this.keyLight.position.set(16, 28, 18);
    if (!this.isSoftwareGl) {
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(1024, 1024);
      this.keyLight.shadow.camera.left = -22;
      this.keyLight.shadow.camera.right = 18;
      this.keyLight.shadow.camera.top = 18;
      this.keyLight.shadow.camera.bottom = -18;
      this.keyLight.shadow.camera.near = 4;
      this.keyLight.shadow.camera.far = 70;
      this.keyLight.shadow.bias = -0.0005;
    }
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0xf7c06a, 1.25);
    this.rimLight.position.set(-20, 14, -18);
    this.scene.add(this.rimLight);

    // 5. Postprocessing (selective high-threshold Bloom on GPU Ultra mode only)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.38, 0.42, 1.05);
      this.composer.addPass(this.bloomPass);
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

    // 7. Resize & Pointer Input
    this.resize(w, h);
    this.resizeObs = new ResizeObserver(entries => {
      for (const e of entries) {
        const cw = Math.max(200, Math.floor(e.contentRect.width));
        const ch = Math.max(160, Math.floor(e.contentRect.height));
        this.resize(cw, ch);
      }
    });
    this.resizeObs.observe(container);

    this.bindPointerEvents();
    this.startLoop();
  }

  private bindPointerEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('pointerleave', this.onPointerLeave);
  }

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.downX = e.clientX;
    this.downY = e.clientY;
    this.downBtn = e.button;
  };

  private onPointerMove = (e: PointerEvent): void => {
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
    if (this.isTitleMode) return;
    const moved = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
    if (this.downBtn === 2 && moved < 6 && this.state.forgeMode) {
      this.callbacks.onCancelForge();
      return;
    }
    if (this.downBtn === 0 && moved < 7) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      const cell = this.picker.pickCell(e.clientX, e.clientY, rect, this.camera);
      if (cell >= 0) {
        this.callbacks.onCellClick(cell);
      }
    }
    this.downBtn = -1;
  };

  private onPointerLeave = (): void => {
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
    if (!this.isSoftwareGl) {
      this.renderer.setPixelRatio(
        mode === 'ultra' ? Math.min(window.devicePixelRatio || 1, 2) : 1,
      );
      this.renderer.shadowMap.enabled = mode === 'ultra';
    }
  }

  getQuality(): QualityMode {
    return this.quality;
  }

  getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  private resize(w: number, h: number): void {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    if (this.composer) this.composer.setSize(w, h);
    if (this.bloomPass) this.bloomPass.setSize(w, h);
    const dpr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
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
      this.softTimer = window.setTimeout(next, 80);
    };
    this.softTimer = window.setTimeout(poll, 16);
  }

  private startLoop(): void {
    this.lastTs = performance.now();
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTs) / 1000));
      this.lastTs = now;

      this.frameStep(rawDt);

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

  private frameStep(rawDt: number): void {
    const S = this.state;
    let stateChanged = false;

    // 1. Step pure simulation (with fixed sub-steps at 2x/3x/5x speed!)
    if (!S.paused && !this.isTitleMode) {
      const totalSimDt = rawDt * S.speed;
      const subSteps = S.speed >= 5 ? 4 : S.speed >= 3 ? 3 : S.speed >= 2 ? 2 : 1;
      const subDt = totalSimDt / subSteps;
      for (let i = 0; i < subSteps; i++) {
        if (stepSim(S, subDt)) stateChanged = true;
      }
    } else {
      S.time += rawDt;
    }

    // 2. Dynamic Wave Sky / Atmosphere Theme
    const waveSpec = getWaveSpec(S.wave);
    const waveTheme: 'normal' | 'fly' | 'boss' = waveSpec.boss
      ? 'boss'
      : waveSpec.fly
        ? 'fly'
        : 'normal';
    const theme = SKY_THEMES[waveTheme];
    const lerpK = Math.min(1, rawDt * 2.2);
    (this.scene.background as THREE.Color).lerp(theme.bg, lerpK);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.lerp(theme.fog, lerpK);
      const targetDensity = waveTheme === 'boss' ? 0.0135 : 0.011;
      this.scene.fog.density += (targetDensity - this.scene.fog.density) * lerpK;
    }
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
      // Check for newly triggered Immortal/Eternal fusion dramatic camera focus
      if (S.cameraFocusEvent) {
        const ev = S.cameraFocusEvent;
        S.cameraFocusEvent = null;
        this.focusActive = true;
        this.focusTimer = 0;
        this.focusDuration = ev.duration;
        this.focusSavedPos.copy(this.camera.position);
        this.focusSavedTarget.copy(this.controls.target);
        this.focusGoalTarget.set(gridToWorldX(ev.u), 1.2, gridToWorldZ(ev.v));
        const offset = new THREE.Vector3()
          .subVectors(this.camera.position, this.controls.target)
          .multiplyScalar(ev.zoomScale);
        this.focusGoalPos.copy(this.focusGoalTarget).add(offset);
      }

      if (this.focusActive) {
        this.focusTimer += rawDt;
        const p = Math.min(1, this.focusTimer / this.focusDuration);
        // Smooth bell curve: zoom in fast during first 35%, hold, ease back during last 40%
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
          this.camera.position.distanceTo(this.desiredPos) < 0.08 &&
          this.controls.target.distanceTo(this.desiredTarget) < 0.08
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
      const mag = S.shake * 0.032;
      shakeOffX = (Math.random() - 0.5) * mag;
      shakeOffY = (Math.random() - 0.5) * mag;
      this.camera.position.x += shakeOffX;
      this.camera.position.y += shakeOffY;
    }

    // 4. Update all 3D subsystems
    this.island.update(S.time, rawDt, S.minerEffLv, waveTheme);
    this.entities.update(S, S.time);
    this.towers.syncAndAnimate(S, S.time, rawDt);
    this.vfx.update(S, S.time, waveTheme === 'fly');
    if (!this.isTitleMode) {
      this.picker.update(S, S.time);
    }

    // 5. Render 3D scene (Composer Bloom on GPU Ultra, direct render on Smooth / Software GL)
    if (this.composer && this.quality === 'ultra' && !this.isSoftwareGl) {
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

    // 7. Throttled React HUD sync (~8 Hz during active combat or immediately on phase transitions)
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
    dom.removeEventListener('pointerleave', this.onPointerLeave);

    this.controls.dispose();
    this.island.dispose();
    this.towers.dispose();
    this.entities.dispose();
    this.vfx.dispose();
    this.picker.dispose();
    this.mats.dispose();
    this.envRT.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    if (dom.parentElement) dom.parentElement.removeChild(dom);
  }
}
