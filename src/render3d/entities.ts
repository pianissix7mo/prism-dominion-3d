import * as THREE from 'three';
import { enemyArchetypeGeo, guardian, prospector, rampart, shrine, type EnemyArchetype } from './temple';
import { concealed, warded } from '../sim/invasion';
import { CELLS, gridToWorldX, gridToWorldZ, gxOf, gyOf } from '../data/constants';
import { ELEMENTS } from '../data/elements';
import { BLUEPRINTS } from '../data/blueprints';
import { LEYLINE_RADIUS } from '../sim/terrain';
import type { GameState } from '../sim/state';
import type { MaterialPool } from './materials';

const MAX_WALLS = CELLS;
const MAX_TERRAIN = 24;
const MAX_ENEMIES = 320;
const MAX_DRONES = 96;
const MAX_MINERS = 40;
const MAX_SHOTS = 400;
const MAX_SHARDS = 300;
const MAX_SHADOWS = CELLS + MAX_ENEMIES;

const ENEMY_COLORS: Record<EnemyArchetype, number> = {
  normal: 0x99abc4,
  fast: 0x3ce8c6,
  armor: 0x6c88b8,
  regen: 0x54eb84,
  fly: 0x6cd8ff,
  boss: 0xff4c72,
};

const COL_SLOW = new THREE.Color(0x55dcff);
const COL_POISON = new THREE.Color(0xb866ff);
const COL_MIDAS = new THREE.Color(0xffe066);
const COL_BURN = new THREE.Color(0xff7838);
const COL_WHITE = new THREE.Color(0xffffff);
const COL_WALL_NORMAL = new THREE.Color('#eaf4ff');
const COL_WALL_STAR = new THREE.Color('#f7d274');

const ARCHETYPES: EnemyArchetype[] = ['normal', 'fast', 'armor', 'regen', 'fly', 'boss'];

export class InstancedEntities {
  readonly group = new THREE.Group();

  private links: THREE.InstancedMesh;
  private shrines: THREE.InstancedMesh;
  private highlandMesh: THREE.InstancedMesh;
  private highlandRingMesh: THREE.InstancedMesh;
  private leylineRingMesh: THREE.InstancedMesh;
  private leylineAuraMesh: THREE.InstancedMesh;
  private riftPoolMesh: THREE.InstancedMesh;
  private riftSpireMesh: THREE.InstancedMesh;
  private arms: THREE.InstancedMesh;
  private legs: THREE.InstancedMesh;
  private wings: THREE.InstancedMesh;
  private helms: THREE.InstancedMesh;
  private enemyMeshes: Record<EnemyArchetype, THREE.InstancedMesh>;
  private joint = new THREE.Object3D();
  private transform = new THREE.Matrix4();
  private wallMesh: THREE.InstancedMesh;
  private bossCrownMesh: THREE.InstancedMesh;
  private bossShieldMesh: THREE.InstancedMesh;
  private eliteRingMesh: THREE.InstancedMesh;
  private contactShadowMesh: THREE.InstancedMesh;
  private droneMesh: THREE.InstancedMesh;
  private minerBodyMesh: THREE.InstancedMesh;
  private minerOreMesh: THREE.InstancedMesh;
  private shotMesh: THREE.InstancedMesh;
  private shotTrailMesh: THREE.InstancedMesh;
  private shardMesh: THREE.InstancedMesh;

  private geometries: THREE.BufferGeometry[] = [];
  private localMaterials: THREE.Material[] = [];

  private dummy = new THREE.Object3D();
  private tmpColor = new THREE.Color();
  private upVec = new THREE.Vector3(0, 1, 0);
  private dirVec = new THREE.Vector3();
  private lastWallVersion = -1;
  private lastWallBpId: string | null = '__init__';
  private lastElemWallRank = -1;
  private leylineCells: number[] = [];
  private riftCells: number[] = [];
  private staticShadowMatrices: Float32Array = new Float32Array(CELLS * 16);
  private staticShadowCount = 0;

  constructor(private mats: MaterialPool) {
    const floor = new THREE.Mesh(this.trackGeo(new THREE.PlaneGeometry(23, 23)), mats.obsidianFloor);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.group.add(floor);

    // Special Terrain Landmarks: Astral Highlands, Leyline Harvest Zones, Void Rifts
    const highGeo = this.trackGeo(new THREE.CylinderGeometry(0.47, 0.54, 0.34, 8));
    highGeo.translate(0, 0.17, 0);
    const highMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b4d78,
        emissive: 0x264b73,
        emissiveIntensity: 0.42,
        roughness: 0.36,
        metalness: 0.68,
        flatShading: true,
      }),
    );
    this.highlandMesh = new THREE.InstancedMesh(highGeo, highMat, MAX_TERRAIN);
    this.highlandMesh.receiveShadow = true;
    this.highlandMesh.castShadow = true;
    this.highlandMesh.frustumCulled = false;
    this.highlandMesh.count = 0;
    this.group.add(this.highlandMesh);

    const highRingGeo = this.trackGeo(new THREE.RingGeometry(0.36, 0.47, 8));
    highRingGeo.rotateX(-Math.PI / 2);
    const highRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x8ef2ff,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.highlandRingMesh = new THREE.InstancedMesh(highRingGeo, highRingMat, MAX_TERRAIN);
    this.highlandRingMesh.frustumCulled = false;
    this.highlandRingMesh.count = 0;
    this.group.add(this.highlandRingMesh);

    const leyRingGeo = this.trackGeo(new THREE.RingGeometry(0.28, 0.45, 24));
    leyRingGeo.rotateX(-Math.PI / 2);
    const leyRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x52f2b8,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.leylineRingMesh = new THREE.InstancedMesh(leyRingGeo, leyRingMat, MAX_TERRAIN);
    this.leylineRingMesh.frustumCulled = false;
    this.leylineRingMesh.count = 0;
    this.group.add(this.leylineRingMesh);

    const leyAuraGeo = this.trackGeo(new THREE.RingGeometry(LEYLINE_RADIUS - 0.08, LEYLINE_RADIUS, 48));
    leyAuraGeo.rotateX(-Math.PI / 2);
    const leyAuraMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x62f2c8,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.leylineAuraMesh = new THREE.InstancedMesh(leyAuraGeo, leyAuraMat, MAX_TERRAIN);
    this.leylineAuraMesh.frustumCulled = false;
    this.leylineAuraMesh.count = 0;
    this.group.add(this.leylineAuraMesh);

    const riftPoolGeo = this.trackGeo(new THREE.CircleGeometry(0.47, 10));
    riftPoolGeo.rotateX(-Math.PI / 2);
    const riftPoolMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x260b3d,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }),
    );
    this.riftPoolMesh = new THREE.InstancedMesh(riftPoolGeo, riftPoolMat, MAX_TERRAIN);
    this.riftPoolMesh.frustumCulled = false;
    this.riftPoolMesh.count = 0;
    this.group.add(this.riftPoolMesh);

    const riftSpireGeo = this.trackGeo(new THREE.OctahedronGeometry(0.32, 0));
    riftSpireGeo.scale(0.85, 2.25, 0.85);
    const riftSpireMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b155e,
        emissive: 0x9b4dff,
        emissiveIntensity: 1.15,
        roughness: 0.24,
        metalness: 0.6,
        flatShading: true,
        toneMapped: false,
      }),
    );
    this.riftSpireMesh = new THREE.InstancedMesh(riftSpireGeo, riftSpireMat, MAX_TERRAIN);
    this.riftSpireMesh.castShadow = true;
    this.riftSpireMesh.frustumCulled = false;
    this.riftSpireMesh.count = 0;
    this.group.add(this.riftSpireMesh);

    const batchWall = (geometry: THREE.BufferGeometry, capacity: number) => {
      const mesh = new THREE.InstancedMesh(this.trackGeo(geometry), mats.basaltWall, capacity);
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    };

    const batchEnemy = (geometry: THREE.BufferGeometry, capacity: number) => {
      const mesh = new THREE.InstancedMesh(this.trackGeo(geometry), mats.enemySurface, capacity);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      this.group.add(mesh);
      return mesh;
    };

    this.shrines = batchWall(shrine(), CELLS);
    this.shrines.castShadow = this.shrines.receiveShadow = true;
    this.links = batchWall(rampart(true), CELLS * 2);
    this.links.receiveShadow = true;
    this.wallMesh = batchWall(rampart(), MAX_WALLS);
    this.wallMesh.castShadow = this.wallMesh.receiveShadow = true;

    // 6 distinct sculpted enemy archetype InstancedMeshes
    this.enemyMeshes = {
      normal: batchEnemy(enemyArchetypeGeo('normal'), MAX_ENEMIES),
      fast: batchEnemy(enemyArchetypeGeo('fast'), MAX_ENEMIES),
      armor: batchEnemy(enemyArchetypeGeo('armor'), MAX_ENEMIES),
      regen: batchEnemy(enemyArchetypeGeo('regen'), MAX_ENEMIES),
      fly: batchEnemy(enemyArchetypeGeo('fly'), MAX_ENEMIES),
      boss: batchEnemy(enemyArchetypeGeo('boss'), 24),
    };

    this.arms = batchEnemy(guardian('arm'), MAX_ENEMIES * 2);
    this.legs = batchEnemy(guardian('leg'), MAX_ENEMIES * 2);
    this.wings = batchEnemy(guardian('wing'), MAX_ENEMIES * 2);
    this.helms = batchEnemy(guardian('helm'), 24);

    // Grounded soft ambient-occlusion contact shadows (1 draw call for walls, towers & all enemies)
    const aoGeo = this.trackGeo(new THREE.PlaneGeometry(1.18, 1.18));
    aoGeo.rotateX(-Math.PI / 2);
    const aoMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        map: mats.contactShadowTex,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      }),
    );
    this.contactShadowMesh = new THREE.InstancedMesh(aoGeo, aoMat, MAX_SHADOWS);
    this.contactShadowMesh.frustumCulled = false;
    this.contactShadowMesh.count = 0;
    this.group.add(this.contactShadowMesh);

    // Boss glowing halo rings
    const crownGeo = this.trackGeo(new THREE.TorusGeometry(0.58, 0.055, 8, 24));
    const crownMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff7088,
        emissive: 0xff3055,
        emissiveIntensity: 2.1,
        toneMapped: false,
      }),
    );
    this.bossCrownMesh = new THREE.InstancedMesh(crownGeo, crownMat, 16);
    this.bossCrownMesh.frustumCulled = false;
    this.bossCrownMesh.count = 0;
    this.group.add(this.bossCrownMesh);

    // Boss translucent faceted energy shield dome
    const shieldGeo = this.trackGeo(new THREE.IcosahedronGeometry(0.68, 1));
    const shieldMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x6beeff,
        transparent: true,
        opacity: 0.28,
        wireframe: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.bossShieldMesh = new THREE.InstancedMesh(shieldGeo, shieldMat, 16);
    this.bossShieldMesh.frustumCulled = false;
    this.bossShieldMesh.count = 0;
    this.group.add(this.bossShieldMesh);

    // Elite ability indicator rings around elite enemies
    const eliteGeo = this.trackGeo(new THREE.RingGeometry(0.42, 0.56, 6));
    eliteGeo.rotateX(-Math.PI / 2);
    const eliteMat = this.trackMat(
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
    this.eliteRingMesh = new THREE.InstancedMesh(eliteGeo, eliteMat, 96);
    this.eliteRingMesh.frustumCulled = false;
    this.eliteRingMesh.count = 0;
    this.group.add(this.eliteRingMesh);

    // 4. Combat Drones / 16 Immortal Starfighters -> sleek delta-wing prism
    const droneGeo = this.trackGeo(new THREE.ConeGeometry(0.22, 0.65, 3));
    droneGeo.rotateX(Math.PI / 2);
    const droneMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x4a7099,
        emissiveIntensity: 0.85,
        roughness: 0.18,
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
        roughness: 0.42,
        metalness: 0.72,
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

    // 6. Directional Crystal Shard Projectiles + Luminous Wake Trails
    const shotGeo = this.trackGeo(new THREE.OctahedronGeometry(0.14, 0));
    shotGeo.scale(0.82, 1.95, 0.82); // Elongated crystal spear oriented along +Y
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

    const trailGeo = this.trackGeo(new THREE.ConeGeometry(0.085, 0.9, 5, 1, true));
    trailGeo.rotateX(Math.PI); // Tip points backward (-Y), base sits behind shard head
    trailGeo.translate(0, -0.46, 0);
    const trailMat = this.trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.56,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    this.shotTrailMesh = new THREE.InstancedMesh(trailGeo, trailMat, MAX_SHOTS);
    this.shotTrailMesh.frustumCulled = false;
    this.shotTrailMesh.count = 0;
    this.group.add(this.shotTrailMesh);

    // 7. Shattered Crystal Shards -> GPU Instanced particle pool
    const shardGeo = this.trackGeo(new THREE.OctahedronGeometry(0.11, 0));
    shardGeo.scale(0.7, 1.45, 0.7);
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
    const elemWallOn = (S.run.ranks.elem_wall || 0) > 0;
    this.shrines.count = this.links.count = 0;
    this.highlandMesh.count = this.highlandRingMesh.count = 0;
    this.leylineRingMesh.count = this.leylineAuraMesh.count = 0;
    this.riftPoolMesh.count = this.riftSpireMesh.count = 0;
    this.leylineCells.length = 0;
    this.riftCells.length = 0;
    this.staticShadowCount = 0;
    let count = 0;

    for (let i = 0; i < CELLS; i++) {
      const tk = S.terrain[i];
      if (!tk) continue;
      const wx = gridToWorldX(gxOf(i) + 0.5);
      const wz = gridToWorldZ(gyOf(i) + 0.5);
      if (tk === 'highland' && this.highlandMesh.count < MAX_TERRAIN) {
        this.dummy.position.set(wx, 0, wz);
        this.dummy.rotation.set(0, Math.PI / 8, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.highlandMesh.setMatrixAt(this.highlandMesh.count++, this.dummy.matrix);

        this.dummy.position.set(wx, 0.35, wz);
        this.dummy.rotation.set(0, Math.PI / 8, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.highlandRingMesh.setMatrixAt(this.highlandRingMesh.count++, this.dummy.matrix);
      } else if (tk === 'leyline' && this.leylineCells.length < MAX_TERRAIN) {
        this.leylineCells.push(i);
        this.dummy.position.set(wx, 0.042, wz);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.leylineRingMesh.setMatrixAt(this.leylineRingMesh.count++, this.dummy.matrix);

        this.dummy.position.set(wx, 0.032, wz);
        this.dummy.updateMatrix();
        this.leylineAuraMesh.setMatrixAt(this.leylineAuraMesh.count++, this.dummy.matrix);
      } else if (tk === 'rift' && this.riftCells.length < MAX_TERRAIN) {
        this.riftCells.push(i);
        this.dummy.position.set(wx, 0.036, wz);
        this.dummy.rotation.set(0, (i % 7) * 0.4, 0);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.riftPoolMesh.setMatrixAt(this.riftPoolMesh.count++, this.dummy.matrix);

        this.dummy.position.set(wx, 0.42, wz);
        this.dummy.rotation.set(0.18, i * 0.7, -0.12);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.riftSpireMesh.setMatrixAt(this.riftSpireMesh.count++, this.dummy.matrix);
      }
    }
    this.highlandMesh.visible = this.highlandMesh.count > 0;
    this.highlandRingMesh.visible = this.highlandRingMesh.count > 0;
    this.leylineRingMesh.visible = this.leylineRingMesh.count > 0;
    this.leylineAuraMesh.visible = this.leylineAuraMesh.count > 0;
    this.riftPoolMesh.visible = this.riftPoolMesh.count > 0;
    this.riftSpireMesh.visible = this.riftSpireMesh.count > 0;
    if (this.highlandMesh.count) {
      this.highlandMesh.instanceMatrix.needsUpdate = true;
      this.highlandRingMesh.instanceMatrix.needsUpdate = true;
    }
    if (this.leylineRingMesh.count) {
      this.leylineRingMesh.instanceMatrix.needsUpdate = true;
      this.leylineAuraMesh.instanceMatrix.needsUpdate = true;
    }
    if (this.riftPoolMesh.count) {
      this.riftPoolMesh.instanceMatrix.needsUpdate = true;
      this.riftSpireMesh.instanceMatrix.needsUpdate = true;
    }

    for (let i = 0; i < CELLS && count < MAX_WALLS; i++) {
      const cell = S.cells[i];
      if (!cell) continue;
      const gx = gxOf(i);
      const gy = gyOf(i);
      const wx = gridToWorldX(gx + 0.5);
      const wz = gridToWorldZ(gy + 0.5);
      const baseY = S.terrain[i] === 'highland' ? 0.34 : 0;

      // Record static AO contact shadow under every gem plinth and wall
      this.dummy.position.set(wx, baseY + 0.022, wz);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.setScalar(cell.type === 'GEM' ? (cell.specId ? 1.18 : 1.02) : 1.06);
      this.dummy.updateMatrix();
      this.dummy.matrix.toArray(this.staticShadowMatrices, this.staticShadowCount * 16);
      this.staticShadowCount++;

      if (cell.type === 'GEM') {
        const height = cell.specId ? 1.18 : 0.6 + cell.q * 0.11;
        this.dummy.position.set(wx, baseY, wz);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.set(0.96, height, 0.96);
        this.dummy.updateMatrix();
        this.shrines.setMatrixAt(this.shrines.count++, this.dummy.matrix);
        continue;
      }

      for (const offset of [1, 23]) {
        if ((offset === 1 && gx === 22) || S.cells[i + offset]?.type !== 'WALL') continue;
        if (S.terrain[i] === 'highland' || S.terrain[i + offset] === 'highland') continue;
        this.dummy.position.set(wx + (offset === 1 ? 0.5 : 0), 0, wz + (offset === 1 ? 0 : 0.5));
        this.dummy.rotation.set(0, offset === 1 ? Math.PI / 2 : 0, 0);
        this.dummy.scale.setScalar(1);
        this.dummy.updateMatrix();
        this.links.setMatrixAt(this.links.count++, this.dummy.matrix);
      }
      const hScale = 0.94 + ((gx * 13 + gy * 29) % 5) * 0.04;
      this.dummy.position.set(wx, baseY, wz);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1, hScale, 1);
      this.dummy.updateMatrix();
      this.wallMesh.setMatrixAt(count, this.dummy.matrix);
      const isTowerSlot = !!(bp && bp.towerSet.has(i));
      if (elemWallOn && cell.elem) {
        this.tmpColor.copy(isTowerSlot ? COL_WALL_STAR : COL_WALL_NORMAL);
        this.tmpColor.lerp(new THREE.Color(ELEMENTS[cell.elem].hi), 0.52);
        this.wallMesh.setColorAt(count, this.tmpColor);
      } else {
        this.wallMesh.setColorAt(count, isTowerSlot ? COL_WALL_STAR : COL_WALL_NORMAL);
      }
      count++;
    }
    this.shrines.visible = this.shrines.count > 0;
    this.links.visible = this.links.count > 0;
    this.wallMesh.count = count;
    this.wallMesh.visible = count > 0;
    if (this.shrines.count) this.shrines.instanceMatrix.needsUpdate = true;
    if (this.links.count) this.links.instanceMatrix.needsUpdate = true;
    if (count) {
      this.wallMesh.instanceMatrix.needsUpdate = true;
      if (this.wallMesh.instanceColor) this.wallMesh.instanceColor.needsUpdate = true;
    }
  }

  update(S: GameState, time: number): void {
    // 1. Sync walls & terrain only when board, blueprint, or elem_wall rank changes
    const elemRank = S.run.ranks.elem_wall || 0;
    if (
      S.boardVersion !== this.lastWallVersion ||
      S.activeBpId !== this.lastWallBpId ||
      elemRank !== this.lastElemWallRank
    ) {
      this.syncWalls(S);
      this.lastWallVersion = S.boardVersion;
      this.lastWallBpId = S.activeBpId;
      this.lastElemWallRank = elemRank;
    }

    // Subtle animated pulse on Leyline rings & Void Rift spires (zero allocations)
    if (this.leylineCells.length > 0) {
      for (let i = 0; i < this.leylineCells.length; i++) {
        const c = this.leylineCells[i];
        const wx = gridToWorldX(gxOf(c) + 0.5);
        const wz = gridToWorldZ(gyOf(c) + 0.5);
        const pulse = 0.94 + Math.sin(time * 2.8 + i * 1.7) * 0.08;
        this.dummy.position.set(wx, 0.044, wz);
        this.dummy.rotation.set(0, time * 0.55 + i, 0);
        this.dummy.scale.set(pulse, 1, pulse);
        this.dummy.updateMatrix();
        this.leylineRingMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.leylineRingMesh.instanceMatrix.needsUpdate = true;
    }
    if (this.riftCells.length > 0) {
      for (let i = 0; i < this.riftCells.length; i++) {
        const c = this.riftCells[i];
        const wx = gridToWorldX(gxOf(c) + 0.5);
        const wz = gridToWorldZ(gyOf(c) + 0.5);
        const bob = Math.sin(time * 2.1 + i * 2.1) * 0.08;
        this.dummy.position.set(wx, 0.48 + bob, wz);
        this.dummy.rotation.set(0.18, time * 0.7 + i * 1.3, -0.12);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.riftSpireMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.riftSpireMesh.instanceMatrix.needsUpdate = true;
    }

    // Copy static wall/tower shadows into contact shadow buffer
    const shadowArr = this.contactShadowMesh.instanceMatrix.array as Float32Array;
    if (this.staticShadowCount > 0) {
      shadowArr.set(this.staticShadowMatrices.subarray(0, this.staticShadowCount * 16), 0);
    }
    let shadowCount = this.staticShadowCount;

    // 2. Sync enemies across 6 sculpted archetype InstancedMeshes
    for (const k of ARCHETYPES) this.enemyMeshes[k].count = 0;
    this.arms.count = this.legs.count = this.wings.count = this.helms.count = 0;
    let crownCount = 0;
    let shieldCount = 0;
    let eliteCount = 0;

    for (let i = 0; i < S.enemies.length; i++) {
      const e = S.enemies[i];
      if (e.dead) continue;
      const arch: EnemyArchetype = e.isBoss
        ? 'boss'
        : e.fly
          ? 'fly'
          : e.kind === 'fast'
            ? 'fast'
            : e.kind === 'armor'
              ? 'armor'
              : e.kind === 'regen'
                ? 'regen'
                : 'normal';
      const mesh = this.enemyMeshes[arch];
      if (mesh.count >= mesh.instanceMatrix.count) continue;

      const wx = gridToWorldX(e.x);
      const wz = gridToWorldZ(e.y);
      const stridePhase = e.dist * (arch === 'fast' ? 7.2 : 4.8);
      const hover = e.fly
        ? 1.78 + Math.sin(time * 5.2 + e.id) * 0.16
        : (e.isBoss ? 1.24 : arch === 'fast' ? 0.42 : 0.56) + Math.abs(Math.sin(stridePhase)) * 0.06;
      const sc = e.isBoss
        ? e.lastStand
          ? 3.15
          : e.enraged
            ? 2.75
            : 2.4
        : e.trait
          ? 1.38
          : arch === 'armor'
            ? 1.24
            : arch === 'fast'
              ? 1.04
              : 1.12;

      this.dummy.position.set(wx, hover, wz);
      this.dummy.rotation.set(
        e.fly ? 0.2 : arch === 'fast' ? 0.12 : 0,
        -e.ang + Math.PI / 2,
        e.stunT > 0 ? Math.sin(time * 30) * 0.26 : 0,
      );
      this.dummy.scale.set(
        sc * (e.fly ? 1.25 : 1.0),
        sc * (e.fly ? 0.72 : 1.14),
        sc * (e.fly ? 1.2 : 1.0),
      );
      this.dummy.updateMatrix();

      // Color reflects archetype + status effects
      this.tmpColor.setHex(e.shield ? 0x70e5ff : e.enraged ? 0xff6232 : ENEMY_COLORS[arch]);
      if (e.trait) this.tmpColor.setHex(concealed(e) ? 0x453573 : warded(e) ? 0x4ceeff : 0xff9e3d);
      if (e.invulnerable > 0) this.tmpColor.setHex(0xfff07a);
      if (e.slowT > 0) this.tmpColor.lerp(COL_SLOW, 0.48);
      if (e.poisons.length > 0) this.tmpColor.lerp(COL_POISON, 0.44);
      if (e.burnT > 0) this.tmpColor.lerp(COL_BURN, 0.42);
      if (e.midasT > 0) this.tmpColor.lerp(COL_MIDAS, 0.42);
      if (e.hitFlash > 0.08) this.tmpColor.lerp(COL_WHITE, Math.min(0.9, e.hitFlash));

      const idx = mesh.count++;
      mesh.setMatrixAt(idx, this.dummy.matrix);
      mesh.setColorAt(idx, this.tmpColor);

      const stride = Math.sin(stridePhase) * 0.64;
      for (const side of [-1, 1]) {
        if (arch === 'fly') {
          if (this.wings.count < this.wings.instanceMatrix.count) {
            this.limbColor(this.wings, side * 0.2, 0.14, -0.05, 0, side < 0 ? Math.PI : 0, Math.sin(time * 12 + e.id) * 0.68);
          }
        } else if (arch === 'normal' || arch === 'boss' || arch === 'armor') {
          if (this.arms.count < this.arms.instanceMatrix.count) {
            this.limbColor(this.arms, side * 0.3, 0.14, 0, -stride * side, 0, side * 0.16);
          }
          if (this.legs.count < this.legs.instanceMatrix.count) {
            this.limbColor(this.legs, side * 0.12, -0.15, 0, stride * side, 0, 0);
          }
        } else if (arch === 'fast' || arch === 'regen') {
          if (this.legs.count < this.legs.instanceMatrix.count) {
            this.limbColor(this.legs, side * 0.13, -0.12, 0, stride * side * 1.25, 0, 0);
          }
        }
      }

      if (e.isBoss && this.helms.count < this.helms.instanceMatrix.count) {
        const hIdx = this.helms.count++;
        this.helms.setMatrixAt(hIdx, this.dummy.matrix);
        this.helms.setColorAt(hIdx, this.tmpColor);
      }

      // Ground contact shadow under every enemy (flyers cast softer ground shadow)
      if (shadowCount < MAX_SHADOWS) {
        this.dummy.position.set(wx, 0.028, wz);
        this.dummy.rotation.set(0, 0, 0);
        this.dummy.scale.setScalar(e.isBoss ? sc * 0.72 : e.fly ? 0.68 : sc * 0.62);
        this.dummy.updateMatrix();
        this.contactShadowMesh.setMatrixAt(shadowCount++, this.dummy.matrix);
      }

      // Elite trait aura ring on ground
      if (e.trait && eliteCount < 96) {
        this.dummy.position.set(wx, e.fly ? 1.55 : 0.075, wz);
        this.dummy.rotation.set(0, time * 2.2 + e.id, 0);
        this.dummy.scale.setScalar(sc * (0.95 + Math.sin(time * 6 + e.id) * 0.08));
        this.dummy.updateMatrix();
        this.eliteRingMesh.setMatrixAt(eliteCount, this.dummy.matrix);
        const traitHex =
          e.trait === 'veil'
            ? 0xa86eff
            : e.trait === 'ward'
              ? 0x52eeff
              : e.trait === 'rush'
                ? 0xffb84d
                : 0xff6242;
        this.tmpColor.setHex(traitHex);
        this.eliteRingMesh.setColorAt(eliteCount, this.tmpColor);
        eliteCount++;
      }

      if (e.isBoss && crownCount < 16) {
        this.dummy.position.set(wx, hover + sc * 0.82, wz);
        this.dummy.rotation.set(Math.PI / 2, 0, time * 2.5);
        this.dummy.scale.setScalar(1.32);
        this.dummy.updateMatrix();
        this.bossCrownMesh.setMatrixAt(crownCount++, this.dummy.matrix);
      }

      if (e.isBoss && (e.shield || 0) > 0 && shieldCount < 16) {
        this.dummy.position.set(wx, hover + 0.15, wz);
        this.dummy.rotation.set(time * 0.6, time * 1.1, 0);
        this.dummy.scale.setScalar(sc * 0.86);
        this.dummy.updateMatrix();
        this.bossShieldMesh.setMatrixAt(shieldCount++, this.dummy.matrix);
      }
    }

    for (const k of ARCHETYPES) {
      const m = this.enemyMeshes[k];
      m.visible = m.count > 0;
      if (m.count) {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      }
    }
    for (const part of [this.legs, this.arms, this.wings, this.helms]) {
      part.visible = part.count > 0;
      if (part.count) {
        part.instanceMatrix.needsUpdate = true;
        if (part.instanceColor) part.instanceColor.needsUpdate = true;
      }
    }
    this.contactShadowMesh.count = shadowCount;
    this.contactShadowMesh.visible = shadowCount > 0;
    if (shadowCount) this.contactShadowMesh.instanceMatrix.needsUpdate = true;
    this.bossCrownMesh.count = crownCount;
    this.bossCrownMesh.visible = crownCount > 0;
    if (crownCount) this.bossCrownMesh.instanceMatrix.needsUpdate = true;
    this.bossShieldMesh.count = shieldCount;
    this.bossShieldMesh.visible = shieldCount > 0;
    if (shieldCount) this.bossShieldMesh.instanceMatrix.needsUpdate = true;
    this.eliteRingMesh.count = eliteCount;
    this.eliteRingMesh.visible = eliteCount > 0;
    if (eliteCount) {
      this.eliteRingMesh.instanceMatrix.needsUpdate = true;
      if (this.eliteRingMesh.instanceColor) this.eliteRingMesh.instanceColor.needsUpdate = true;
    }

    // 3. Combat Drones / 16 Immortal Starfighters
    let dCount = 0;
    for (let i = 0; i < S.drones.length && dCount < MAX_DRONES; i++) {
      const d = S.drones[i];
      const wx = gridToWorldX(d.x);
      const wz = gridToWorldZ(d.y);
      this.dummy.position.set(wx, d.z + Math.sin(time * 4 + d.idx) * 0.08, wz);
      this.dummy.rotation.set(0, -d.ang + Math.PI / 2, Math.sin(time * 5 + d.idx) * 0.25);
      const sc = d.total >= 12 ? 1.3 : 1.04;
      this.dummy.scale.set(sc * 1.15, sc * 0.55, sc * 1.3);
      this.dummy.updateMatrix();
      this.droneMesh.setMatrixAt(dCount, this.dummy.matrix);
      this.tmpColor.set(d.col);
      this.droneMesh.setColorAt(dCount, this.tmpColor);
      dCount++;
    }
    this.droneMesh.count = dCount;
    this.droneMesh.visible = dCount > 0;
    if (dCount) {
      this.droneMesh.instanceMatrix.needsUpdate = true;
      if (this.droneMesh.instanceColor) this.droneMesh.instanceColor.needsUpdate = true;
    }

    // 4. Quarry Mining Golems
    let mCount = 0;
    let oCount = 0;
    const oreColHex = S.minerEffLv >= 30 ? '#d69cff' : S.minerEffLv >= 10 ? '#5ceeff' : '#ffd266';
    for (let i = 0; i < S.quarryDrones.length && mCount < MAX_MINERS; i++) {
      const q = S.quarryDrones[i];
      const goOut = q.phase <= 0.5;
      const t = goOut ? q.phase * 2 : (1 - q.phase) * 2;
      const wx = -12.0 - t * 5.6;
      const veinZ = (q.lane - 11.5) * 0.72;
      const wz = veinZ * Math.pow(t, 0.75);
      const bridgeT = Math.max(0, Math.min(1, (-wx - 11.6) / 2.5));
      const archY = wx > -14.2 && wx < -11.5 ? Math.sin(bridgeT * Math.PI) * 0.32 : 0;
      const bob = Math.abs(Math.sin(time * 9 + q.idx)) * 0.08;

      this.dummy.position.set(wx, 0.25 + archY + bob, wz);
      this.dummy.rotation.set(0, goOut ? Math.PI : 0, 0);
      this.dummy.scale.setScalar(q.elite ? 1.15 : 0.92);
      this.dummy.updateMatrix();
      this.minerBodyMesh.setMatrixAt(mCount, this.dummy.matrix);
      this.tmpColor.set(q.elite ? '#79d6ff' : '#d8ac5e');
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
    this.minerBodyMesh.visible = mCount > 0;
    if (mCount) {
      this.minerBodyMesh.instanceMatrix.needsUpdate = true;
      if (this.minerBodyMesh.instanceColor) this.minerBodyMesh.instanceColor.needsUpdate = true;
    }
    this.minerOreMesh.count = oCount;
    this.minerOreMesh.visible = oCount > 0;
    if (oCount) {
      this.minerOreMesh.instanceMatrix.needsUpdate = true;
      if (this.minerOreMesh.instanceColor) this.minerOreMesh.instanceColor.needsUpdate = true;
    }

    // 5. Directional Crystal Shard Projectiles + Glowing Wake Trails
    let sCount = 0;
    for (let i = 0; i < S.shots.length && sCount < MAX_SHOTS; i++) {
      const p = S.shots[i];
      const px = gridToWorldX(p.x);
      const py = Math.max(0.22, p.z);
      const pz = gridToWorldZ(p.y);
      const tx = gridToWorldX(p.tx);
      const ty = Math.max(0.22, p.tz);
      const tz = gridToWorldZ(p.ty);

      this.dirVec.set(tx - px, ty - py, tz - pz);
      if (this.dirVec.lengthSq() > 0.0001) {
        this.dirVec.normalize();
        this.dummy.quaternion.setFromUnitVectors(this.upVec, this.dirVec);
      } else {
        this.dummy.quaternion.identity();
      }
      this.dummy.position.set(px, py, pz);
      const sc = Math.max(0.85, Math.min(2.2, p.size * 0.29));
      this.dummy.scale.setScalar(sc);
      this.dummy.updateMatrix();
      this.shotMesh.setMatrixAt(sCount, this.dummy.matrix);
      this.tmpColor.set(p.col);
      this.shotMesh.setColorAt(sCount, this.tmpColor);

      // Tapered luminous wake trail behind projectile
      this.dummy.scale.set(sc * 0.9, sc * (0.95 + Math.min(0.8, p.speed * 0.035)), sc * 0.9);
      this.dummy.updateMatrix();
      this.shotTrailMesh.setMatrixAt(sCount, this.dummy.matrix);
      this.tmpColor.set(p.trail || p.col);
      this.shotTrailMesh.setColorAt(sCount, this.tmpColor);
      sCount++;
    }
    this.shotMesh.count = sCount;
    this.shotMesh.visible = sCount > 0;
    this.shotTrailMesh.count = sCount;
    this.shotTrailMesh.visible = sCount > 0;
    if (sCount) {
      this.shotMesh.instanceMatrix.needsUpdate = true;
      if (this.shotMesh.instanceColor) this.shotMesh.instanceColor.needsUpdate = true;
      this.shotTrailMesh.instanceMatrix.needsUpdate = true;
      if (this.shotTrailMesh.instanceColor) this.shotTrailMesh.instanceColor.needsUpdate = true;
    }

    // 6. Shattered Crystal Shards
    let shCount = 0;
    for (let i = 0; i < S.shards.length && shCount < MAX_SHARDS; i++) {
      const sh = S.shards[i];
      const frac = Math.max(0, sh.life / sh.maxLife);
      this.dummy.position.set(gridToWorldX(sh.x), Math.max(0.06, sh.z), gridToWorldZ(sh.y));
      this.dummy.rotation.set(time * 9 + i, time * 7 + i * 2, 0);
      this.dummy.scale.setScalar(frac * sh.size * 0.38);
      this.dummy.updateMatrix();
      this.shardMesh.setMatrixAt(shCount, this.dummy.matrix);
      this.tmpColor.set(sh.col);
      this.shardMesh.setColorAt(shCount, this.tmpColor);
      shCount++;
    }
    this.shardMesh.count = shCount;
    this.shardMesh.visible = shCount > 0;
    if (shCount) {
      this.shardMesh.instanceMatrix.needsUpdate = true;
      if (this.shardMesh.instanceColor) this.shardMesh.instanceColor.needsUpdate = true;
    }
  }

  private limbColor(
    mesh: THREE.InstancedMesh,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
  ) {
    this.joint.position.set(x, y, z);
    this.joint.rotation.set(rx, ry, rz);
    this.joint.updateMatrix();
    const idx = mesh.count++;
    mesh.setMatrixAt(idx, this.transform.multiplyMatrices(this.dummy.matrix, this.joint.matrix));
    mesh.setColorAt(idx, this.tmpColor);
  }

  dispose(): void {
    for (const item of this.group.children) if (item instanceof THREE.InstancedMesh) item.dispose();
    for (const g of this.geometries) g.dispose();
    for (const m of this.localMaterials) m.dispose();
  }
}
