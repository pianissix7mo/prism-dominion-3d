import { traits } from '../sim/invasion';
import * as THREE from 'three';
import { AIR_SEG, gridToWorldX, gridToWorldZ, gxOf, gyOf } from '../data/constants';
import type { GameState } from '../sim/state';
import type { MaterialPool } from './materials';

const MAX_BEAMS = 96;
const MAX_PILLARS = 32;
const MAX_RINGS = 64;
const MAX_DECALS = 48;
const MAX_ZONES = 12;

const COL_ROUTE_NORMAL = new THREE.Color(0xf6d478);
const COL_ROUTE_DARK = new THREE.Color(0xffe699);
const COL_DECAL_FROST = new THREE.Color(0x3ba8e6);
const COL_DECAL_ACID = new THREE.Color(0x7942cc);
const COL_DECAL_SCORCH = new THREE.Color(0x6e2712);

export class VfxRenderer {
  readonly group = new THREE.Group();
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  private routeLine: THREE.Mesh | null = null;
  private routeMat: THREE.ShaderMaterial;
  private routePulseMesh: THREE.Mesh | null = null;
  private routePulseMat: THREE.MeshBasicMaterial;
  private lastRoute: GameState['route'] = null;

  private airTrackLine: THREE.Line;
  private airTrackMat: THREE.LineBasicMaterial;

  // Batched InstancedMesh pools (4 draw calls total instead of 188+)
  private beamMesh: THREE.InstancedMesh;
  private pillarMesh: THREE.InstancedMesh;
  private ringMesh: THREE.InstancedMesh;
  private decalMesh: THREE.InstancedMesh;

  private zonePool: {
    group: THREE.Group;
    vortexMesh: THREE.Mesh;
    vortexMat: THREE.ShaderMaterial;
    solarMesh: THREE.Mesh;
    solarMat: THREE.ShaderMaterial;
    mandalaMesh: THREE.Mesh;
    mandalaMat: THREE.ShaderMaterial;
    cloudGroup: THREE.Group;
    cloudMat: THREE.MeshStandardMaterial;
  }[] = [];

  // Reusable scratch objects (zero per-frame GC allocations)
  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  private upVec = new THREE.Vector3(0, 1, 0);
  private vA = new THREE.Vector3();
  private vB = new THREE.Vector3();
  private vDir = new THREE.Vector3();
  private projVec = new THREE.Vector3();

  constructor(private mats: MaterialPool) {
    this.routeMat = this.trackMat(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      blending: THREE.AdditiveBlending,
      uniforms: { clock: {value:0}, tint: {value:COL_ROUTE_NORMAL.clone()}, gain: {value:1} },
      vertexShader: `
        varying vec2 path;
        void main(){ path=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }
      `,
      fragmentShader: `
        uniform float clock, gain;
        uniform vec3 tint;
        varying vec2 path;
        void main(){
          float d=abs(path.y);
          float spark=pow(max(0.,cos(path.x*.92-clock*2.8)),8.);
          float glow=(1.-smoothstep(.0,1.,d))*.37 + (1.-smoothstep(.0,.23,d))*.6;
          gl_FragColor=vec4(tint*(.85+spark),glow*(.55+spark*.45)*gain);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.routePulseMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfff0b3,
        fog: false,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );

    const airPts = AIR_SEG.pts.map(
      ([x, y]) => new THREE.Vector3(gridToWorldX(x), 1.75, gridToWorldZ(y)),
    );
    const airGeo = this.trackGeo(new THREE.BufferGeometry().setFromPoints(airPts));
    this.airTrackMat = this.trackMat(
      new THREE.LineBasicMaterial({
        color: 0x6ce8ff,
        transparent: true,
        opacity: 0.16,
      }),
    );
    this.airTrackLine = new THREE.Line(airGeo, this.airTrackMat);
    this.group.add(this.airTrackLine);

    // 1. Batched Laser / Lightning Beams -> 1 Draw Call
    const beamGeo = this.trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 1, 6, 1, true));
    const beamMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.beamMesh = new THREE.InstancedMesh(beamGeo, beamMat, MAX_BEAMS);
    this.beamMesh.frustumCulled = false;
    this.beamMesh.count = 0;
    this.group.add(this.beamMesh);

    // 2. Batched Sky Pillars -> 1 Draw Call
    const pilGeo = this.trackGeo(new THREE.CylinderGeometry(0.42, 0.52, 16, 12, 1, true));
    pilGeo.translate(0, 8, 0);
    const pilMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.pillarMesh = new THREE.InstancedMesh(pilGeo, pilMat, MAX_PILLARS);
    this.pillarMesh.frustumCulled = false;
    this.pillarMesh.count = 0;
    this.group.add(this.pillarMesh);

    // 3. Batched Shockwave Rings & Arcane Runes -> 1 Draw Call
    const ringGeo = this.trackGeo(new THREE.RingGeometry(0.84, 1.0, 28));
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.ringMesh = new THREE.InstancedMesh(ringGeo, ringMat, MAX_RINGS);
    this.ringMesh.frustumCulled = false;
    this.ringMesh.count = 0;
    this.group.add(this.ringMesh);

    // 4. Batched Ground Decals (Scorch / Frost / Acid) -> 1 Draw Call
    const decGeo = this.trackGeo(new THREE.CircleGeometry(1, 20));
    decGeo.rotateX(-Math.PI / 2);
    const decMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      }),
    );
    this.decalMesh = new THREE.InstancedMesh(decGeo, decMat, MAX_DECALS);
    this.decalMesh.frustumCulled = false;
    this.decalMesh.count = 0;
    this.group.add(this.decalMesh);

    // 5. Persistent Area Zones (Vortex / Solar / Timewarp / Storm Clouds)
    const zonePlane = this.trackGeo(new THREE.PlaneGeometry(2, 2));
    zonePlane.rotateX(-Math.PI / 2);
    const puffGeo = this.trackGeo(new THREE.IcosahedronGeometry(0.55, 1));
    for (let i = 0; i < MAX_ZONES; i++) {
      const grp = new THREE.Group();
      grp.visible = false;

      const vortexMat = this.mats.createVortexShader('#7a4dff', '#ff82c9');
      const vortexMesh = new THREE.Mesh(zonePlane, vortexMat);
      vortexMesh.position.y = 0.09;
      grp.add(vortexMesh);

      const solarMat = this.mats.createSolarZoneShader();
      const solarMesh = new THREE.Mesh(zonePlane, solarMat);
      solarMesh.position.y = 0.08;
      grp.add(solarMesh);

      const mandalaMat = this.mats.createMandalaShader('#7efce8');
      const mandalaMesh = new THREE.Mesh(zonePlane, mandalaMat);
      mandalaMesh.position.y = 0.09;
      grp.add(mandalaMesh);

      const cloudGroup = new THREE.Group();
      cloudGroup.position.y = 2.4;
      const cloudMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x334766,
          emissive: 0x55a8ff,
          emissiveIntensity: 0.7,
          roughness: 0.85,
          transparent: true,
          opacity: 0.82,
          flatShading: true,
        }),
      );
      const puffOffsets: [number, number, number, number][] = [
        [0, 0.12, 0, 1.15],
        [-0.55, -0.05, 0.25, 0.85],
        [0.55, -0.04, -0.22, 0.9],
        [0.12, 0.05, 0.52, 0.78],
        [-0.2, -0.02, -0.5, 0.8],
      ];
      for (const [px, py, pz, ps] of puffOffsets) {
        const pf = new THREE.Mesh(puffGeo, cloudMat);
        pf.position.set(px, py, pz);
        pf.scale.set(ps * 1.25, ps * 0.65, ps * 1.2);
        cloudGroup.add(pf);
      }
      grp.add(cloudGroup);

      this.group.add(grp);
      this.zonePool.push({
        group: grp,
        vortexMesh,
        vortexMat,
        solarMesh,
        solarMat,
        mandalaMesh,
        mandalaMat,
        cloudGroup,
        cloudMat,
      });
    }
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private rebuildRouteVisual(S: GameState): void {
    if (this.routeLine) {
      this.group.remove(this.routeLine);
      this.routeLine.geometry.dispose();
      this.routeLine = null;
    }
    if (this.routePulseMesh) {
      this.group.remove(this.routePulseMesh);
      this.routePulseMesh.geometry.dispose();
      this.routePulseMesh = null;
    }
    if (!S.route || !S.route.cells.length) return;

    const pts = S.route.cells.map(
      c => new THREE.Vector3(gridToWorldX(gxOf(c) + 0.5), 0.075, gridToWorldZ(gyOf(c) + 0.5)),
    );
    const ribbon: number[] = [], uv: number[] = [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i-1], b = pts[i];
      for (const k of [0,1,2,2,1,3]) {
        const side = k%2 ? 1 : -1;
        const point = k < 2 ? a : b;
        ribbon.push(point.x-(b.z-a.z)*side*.14,.065,point.z+(b.x-a.x)*side*.14);
        uv.push(k<2 ? i-1 : i,side);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(ribbon,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    this.routeLine = new THREE.Mesh(geo, this.routeMat);
    this.group.add(this.routeLine);

    // Merge the direction chevrons into one buffer, rebuilt only on route changes.
    const vertices: number[] = [];
    for (let i = 1; i < pts.length; i += 4) {
      const a = pts[i - 1], b = pts[i];
      const dx = b.x - a.x, dz = b.z - a.z;
      const vertex = (along: number, across: number) => {
        vertices.push(a.x + dx * along - dz * across, 0.085, a.z + dz * along + dx * across);
      };
      for (const side of [-0.16, 0.16]) {
        vertex(0.7, 0);
        vertex(0.36, side);
        vertex(0.48, 0);
      }
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    this.routePulseMesh = new THREE.Mesh(pGeo, this.routePulseMat);
    this.group.add(this.routePulseMesh);
  }

  update(S: GameState, time: number, isFlyWave: boolean, darkTheme = false): void {
    if (S.route !== this.lastRoute) {
      this.rebuildRouteVisual(S);
      this.lastRoute = S.route;
    }
    // Keep route crystal-clear under dark boss / void / frost weather themes
    this.routeMat.uniforms.tint.value.copy(darkTheme ? COL_ROUTE_DARK : COL_ROUTE_NORMAL);
    this.routeMat.uniforms.clock.value = time;
    const density = Math.min(1, 240 / Math.max(1, S.route?.cells.length ?? 0));
    this.routeMat.uniforms.gain.value = (isFlyWave ? .26 : S.phase === 'COMBAT' ? .66 : .94) * Math.sqrt(density);
    this.routePulseMat.opacity = (darkTheme ? .86 : .76) * Math.sqrt(density);
    this.airTrackMat.opacity = isFlyWave ? 0.74 + Math.sin(time * 4) * 0.16 : 0.12;

    // 1. Batched Beams
    let bCount = 0;
    for (let i = 0; i < S.beams.length && bCount < MAX_BEAMS; i++) {
      const b = S.beams[i];
      this.vA.set(gridToWorldX(b.x1), Math.max(0.15, b.z1), gridToWorldZ(b.y1));
      this.vB.set(gridToWorldX(b.x2), Math.max(0.15, b.z2), gridToWorldZ(b.y2));
      this.vDir.subVectors(this.vB, this.vA);
      const len = Math.max(0.05, this.vDir.length());
      this.dummy.position.addVectors(this.vA, this.vB).multiplyScalar(0.5);
      this.dummy.quaternion.setFromUnitVectors(this.upVec, this.vDir.normalize());
      const frac = Math.max(0, b.life / b.maxLife);
      const rad = Math.max(0.5, b.w * 0.42) * (0.45 + frac * 0.55);
      this.dummy.scale.set(rad, len, rad);
      this.dummy.updateMatrix();
      this.beamMesh.setMatrixAt(bCount, this.dummy.matrix);
      // Additive blending naturally fades brightness to transparent as color approaches 0
      this.tmpColor.set(b.col).multiplyScalar(frac);
      this.beamMesh.setColorAt(bCount, this.tmpColor);
      bCount++;
    }
    this.beamMesh.count = bCount;
    if (bCount > 0) {
      this.beamMesh.instanceMatrix.needsUpdate = true;
      if (this.beamMesh.instanceColor) this.beamMesh.instanceColor.needsUpdate = true;
    }

    // 2. Batched Sky Pillars
    let pCount = 0;
    this.dummy.rotation.set(0, 0, 0);
    for (let i = 0; i < S.pillars.length && pCount < MAX_PILLARS; i++) {
      const p = S.pillars[i];
      const frac = Math.max(0, p.life / p.maxLife);
      this.dummy.position.set(gridToWorldX(p.x), 0.04, gridToWorldZ(p.y));
      const r = .45 * p.width * (0.65 + (1 - frac) * 0.55);
      this.dummy.scale.set(r, 1, r);
      this.dummy.updateMatrix();
      this.pillarMesh.setMatrixAt(pCount, this.dummy.matrix);
      this.tmpColor.set(p.col).multiplyScalar(frac);
      this.pillarMesh.setColorAt(pCount, this.tmpColor);
      pCount++;
    }
    this.pillarMesh.count = pCount;
    if (pCount > 0) {
      this.pillarMesh.instanceMatrix.needsUpdate = true;
      if (this.pillarMesh.instanceColor) this.pillarMesh.instanceColor.needsUpdate = true;
    }

    // 3. Batched Shockwave Rings + Runes
    let rCount = 0;
    for (let i = 0; i < S.rings.length && rCount < MAX_RINGS; i++) {
      const r = S.rings[i];
      const prog = 1 - Math.max(0, r.life / r.maxLife);
      const rad = Math.max(0.2, r.maxR * (0.25 + prog * 0.75));
      this.dummy.position.set(gridToWorldX(r.x), 0.08, gridToWorldZ(r.y));
      this.dummy.scale.set(rad, 1, rad);
      this.dummy.updateMatrix();
      this.ringMesh.setMatrixAt(rCount, this.dummy.matrix);
      this.tmpColor.set(r.col).multiplyScalar(1 - prog);
      this.ringMesh.setColorAt(rCount, this.tmpColor);
      rCount++;
    }
    for (let i = 0; i < S.runes.length && rCount < MAX_RINGS; i++) {
      const rn = S.runes[i];
      const frac = Math.max(0, rn.life / rn.maxLife);
      this.dummy.position.set(gridToWorldX(rn.x), 0.1, gridToWorldZ(rn.y));
      this.dummy.scale.set(rn.r, 1, rn.r);
      this.dummy.updateMatrix();
      this.ringMesh.setMatrixAt(rCount, this.dummy.matrix);
      this.tmpColor.set(rn.col).multiplyScalar(frac);
      this.ringMesh.setColorAt(rCount, this.tmpColor);
      rCount++;
    }
    this.ringMesh.count = rCount;
    if (rCount > 0) {
      this.ringMesh.instanceMatrix.needsUpdate = true;
      if (this.ringMesh.instanceColor) this.ringMesh.instanceColor.needsUpdate = true;
    }

    // 4. Batched Ground Decals
    let dCount = 0;
    for (let i = 0; i < S.decals.length && dCount < MAX_DECALS; i++) {
      const d = S.decals[i];
      const frac = Math.max(0, d.life / d.maxLife);
      const rad = d.r * (0.55 + frac * 0.45);
      this.dummy.position.set(gridToWorldX(d.x), 0.045, gridToWorldZ(d.y));
      this.dummy.scale.set(rad, 1, rad);
      this.dummy.updateMatrix();
      this.decalMesh.setMatrixAt(dCount, this.dummy.matrix);
      this.tmpColor.copy(
        d.kind === 'frost'
          ? COL_DECAL_FROST
          : d.kind === 'acid'
            ? COL_DECAL_ACID
            : COL_DECAL_SCORCH,
      );
      this.decalMesh.setColorAt(dCount, this.tmpColor);
      dCount++;
    }
    this.decalMesh.count = dCount;
    if (dCount > 0) {
      this.decalMesh.instanceMatrix.needsUpdate = true;
      if (this.decalMesh.instanceColor) this.decalMesh.instanceColor.needsUpdate = true;
    }

    // 5. Persistent Area Zones
    for (let i = 0; i < MAX_ZONES; i++) {
      const slot = this.zonePool[i];
      const z = S.zones[i];
      if (!z) {
        slot.group.visible = false;
        continue;
      }
      slot.group.visible = true;
      slot.group.position.set(gridToWorldX(z.x), 0, gridToWorldZ(z.y));
      const alpha = Math.min(1, z.life / Math.min(0.6, z.maxLife));

      const isVortex = z.kind === 'blackhole' || z.kind === 'oblivion';
      const isSolar = z.kind === 'solar';
      const isTime = z.kind === 'timewarp';
      const isCloud = z.kind === 'storm' || z.kind === 'doomstorm';

      slot.vortexMesh.visible = isVortex;
      slot.solarMesh.visible = isSolar;
      slot.mandalaMesh.visible = isTime;
      slot.cloudGroup.visible = isCloud;

      if (isVortex) {
        slot.vortexMesh.scale.setScalar(z.r);
        slot.vortexMat.uniforms.uTime.value = time;
        slot.vortexMat.uniforms.uAlpha.value = alpha;
        slot.vortexMat.uniforms.uColA.value.set(z.kind === 'oblivion' ? '#a65cff' : '#5842ff');
        slot.vortexMat.uniforms.uColB.value.set(z.kind === 'oblivion' ? '#ff6ba6' : '#80dcff');
      } else if (isSolar) {
        slot.solarMesh.scale.setScalar(z.r);
        slot.solarMat.uniforms.uTime.value = time;
        slot.solarMat.uniforms.uAlpha.value = alpha;
      } else if (isTime) {
        slot.mandalaMesh.scale.setScalar(z.r);
        slot.mandalaMat.uniforms.uTime.value = time * 1.4;
        slot.mandalaMat.uniforms.uAlpha.value = alpha;
      } else if (isCloud) {
        const isDoom = z.kind === 'doomstorm';
        slot.cloudGroup.scale.setScalar(z.r * 0.48);
        slot.cloudGroup.rotation.y = time * 0.85;
        slot.cloudMat.color.setHex(isDoom ? 0x451b2e : 0x2c4266);
        slot.cloudMat.emissive.setHex(isDoom ? 0xff4578 : 0x5cc5ff);
        slot.cloudMat.opacity = alpha * 0.45;
      }
    }
  }

  drawOverlay2D(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    camera: THREE.Camera,
    S: GameState,
  ): void {
    ctx.clearRect(0, 0, width, height);

    if (S.flashAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.42, S.flashAlpha);
      ctx.fillStyle = S.flashCol;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    if (S.phase === 'COMBAT' && S.enemies.length > 0) {
      for (let i = 0; i < S.enemies.length; i++) {
        const e = S.enemies[i];
        if (e.dead || (!e.trait && e.hp >= e.maxHp * 0.999)) continue;
        this.projVec.set(
          gridToWorldX(e.x),
          e.fly ? 2.55 : e.isBoss ? 3.9 : 1.23,
          gridToWorldZ(e.y),
        );
        this.projVec.project(camera);
        if (this.projVec.z < -1 || this.projVec.z > 1) continue;
        const sx = (this.projVec.x * 0.5 + 0.5) * width;
        const sy = (-this.projVec.y * 0.5 + 0.5) * height;
        if (sx < -30 || sx > width + 30 || sy < -20 || sy > height + 20) continue;

        if (e.trait) {
          ctx.save();
          ctx.font = 'bold 10px system-ui';
          ctx.textAlign = 'center';
          ctx.fillStyle = '#111426ee';
          ctx.fillRect(sx-14,sy-19,28,14);
          ctx.fillStyle = '#ffcd80';
          ctx.fillText(traits[e.trait][0],sx,sy-8);
          ctx.restore();
        }
        const bw = e.isBoss ? 56 : 26;
        const bh = e.isBoss ? 5.5 : 3.2;
        const ratio = Math.max(0, Math.min(1, e.hp / e.maxHp));
        // High-contrast dark backdrop + subtle luminous rim for readability in crimson/void weather
        ctx.fillStyle = 'rgba(6, 9, 18, 0.92)';
        ctx.fillRect(sx - bw / 2 - 1.5, sy - bh / 2 - 1.5, bw + 3, bh + 3);
        ctx.strokeStyle = e.isBoss ? 'rgba(255, 198, 120, 0.72)' : 'rgba(220, 236, 255, 0.35)';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(sx - bw / 2 - 1.5, sy - bh / 2 - 1.5, bw + 3, bh + 3);
        ctx.fillStyle = e.isBoss
          ? '#ff5475'
          : ratio > 0.5
            ? '#52e8ae'
            : ratio > 0.25
              ? '#f7ca62'
              : '#ff6678';
        ctx.fillRect(sx - bw / 2, sy - bh / 2, bw * ratio, bh);
      }
    }

    if (!S.floats.length) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = Math.max(0, S.floats.length - 9); i < S.floats.length; i++) {
      const f = S.floats[i];
      this.projVec.set(gridToWorldX(f.x), Math.max(0.4, f.z), gridToWorldZ(f.y));
      this.projVec.project(camera);
      if (this.projVec.z < -1 || this.projVec.z > 1) continue;
      const sx = (this.projVec.x * 0.5 + 0.5) * width;
      const sy = (-this.projVec.y * 0.5 + 0.5) * height;
      if (sx < -60 || sx > width + 60 || sy < -40 || sy > height + 40) continue;

      const alpha = Math.min(1, (f.life / f.maxLife) * 1.45);
      ctx.globalAlpha = alpha;
      ctx.font = f.big
        ? '800 15px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif'
        : '700 12px "PingFang SC", "Microsoft YaHei", system-ui, sans-serif';
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = 'rgba(8, 10, 18, 0.92)';
      ctx.strokeText(f.text, sx, sy);
      ctx.fillStyle = f.col;
      ctx.fillText(f.text, sx, sy);
    }
    ctx.restore();
  }

  dispose(): void {
    if (this.routeLine) this.routeLine.geometry.dispose();
    if (this.routePulseMesh) this.routePulseMesh.geometry.dispose();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
