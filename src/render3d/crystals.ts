import * as THREE from 'three';
import { QUAL, gridToWorldX, gridToWorldZ, gxOf, gyOf } from '../data/constants';
import { ELEMENTS } from '../data/elements';
import { SPECIALS } from '../data/specials';
import type { GameState, GemCell } from '../sim/state';
import type { MaterialPool } from './materials';

interface TowerVisual {
  sig: string;
  root: THREE.Group;
  crystalPivot: THREE.Group;
  coreMesh: THREE.Mesh;
  rings: { mesh: THREE.Object3D; sx: number; sy: number; sz: number }[];
  satellites: { mesh: THREE.Object3D; radius: number; height: number; speed: number; phase: number }[];
  mandalas: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; speed: number }[];
  baseCrystalY: number;
  isCandidate: boolean;
}

export class CrystalTowerManager {
  readonly group = new THREE.Group();
  private visuals = new Map<number, TowerVisual>();
  private geos = new Map<string, THREE.BufferGeometry>();
  private sharedRingGeos: THREE.TorusGeometry[] = [];
  private sharedSatGeo: THREE.OctahedronGeometry;
  private sharedMandalaGeo: THREE.PlaneGeometry;
  private sharedPedestalLow: THREE.CylinderGeometry;
  private sharedPedestalMid: THREE.CylinderGeometry;
  private sharedPedestalHex: THREE.CylinderGeometry;
  private sharedPedestalShrine: THREE.CylinderGeometry;
  private sharedStarGeo: THREE.OctahedronGeometry;
  private lastBoardVersion = -1;
  private activePointLights = 0;
  private seenIds = new Set<number>();
  private toRemove: number[] = [];

  constructor(private mats: MaterialPool) {
    this.sharedSatGeo = new THREE.OctahedronGeometry(0.14, 0);
    this.sharedMandalaGeo = new THREE.PlaneGeometry(1, 1);
    this.sharedPedestalLow = new THREE.CylinderGeometry(0.36, 0.44, 0.16, 6);
    this.sharedPedestalMid = new THREE.CylinderGeometry(0.34, 0.44, 0.24, 8);
    this.sharedPedestalHex = new THREE.CylinderGeometry(0.42, 0.48, 0.3, 6);
    this.sharedPedestalShrine = new THREE.CylinderGeometry(0.46, 0.52, 0.34, 8);
    this.sharedStarGeo = new THREE.OctahedronGeometry(0.08, 0);
    this.sharedRingGeos = [
      new THREE.TorusGeometry(0.52, 0.024, 8, 28),
      new THREE.TorusGeometry(0.68, 0.026, 8, 32),
      new THREE.TorusGeometry(0.86, 0.03, 8, 36),
      new THREE.TorusGeometry(1.06, 0.032, 8, 40),
    ];
    this.buildCrystalGeometries();
  }

  private buildCrystalGeometries(): void {
    // Distinct faceted crystal cuts matching elements & special tiers
    const spire = new THREE.ConeGeometry(0.34, 1.05, 6);
    spire.translate(0, 0.06, 0);
    this.geos.set('spire', spire);

    const obelisk = new THREE.CylinderGeometry(0.14, 0.34, 1.05, 6);
    this.geos.set('obelisk', obelisk);

    const brilliant = new THREE.OctahedronGeometry(0.42, 0);
    brilliant.scale(0.95, 1.35, 0.95);
    this.geos.set('brilliant', brilliant);

    const cushion = new THREE.DodecahedronGeometry(0.38, 0);
    cushion.scale(1.05, 1.15, 1.05);
    this.geos.set('cushion', cushion);

    const step = new THREE.CylinderGeometry(0.26, 0.36, 0.92, 4);
    this.geos.set('step', step);

    const penta = new THREE.CylinderGeometry(0.24, 0.36, 0.96, 5);
    this.geos.set('penta', penta);

    const cabochon = new THREE.IcosahedronGeometry(0.38, 1);
    cabochon.scale(1.0, 1.15, 1.0);
    this.geos.set('cabochon', cabochon);

    const monolith = new THREE.BoxGeometry(0.46, 1.05, 0.46);
    this.geos.set('monolith', monolith);

    const pearlOrb = new THREE.IcosahedronGeometry(0.36, 2);
    this.geos.set('pearl_orb', pearlOrb);

    const amberHex = new THREE.CylinderGeometry(0.28, 0.28, 0.98, 6);
    this.geos.set('amber_hex', amberHex);

    // Special tiered grand spire
    const sovereign = new THREE.OctahedronGeometry(0.56, 0);
    sovereign.scale(0.92, 1.85, 0.92);
    this.geos.set('sovereign', sovereign);
  }

  private pickGeo(cut: string, tier: string): THREE.BufferGeometry {
    if (tier === 'immortal' || tier === 'eternal') return this.geos.get('sovereign')!;
    return this.geos.get(cut) || this.geos.get('brilliant')!;
  }

  private towerSignature(g: GemCell): string {
    return `${g.c}_${g.specId || g.elem}_${g.q}_${g.star}_${g.cand ? 1 : 0}`;
  }

  private createVisual(g: GemCell): TowerVisual {
    const root = new THREE.Group();
    const wx = gridToWorldX(gxOf(g.c) + 0.5);
    const wz = gridToWorldZ(gyOf(g.c) + 0.5);
    root.position.set(wx, 0.02, wz);

    const sp = g.specId ? SPECIALS[g.specId] : null;
    const E = g.elem ? ELEMENTS[g.elem] : null;
    const tier = sp ? sp.tier : 'base';
    const hex = sp ? sp.hex : E!.hex;
    const hi = sp ? sp.hi : E!.hi;
    const cut = sp ? sp.cut : E!.cut;
    const ior = sp ? (tier === 'immortal' || tier === 'eternal' ? 2.4 : 1.9) : E!.ior || 1.65;
    const iridescent =
      tier === 'immortal' ||
      tier === 'eternal' ||
      g.elem === 'opal' ||
      g.elem === 'pearl';

    // 1. Pedestal architecture by tier & quality
    if (tier === 'base') {
      const pedGeo = g.q >= 2 ? this.sharedPedestalMid : this.sharedPedestalLow;
      const pedMat = g.q >= 3 ? this.mats.pedestalGold : this.mats.pedestalStone;
      const ped = new THREE.Mesh(pedGeo, pedMat);
      ped.position.y = g.q >= 2 ? 0.12 : 0.08;
      ped.castShadow = true;
      ped.receiveShadow = true;
      root.add(ped);
      if (g.q >= 2) {
        const trim = new THREE.Mesh(
          this.sharedRingGeos[0],
          g.q >= 3 ? this.mats.ringGold : this.mats.ringPlatinum,
        );
        trim.rotation.x = Math.PI / 2;
        trim.scale.setScalar(0.76);
        trim.position.y = 0.24;
        root.add(trim);
      }
    } else if (tier === 'legendary') {
      const shrine = new THREE.Mesh(this.sharedPedestalHex, this.mats.pedestalStone);
      shrine.position.y = 0.15;
      shrine.castShadow = true;
      root.add(shrine);
      const cap = new THREE.Mesh(this.sharedPedestalLow, this.mats.pedestalGold);
      cap.position.y = 0.34;
      root.add(cap);
    } else if (tier === 'mythic') {
      const shrine = new THREE.Mesh(this.sharedPedestalShrine, this.mats.pedestalGold);
      shrine.position.y = 0.17;
      shrine.castShadow = true;
      root.add(shrine);
    } else {
      // Eternal & Immortal floating sanctuary altar
      const shrine = new THREE.Mesh(this.sharedPedestalShrine, this.mats.pedestalGold);
      shrine.scale.set(1.12, 1.15, 1.12);
      shrine.position.y = 0.2;
      shrine.castShadow = true;
      root.add(shrine);
    }

    // 2. Main faceted PBR crystal + inner emissive core
    const crystalPivot = new THREE.Group();
    const scaleQ =
      tier === 'immortal'
        ? 1.72
        : tier === 'eternal'
          ? 1.46
          : tier === 'mythic'
            ? 1.34
            : tier === 'legendary'
              ? 1.22
              : 0.84 + g.q * 0.14;
    const baseCrystalY =
      tier === 'immortal'
        ? 1.58
        : tier === 'eternal'
          ? 1.32
          : tier === 'mythic'
            ? 1.15
            : tier === 'legendary'
              ? 0.98
              : 0.58 + g.q * 0.14;

    crystalPivot.position.y = baseCrystalY;

    const cGeo = this.pickGeo(cut, tier);
    const cMat = this.mats.getCrystalMaterial(
      sp ? sp.id : g.elem!,
      hex,
      hi,
      ior,
      iridescent,
      g.cand,
    );
    const shell = new THREE.Mesh(cGeo, cMat);
    shell.scale.setScalar(scaleQ);
    shell.castShadow = true;
    crystalPivot.add(shell);

    const coreIntensity =
      tier === 'immortal'
        ? 2.6
        : tier === 'eternal'
          ? 2.2
          : tier === 'mythic'
            ? 1.8
            : tier === 'legendary'
              ? 1.5
              : 1.0 + g.q * 0.25;
    const coreMat = this.mats.getCoreMaterial(sp ? sp.id : g.elem!, hi, coreIntensity);
    const coreMesh = new THREE.Mesh(cGeo, coreMat);
    coreMesh.scale.setScalar(scaleQ * 0.52);
    crystalPivot.add(coreMesh);

    root.add(crystalPivot);

    // 3. Tiered rotating star rings, orbiting crystal satellites, ground mandalas & dynamic point lights
    const rings: TowerVisual['rings'] = [];
    const satellites: TowerVisual['satellites'] = [];
    const mandalas: TowerVisual['mandalas'] = [];

    if (tier === 'legendary') {
      const r1 = new THREE.Mesh(this.sharedRingGeos[0], this.mats.ringGold);
      r1.position.y = baseCrystalY;
      r1.rotation.x = Math.PI * 0.38;
      root.add(r1);
      rings.push({ mesh: r1, sx: 0.3, sy: 1.1, sz: 0.4 });
    } else if (tier === 'mythic') {
      const r1 = new THREE.Mesh(this.sharedRingGeos[0], this.mats.ringGold);
      const r2 = new THREE.Mesh(this.sharedRingGeos[1], this.mats.ringPlatinum);
      r1.position.y = baseCrystalY;
      r2.position.y = baseCrystalY;
      r1.rotation.x = Math.PI * 0.35;
      r2.rotation.y = Math.PI * 0.35;
      root.add(r1, r2);
      rings.push(
        { mesh: r1, sx: 0.55, sy: 1.25, sz: 0.2 },
        { mesh: r2, sx: -0.45, sy: -0.95, sz: 0.5 },
      );
      for (let i = 0; i < 2; i++) {
        const sat = new THREE.Mesh(this.sharedSatGeo, coreMat);
        root.add(sat);
        satellites.push({
          mesh: sat,
          radius: 0.72,
          height: baseCrystalY + 0.1,
          speed: 1.8,
          phase: i * Math.PI,
        });
      }
    } else if (tier === 'eternal') {
      for (let i = 0; i < 3; i++) {
        const rm = new THREE.Mesh(
          this.sharedRingGeos[i],
          i % 2 === 0 ? this.mats.ringGold : this.mats.ringPlatinum,
        );
        rm.position.y = baseCrystalY;
        rm.rotation.set(i * 0.8, i * 1.1, 0);
        root.add(rm);
        rings.push({
          mesh: rm,
          sx: (i % 2 === 0 ? 1 : -1) * (0.45 + i * 0.2),
          sy: (i % 2 === 0 ? -1 : 1) * (0.85 + i * 0.15),
          sz: 0.35,
        });
      }
      for (let i = 0; i < 3; i++) {
        const sat = new THREE.Mesh(this.sharedSatGeo, coreMat);
        sat.scale.setScalar(1.2);
        root.add(sat);
        satellites.push({
          mesh: sat,
          radius: 0.88,
          height: baseCrystalY + 0.15,
          speed: 2.0,
          phase: (i / 3) * Math.PI * 2,
        });
      }
      const mMat = this.mats.createMandalaShader(sp!.ringCol, false);
      const mand = new THREE.Mesh(this.sharedMandalaGeo, mMat);
      mand.rotation.x = -Math.PI / 2;
      mand.scale.setScalar(2.4);
      mand.position.y = 0.05;
      root.add(mand);
      mandalas.push({ mesh: mand, mat: mMat, speed: 1.0 });

      if (this.activePointLights < 4) {
        const pt = new THREE.PointLight(new THREE.Color(sp!.ringCol), 2.4, 7.0, 1.6);
        pt.position.y = baseCrystalY + 0.2;
        root.add(pt);
        this.activePointLights++;
      }
    } else if (tier === 'immortal') {
      // Grand Sanctuary Wonder: 4 counter-rotating rings + 6 rainbow satellites + double counter-rotating ground mandalas
      for (let i = 0; i < 4; i++) {
        const rm = new THREE.Mesh(
          this.sharedRingGeos[i],
          i % 2 === 0 ? this.mats.ringGold : this.mats.ringPlatinum,
        );
        rm.position.y = baseCrystalY;
        rm.rotation.set(i * 0.65, i * 0.9, i * 0.4);
        root.add(rm);
        rings.push({
          mesh: rm,
          sx: (i % 2 === 0 ? 1 : -1) * (0.55 + i * 0.18),
          sy: (i % 2 === 0 ? -1 : 1) * (1.1 + i * 0.16),
          sz: (i % 2 === 0 ? 0.3 : -0.4),
        });
      }
      const rainbowCols = ['#ffe48a', '#ff7096', '#8ef5ff', '#d49eff', '#7dffb2', '#ffb866'];
      for (let i = 0; i < 6; i++) {
        const sMat = this.mats.getCoreMaterial(`imm_sat_${i}`, rainbowCols[i], 2.2);
        const sat = new THREE.Mesh(this.sharedSatGeo, sMat);
        sat.scale.setScalar(1.35);
        root.add(sat);
        satellites.push({
          mesh: sat,
          radius: 1.08,
          height: baseCrystalY + (i % 2 === 0 ? 0.22 : -0.18),
          speed: i % 2 === 0 ? 2.1 : -1.7,
          phase: (i / 6) * Math.PI * 2,
        });
      }
      const m1Mat = this.mats.createMandalaShader('#ffe48a', false);
      const m1 = new THREE.Mesh(this.sharedMandalaGeo, m1Mat);
      m1.rotation.x = -Math.PI / 2;
      m1.scale.setScalar(3.5);
      m1.position.y = 0.06;
      root.add(m1);
      mandalas.push({ mesh: m1, mat: m1Mat, speed: 1.0 });

      const m2Mat = this.mats.createMandalaShader('#d49eff', false);
      const m2 = new THREE.Mesh(this.sharedMandalaGeo, m2Mat);
      m2.rotation.x = -Math.PI / 2;
      m2.scale.setScalar(2.4);
      m2.position.y = 0.08;
      root.add(m2);
      mandalas.push({ mesh: m2, mat: m2Mat, speed: -1.6 });

      if (this.activePointLights < 5) {
        const pt = new THREE.PointLight(0xffe69c, 3.6, 10.5, 1.5);
        pt.position.y = baseCrystalY + 0.3;
        root.add(pt);
        this.activePointLights++;
      }
    }

    // 4. Star infusion indicator pips hovering around pedestal
    const starVis = Math.min(6, g.star || 0);
    for (let s = 0; s < starVis; s++) {
      const a = (s / Math.max(1, starVis)) * Math.PI * 2;
      const pip = new THREE.Mesh(this.sharedStarGeo, this.mats.ringGold);
      pip.position.set(Math.cos(a) * 0.44, 0.38, Math.sin(a) * 0.44);
      root.add(pip);
    }

    this.group.add(root);
    return {
      sig: this.towerSignature(g),
      root,
      crystalPivot,
      coreMesh,
      rings,
      satellites,
      mandalas,
      baseCrystalY,
      isCandidate: g.cand,
    };
  }

  private removeVisual(id: number): void {
    const v = this.visuals.get(id);
    if (!v) return;
    for (const m of v.mandalas) {
      m.mat.dispose();
    }
    v.root.traverse(obj => {
      if (obj instanceof THREE.PointLight) {
        this.activePointLights = Math.max(0, this.activePointLights - 1);
      }
    });
    this.group.remove(v.root);
    this.visuals.delete(id);
  }

  syncAndAnimate(S: GameState, time: number, dt: number): void {
    const needSync = S.boardVersion !== this.lastBoardVersion;
    if (needSync) this.seenIds.clear();

    for (let i = 0; i < S.cells.length; i++) {
      const cell = S.cells[i];
      if (!cell || cell.type !== 'GEM') continue;
      if (needSync) this.seenIds.add(cell.id);
      let vis = this.visuals.get(cell.id);
      if (!vis || (needSync && vis.sig !== this.towerSignature(cell))) {
        if (vis) this.removeVisual(cell.id);
        vis = this.createVisual(cell);
        this.visuals.set(cell.id, vis);
      }

      // Per-frame smooth bobbing, rotation, drop-in bounce, attack recoil & core breathing
      const dropOffset = cell.dropAnim > 0 ? cell.dropAnim * cell.dropAnim * 2.2 : 0;
      const bob = Math.sin(time * 2.3 + cell.id * 0.7) * (cell.specId ? 0.08 : 0.045);
      const recoilLift = cell.recoil * 0.14;
      vis.crystalPivot.position.y = vis.baseCrystalY + bob + dropOffset + recoilLift;
      vis.crystalPivot.rotation.y = cell.spin;

      const recoilScale = 1 + cell.recoil * 0.16;
      vis.crystalPivot.scale.set(
        1 / Math.sqrt(recoilScale),
        recoilScale,
        1 / Math.sqrt(recoilScale),
      );

      // Inner crystal core breathing pulse
      const pulse = 1 + Math.sin(time * 4.5 + cell.id) * 0.09 + cell.recoil * 0.25;
      vis.coreMesh.scale.setScalar(0.52 * pulse * (cell.specId ? 1.15 : QUAL[cell.q].scale));

      for (const r of vis.rings) {
        r.mesh.rotation.x += r.sx * dt;
        r.mesh.rotation.y += r.sy * dt;
        r.mesh.rotation.z += r.sz * dt;
      }
      for (const s of vis.satellites) {
        const a = time * s.speed + s.phase;
        s.mesh.position.set(
          Math.cos(a) * s.radius,
          s.height + Math.sin(time * 3.0 + s.phase) * 0.08,
          Math.sin(a) * s.radius,
        );
        s.mesh.rotation.y = -a * 2;
      }
      for (const m of vis.mandalas) {
        m.mat.uniforms.uTime.value = time * m.speed;
      }
    }

    if (needSync) {
      this.toRemove.length = 0;
      for (const id of this.visuals.keys()) {
        if (!this.seenIds.has(id)) this.toRemove.push(id);
      }
      for (let i = 0; i < this.toRemove.length; i++) {
        this.removeVisual(this.toRemove[i]);
      }
      this.lastBoardVersion = S.boardVersion;
    }
  }

  dispose(): void {
    for (const id of Array.from(this.visuals.keys())) this.removeVisual(id);
    for (const g of this.geos.values()) g.dispose();
    for (const r of this.sharedRingGeos) r.dispose();
    this.sharedSatGeo.dispose();
    this.sharedMandalaGeo.dispose();
    this.sharedPedestalLow.dispose();
    this.sharedPedestalMid.dispose();
    this.sharedPedestalHex.dispose();
    this.sharedPedestalShrine.dispose();
    this.sharedStarGeo.dispose();
  }
}
