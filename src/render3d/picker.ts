import * as THREE from 'three';
import { N, QUAL, gridToWorldX, gridToWorldZ, gxOf, gyOf, worldToGrid } from '../data/constants';
import { ELEMENTS } from '../data/elements';
import { BLUEPRINTS } from '../data/blueprints';
import {
  candGems,
  currentHand,
  gemStat,
  selectedGem,
  towerAuraInfo,
  type GameState,
} from '../sim/state';

const MAX_HOLO = 160;

export class BoardPicker3D {
  readonly group = new THREE.Group();
  readonly pickPlane: THREE.Mesh;

  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private dummy = new THREE.Object3D();

  private hoverFrame: THREE.Mesh;
  private hoverMat: THREE.MeshBasicMaterial;
  private selectFrame: THREE.Mesh;
  private rangeRing: THREE.Mesh;
  private rangeMat: THREE.MeshBasicMaterial;
  private auraRing: THREE.Mesh;
  private auraMat: THREE.MeshBasicMaterial;

  // Holographic blueprint walls + preview starlight route
  private holoMesh: THREE.InstancedMesh;
  private holoRouteLine: THREE.Line | null = null;
  private holoRouteMat: THREE.LineBasicMaterial;
  private lastHoloKey = '';

  // Candidate rings during PICK phase
  private candRings: THREE.Mesh[] = [];
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  constructor() {
    // Dedicated invisible board raycast plane (23x23 centered at origin)
    const planeGeo = this.trackGeo(new THREE.PlaneGeometry(N, N));
    planeGeo.rotateX(-Math.PI / 2);
    const planeMat = this.trackMat(new THREE.MeshBasicMaterial({ visible: false }));
    this.pickPlane = new THREE.Mesh(planeGeo, planeMat);
    this.pickPlane.position.y = 0.02;
    this.group.add(this.pickPlane);

    // Hover tile frame
    const frameGeo = this.trackGeo(new THREE.RingGeometry(0.38, 0.49, 4));
    frameGeo.rotateX(-Math.PI / 2);
    frameGeo.rotateY(Math.PI / 4);
    this.hoverMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x6ce8ff,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.hoverFrame = new THREE.Mesh(frameGeo, this.hoverMat);
    this.hoverFrame.position.y = 0.065;
    this.hoverFrame.visible = false;
    this.group.add(this.hoverFrame);

    // Selected tile frame
    const selMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffe082,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.selectFrame = new THREE.Mesh(frameGeo, selMat);
    this.selectFrame.position.y = 0.07;
    this.selectFrame.visible = false;
    this.group.add(this.selectFrame);

    // Range & Aura circular rings
    const rGeo = this.trackGeo(new THREE.RingGeometry(0.95, 1.0, 56));
    rGeo.rotateX(-Math.PI / 2);
    this.rangeMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x8ce8ff,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.rangeRing = new THREE.Mesh(rGeo, this.rangeMat);
    this.rangeRing.position.y = 0.075;
    this.rangeRing.visible = false;
    this.group.add(this.rangeRing);

    this.auraMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xf7d678,
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.auraRing = new THREE.Mesh(rGeo, this.auraMat);
    this.auraRing.position.y = 0.08;
    this.auraRing.visible = false;
    this.group.add(this.auraRing);

    // Candidate pulsing halos (5 slots)
    const cRingGeo = this.trackGeo(new THREE.RingGeometry(0.46, 0.58, 24));
    cRingGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 5; i++) {
      const m = this.trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x62f2c8,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      );
      const mesh = new THREE.Mesh(cRingGeo, m);
      mesh.position.y = 0.085;
      mesh.visible = false;
      this.group.add(mesh);
      this.candRings.push(mesh);
    }

    // Holographic Blueprint Wall Preview (InstancedMesh)
    const holoGeo = this.trackGeo(new THREE.BoxGeometry(0.84, 0.44, 0.84));
    const holoMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.holoMesh = new THREE.InstancedMesh(holoGeo, holoMat, MAX_HOLO);
    this.holoMesh.frustumCulled = false;
    this.holoMesh.count = 0;
    this.group.add(this.holoMesh);

    this.holoRouteMat = this.trackMat(
      new THREE.LineBasicMaterial({
        color: 0x62f2ff,
        transparent: true,
        opacity: 0.78,
      }),
    );
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  pickCell(clientX: number, clientY: number, rect: DOMRect, camera: THREE.Camera): number {
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, camera);
    const hits = this.raycaster.intersectObject(this.pickPlane, false);
    if (!hits.length) return -1;
    const pt = hits[0].point;
    return worldToGrid(pt.x, pt.z);
  }

  private syncBlueprintHolo(S: GameState): void {
    const bpId = S.previewBpId || (S.coachOn && S.phase === 'PLACE' ? S.activeBpId : null);
    const isFullPreview = !!S.previewBpId;
    const key = `${bpId || ''}_${isFullPreview ? 1 : 0}_${S.boardVersion}`;
    if (key === this.lastHoloKey) return;
    this.lastHoloKey = key;

    if (this.holoRouteLine) {
      this.group.remove(this.holoRouteLine);
      this.holoRouteLine.geometry.dispose();
      this.holoRouteLine = null;
    }

    const bp = bpId ? BLUEPRINTS[bpId] : null;
    if (!bp) {
      this.holoMesh.count = 0;
      return;
    }

    const wallCol = new THREE.Color('#47d7ff');
    const starCol = new THREE.Color('#ffe070');
    let count = 0;

    for (const c of bp.order) {
      if (count >= MAX_HOLO) break;
      if (!isFullPreview && S.cells[c] !== null) continue;
      const wx = gridToWorldX(gxOf(c) + 0.5);
      const wz = gridToWorldZ(gyOf(c) + 0.5);
      const isStar = bp.towerSet.has(c);
      this.dummy.position.set(wx, isStar ? 0.28 : 0.22, wz);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1, isStar ? 1.35 : 0.95, 1);
      this.dummy.updateMatrix();
      this.holoMesh.setMatrixAt(count, this.dummy.matrix);
      this.holoMesh.setColorAt(count, isStar ? starCol : wallCol);
      count++;
    }
    this.holoMesh.count = count;
    this.holoMesh.instanceMatrix.needsUpdate = true;
    if (this.holoMesh.instanceColor) this.holoMesh.instanceColor.needsUpdate = true;

    if (isFullPreview && bp.finalRoute) {
      const pts = bp.finalRoute.cells.map(
        c => new THREE.Vector3(gridToWorldX(gxOf(c) + 0.5), 0.16, gridToWorldZ(gyOf(c) + 0.5)),
      );
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      this.holoRouteLine = new THREE.Line(geo, this.holoRouteMat);
      this.group.add(this.holoRouteLine);
    }
  }

  update(S: GameState, time: number): void {
    this.syncBlueprintHolo(S);

    // 1. Hover Frame
    if (S.hoverCell >= 0) {
      this.hoverFrame.visible = true;
      this.hoverFrame.position.set(
        gridToWorldX(gxOf(S.hoverCell) + 0.5),
        0.065,
        gridToWorldZ(gyOf(S.hoverCell) + 0.5),
      );
      const placing = S.phase === 'PLACE' || !!S.forgeMode;
      if (placing && S.hoverPreview) {
        this.hoverMat.color.setHex(S.hoverPreview.ok ? 0x54f0c0 : 0xff5a6e);
      } else {
        this.hoverMat.color.setHex(0x88dcff);
      }
      const sc = 0.96 + Math.sin(time * 6) * 0.04;
      this.hoverFrame.scale.setScalar(sc);
    } else {
      this.hoverFrame.visible = false;
    }

    // 2. Selected Cell Frame + Range & Aura Rings
    const selG = selectedGem(S);
    if (S.selectedCell >= 0) {
      this.selectFrame.visible = true;
      this.selectFrame.position.set(
        gridToWorldX(gxOf(S.selectedCell) + 0.5),
        0.072,
        gridToWorldZ(gyOf(S.selectedCell) + 0.5),
      );
    } else {
      this.selectFrame.visible = false;
    }

    const hand = currentHand(S);
    if (selG) {
      const st = gemStat(S, selG);
      this.rangeRing.visible = true;
      this.rangeRing.position.set(
        gridToWorldX(gxOf(selG.c) + 0.5),
        0.076,
        gridToWorldZ(gyOf(selG.c) + 0.5),
      );
      this.rangeRing.scale.set(st.range, 1, st.range);
      this.rangeMat.color.set(st.hex);

      const aura = towerAuraInfo(selG);
      if (aura) {
        this.auraRing.visible = true;
        this.auraRing.position.set(
          gridToWorldX(gxOf(selG.c) + 0.5),
          0.082,
          gridToWorldZ(gyOf(selG.c) + 0.5),
        );
        this.auraRing.scale.set(aura.r, 1, aura.r);
        this.auraMat.color.set(aura.col);
      } else {
        this.auraRing.visible = false;
      }
    } else if (hand && S.hoverCell >= 0 && S.hoverPreview?.ok) {
      const r = ELEMENTS[hand.elem].range + QUAL[hand.q].rangeAdd;
      this.rangeRing.visible = true;
      this.rangeRing.position.set(
        gridToWorldX(gxOf(S.hoverCell) + 0.5),
        0.076,
        gridToWorldZ(gyOf(S.hoverCell) + 0.5),
      );
      this.rangeRing.scale.set(r, 1, r);
      this.rangeMat.color.set(ELEMENTS[hand.elem].hex);
      this.auraRing.visible = false;
    } else {
      this.rangeRing.visible = false;
      this.auraRing.visible = false;
    }

    // 3. Candidate rings during PICK phase
    const cands = S.phase === 'PICK' ? candGems(S) : [];
    for (let i = 0; i < 5; i++) {
      const ring = this.candRings[i];
      const cg = cands[i];
      if (!cg) {
        ring.visible = false;
        continue;
      }
      ring.visible = true;
      ring.position.set(gridToWorldX(gxOf(cg.c) + 0.5), 0.088, gridToWorldZ(gyOf(cg.c) + 0.5));
      const isRec = cg.id === S.advice.pickRecId;
      const mat = ring.material as THREE.MeshBasicMaterial;
      mat.color.setHex(isRec ? 0xffe478 : 0x5ae8d0);
      const pulse = 1 + Math.sin(time * (isRec ? 7 : 4) + i) * 0.09;
      ring.scale.setScalar(pulse);
    }
  }

  dispose(): void {
    if (this.holoRouteLine) this.holoRouteLine.geometry.dispose();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
