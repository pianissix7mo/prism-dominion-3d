import * as THREE from 'three';
import { courtTextures } from './temple';

export function detectSoftwareGl(renderer: THREE.WebGLRenderer): boolean {
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const str = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(str);
  } catch {
    return false;
  }
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

// High-contrast studio jewel-box environment scene for PMREM reflection capture.
// Sharp bright light strips against deep sapphire shadow make flat crystal facets glint vividly.
export function createJewelBoxScene(): THREE.Scene {
  const env = new THREE.Scene();
  env.background = new THREE.Color('#091022');

  const panel = (
    w: number,
    h: number,
    pos: [number, number, number],
    look: [number, number, number],
    col: number,
    intensity: number,
  ) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(col).multiplyScalar(intensity),
        side: THREE.DoubleSide,
      }),
    );
    mesh.position.set(...pos);
    mesh.lookAt(...look);
    env.add(mesh);
  };

  // Crisp overhead diamond key softbox
  panel(18, 8, [4, 18, 6], [0, 0, 0], 0xffffff, 4.2);
  // Secondary narrow specular highlight strip for razor facet catchlights
  panel(22, 2.5, [-10, 14, 12], [0, 0, 0], 0xd8f3ff, 5.5);
  // Warm champagne-gold rim strip
  panel(16, 5, [-16, 8, -14], [0, 0, 0], 0xffd78a, 3.8);
  // Cool cyan fill strip
  panel(14, 5, [16, 7, -10], [0, 0, 0], 0x72e2ff, 2.8);
  // Subtle amethyst accent bounce from low rear
  panel(12, 4, [0, 3, -18], [0, 0, 0], 0xb288ff, 1.8);
  // Warm subtle floor bounce
  panel(28, 28, [0, -14, 0], [0, 0, 0], 0x1d2d42, 0.9);

  return env;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 10, 64, 64, 62);
  grad.addColorStop(0, 'rgba(3, 6, 14, 0.72)');
  grad.addColorStop(0.55, 'rgba(3, 6, 14, 0.36)');
  grad.addColorStop(1, 'rgba(3, 6, 14, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPortalGlyphTexture(glyph: string, hexColor: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);

  const grad = ctx.createRadialGradient(128, 128, 14, 128, 128, 120);
  grad.addColorStop(0, hexColor + 'a8');
  grad.addColorStop(0.52, hexColor + '3c');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(128, 128, 120, 0, Math.PI * 2);
  ctx.fill();

  // Outer arcane circle + ticks
  ctx.strokeStyle = hexColor;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(128, 128, 106, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(128, 128, 86, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(128 + Math.cos(a) * 86, 128 + Math.sin(a) * 86);
    ctx.lineTo(128 + Math.cos(a) * 106, 128 + Math.sin(a) * 106);
    ctx.stroke();
  }

  // Center crisp Chinese glyph
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = hexColor;
  ctx.shadowBlur = 8;
  ctx.font = 'bold 118px "Songti SC", "PingFang SC", "Microsoft YaHei", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(glyph, 128, 132);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class MaterialPool {
  readonly isSoftwareGl: boolean;
  private textures: THREE.Texture[] = [];
  private materials: THREE.Material[] = [];
  private crystalCache = new Map<string, THREE.MeshPhysicalMaterial>();
  private coreCache = new Map<string, THREE.MeshStandardMaterial>();

  readonly obsidianFloor: THREE.MeshStandardMaterial;
  readonly basaltWall: THREE.MeshStandardMaterial;
  readonly enemySurface: THREE.MeshStandardMaterial;
  readonly basaltCliff: THREE.MeshStandardMaterial;
  readonly gildedRim: THREE.MeshStandardMaterial;
  readonly darkBronze: THREE.MeshStandardMaterial;
  readonly bridgeStone: THREE.MeshStandardMaterial;
  readonly oreDarkGold: THREE.MeshStandardMaterial;
  readonly oreCyanSpirit: THREE.MeshPhysicalMaterial;
  readonly oreCosmicStar: THREE.MeshPhysicalMaterial;
  readonly pedestalStone: THREE.MeshStandardMaterial;
  readonly pedestalGold: THREE.MeshStandardMaterial;
  readonly ringBronze: THREE.MeshStandardMaterial;
  readonly ringSilver: THREE.MeshStandardMaterial;
  readonly ringGold: THREE.MeshStandardMaterial;
  readonly ringPlatinum: THREE.MeshStandardMaterial;
  readonly ringMythic: THREE.MeshStandardMaterial;
  readonly contactShadowTex: THREE.CanvasTexture;

  constructor(isSoftwareGl: boolean) {
    this.isSoftwareGl = isSoftwareGl;
    const court = courtTextures();
    this.textures.push(court.map, court.roughnessMap, court.bumpMap);
    this.contactShadowTex = createContactShadowTexture();
    this.textures.push(this.contactShadowTex);

    this.obsidianFloor = this.track(
      new THREE.MeshStandardMaterial({
        map: court.map,
        ...(isSoftwareGl
          ? { roughness: 0.56 }
          : { roughnessMap: court.roughnessMap, bumpMap: court.bumpMap, bumpScale: 0.055, roughness: 0.9 }),
        metalness: 0.24,
        envMapIntensity: 1.05,
      }),
    );

    this.basaltWall = this.track(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.54,
        metalness: 0.3,
        envMapIntensity: 1.1,
      }),
    );

    // Brighter responsive surface specifically for instanced enemies so instanceColor pops crisply
    this.enemySurface = this.track(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.38,
        metalness: 0.35,
        flatShading: true,
        envMapIntensity: 1.25,
      }),
    );

    this.basaltCliff = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x222a3c,
        roughness: 0.84,
        metalness: 0.16,
        flatShading: true,
      }),
    );

    this.gildedRim = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xe3be6c,
        roughness: 0.28,
        metalness: 0.84,
        emissive: 0x45300d,
        emissiveIntensity: 0.24,
        envMapIntensity: 1.35,
      }),
    );

    this.darkBronze = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x4b4034,
        roughness: 0.48,
        metalness: 0.72,
      }),
    );

    this.bridgeStone = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x344059,
        roughness: 0.6,
        metalness: 0.28,
        flatShading: true,
      }),
    );

    this.oreDarkGold = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xdba544,
        roughness: 0.28,
        metalness: 0.78,
        emissive: 0x7a4e10,
        emissiveIntensity: 0.52,
        flatShading: true,
      }),
    );

    this.oreCyanSpirit = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0x4de6ff,
        roughness: 0.1,
        metalness: 0.14,
        clearcoat: 1.0,
        emissive: 0x1aa8d6,
        emissiveIntensity: 0.78,
        flatShading: true,
      }),
    );

    this.oreCosmicStar = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xd89eff,
        roughness: 0.06,
        metalness: 0.2,
        clearcoat: 1.0,
        iridescence: 1.0,
        iridescenceIOR: 1.42,
        emissive: 0x924eff,
        emissiveIntensity: 0.96,
        flatShading: true,
      }),
    );

    this.pedestalStone = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x3f4a62,
        roughness: 0.68,
        metalness: 0.24,
        flatShading: true,
      }),
    );

    this.pedestalGold = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xe6c170,
        roughness: 0.26,
        metalness: 0.86,
        emissive: 0x47300b,
        emissiveIntensity: 0.25,
      }),
    );

    // Quality tier pedestal collar & filigree ring materials
    this.ringBronze = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xd99252,
        roughness: 0.3,
        metalness: 0.82,
        emissive: 0x733c12,
        emissiveIntensity: 0.36,
      }),
    );

    this.ringSilver = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xdbe9fb,
        roughness: 0.18,
        metalness: 0.9,
        emissive: 0x496d9e,
        emissiveIntensity: 0.42,
      }),
    );

    this.ringGold = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xfad984,
        roughness: 0.18,
        metalness: 0.9,
        emissive: 0xa87c24,
        emissiveIntensity: 0.46,
      }),
    );

    this.ringPlatinum = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xdcf4ff,
        roughness: 0.12,
        metalness: 0.92,
        emissive: 0x52a8e8,
        emissiveIntensity: 0.54,
      }),
    );

    this.ringMythic = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xe3b8ff,
        roughness: 0.14,
        metalness: 0.88,
        emissive: 0x8f4ce6,
        emissiveIntensity: 0.62,
      }),
    );
  }

  private track<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private refraction = true;

  setRefraction(enabled: boolean) {
    if (this.isSoftwareGl || enabled === this.refraction) return;
    this.refraction = enabled;
    for (const [key, mat] of this.crystalCache) {
      const isCand = key.endsWith('_cand');
      mat.transmission = enabled ? (isCand ? 0.28 : 0.52) : 0;
      mat.needsUpdate = true;
    }
  }

  getCrystalMaterial(
    key: string,
    hex: string,
    hi: string,
    ior = 1.75,
    iridescent = false,
    isCandidate = false,
    qualityTier = 3,
  ): THREE.MeshPhysicalMaterial {
    const qBucket = Math.min(4, Math.max(0, qualityTier));
    const cacheKey = `${key}_q${qBucket}_${isCandidate ? 'cand' : 'kept'}`;
    const existing = this.crystalCache.get(cacheKey);
    if (existing) return existing;

    const col = new THREE.Color(hex);
    const hiCol = new THREE.Color(hi);
    // Higher tiers are cleaner, more mirror-faceted, and catch stronger jewel-box reflections
    const roughness = [0.22, 0.14, 0.08, 0.045, 0.035][qBucket];
    const clearcoat = [0.55, 0.82, 0.96, 1.0, 1.0][qBucket];
    const envMul = [1.05, 1.28, 1.52, 1.78, 1.95][qBucket];
    const baseEmissive = isCandidate ? 0.28 : [0.24, 0.34, 0.42, 0.52, 0.58][qBucket];

    const mat = new THREE.MeshPhysicalMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: baseEmissive,
      roughness,
      metalness: qBucket >= 3 ? 0.12 : 0.06,
      ior,
      reflectivity: 1.0,
      specularIntensity: 1.0,
      specularColor: hiCol,
      envMapIntensity: envMul,
      clearcoat,
      clearcoatRoughness: Math.max(0.025, roughness * 0.65),
      flatShading: true,
      transparent: true,
      opacity: this.isSoftwareGl ? (isCandidate ? 0.8 : 0.93) : isCandidate ? 0.82 : 0.96,
      transmission: this.isSoftwareGl || !this.refraction ? 0 : isCandidate ? 0.28 : qBucket === 0 ? 0.25 : 0.52,
      thickness: this.isSoftwareGl ? 0 : 1.25,
      attenuationColor: hiCol,
      attenuationDistance: 1.35,
      iridescence: iridescent ? 1.0 : qBucket >= 4 ? 0.35 : 0.0,
      iridescenceIOR: 1.4,
    });
    this.crystalCache.set(cacheKey, mat);
    this.materials.push(mat);
    return mat;
  }

  getCoreMaterial(key: string, hi: string, emissiveIntensity = 1.6): THREE.MeshStandardMaterial {
    const cacheKey = `${key}_${emissiveIntensity.toFixed(1)}`;
    const existing = this.coreCache.get(cacheKey);
    if (existing) return existing;
    const mat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(hi),
      emissive: new THREE.Color(hi),
      emissiveIntensity,
      roughness: 0.12,
      metalness: 0.08,
      toneMapped: false,
    });
    this.coreCache.set(cacheKey, mat);
    this.materials.push(mat);
    return mat;
  }

  createFlameShader(): THREE.ShaderMaterial {
    return this.track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uColCore: { value: new THREE.Color('#fff6cc') },
          uColMid: { value: new THREE.Color('#ffaa3b') },
          uColTip: { value: new THREE.Color('#ff4d2e') },
        },
        vertexShader: /* glsl */ `
          uniform float uTime;
          varying vec2 vUv;
          void main() {
            vUv = uv;
            vec3 p = position;
            float sway = sin(uTime * 6.5 + position.y * 4.2 + position.x * 2.0) * 0.09 * vUv.y;
            p.x += sway;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uColCore;
          uniform vec3 uColMid;
          uniform vec3 uColTip;
          varying vec2 vUv;
          void main() {
            vec2 p = vec2((vUv.x - 0.5) * 2.0, vUv.y);
            float wobble = sin(p.y * 9.0 - uTime * 9.5) * 0.12 * p.y;
            float width = mix(0.85, 0.04, pow(p.y, 0.85));
            float dist = abs(p.x + wobble) / max(0.05, width);
            float shape = smoothstep(1.0, 0.18, dist) * smoothstep(0.0, 0.16, p.y) * smoothstep(1.0, 0.65, p.y);
            float flick = 0.85 + 0.15 * sin(uTime * 13.0 + p.y * 7.0);
            vec3 col = mix(uColCore, uColMid, smoothstep(0.12, 0.58, p.y));
            col = mix(col, uColTip, smoothstep(0.55, 0.95, p.y));
            float alpha = shape * flick * 0.92;
            if (alpha < 0.02) discard;
            gl_FragColor = vec4(col * 1.45, alpha);
          }
        `,
      }),
    );
  }

  createWaterfallShader(): THREE.ShaderMaterial {
    return this.track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uColA: { value: new THREE.Color('#38dcff') },
          uColB: { value: new THREE.Color('#b8fff4') },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uColA;
          uniform vec3 uColB;
          varying vec2 vUv;

          float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
          }

          float noise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float a = hash(i);
            float b = hash(i + vec2(1.0, 0.0));
            float c = hash(i + vec2(0.0, 1.0));
            float d = hash(i + vec2(1.0, 1.0));
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
          }

          void main() {
            float flow1 = noise(vec2(vUv.x * 7.5, vUv.y * 5.2 + uTime * 2.3));
            float flow2 = noise(vec2(vUv.x * 16.0 + 3.1, vUv.y * 11.0 + uTime * 4.1));
            float foam = pow(flow1 * 0.6 + flow2 * 0.5, 1.5);
            float edge = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x);
            float vFade = smoothstep(0.0, 0.34, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
            float crest = smoothstep(0.84, 0.96, vUv.y) * 0.45;
            vec3 col = mix(uColA, uColB, smoothstep(0.42, 0.88, foam + crest));
            float alpha = (0.14 + foam * 0.52 + crest * 0.3) * edge * vFade;
            gl_FragColor = vec4(col * 1.2, alpha);
          }
        `,
      }),
    );
  }

  createAbyssCloudShader(): THREE.ShaderMaterial {
    return this.track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uTint: { value: new THREE.Color('#27335e') },
          uAccent: { value: new THREE.Color('#9c7848') },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uTint;
          uniform vec3 uAccent;
          varying vec2 vUv;

          float hash(vec2 p) {
            return fract(sin(dot(p, vec2(41.1, 289.7))) * 43758.5453);
          }
          float noise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
              mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
              f.y
            );
          }
          void main() {
            vec2 uv = vUv - 0.5;
            float dist = length(uv) * 2.0;
            float radial = 1.0 - smoothstep(0.18, 1.0, dist);
            float n1 = noise(vUv * 5.0 + vec2(uTime * 0.04, -uTime * 0.025));
            float n2 = noise(vUv * 10.0 - vec2(uTime * 0.03, uTime * 0.035));
            float ridge = noise(vUv * 32.0 + vec2(uTime * 0.03, 0.0));
            float f = smoothstep(0.18, 0.89, n1 * 0.5 + n2 * 0.3 + ridge * 0.2);
            vec3 col = mix(uTint, uAccent, smoothstep(0.55, 0.92, f) * 0.45);
            gl_FragColor = vec4(col, radial * (0.18 + f * 0.72));
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
      }),
    );
  }

  createVortexShader(colAHex: string, colBHex: string): THREE.ShaderMaterial {
    return this.track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uAlpha: { value: 1 },
          uColA: { value: new THREE.Color(colAHex) },
          uColB: { value: new THREE.Color(colBHex) },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uAlpha;
          uniform vec3 uColA;
          uniform vec3 uColB;
          varying vec2 vUv;
          void main() {
            vec2 p = (vUv - 0.5) * 2.0;
            float r = length(p);
            if (r > 1.0) discard;
            float a = atan(p.y, p.x);
            float swirl = sin(a * 5.0 - r * 14.0 + uTime * 6.5) * 0.5 + 0.5;
            float ring = smoothstep(0.18, 0.28, r) * smoothstep(1.0, 0.42, r);
            float horizon = smoothstep(0.26, 0.2, r) * smoothstep(0.12, 0.2, r);
            vec3 col = mix(uColA, uColB, swirl) + vec3(1.0) * horizon * 1.4;
            float alpha = (ring * (0.4 + swirl * 0.55) + horizon) * uAlpha;
            gl_FragColor = vec4(col, alpha);
          }
        `,
      }),
    );
  }

  createSolarZoneShader(): THREE.ShaderMaterial {
    return this.track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uAlpha: { value: 1 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform float uAlpha;
          varying vec2 vUv;
          void main() {
            vec2 p = (vUv - 0.5) * 2.0;
            float r = length(p);
            if (r > 1.0) discard;
            float a = atan(p.y, p.x);
            float cracks = abs(sin(a * 7.0 + sin(r * 10.0 - uTime * 2.5)) * cos(r * 12.0 - uTime * 3.0));
            float heat = smoothstep(1.0, 0.1, r);
            vec3 col = mix(vec3(0.95, 0.26, 0.06), vec3(1.0, 0.88, 0.35), smoothstep(0.3, 0.9, cracks + heat * 0.4));
            gl_FragColor = vec4(col * 1.35, heat * (0.38 + cracks * 0.55) * uAlpha);
          }
        `,
      }),
    );
  }

  createMandalaShader(colHex: string, trackInPool = true): THREE.ShaderMaterial {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uAlpha: { value: 0.9 },
        uCol: { value: new THREE.Color(colHex) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform float uAlpha;
        uniform vec3 uCol;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0) discard;
          float a = atan(p.y, p.x) + uTime * 0.85;
          float outer = smoothstep(0.035, 0.0, abs(r - 0.92));
          float mid = smoothstep(0.025, 0.0, abs(r - 0.62));
          float star = smoothstep(0.04, 0.0, abs(r - (0.62 + 0.26 * cos(a * 6.0))));
          float spokes = smoothstep(0.06, 0.0, abs(sin(a * 6.0))) * smoothstep(0.92, 0.2, r) * smoothstep(0.18, 0.28, r);
          float intensity = clamp(outer + mid * 0.85 + star * 0.9 + spokes * 0.4, 0.0, 1.4);
          gl_FragColor = vec4(uCol * 1.45, intensity * uAlpha);
        }
      `,
    });
    return trackInPool ? this.track(mat) : mat;
  }

  createRuneBridgeFlowShader(): THREE.ShaderMaterial {
    return this.track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uCol: { value: new THREE.Color('#66e8ff') },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uCol;
          varying vec2 vUv;
          void main() {
            float pulse = sin(vUv.x * 18.0 - uTime * 4.2) * 0.5 + 0.5;
            float center = smoothstep(0.5, 0.1, abs(vUv.y - 0.5));
            float alpha = center * (0.28 + pulse * 0.55);
            gl_FragColor = vec4(uCol * 1.3, alpha);
          }
        `,
      }),
    );
  }

  dispose(): void {
    for (const t of this.textures) t.dispose();
    for (const m of this.materials) m.dispose();
    this.textures = [];
    this.materials = [];
    this.crystalCache.clear();
    this.coreCache.clear();
  }
}
