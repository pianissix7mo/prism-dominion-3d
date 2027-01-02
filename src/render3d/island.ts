import { citadel } from './temple';
import * as THREE from 'three';
import { WAY, gridToWorldX, gridToWorldZ } from '../data/constants';
import { mapWaypoints, type MapId } from '../sim/maps';
import { createPortalGlyphTexture, type MaterialPool } from './materials';

interface WaterfallMist {
  mesh: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
}

export type SkyThemeId = 'normal' | 'fly' | 'boss' | 'frost' | 'void';

const CLOUD_TINTS: Record<SkyThemeId, THREE.Color> = {
  normal: new THREE.Color('#275970'),
  fly: new THREE.Color('#193a52'),
  boss: new THREE.Color('#471828'),
  frost: new THREE.Color('#19364f'),
  void: new THREE.Color('#24143e'),
};

const CLOUD_ACCENTS: Record<SkyThemeId, THREE.Color> = {
  normal: new THREE.Color('#78d3c8'),
  fly: new THREE.Color('#66d4f0'),
  boss: new THREE.Color('#d4425c'),
  frost: new THREE.Color('#8ee6ff'),
  void: new THREE.Color('#a46eff'),
};

const STARDUST_COUNT = 280;

export class FloatingIsland {
  readonly group = new THREE.Group();
  private batches: THREE.InstancedMesh[] = [];
  private geometries: THREE.BufferGeometry[] = [];
  private localTextures: THREE.Texture[] = [];
  private localMaterials: THREE.Material[] = [];


  private brazierFlames: THREE.Mesh[] = [];
  private portalGroups: THREE.Group[] = [];
  private portalRings: THREE.Mesh[] = [];
  private currentMapId: MapId = 'citadel';
  private waterfallMats: THREE.ShaderMaterial[] = [];
  private mistPuffs: WaterfallMist[] = [];
  private cloudMats: THREE.ShaderMaterial[] = [];
  private bridgeFlowMat: THREE.ShaderMaterial;
  private oreMeshes: THREE.Mesh[] = [];
  private currentOreTier = -1;
  private stardust: THREE.Points;
  private particleDensity = 1;

  constructor(private mats: MaterialPool) {
    this.bridgeFlowMat = mats.createRuneBridgeFlowShader();
    this.group.add(new THREE.Mesh(this.trackGeo(citadel()), mats.basaltWall));
    this.buildMainAltarFrame();
    this.buildCliffUnderbelly();
    this.buildCornerBraziers();
    this.buildWaypointPortals();
    this.buildWaterfalls();
    this.buildMiningSubIsland();

    this.buildAbyssClouds();
    this.stardust = this.buildStardust();
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  // Static repeated details share a single draw per geometry and material.
  private batch(parent: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, count: number) {
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    this.batches.push(mesh);
    parent.add(mesh);
    const transform = new THREE.Object3D();
    let index = 0;
    return {
      mesh,
      transform,
      append() {
        transform.updateMatrix();
        mesh.setMatrixAt(index++, transform.matrix);
      },
    };
  }

  private buildMainAltarFrame(): void {
    // Main obsidian altar slab beneath the 529 instanced tiles
    const slabGeo = this.trackGeo(new THREE.BoxGeometry(23.8, 0.9, 23.8));
    const slab = new THREE.Mesh(slabGeo, this.mats.basaltCliff);
    slab.position.set(0, -0.52, 0);
    slab.receiveShadow = true;
    this.group.add(slab);

    // Sub-stepped plinth
    const subGeo = this.trackGeo(new THREE.BoxGeometry(22.4, 0.7, 22.4));
    const sub = new THREE.Mesh(subGeo, this.mats.basaltCliff);
    sub.position.set(0, -1.25, 0);
    this.group.add(sub);

    // Gilded stone perimeter frame (4 bevelled rails, with gaps for bridge & waterfalls)
    const addRail = (w: number, h: number, d: number, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(w, h, d)), this.mats.gildedRim);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);
    };

    // North rail (full)
    addRail(24.1, 0.32, 0.36, 0, 0.04, -11.78);

    // South front rail (split for twin front ethereal waterfall notches at x = -6.2 and x = +6.2)
    addRail(4.5, 0.32, 0.36, -9.75, 0.04, 11.78);
    addRail(9.6, 0.32, 0.36, 0, 0.04, 11.78);
    addRail(4.5, 0.32, 0.36, 9.75, 0.04, 11.78);

    // East rail (full)
    addRail(0.36, 0.32, 24.1, 11.78, 0.04, 0);

    // West rail (split for arched rune bridge to mining island at z = 0)
    addRail(0.36, 0.32, 10.6, -11.78, 0.04, -6.7);
    addRail(0.36, 0.32, 10.6, -11.78, 0.04, 6.7);

    // Subtle inlaid bronze trim strips
    const trimGeo = this.trackGeo(new THREE.BoxGeometry(24.4, 0.14, 24.4));
    const trim = new THREE.Mesh(trimGeo, this.mats.darkBronze);
    trim.position.set(0, -0.18, 0);
    this.group.add(trim);
  }

  private buildCliffUnderbelly(): void {
    // Inverted weathered basalt crag cone made of layered low-poly faceted rock chunks
    const mainConeGeo = this.trackGeo(new THREE.ConeGeometry(10.2, 11.2, 12, 2));
    // Perturb vertices slightly for organic fantasy crag feel
    const pos = mainConeGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const angle = Math.atan2(vz, vx);
      const jitter = 1 + 0.12 * Math.sin(angle * 3.0 + vy * 0.7) + 0.07 * Math.cos(angle * 5.0);
      pos.setXYZ(i, vx * jitter, vy, vz * jitter);
    }
    mainConeGeo.computeVertexNormals();
    const cone = new THREE.Mesh(mainConeGeo, this.mats.basaltCliff);
    cone.rotation.x = Math.PI;
    cone.position.set(0, -6.9, 0);
    this.group.add(cone);

    // Secondary surrounding crag spikes hanging off the underside
    const spikeGeo = this.trackGeo(new THREE.ConeGeometry(3.2, 6.8, 6));
    const offsets: [number, number, number, number][] = [
      [-8.5, -4.6, -7.8, 0.9],
      [8.8, -4.9, -7.2, 1.05],
      [-7.6, -5.2, 8.2, 0.85],
      [8.2, -4.5, 7.6, 1.1],
      [0.2, -6.4, 9.4, 0.95],
      [-0.4, -6.0, -9.2, 0.9],
      [10.2, -4.2, 0.4, 0.75],
      [-9.8, -4.4, -1.2, 0.8],
    ];
    const spikes = this.batch(this.group, spikeGeo, this.mats.basaltCliff, offsets.length);
    for (const [x, y, z, s] of offsets) {
      const m = spikes.transform;
      m.rotation.x = Math.PI;
      m.rotation.y = x * 0.4;
      m.scale.set(s, s * 1.15, s);
      m.position.set(x, y, z);
      spikes.append();
    }

    // Glowing arcane crystal stalactites embedded beneath the altar core
    const stalGeo = this.trackGeo(new THREE.OctahedronGeometry(0.95, 0));
    const stalMat = this.mats.getCoreMaterial('underbelly_crystal', '#6ae8ff', 1.3);
    const stalPts: [number, number, number, number][] = [
      [0, -12.1, 0, 1.2],
      [-5.2, -7.4, 5.5, 0.65],
      [5.8, -7.1, 4.9, 0.7],
      [4.5, -7.6, -5.8, 0.6],
    ];
    const stals = this.batch(this.group, stalGeo, stalMat, stalPts.length);
    for (const [x, y, z, s] of stalPts) {
      const m = stals.transform;
      m.scale.set(s * 0.65, s * 2.1, s * 0.65);
      m.position.set(x, y, z);
      stals.append();
    }
  }

  private buildCornerBraziers(): void {
    const corners: [number, number][] = [
      [-11.85, -11.85],
      [11.85, -11.85],
      [-11.85, 11.85],
      [11.85, 11.85],
    ];
    const baseGeo = this.trackGeo(new THREE.CylinderGeometry(0.68, 0.94, 0.86, 6));
    const bowlGeo = this.trackGeo(new THREE.CylinderGeometry(0.84, 0.46, 0.44, 6));
    const coalGeo = this.trackGeo(new THREE.CylinderGeometry(0.56, 0.42, 0.16, 6));
    // Crossed double-plane flame geometry (1 draw call per brazier instead of 2)
    const pA = new THREE.PlaneGeometry(1.18, 1.75, 1, 6);
    pA.translate(0, 0.82, 0);
    pA.rotateY(Math.PI / 4);
    const pB = new THREE.PlaneGeometry(1.18, 1.75, 1, 6);
    pB.translate(0, 0.82, 0);
    pB.rotateY((3 * Math.PI) / 4);
    const mergeCross = (a: THREE.BufferGeometry, b: THREE.BufferGeometry) => {
      const aN = a.toNonIndexed();
      const bN = b.toNonIndexed();
      const pa = aN.getAttribute('position') as THREE.BufferAttribute;
      const pb = bN.getAttribute('position') as THREE.BufferAttribute;
      const ua = aN.getAttribute('uv') as THREE.BufferAttribute;
      const ub = bN.getAttribute('uv') as THREE.BufferAttribute;
      const pos = new Float32Array((pa.count + pb.count) * 3);
      pos.set(pa.array as Float32Array, 0);
      pos.set(pb.array as Float32Array, pa.count * 3);
      const uv = new Float32Array((ua.count + ub.count) * 2);
      uv.set(ua.array as Float32Array, 0);
      uv.set(ub.array as Float32Array, ua.count * 2);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      a.dispose();
      b.dispose();
      aN.dispose();
      bN.dispose();
      return g;
    };
    const flameCrossGeo = this.trackGeo(mergeCross(pA, pB));

    const coalMat = new THREE.MeshStandardMaterial({
      color: 0xffd27a,
      emissive: 0xff6b1c,
      emissiveIntensity: 2.0,
      roughness: 0.4,
      toneMapped: false,
    });
    this.localMaterials.push(coalMat);
    const flameMat = this.mats.createFlameShader();
    this.waterfallMats.push(flameMat); // shares uTime updates cleanly

    const bases = this.batch(this.group, baseGeo, this.mats.pedestalStone, corners.length);
    const bowls = this.batch(this.group, bowlGeo, this.mats.gildedRim, corners.length);
    const coals = this.batch(this.group, coalGeo, coalMat, corners.length);

    for (const [cx, cz] of corners) {
      bases.transform.position.set(cx, 0.45, cz);
      bases.append();
      bowls.transform.position.set(cx, 1.02, cz);
      bowls.append();
      coals.transform.position.set(cx, 1.22, cz);
      coals.append();

      const flame = new THREE.Mesh(flameCrossGeo, flameMat);
      flame.position.set(cx, 1.2, cz);
      this.group.add(flame);
      this.brazierFlames.push(flame);
    }
  }

  private buildWaypointPortals(): void {
    const discGeo = this.trackGeo(new THREE.PlaneGeometry(1.48, 1.48));
    const haloGeo = this.trackGeo(new THREE.RingGeometry(0.62, 0.92, 28));
    const ringGeo = this.trackGeo(new THREE.TorusGeometry(0.63, 0.035, 8, 28));

    for (const w of WAY) {
      const wx = gridToWorldX(w.x + 0.5);
      const wz = gridToWorldZ(w.y + 0.5);

      const node = new THREE.Group();
      node.position.set(wx, 0, wz);
      this.group.add(node);
      this.portalGroups.push(node);

      const tex = createPortalGlyphTexture(w.glyph, w.col);
      this.localTextures.push(tex);
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
      });
      this.localMaterials.push(mat);

      const disc = new THREE.Mesh(discGeo, mat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(0, 0.045, 0);
      node.add(disc);

      const haloMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(w.col),
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.localMaterials.push(haloMat);
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.rotation.x = -Math.PI / 2;
      halo.position.set(0, 0.035, 0);
      node.add(halo);

      const ringMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(w.col),
        emissive: new THREE.Color(w.col),
        emissiveIntensity: 1.5,
        roughness: 0.2,
        toneMapped: false,
      });
      this.localMaterials.push(ringMat);

      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, 0.14, 0);
      node.add(ring);
      this.portalRings.push(ring);
    }
  }

  syncMap(mapId: MapId): void {
    if (mapId === this.currentMapId) return;
    this.currentMapId = mapId;
    const way = mapWaypoints(mapId);
    for (let i = 0; i < this.portalGroups.length && i < way.length; i++) {
      this.portalGroups[i].position.set(
        gridToWorldX(way[i].x + 0.5),
        0,
        gridToWorldZ(way[i].y + 0.5),
      );
    }
  }

  private buildWaterfalls(): void {
    // Two glowing ethereal waterfalls pouring off the visible front altar cliffs into the abyss
    const wfGeo = this.trackGeo(new THREE.PlaneGeometry(3.0, 14.0, 4, 16));
    const pos = wfGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = (y + 7.0) / 14.0;
      const bend = Math.pow(t, 2.8) * -0.9;
      pos.setZ(i, bend);
    }
    wfGeo.computeVertexNormals();

    const configs: { x: number; y: number; z: number; rotY: number }[] = [
      { x: 6.2, y: -6.9, z: 12.15, rotY: 0 },
      { x: -6.2, y: -6.9, z: 12.15, rotY: 0 },
    ];

    const mistGeo = this.trackGeo(new THREE.IcosahedronGeometry(0.85, 1));
    const mistMat = new THREE.MeshBasicMaterial({
      color: 0x76eeff,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.localMaterials.push(mistMat);

    for (const cfg of configs) {
      const wfMat = this.mats.createWaterfallShader();
      this.waterfallMats.push(wfMat);
      const mesh = new THREE.Mesh(wfGeo, wfMat);
      mesh.position.set(cfg.x, cfg.y, cfg.z);
      mesh.rotation.y = cfg.rotY;
      this.group.add(mesh);

      // Carved stone spout lip
      const spout = new THREE.Mesh(
        this.trackGeo(new THREE.BoxGeometry(3.3, 0.36, 0.65)),
        this.mats.gildedRim,
      );
      spout.position.set(cfg.x, -0.05, cfg.z - 0.38);
      this.group.add(spout);

      for (let k = 0; k < 5; k++) {
        const puff = new THREE.Mesh(mistGeo, mistMat);
        const bx = cfg.x + (k - 2) * 0.65;
        const by = -9.2 - (k % 3) * 0.7;
        const bz = cfg.z + 0.35 + (k % 2) * 0.35;
        puff.position.set(bx, by, bz);
        this.group.add(puff);
        this.mistPuffs.push({ mesh: puff, baseX: bx, baseY: by, baseZ: bz, phase: k * 1.3 });
      }
    }
  }

  private buildMiningSubIsland(): void {
    const island = new THREE.Group();
    // Sits on the left side of the altar
    island.position.set(-17.4, -0.1, 0);

    // Main rocky platform
    const topGeo = this.trackGeo(new THREE.CylinderGeometry(4.6, 4.1, 0.85, 8));
    const top = new THREE.Mesh(topGeo, this.mats.bridgeStone);
    top.scale.set(0.85, 1, 1.85);
    top.position.y = -0.45;
    top.receiveShadow = true;
    island.add(top);

    // Gilded rim accent
    const rimGeo = this.trackGeo(new THREE.CylinderGeometry(4.7, 4.7, 0.16, 8, 1, true));
    const rim = new THREE.Mesh(rimGeo, this.mats.gildedRim);
    rim.scale.set(0.85, 1, 1.85);
    rim.position.y = -0.02;
    island.add(rim);

    // Inverted basalt crag underbelly for mining sub-island
    const underGeo = this.trackGeo(new THREE.ConeGeometry(4.2, 6.8, 7));
    const under = new THREE.Mesh(underGeo, this.mats.basaltCliff);
    under.rotation.x = Math.PI;
    under.scale.set(0.82, 1, 1.7);
    under.position.y = -4.2;
    island.add(under);

    // Evolving Crystal Ore Vein Clusters along the mining island spine
    const crystalGeo = this.trackGeo(new THREE.OctahedronGeometry(0.75, 0));
    const orePositions: [number, number, number, number, number][] = [
      [-1.1, 0.7, -5.2, 1.25, 0.25],
      [-0.4, 0.5, -4.4, 0.85, -0.3],
      [-1.5, 0.85, -1.9, 1.5, 0.18],
      [-0.7, 0.6, -1.2, 0.95, -0.22],
      [-1.3, 0.9, 1.8, 1.6, -0.18],
      [-0.5, 0.55, 2.5, 0.9, 0.28],
      [-1.1, 0.8, 5.1, 1.35, 0.15],
      [-0.3, 0.5, 5.8, 0.8, -0.35],
    ];
    for (const [ox, oy, oz, sc, tilt] of orePositions) {
      const ore = new THREE.Mesh(crystalGeo, this.mats.oreDarkGold);
      ore.scale.set(sc * 0.62, sc * 1.65, sc * 0.62);
      ore.position.set(ox, oy, oz);
      ore.rotation.z = tilt;
      ore.rotation.y = ox * 1.7 + oz;
      ore.castShadow = true;
      island.add(ore);
      this.oreMeshes.push(ore);
    }

    this.group.add(island);

    // Arched glowing rune stone bridge connecting mining sub-island (-14.0) to main altar (-11.6)
    const bridge = new THREE.Group();
    const spanSteps = 7;
    const plankGeo = this.trackGeo(new THREE.BoxGeometry(0.55, 0.26, 2.6));
    const planks = this.batch(bridge, plankGeo, this.mats.bridgeStone, spanSteps);
    planks.mesh.receiveShadow = true;
    for (let i = 0; i < spanSteps; i++) {
      const t = i / (spanSteps - 1);
      const bx = -14.1 + t * 2.55;
      const archY = Math.sin(t * Math.PI) * 0.36 - 0.14;
      const plank = planks.transform;
      plank.position.set(bx, archY, 0);
      plank.rotation.z = Math.cos(t * Math.PI) * 0.18;
      planks.append();
    }
    // Glowing leyline strip running across the bridge center
    const flowGeo = this.trackGeo(new THREE.PlaneGeometry(2.8, 0.72));
    const flow = new THREE.Mesh(flowGeo, this.bridgeFlowMat);
    flow.rotation.x = -Math.PI / 2;
    flow.position.set(-12.82, 0.28, 0);
    bridge.add(flow);

    // Bridge side rune pillars
    const pillarGeo = this.trackGeo(new THREE.BoxGeometry(0.28, 0.85, 0.28));
    const pillars = this.batch(bridge, pillarGeo, this.mats.gildedRim, 4);
    for (const px of [-13.85, -11.85]) {
      for (const pz of [-1.25, 1.25]) {
        const p = pillars.transform;
        p.position.set(px, 0.36, pz);
        pillars.append();
      }
    }
    this.group.add(bridge);
  }

  private buildAbyssClouds(): void {
    const planeGeo = this.trackGeo(new THREE.PlaneGeometry(115, 115));
    const m1 = this.mats.createAbyssCloudShader();
    const c1 = new THREE.Mesh(planeGeo, m1);
    c1.rotation.x = -Math.PI / 2;
    c1.position.set(0, -11.8, 0);
    this.group.add(c1);
    this.cloudMats.push(m1);
  }

  private buildStardust(): THREE.Points {
    const count = STARDUST_COUNT;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const colA = new THREE.Color('#ffe29c');
    const colB = new THREE.Color('#7de8ff');
    const colC = new THREE.Color('#d2a6ff');

    for (let i = 0; i < count; i++) {
      const r = 16 + ((i * 73) % 34);
      const a = (i * 2.39996) % (Math.PI * 2);
      const y = -8 + ((i * 37) % 28);
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(a) * r;

      const c = i % 3 === 0 ? colA : i % 3 === 1 ? colB : colC;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = this.trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.24,
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.localMaterials.push(mat);

    const pts = new THREE.Points(geo, mat);
    this.group.add(pts);
    return pts;
  }

  setParticleDensity(factor: number): void {
    this.particleDensity = Math.max(0.15, Math.min(1, factor));
    const drawCount = Math.max(24, Math.floor(STARDUST_COUNT * this.particleDensity));
    this.stardust.geometry.setDrawRange(0, drawCount);
    const showMist = this.particleDensity >= 0.4;
    for (let i = 0; i < this.mistPuffs.length; i++) {
      this.mistPuffs[i].mesh.visible = showMist && (this.particleDensity >= 0.8 || i % 2 === 0);
    }
  }

  update(
    time: number,
    dt: number,
    minerEffLv: number,
    waveTheme: SkyThemeId,
    mapId: MapId = 'citadel',
  ): void {
    this.syncMap(mapId);
    // 1. Evolve ore vein material tier visually as miner efficiency rises
    const oreTier = minerEffLv >= 30 ? 2 : minerEffLv >= 10 ? 1 : 0;
    if (oreTier !== this.currentOreTier) {
      this.currentOreTier = oreTier;
      const targetMat =
        oreTier === 2
          ? this.mats.oreCosmicStar
          : oreTier === 1
            ? this.mats.oreCyanSpirit
            : this.mats.oreDarkGold;
      for (const m of this.oreMeshes) m.material = targetMat;
      this.bridgeFlowMat.uniforms.uCol.value.set(
        oreTier === 2 ? '#d69cff' : oreTier === 1 ? '#5aefff' : '#f2ca68',
      );
    }

    // 3. Animate corner brazier flames
    for (let i = 0; i < this.brazierFlames.length; i++) {
      const f = this.brazierFlames[i];
      const pulse = 0.96 + Math.sin(time * 7.5 + i * 1.9) * 0.08;
      f.scale.set(pulse, 0.95 + Math.cos(time * 9.2 + i) * 0.12, pulse);
    }

    // 4. Animate waypoint portal rings
    for (let i = 0; i < this.portalRings.length; i++) {
      const r = this.portalRings[i];
      r.position.y = 0.14 + Math.sin(time * 2.6 + i * 1.2) * 0.05;
      r.rotation.z = time * 0.9 * (i % 2 === 0 ? 1 : -1);
    }

    // 5. Update custom GLSL uniforms
    this.bridgeFlowMat.uniforms.uTime.value = time;
    for (const wm of this.waterfallMats) wm.uniforms.uTime.value = time;
    if (this.particleDensity >= 0.4) {
      for (const mp of this.mistPuffs) {
        if (!mp.mesh.visible) continue;
        const cyc = (time * 0.45 + mp.phase) % 1;
        mp.mesh.position.y = mp.baseY + cyc * 1.6;
        const sc = 0.65 + Math.sin(cyc * Math.PI) * 0.7;
        mp.mesh.scale.setScalar(sc);
      }
    }

    // Smoothly shift abyss cloud tint based on wave theme (zero per-frame allocations)
    const tgtTint = CLOUD_TINTS[waveTheme];
    const tgtAcc = CLOUD_ACCENTS[waveTheme];
    const cloudLerp = 1 - Math.exp(-1.8 * dt);
    for (const cm of this.cloudMats) {
      cm.uniforms.uTime.value = time;
      cm.uniforms.uTint.value.lerp(tgtTint, cloudLerp);
      cm.uniforms.uAccent.value.lerp(tgtAcc, cloudLerp);
    }

    this.stardust.rotation.y = time * 0.02;
  }

  dispose(): void {
    for (const batch of this.batches) batch.dispose();
    for (const g of this.geometries) g.dispose();
    for (const t of this.localTextures) t.dispose();
    for (const m of this.localMaterials) m.dispose();
  }
}
