import * as THREE from 'three';
import {
  CELLS,
  N,
  QUAL,
  gridToWorldX,
  gridToWorldZ,
  gxOf,
  gyOf,
  worldToGrid,
} from '../data/constants';
import { ELEMENTS } from '../data/elements';
import { SPECIALS, type RecipeReq } from '../data/specials';
import { BLUEPRINTS } from '../data/blueprints';
import {
  currentHand,
  gemStat,
  selectedGem,
  towerAuraInfo,
  type GameState,
  type GemCell,
} from '../sim/state';

const MAX_HOLO = 180;
const MAX_ING_BEACONS = 6;

// 3-color Blueprint preview palette (pre-allocated, zero GC)
const HOLO_EMPTY_WALL = new THREE.Color('#47d7ff'); // Cyan: empty buildable wall
const HOLO_EMPTY_STAR = new THREE.Color('#ffe070'); // Gold: empty prime ★ tower slot
const HOLO_REUSE = new THREE.Color('#4ee89e'); // Emerald: reusable existing wall / tower on ★ slot
const HOLO_CONFLICT = new THREE.Color('#ff5470'); // Crimson: occupied conflict (gem on wall slot)

function gemMatchesReq(g: GemCell, req: RecipeReq): boolean {
  if (req.kind === 'anyEternal') return !!(g.specId && SPECIALS[g.specId]?.tier === 'eternal');
  if (req.kind === 'anyFlawless') return !g.specId && g.q >= 3;
  if (req.kind === 'spec') return g.specId === req.specId;
  return !g.specId && g.elem === req.elem && g.q >= req.minQ;
}

export class BoardPicker3D {
  readonly group = new THREE.Group();
  readonly pickPlane: THREE.Mesh;

  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private dummy = new THREE.Object3D();

  private hoverFrame: THREE.Mesh;
  private hoverMat: THREE.MeshBasicMaterial;
  private selectFrame: THREE.Mesh;
  private selectMat: THREE.MeshBasicMaterial;
  private rangeRing: THREE.Mesh;
  private rangeMat: THREE.MeshBasicMaterial;
  private auraRing: THREE.Mesh;
  private auraMat: THREE.MeshBasicMaterial;

  // Holographic blueprint walls + preview starlight route
  private blueprintMap: THREE.CanvasTexture;
  private holoMesh: THREE.InstancedMesh;
  private holoRouteLine: THREE.Line | null = null;
  private holoRouteMat: THREE.LineBasicMaterial;
  private lastHoloKey = '';

  // Candidate rings during PICK phase
  private candRings: THREE.Mesh[] = [];

  // Recipe ingredient 3D highlight pillars + rings (for 36 four-tier towers)
  private ingPillars: THREE.Mesh[] = [];
  private ingRings: THREE.Mesh[] = [];
  private ingPillarMat: THREE.MeshBasicMaterial;
  private ingRingMat: THREE.MeshBasicMaterial;
  private ingCells: number[] = [];
  private lastIngKey = '';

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
    this.selectMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffe082,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.selectFrame = new THREE.Mesh(frameGeo, this.selectMat);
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

    // Recipe Ingredient Highlight Beacons (shared geometry & materials)
    const ingPilGeo = this.trackGeo(new THREE.CylinderGeometry(0.32, 0.44, 5.2, 12, 1, true));
    ingPilGeo.translate(0, 2.6, 0);
    this.ingPillarMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffe478,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    const ingRingGeo = this.trackGeo(new THREE.RingGeometry(0.46, 0.64, 24));
    ingRingGeo.rotateX(-Math.PI / 2);
    this.ingRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffe478,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    for (let i = 0; i < MAX_ING_BEACONS; i++) {
      const pil = new THREE.Mesh(ingPilGeo, this.ingPillarMat);
      pil.visible = false;
      this.group.add(pil);
      this.ingPillars.push(pil);

      const rg = new THREE.Mesh(ingRingGeo, this.ingRingMat);
      rg.position.y = 0.1;
      rg.visible = false;
      this.group.add(rg);
      this.ingRings.push(rg);
    }

    // Holographic Blueprint Wall Preview (InstancedMesh)
    const stencil = document.createElement('canvas');
    stencil.width = stencil.height = 128;
    const pen = stencil.getContext('2d')!;
    pen.fillStyle = 'rgba(255,255,255,0.12)';
    pen.fillRect(0, 0, 128, 128);
    pen.strokeStyle = 'rgba(255,255,255,0.55)';
    pen.lineWidth = 5;
    pen.strokeRect(4, 4, 120, 120);
    pen.strokeStyle = '#fff';
    pen.lineWidth = 10;
    for (let corner = 0; corner < 4; corner++) {
      pen.beginPath();
      pen.moveTo(6, 34);
      pen.lineTo(6, 6);
      pen.lineTo(34, 6);
      pen.stroke();
      pen.translate(128, 0);
      pen.rotate(Math.PI / 2);
    }
    this.blueprintMap = new THREE.CanvasTexture(stencil);
    const holoGeo = this.trackGeo(new THREE.BoxGeometry(0.81, 0.23, 0.81));
    const holoMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        map: this.blueprintMap,
        opacity: 0.8,
        fog: false,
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

    let count = 0;
    for (let i = 0; i < bp.order.length && count < MAX_HOLO; i++) {
      const c = bp.order[i];
      const cell = S.cells[c];
      const isStar = bp.towerSet.has(c);

      let col: THREE.Color;
      let heightScale: number;
      if (cell === null) {
        // Empty buildable slot
        col = isStar ? HOLO_EMPTY_STAR : HOLO_EMPTY_WALL;
        heightScale = isStar ? 1.35 : 0.95;
      } else if (cell.type === 'WALL' || (cell.type === 'GEM' && isStar)) {
        // Already built / reusable match
        if (!isFullPreview) continue;
        col = HOLO_REUSE;
        heightScale = 0.65;
      } else {
        // Existing gem occupies a non-star wall slot -> conflict highlight
        col = HOLO_CONFLICT;
        heightScale = 1.25;
      }

      const wx = gridToWorldX(gxOf(c) + 0.5);
      const wz = gridToWorldZ(gyOf(c) + 0.5);
      this.dummy.position.set(wx, 0.115 * heightScale, wz);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1, heightScale, 1);
      this.dummy.updateMatrix();
      this.holoMesh.setMatrixAt(count, this.dummy.matrix);
      this.holoMesh.setColorAt(count, col);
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

  private syncRecipeHighlights(S: GameState): void {
    const specId = S.hoverSpecId;
    const key = `${specId || ''}_${S.boardVersion}`;
    if (key === this.lastIngKey) return;
    this.lastIngKey = key;
    this.ingCells.length = 0;

    if (!specId) return;
    const sp = SPECIALS[specId];
    if (!sp) return;

    // Collect owned gems and match each recipe requirement uniquely
    const used = new Set<number>();
    for (const req of sp.need) {
      let best: GemCell | null = null;
      for (let i = 0; i < CELLS; i++) {
        const cell = S.cells[i];
        if (!cell || cell.type !== 'GEM' || used.has(cell.id)) continue;
        if (!gemMatchesReq(cell, req)) continue;
        if (!best || (cell.cand && !best.cand) || cell.q < best.q) {
          best = cell;
        }
      }
      if (best && this.ingCells.length < MAX_ING_BEACONS) {
        used.add(best.id);
        this.ingCells.push(best.c);
      }
    }
    this.ingPillarMat.color.set(sp.ringCol || sp.hi);
    this.ingRingMat.color.set(sp.ringCol || sp.hi);
  }

  update(S: GameState, time: number): void {
    this.syncBlueprintHolo(S);
    this.syncRecipeHighlights(S);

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
    const hover=S.cells[S.hoverCell];
    const selG = hover?.type==='GEM' ? hover : selectedGem(S);
    if (S.selectedCell >= 0) {
      this.selectFrame.visible = true;
      this.selectFrame.position.set(
        gridToWorldX(gxOf(S.selectedCell) + 0.5),
        0.072,
        gridToWorldZ(gyOf(S.selectedCell) + 0.5),
      );
      this.selectMat.color.setHex(selectedGem(S)?.locked ? 0x62f2c8 : 0xffe082);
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
      const sigil=selG.specId && SPECIALS[selG.specId].sigil;
      if (aura && !['tree','glass','soul'].includes(sigil || '')) {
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

    // 3. Candidate rings during PICK phase (zero per-frame array allocation)
    let cIdx = 0;
    if (S.phase === 'PICK') {
      for (let i = 0; i < CELLS && cIdx < 5; i++) {
        const cell = S.cells[i];
        if (!cell || cell.type !== 'GEM' || !cell.cand) continue;
        const ring = this.candRings[cIdx];
        ring.visible = true;
        ring.position.set(gridToWorldX(gxOf(cell.c) + 0.5), 0.088, gridToWorldZ(gyOf(cell.c) + 0.5));
        const isRec = cell.id === S.advice.pickRecId;
        const mat = ring.material as THREE.MeshBasicMaterial;
        mat.color.setHex(isRec ? 0xffe478 : 0x5ae8d0);
        const pulse = 1 + Math.sin(time * (isRec ? 7 : 4) + cIdx) * 0.09;
        ring.scale.setScalar(pulse);
        cIdx++;
      }
    }
    for (; cIdx < 5; cIdx++) {
      this.candRings[cIdx].visible = false;
    }

    // 4. Recipe Ingredient 3D Highlight Beacons
    const ingPulse = 0.88 + Math.sin(time * 6.5) * 0.14;
    this.ingPillarMat.opacity = 0.24 + Math.sin(time * 5.2) * 0.1;
    for (let i = 0; i < MAX_ING_BEACONS; i++) {
      const pil = this.ingPillars[i];
      const rg = this.ingRings[i];
      if (i < this.ingCells.length) {
        const c = this.ingCells[i];
        const wx = gridToWorldX(gxOf(c) + 0.5);
        const wz = gridToWorldZ(gyOf(c) + 0.5);
        pil.visible = true;
        pil.position.set(wx, 0.06, wz);
        pil.scale.set(ingPulse, 1, ingPulse);
        rg.visible = true;
        rg.position.set(wx, 0.105, wz);
        rg.scale.setScalar(1 + Math.sin(time * 7 + i) * 0.12);
      } else {
        pil.visible = false;
        rg.visible = false;
      }
    }
  }

  dispose(): void {
    this.blueprintMap.dispose();
    this.holoMesh.dispose();
    if (this.holoRouteLine) this.holoRouteLine.geometry.dispose();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}
