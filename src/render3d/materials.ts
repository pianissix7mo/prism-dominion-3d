import * as THREE from 'three';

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

function createObsidianTileTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(256, 256);
  const slate = ctx.createLinearGradient(0, 0, 80, 256);
  slate.addColorStop(0, '#334963');
  slate.addColorStop(1, '#172438');
  ctx.fillStyle = slate;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle carved stone bevel border
  ctx.strokeStyle = '#50637c';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 248, 248);

  // Inner antique gold hairline filigree
  ctx.strokeStyle = 'rgba(214, 174, 96, 0.22)';
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, 228, 228);

  // Micro stone grain
  for (let i = 0; i < 900; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    const v = 22 + ((i * 29) % 24);
    ctx.fillStyle = `rgba(${v + 8}, ${v + 12}, ${v + 24}, 0.28)`;
    ctx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const [bc, bctx] = makeCanvas(128, 128);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 128, 128);
  bctx.strokeStyle = '#202020';
  bctx.lineWidth = 6;
  bctx.strokeRect(3, 3, 122, 122);
  bctx.strokeStyle = '#b8b8b8';
  bctx.lineWidth = 2;
  bctx.strokeRect(9, 9, 110, 110);
  const bump = new THREE.CanvasTexture(bc);
  return { map, bump };
}

function createBasaltWallTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(256, 256);
  const g = ctx.createLinearGradient(0, 0, 256, 256);
  g.addColorStop(0, '#3a4258');
  g.addColorStop(0.5, '#2b3246');
  g.addColorStop(1, '#212738');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Carved bevel & corner rune brackets
  ctx.strokeStyle = '#535f7d';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 246, 246);
  ctx.strokeStyle = 'rgba(230, 192, 115, 0.28)';
  ctx.lineWidth = 3;
  ctx.strokeRect(20, 20, 216, 216);

  // Subtle diagonal chisel lines
  ctx.strokeStyle = 'rgba(12, 16, 26, 0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(24 + i * 38, 24);
    ctx.lineTo(24 + i * 38 - 14, 232);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const [bc, bctx] = makeCanvas(128, 128);
  bctx.fillStyle = '#909090';
  bctx.fillRect(0, 0, 128, 128);
  bctx.strokeStyle = '#252525';
  bctx.lineWidth = 8;
  bctx.strokeRect(4, 4, 120, 120);
  bctx.strokeStyle = '#d4d4d4';
  bctx.lineWidth = 3;
  bctx.strokeRect(14, 14, 100, 100);
  const bump = new THREE.CanvasTexture(bc);
  return { map, bump };
}

export function createPortalGlyphTexture(glyph: string, hexColor: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);

  const grad = ctx.createRadialGradient(128, 128, 14, 128, 128, 120);
  grad.addColorStop(0, hexColor + '99');
  grad.addColorStop(0.55, hexColor + '33');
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
  ctx.shadowBlur = 5;
  ctx.font = 'bold 120px "PingFang SC", "Microsoft YaHei", sans-serif';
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
  readonly basaltCliff: THREE.MeshStandardMaterial;
  readonly gildedRim: THREE.MeshStandardMaterial;
  readonly darkBronze: THREE.MeshStandardMaterial;
  readonly bridgeStone: THREE.MeshStandardMaterial;
  readonly oreDarkGold: THREE.MeshStandardMaterial;
  readonly oreCyanSpirit: THREE.MeshPhysicalMaterial;
  readonly oreCosmicStar: THREE.MeshPhysicalMaterial;
  readonly pedestalStone: THREE.MeshStandardMaterial;
  readonly pedestalGold: THREE.MeshStandardMaterial;
  readonly ringGold: THREE.MeshStandardMaterial;
  readonly ringPlatinum: THREE.MeshStandardMaterial;

  constructor(isSoftwareGl: boolean) {
    this.isSoftwareGl = isSoftwareGl;
    const obs = createObsidianTileTextures();
    const bas = createBasaltWallTextures();
    this.textures.push(obs.map, obs.bump, bas.map, bas.bump);

    this.obsidianFloor = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: obs.map,
        bumpMap: obs.bump,
        bumpScale: 0.04,
        roughness: 0.52,
        metalness: 0.25,
      }),
    );

    this.basaltWall = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: bas.map,
        bumpMap: bas.bump,
        bumpScale: 0.06,
        roughness: 0.62,
        metalness: 0.22,
      }),
    );

    this.basaltCliff = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x202636,
        roughness: 0.88,
        metalness: 0.14,
        flatShading: true,
      }),
    );

    this.gildedRim = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xd9b364,
        roughness: 0.34,
        metalness: 0.78,
        emissive: 0x3b2a0c,
        emissiveIntensity: 0.25,
      }),
    );

    this.darkBronze = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x453b31,
        roughness: 0.55,
        metalness: 0.68,
      }),
    );

    this.bridgeStone = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x2e364c,
        roughness: 0.65,
        metalness: 0.25,
        flatShading: true,
      }),
    );

    this.oreDarkGold = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xc9963c,
        roughness: 0.38,
        metalness: 0.72,
        emissive: 0x6b4510,
        emissiveIntensity: 0.48,
        flatShading: true,
      }),
    );

    this.oreCyanSpirit = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0x4de6ff,
        roughness: 0.14,
        metalness: 0.12,
        clearcoat: 1.0,
        emissive: 0x1aa8d6,
        emissiveIntensity: 0.75,
        flatShading: true,
      }),
    );

    this.oreCosmicStar = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xd69cff,
        roughness: 0.08,
        metalness: 0.2,
        clearcoat: 1.0,
        iridescence: 1.0,
        iridescenceIOR: 1.4,
        emissive: 0x924eff,
        emissiveIntensity: 0.95,
        flatShading: true,
      }),
    );

    this.pedestalStone = this.track(
      new THREE.MeshStandardMaterial({
        color: 0x394156,
        roughness: 0.72,
        metalness: 0.2,
        flatShading: true,
      }),
    );

    this.pedestalGold = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xe2bc6b,
        roughness: 0.3,
        metalness: 0.84,
        emissive: 0x422d0b,
        emissiveIntensity: 0.22,
      }),
    );

    this.ringGold = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xf4d482,
        roughness: 0.22,
        metalness: 0.88,
        emissive: 0x997022,
        emissiveIntensity: 0.38,
      }),
    );

    this.ringPlatinum = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xe6f2ff,
        roughness: 0.15,
        metalness: 0.9,
        emissive: 0x5c96d6,
        emissiveIntensity: 0.45,
      }),
    );
  }

  private track<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  getCrystalMaterial(
    key: string,
    hex: string,
    hi: string,
    ior = 1.65,
    iridescent = false,
    isCandidate = false,
  ): THREE.MeshPhysicalMaterial {
    const cacheKey = `${key}_${isCandidate ? 'cand' : 'kept'}`;
    const existing = this.crystalCache.get(cacheKey);
    if (existing) return existing;

    const col = new THREE.Color(hex);
    const hiCol = new THREE.Color(hi);
    const mat = new THREE.MeshPhysicalMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: isCandidate ? 0.34 : 0.48,
      roughness: 0.08,
      metalness: 0.08,
      ior,
      reflectivity: 0.96,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      flatShading: true,
      transparent: true,
      opacity: this.isSoftwareGl ? (isCandidate ? 0.78 : 0.9) : isCandidate ? 0.8 : 0.96,
      transmission: this.isSoftwareGl ? 0 : isCandidate ? 0.32 : 0.56,
      thickness: this.isSoftwareGl ? 0 : 1.15,
      attenuationColor: hiCol,
      attenuationDistance: 1.4,
      iridescence: iridescent ? 1.0 : 0.0,
      iridescenceIOR: 1.38,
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
      roughness: 0.15,
      metalness: 0.1,
      toneMapped: false,
    });
    this.coreCache.set(cacheKey, mat);
    this.materials.push(mat);
    return mat;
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
          uColA: { value: new THREE.Color('#3de8ff') },
          uColB: { value: new THREE.Color('#ffe08c') },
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
            float flow1 = noise(vec2(vUv.x * 7.0, vUv.y * 5.0 + uTime * 2.2));
            float flow2 = noise(vec2(vUv.x * 14.0 + 3.1, vUv.y * 10.0 + uTime * 3.8));
            float streak = pow(flow1 * 0.65 + flow2 * 0.45, 1.45);
            float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
            float vFade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
            vec3 col = mix(uColA, uColB, smoothstep(0.45, 0.9, streak));
            float alpha = (0.28 + streak * 0.68) * edge * vFade;
            gl_FragColor = vec4(col * 1.25, alpha);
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
            float f = n1 * 0.65 + n2 * 0.35;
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
