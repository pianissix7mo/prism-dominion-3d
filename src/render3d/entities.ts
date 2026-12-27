import { guardian, prospector, rampart, shrine } from './temple';
import { concealed, warded } from '../sim/invasion';
import * as THREE from 'three';
import { CELLS, gridToWorldX, gridToWorldZ, gxOf, gyOf } from '../data/constants';
import { BLUEPRINTS } from '../data/blueprints';
import type { GameState } from '../sim/state';
import type { MaterialPool } from './materials';

const MAX_WALLS = CELLS;
const MAX_ENEMIES = 320;
const MAX_DRONES = 96;
const MAX_MINERS = 40;
const MAX_SHOTS = 400;
const MAX_SHARDS = 300;

const ENEMY_COLORS: Record<string, number> = {
  normal: 0x9aa4b8,
  fast: 0x45d9b8,
  armor: 0x7385a6,
  regen: 0x6ce37c,
  fly: 0x6bc7ff,
  boss: 0xff4c6a,
};

const COL_SLOW = new THREE.Color(0x55d6ff);
const COL_POISON = new THREE.Color(0xb066ff);
const COL_MIDAS = new THREE.Color(0xffe066);
const COL_WHITE = new THREE.Color(0xffffff);
const COL_WALL_NORMAL = new THREE.Color('#eefaff');
const COL_WALL_STAR = new THREE.Color('#f0ca6e');

export class InstancedEntities {
  readonly group = new THREE.Group();

  private links: THREE.InstancedMesh;
  private shrines: THREE.InstancedMesh;
  private arms: THREE.InstancedMesh;
  private legs: THREE.InstancedMesh;
  private wings: THREE.InstancedMesh;
  private helms: THREE.InstancedMesh;
  private joint = new THREE.Object3D();
  private transform = new THREE.Matrix4();
  private wallMesh: THREE.InstancedMesh;
  private enemyMesh: THREE.InstancedMesh;
  private bossCrownMesh: THREE.InstancedMesh;
  private flyShadowMesh: THREE.InstancedMesh;
  private droneMesh: THREE.InstancedMesh;
  private minerBodyMesh: THREE.InstancedMesh;
  private minerOreMesh: THREE.InstancedMesh;
  private shotMesh: THREE.InstancedMesh;
  private shardMesh: THREE.InstancedMesh;

  private geometries: THREE.BufferGeometry[] = [];
  private localMaterials: THREE.Material[] = [];

  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  private lastWallVersion = -1;
  private lastWallBpId: string | null = '__init__';

  constructor(private mats: MaterialPool) {
    const floor = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(23,23)), mats.obsidianFloor);
    floor.rotation.x = -Math.PI/2;
    floor.receiveShadow = true;
    this.group.add(floor);
    const batch = (geometry: THREE.BufferGeometry, capacity: number) => {
      const mesh = new THREE.InstancedMesh(this.trackGeo(geometry), mats.basaltWall, capacity);
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    };
    this.arms = batch(guardian('arm'), MAX_ENEMIES*2);
    this.legs = batch(guardian('leg'), MAX_ENEMIES*2);
    this.wings = batch(guardian('wing'), MAX_ENEMIES*2);
    this.helms = batch(guardian('helm'), 16);
    this.shrines = batch(shrine(), CELLS);
    this.links = batch(rampart(true), CELLS*2);
    this.wallMesh = batch(rampart(), MAX_WALLS);
    this.wallMesh.castShadow = this.wallMesh.receiveShadow = true;
    this.enemyMesh = batch(guardian('body'), MAX_ENEMIES);
    this.enemyMesh.castShadow = true;

    // Boss glowing halo rings
    const crownGeo = this.trackGeo(new THREE.TorusGeometry(0.55, 0.055, 8, 24));
    const crownMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff6b82,
        emissive: 0xff3055,
        emissiveIntensity: 2.2,
        toneMapped: false,
      }),
    );
    this.bossCrownMesh = new THREE.InstancedMesh(crownGeo, crownMat, 16);
    this.bossCrownMesh.frustumCulled = false;
    this.bossCrownMesh.count = 0;
    this.group.add(this.bossCrownMesh);

    // Soft contact shadows under flying enemies on the altar board
    const shadowGeo = this.trackGeo(new THREE.CircleGeometry(0.38, 16));
    const shadowMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x050812,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    );
    this.flyShadowMesh = new THREE.InstancedMesh(shadowGeo, shadowMat, MAX_ENEMIES);
    this.flyShadowMesh.frustumCulled = false;
    this.flyShadowMesh.count = 0;
    this.group.add(this.flyShadowMesh);

    // 4. Combat Drones / 16 Immortal Starfighters -> sleek delta-wing prism
    const droneGeo = this.trackGeo(new THREE.ConeGeometry(0.22, 0.62, 3));
    droneGeo.rotateX(Math.PI / 2);
    const droneMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x446688,
        emissiveIntensity: 0.8,
        roughness: 0.2,
        metalness: 0.85,
        flatShading: true,
      }),
    );
    this.droneMesh = new THREE.InstancedMesh(droneGeo, droneMat, MAX_DRONES);
    this.droneMesh.frustumCulled = false;
    this.droneMesh.count = 0;
    this.group.add(this.droneMesh);

    // 5. Quarry Mining Golems & Carried Glowing Ore Blocks
    const minerGeo = this.trackGeo(prospector());
    const minerMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        color: 0xffffff,
        roughness: 0.45,
        metalness: 0.7,
      }),
    );
    this.minerBodyMesh = new THREE.InstancedMesh(minerGeo, minerMat, MAX_MINERS);
    this.minerBodyMesh.castShadow = true;
    this.minerBodyMesh.frustumCulled = false;
    this.minerBodyMesh.count = 0;
    this.group.add(this.minerBodyMesh);

    const oreGeo = this.trackGeo(new THREE.OctahedronGeometry(0.18, 0));
    const oreMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffc95c,
        emissiveIntensity: 1.4,
        toneMapped: false,
      }),
    );
    this.minerOreMesh = new THREE.InstancedMesh(oreGeo, oreMat, MAX_MINERS);
    this.minerOreMesh.frustumCulled = false;
    this.minerOreMesh.count = 0;
    this.group.add(this.minerOreMesh);

    // 6. Projectiles -> glowing faceted bolts
    const shotGeo = this.trackGeo(new THREE.OctahedronGeometry(0.14, 0));
    const shotMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        toneMapped: false,
      }),
    );
    this.shotMesh = new THREE.InstancedMesh(shotGeo, shotMat, MAX_SHOTS);
    this.shotMesh.frustumCulled = false;
    this.shotMesh.count = 0;
    this.group.add(this.shotMesh);

    // 7. Shattered Crystal Shards -> GPU Instanced particle pool
    const shardGeo = this.trackGeo(new THREE.TetrahedronGeometry(0.12, 0));
    const shardMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        toneMapped: false,
      }),
    );
    this.shardMesh = new THREE.InstancedMesh(shardGeo, shardMat, MAX_SHARDS);
    this.shardMesh.frustumCulled = false;
    this.shardMesh.count = 0;
    this.group.add(this.shardMesh);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.localMaterials.push(m);
    return m;
  }

  private syncWalls(S: GameState): void {
    const bp = S.activeBpId ? BLUEPRINTS[S.activeBpId] : null;
    this.shrines.count = this.links.count = 0;
    let count = 0;
    for (let i = 0; i < CELLS && count < MAX_WALLS; i++) {
      const cell = S.cells[i];
      if (!cell) continue;
      const gx = gxOf(i);
      const gy = gyOf(i);
      const wx = gridToWorldX(gx + 0.5);
      const wz = gridToWorldZ(gy + 0.5);
      if (cell.type === 'GEM') {
        const height = cell.specId ? 1.16 : .58 + cell.q * .1;
        this.dummy.position.set(wx,0,wz);
        this.dummy.rotation.set(0,0,0);
        this.dummy.scale.set(.96,height,.96);
        this.dummy.updateMatrix();
        this.shrines.setMatrixAt(this.shrines.count++,this.dummy.matrix);
        continue;
      }
      for (const offset of [1,23]) {
        if ((offset === 1 && gx === 22) || S.cells[i+offset]?.type !== 'WALL') continue;
        this.dummy.position.set(wx + (offset===1 ? .5 : 0),0,wz + (offset===1 ? 0 : .5));
        this.dummy.rotation.set(0,offset===1 ? Math.PI/2 : 0,0);
        this.dummy.scale.setScalar(1);
        this.dummy.updateMatrix();
        this.links.setMatrixAt(this.links.count++,this.dummy.matrix);
      }
      const hScale = 0.92 + ((gx * 13 + gy * 29) % 5) * 0.04;
      this.dummy.position.set(wx, 0, wz);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1, hScale, 1);
      this.dummy.updateMatrix();
      this.wallMesh.setMatrixAt(count, this.dummy.matrix);
      const isTowerSlot = !!(bp && bp.towerSet.has(i));
      this.wallMesh.setColorAt(count, isTowerSlot ? COL_WALL_STAR : COL_WALL_NORMAL);
      count++;
    }
    this.shrines.instanceMatrix.needsUpdate = true;
    this.links.instanceMatrix.needsUpdate = true;
    this.wallMesh.count = count;
    this.wallMesh.instanceMatrix.needsUpdate = true;
    if (this.wallMesh.instanceColor) this.wallMesh.instanceColor.needsUpdate = true;
  }

  update(S: GameState, time: number): void {
    // 1. Sync walls only when board or blueprint changes
    if (S.boardVersion !== this.lastWallVersion || S.activeBpId !== this.lastWallBpId) {
      this.syncWalls(S);
      this.lastWallVersion = S.boardVersion;
      this.lastWallBpId = S.activeBpId;
    }

    // 2. Sync enemies + boss crowns + flying shadows
    this.arms.count = this.legs.count = this.wings.count = this.helms.count = 0;
    let eCount = 0;
    let crownCount = 0;
    let flyCount = 0;
    for (let i = 0; i < S.enemies.length && eCount < MAX_ENEMIES; i++) {
      const e = S.enemies[i];
      if (e.dead) continue;
      const wx = gridToWorldX(e.x);
      const wz = gridToWorldZ(e.y);
      const hover = e.fly
        ? 1.75 + Math.sin(time * 5.2 + e.id) * 0.16
        : (e.isBoss ? 1.16 : .49) + Math.abs(Math.sin(e.dist * 4.5)) * .05;
      const sc = e.isBoss ? (e.lastStand ? 3.1 : e.enraged ? 2.7 : 2.3) : e.trait ? 1.32 : e.kind === 'armor' ? 1.15 : e.kind === 'fast' ? 0.85 : 1.0;

      this.dummy.position.set(wx, hover, wz);
      this.dummy.rotation.set(
        e.fly ? 0.25 : 0,
        -e.ang + Math.PI / 2,
        e.stunT > 0 ? Math.sin(time * 30) * 0.25 : 0,
      );
      this.dummy.scale.set(
        sc * (e.fly ? 1.3 : 1.0),
        sc * (e.fly ? 0.55 : 1.15),
        sc * (e.fly ? 1.2 : 1.0),
      );
      this.dummy.updateMatrix();
      this.enemyMesh.setMatrixAt(eCount, this.dummy.matrix);
      const stride = Math.sin(e.dist * 4.5) * .62;
      for (const side of [-1,1]) {
        this.limb(this.arms,side*.277,.139,0,-stride*side,0,side*.16);
        if (e.fly) this.limb(this.wings,side*.18,.18,-.08,0,side<0 ? Math.PI : 0,Math.sin(time*11+e.id)*.62);
        else this.limb(this.legs,side*.11,-.15,0,stride*side,0,0);
      }
      if (e.isBoss) this.helms.setMatrixAt(this.helms.count++,this.dummy.matrix);

      // Color reflects type + status effects (hitFlash, frost slow, poison, midas gold) — zero GC alloc
      this.tmpColor.setHex(e.shield ? 0x65dfff : e.enraged ? 0xff682f : ENEMY_COLORS[e.kind] || 0x9aa4b8);
      if (e.trait) this.tmpColor.setHex(concealed(e) ? 0x392f59 : warded(e) ? 0x42eaff : 0xff9135);
      if (e.invulnerable > 0) this.tmpColor.setHex(0xffee77);
      if (e.slowT > 0) this.tmpColor.lerp(COL_SLOW, 0.5);
      if (e.poisons.length > 0) this.tmpColor.lerp(COL_POISON, 0.45);
      if (e.midasT > 0) this.tmpColor.lerp(COL_MIDAS, 0.45);
      if (e.hitFlash > 0.1) this.tmpColor.lerp(COL_WHITE, Math.min(0.85, e.hitFlash));
      this.enemyMesh.setColorAt(eCount, this.tmpColor);
      eCount++;

      if (e.isBoss && crownCount < 16) {
        this.dummy.position.set(wx, hover + sc * .8, wz);
        this.dummy.rotation.set(Math.PI / 2, 0, time * 2.5);
        this.dummy.scale.set(1.25, 1.25, 1.25);
        this.dummy.updateMatrix();
        this.bossCrownMesh.setMatrixAt(crownCount++, this.dummy.matrix);
      }

      if (e.fly && flyCount < MAX_ENEMIES) {
        this.dummy.position.set(wx, 0.035, wz);
        this.dummy.rotation.set(-Math.PI / 2, 0, 0);
        this.dummy.scale.set(1.0, 1.0, 1.0);
        this.dummy.updateMatrix();
        this.flyShadowMesh.setMatrixAt(flyCount++, this.dummy.matrix);
      }
    }
    for (const part of [this.legs,this.arms,this.wings,this.helms]) {
      if (part.count) part.instanceMatrix.needsUpdate = true;
    }
    this.enemyMesh.count = eCount;
    this.enemyMesh.instanceMatrix.needsUpdate = true;
    if (this.enemyMesh.instanceColor) this.enemyMesh.instanceColor.needsUpdate = true;
    this.bossCrownMesh.count = crownCount;
    this.bossCrownMesh.instanceMatrix.needsUpdate = true;
    this.flyShadowMesh.count = flyCount;
    this.flyShadowMesh.instanceMatrix.needsUpdate = true;

    // 3. Combat Drones / 16 Immortal Starfighters
    let dCount = 0;
    for (let i = 0; i < S.drones.length && dCount < MAX_DRONES; i++) {
      const d = S.drones[i];
      const wx = gridToWorldX(d.x);
      const wz = gridToWorldZ(d.y);
      this.dummy.position.set(wx, d.z + Math.sin(time * 4 + d.idx) * 0.08, wz);
      this.dummy.rotation.set(0, -d.ang + Math.PI / 2, Math.sin(time * 5 + d.idx) * 0.25);
      const sc = d.total >= 12 ? 1.28 : 1.0;
      this.dummy.scale.set(sc * 1.15, sc * 0.55, sc * 1.3);
      this.dummy.updateMatrix();
      this.droneMesh.setMatrixAt(dCount, this.dummy.matrix);
      this.tmpColor.set(d.col);
      this.droneMesh.setColorAt(dCount, this.tmpColor);
      dCount++;
    }
    this.droneMesh.count = dCount;
    this.droneMesh.instanceMatrix.needsUpdate = true;
    if (this.droneMesh.instanceColor) this.droneMesh.instanceColor.needsUpdate = true;

    // 4. Quarry Mining Golems shuttling between ore veins (-17.8) and altar rune bridge (-11.7)
    let mCount = 0;
    let oCount = 0;
    const oreColHex = S.minerEffLv >= 30 ? '#d69cff' : S.minerEffLv >= 10 ? '#5ceeff' : '#ffd266';
    for (let i = 0; i < S.quarryDrones.length && mCount < MAX_MINERS; i++) {
      const q = S.quarryDrones[i];
      // Phase 0..0.5 goes from altar bridge (-12.0) to ore vein (-17.6); 0.5..1 returns carrying ore
      const goOut = q.phase <= 0.5;
      const t = goOut ? q.phase * 2 : (1 - q.phase) * 2;
      const wx = -12.0 - t * 5.6;
      // Funnel toward bridge center (z = 0) when near x = -12.0, fan out along ore veins at x = -17.6
      const veinZ = (q.lane - 11.5) * 0.72;
      const wz = veinZ * Math.pow(t, 0.75);
      // Follow gentle arch height over bridge
      const bridgeT = Math.max(0, Math.min(1, (-wx - 11.6) / 2.5));
      const archY = wx > -14.2 && wx < -11.5 ? Math.sin(bridgeT * Math.PI) * 0.32 : 0;
      const bob = Math.abs(Math.sin(time * 9 + q.idx)) * 0.08;

      this.dummy.position.set(wx, 0.25 + archY + bob, wz);
      this.dummy.rotation.set(0, goOut ? Math.PI : 0, 0);
      this.dummy.scale.setScalar(q.elite ? 1.15 : 0.92);
      this.dummy.updateMatrix();
      this.minerBodyMesh.setMatrixAt(mCount, this.dummy.matrix);
      this.tmpColor.set(q.elite ? '#79d6ff' : '#d4a65a');
      this.minerBodyMesh.setColorAt(mCount, this.tmpColor);
      mCount++;

      if (q.carrying && oCount < MAX_MINERS) {
        this.dummy.position.set(wx + 0.15, 0.56 + archY + bob, wz);
        this.dummy.rotation.set(time * 2, time * 3, 0);
        this.dummy.scale.setScalar(1.0);
        this.dummy.updateMatrix();
        this.minerOreMesh.setMatrixAt(oCount, this.dummy.matrix);
        this.tmpColor.set(oreColHex);
        this.minerOreMesh.setColorAt(oCount, this.tmpColor);
        oCount++;
      }
    }
    this.minerBodyMesh.count = mCount;
    this.minerBodyMesh.instanceMatrix.needsUpdate = true;
    if (this.minerBodyMesh.instanceColor) this.minerBodyMesh.instanceColor.needsUpdate = true;
    this.minerOreMesh.count = oCount;
    this.minerOreMesh.instanceMatrix.needsUpdate = true;
    if (this.minerOreMesh.instanceColor) this.minerOreMesh.instanceColor.needsUpdate = true;

    // 5. Projectiles
    let sCount = 0;
    for (let i = 0; i < S.shots.length && sCount < MAX_SHOTS; i++) {
      const p = S.shots[i];
      this.dummy.position.set(gridToWorldX(p.x), Math.max(0.2, p.z), gridToWorldZ(p.y));
      this.dummy.rotation.set(time * 8, time * 10, 0);
      const sc = Math.max(0.7, Math.min(2.1, p.size * 0.26));
      this.dummy.scale.setScalar(sc);
      this.dummy.updateMatrix();
      this.shotMesh.setMatrixAt(sCount, this.dummy.matrix);
      this.tmpColor.set(p.col);
      this.shotMesh.setColorAt(sCount, this.tmpColor);
      sCount++;
    }
    this.shotMesh.count = sCount;
    this.shotMesh.instanceMatrix.needsUpdate = true;
    if (this.shotMesh.instanceColor) this.shotMesh.instanceColor.needsUpdate = true;

    // 6. Shattered Crystal Shards
    let shCount = 0;
    for (let i = 0; i < S.shards.length && shCount < MAX_SHARDS; i++) {
      const sh = S.shards[i];
      const frac = Math.max(0, sh.life / sh.maxLife);
      this.dummy.position.set(gridToWorldX(sh.x), Math.max(0.06, sh.z), gridToWorldZ(sh.y));
      this.dummy.rotation.set(time * 9 + i, time * 7 + i * 2, 0);
      this.dummy.scale.setScalar(frac * sh.size * 0.35);
      this.dummy.updateMatrix();
      this.shardMesh.setMatrixAt(shCount, this.dummy.matrix);
      this.tmpColor.set(sh.col);
      this.shardMesh.setColorAt(shCount, this.tmpColor);
      shCount++;
    }
    this.shardMesh.count = shCount;
    this.shardMesh.instanceMatrix.needsUpdate = true;
    if (this.shardMesh.instanceColor) this.shardMesh.instanceColor.needsUpdate = true;
  }

  private limb(mesh: THREE.InstancedMesh, x:number,y:number,z:number, rx:number,ry:number,rz:number) {
    this.joint.position.set(x,y,z);
    this.joint.rotation.set(rx,ry,rz);
    this.joint.updateMatrix();
    mesh.setMatrixAt(mesh.count++,this.transform.multiplyMatrices(this.dummy.matrix,this.joint.matrix));
  }

  dispose(): void {
    for (const item of this.group.children) if (item instanceof THREE.InstancedMesh) item.dispose();
    for (const g of this.geometries) g.dispose();
    for (const m of this.localMaterials) m.dispose();
  }
}
