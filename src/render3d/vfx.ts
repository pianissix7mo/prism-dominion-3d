import * as THREE from 'three';
import { AIR_SEG, gridToWorldX, gridToWorldZ, gxOf, gyOf } from '../data/constants';
import type { GameState } from '../sim/state';
import type { MaterialPool } from './materials';

const MAX_BEAMS = 80;
const MAX_PILLARS = 24;
const MAX_RINGS = 48;
const MAX_DECALS = 36;
const MAX_ZONES = 12;

export class VfxRenderer {
  readonly group = new THREE.Group();
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  private routeLine: THREE.Line | null = null;
  private routeMat: THREE.LineBasicMaterial;
  private routePulseMesh: THREE.Points | null = null;
  private routePulseMat: THREE.PointsMaterial;
  private lastRouteVersion = -1;

  private airTrackLine: THREE.Line;
  private airTrackMat: THREE.LineBasicMaterial;

  private beamPool: THREE.Mesh[] = [];
  private pillarPool: THREE.Mesh[] = [];
  private ringPool: THREE.Mesh[] = [];
  private decalPool: THREE.Mesh[] = [];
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

  private upVec = new THREE.Vector3(0, 1, 0);
  private vA = new THREE.Vector3();
  private vB = new THREE.Vector3();
  private vDir = new THREE.Vector3();
  private projVec = new THREE.Vector3();

  constructor(private mats: MaterialPool) {
    this.routeMat = this.trackMat(
      new THREE.LineBasicMaterial({
        color: 0xf6d478,
        transparent: true,
        opacity: 0.75,
      }),
    );
    this.routePulseMat = this.trackMat(
      new THREE.PointsMaterial({
        color: 0xfff0b3,
        size: 0.24,
        transparent: true,
        opacity: 0.9,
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

    const beamGeo = this.trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 1, 6, 1, true));
    for (let i = 0; i < MAX_BEAMS; i++) {
      const m = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      const mesh = new THREE.Mesh(beamGeo, m);
      mesh.visible = false;
      this.group.add(mesh);
      this.beamPool.push(mesh);
    }

    const pilGeo = this.trackGeo(new THREE.CylinderGeometry(0.42, 0.52, 16, 12, 1, true));
    pilGeo.translate(0, 8, 0);
    for (let i = 0; i < MAX_PILLARS; i++) {
      const m = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.65,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      const mesh = new THREE.Mesh(pilGeo, m);
      mesh.visible = false;
      this.group.add(mesh);
      this.pillarPool.push(mesh);
    }

    const ringGeo = this.trackGeo(new THREE.RingGeometry(0.84, 1.0, 28));
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_RINGS; i++) {
      const m = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      );
      const mesh = new THREE.Mesh(ringGeo, m);
      mesh.visible = false;
      this.group.add(mesh);
      this.ringPool.push(mesh);
    }

    const decGeo = this.trackGeo(new THREE.CircleGeometry(1, 20));
    decGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_DECALS; i++) {
      const m = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x331100,
          transparent: true,
          opacity: 0.35,
          depthWrite: false,
        }),
      );
      const mesh = new THREE.Mesh(decGeo, m);
      mesh.visible = false;
      this.group.add(mesh);
      this.decalPool.push(mesh);
    }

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
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    this.routeLine = new THREE.Line(geo, this.routeMat);
    this.group.add(this.routeLine);

    const pPts: THREE.Vector3[] = [];
    for (let i = 0; i < pts.length; i += 4) pPts.push(pts[i]);
    const pGeo = new THREE.BufferGeometry().setFromPoints(pPts);
    this.routePulseMesh = new THREE.Points(pGeo, this.routePulseMat);
    this.group.add(this.routePulseMesh);
  }

  update(S: GameState, time: number, isFlyWave: boolean): void {
    if (S.boardVersion !== this.lastRouteVersion) {
      this.rebuildRouteVisual(S);
      this.lastRouteVersion = S.boardVersion;
    }
    this.routeMat.opacity = 0.54 + Math.sin(time * 2.5) * 0.16;
    this.airTrackMat.opacity = isFlyWave ? 0.72 + Math.sin(time * 4) * 0.16 : 0.12;

    for (let i = 0; i < MAX_BEAMS; i++) {
      const mesh = this.beamPool[i];
      const b = S.beams[i];
      if (!b) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      this.vA.set(gridToWorldX(b.x1), Math.max(0.15, b.z1), gridToWorldZ(b.y1));
      this.vB.set(gridToWorldX(b.x2), Math.max(0.15, b.z2), gridToWorldZ(b.y2));
      this.vDir.subVectors(this.vB, this.vA);
      const len = Math.max(0.05, this.vDir.length());
      mesh.position.addVectors(this.vA, this.vB).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(this.upVec, this.vDir.normalize());
      const frac = Math.max(0, b.life / b.maxLife);
      const rad = Math.max(0.5, b.w * 0.42) * (0.45 + frac * 0.55);
      mesh.scale.set(rad, len, rad);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.color.set(b.col);
      mat.opacity = frac * 0.92;
    }

    for (let i = 0; i < MAX_PILLARS; i++) {
      const mesh = this.pillarPool[i];
      const p = S.pillars[i];
      if (!p) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      const frac = Math.max(0, p.life / p.maxLife);
      mesh.position.set(gridToWorldX(p.x), 0.04, gridToWorldZ(p.y));
      const r = p.width * (0.65 + (1 - frac) * 0.55);
      mesh.scale.set(r, 1, r);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.color.set(p.col);
      mat.opacity = frac * 0.72;
    }

    let rIdx = 0;
    for (let i = 0; i < S.rings.length && rIdx < MAX_RINGS; i++, rIdx++) {
      const mesh = this.ringPool[rIdx];
      const r = S.rings[i];
      mesh.visible = true;
      const prog = 1 - Math.max(0, r.life / r.maxLife);
      const rad = Math.max(0.2, r.maxR * (0.25 + prog * 0.75));
      mesh.position.set(gridToWorldX(r.x), 0.08, gridToWorldZ(r.y));
      mesh.scale.set(rad, 1, rad);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.color.set(r.col);
      mat.opacity = (1 - prog) * 0.85;
    }
    for (let i = 0; i < S.runes.length && rIdx < MAX_RINGS; i++, rIdx++) {
      const mesh = this.ringPool[rIdx];
      const rn = S.runes[i];
      mesh.visible = true;
      const frac = Math.max(0, rn.life / rn.maxLife);
      mesh.position.set(gridToWorldX(rn.x), 0.1, gridToWorldZ(rn.y));
      mesh.scale.set(rn.r, 1, rn.r);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.color.set(rn.col);
      mat.opacity = frac * 0.88;
    }
    for (; rIdx < MAX_RINGS; rIdx++) this.ringPool[rIdx].visible = false;

    for (let i = 0; i < MAX_DECALS; i++) {
      const mesh = this.decalPool[i];
      const d = S.decals[i];
      if (!d) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      mesh.position.set(gridToWorldX(d.x), 0.045, gridToWorldZ(d.y));
      mesh.scale.set(d.r, 1, d.r);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(
        d.kind === 'frost' ? 0x3ba8e6 : d.kind === 'acid' ? 0x7942cc : 0x5c2010,
      );
      mat.opacity = Math.max(0, d.life / d.maxLife) * 0.34;
    }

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
        slot.cloudMat.opacity = alpha * 0.85;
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
      for (const e of S.enemies) {
        if (e.dead || e.hp >= e.maxHp * 0.999) continue;
        this.projVec.set(
          gridToWorldX(e.x),
          e.fly ? 2.35 : e.isBoss ? 1.55 : 0.95,
          gridToWorldZ(e.y),
        );
        this.projVec.project(camera);
        if (this.projVec.z < -1 || this.projVec.z > 1) continue;
        const sx = (this.projVec.x * 0.5 + 0.5) * width;
        const sy = (-this.projVec.y * 0.5 + 0.5) * height;
        if (sx < -30 || sx > width + 30 || sy < -20 || sy > height + 20) continue;

        const bw = e.isBoss ? 52 : 24;
        const bh = e.isBoss ? 5 : 3;
        const ratio = Math.max(0, Math.min(1, e.hp / e.maxHp));
        ctx.fillStyle = 'rgba(10, 14, 24, 0.85)';
        ctx.fillRect(sx - bw / 2 - 1, sy - bh / 2 - 1, bw + 2, bh + 2);
        ctx.fillStyle = e.isBoss
          ? '#ff5475'
          : ratio > 0.5
            ? '#52e0a8'
            : ratio > 0.25
              ? '#f5c762'
              : '#ff6b78';
        ctx.fillRect(sx - bw / 2, sy - bh / 2, bw * ratio, bh);
      }
    }

    if (!S.floats.length) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const f of S.floats) {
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
      ctx.strokeStyle = 'rgba(8, 10, 18, 0.9)';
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
