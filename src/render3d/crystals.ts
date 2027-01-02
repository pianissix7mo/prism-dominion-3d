import * as THREE from 'three';
import { CELLS, QUAL, gridToWorldX, gridToWorldZ, gxOf, gyOf } from '../data/constants';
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

// Parametric lapidary faceted gemstone generator (non-indexed for razor-crisp flat facet normals)
function mergePositions(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  for (const g of parts) {
    const nonIdx = g.index ? g.toNonIndexed() : g;
    const attr = nonIdx.attributes.position;
    for (let i = 0; i < attr.count; i++) {
      pos.push(attr.getX(i), attr.getY(i), attr.getZ(i));
    }
    if (nonIdx !== g) nonIdx.dispose();
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.computeVertexNormals();
  return out;
}

function makeLapidaryCut(opts: {
  sides: number;
  tableR: number;
  girdleR: number;
  crownY: number;
  girdleTopY: number;
  girdleBotY: number;
  pavilionY: number;
  stretchX?: number;
  stretchZ?: number;
  twistCrown?: number;
}): THREE.BufferGeometry {
  const {
    sides,
    tableR,
    girdleR,
    crownY,
    girdleTopY,
    girdleBotY,
    pavilionY,
    stretchX = 1,
    stretchZ = 1,
    twistCrown = 0,
  } = opts;
  const pos: number[] = [];
  const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  const ringPt = (i: number, r: number, y: number, angOff = 0): [number, number, number] => {
    const a = (i / sides) * Math.PI * 2 + angOff;
    return [Math.cos(a) * r * stretchX, y, Math.sin(a) * r * stretchZ];
  };
  const topCenter: [number, number, number] = [0, crownY, 0];
  const botTip: [number, number, number] = [0, pavilionY, 0];

  for (let i = 0; i < sides; i++) {
    const n = (i + 1) % sides;
    const t0 = ringPt(i, tableR, crownY, twistCrown);
    const t1 = ringPt(n, tableR, crownY, twistCrown);
    const gt0 = ringPt(i, girdleR, girdleTopY);
    const gt1 = ringPt(n, girdleR, girdleTopY);
    const gb0 = ringPt(i, girdleR, girdleBotY);
    const gb1 = ringPt(n, girdleR, girdleBotY);

    // Table face
    if (tableR > 0.005) {
      pushTri(topCenter, t1, t0);
    }
    // Crown bezel facets
    pushTri(t0, t1, gt1);
    pushTri(t0, gt1, gt0);
    // Girdle facets
    if (girdleTopY > girdleBotY + 0.001) {
      pushTri(gt0, gt1, gb1);
      pushTri(gt0, gb1, gb0);
    }
    // Pavilion tapered facets to culet
    pushTri(gb0, gb1, botTip);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

function makeCrystalSpire(r: number, h: number, sides = 6, tipRatio = 0.36): THREE.BufferGeometry {
  const half = h * 0.5;
  return makeLapidaryCut({
    sides,
    tableR: 0.01,
    girdleR: r,
    crownY: half,
    girdleTopY: half - h * tipRatio,
    girdleBotY: -half + h * 0.24,
    pavilionY: -half,
  });
}

const CUT_ALIASES: Record<string, string> = {
  // Legendary 20 cuts -> curated sculpted multi-crystal silhouettes
  leg_prism: 'prism_triad',
  leg_core: 'storm_coil',
  leg_frost: 'frost_crown',
  leg_magma: 'solar_core',
  leg_plague: 'plague_chalice',
  leg_nova: 'solar_core',
  leg_tempest: 'wind_blade',
  leg_void: 'void_singularity',
  leg_midas: 'treasury_chalice',
  leg_harmonic: 'harmonic_lyre',
  leg_hammer: 'war_hammer',
  leg_eclipse: 'void_singularity',
  leg_aegis: 'aegis_spire',
  leg_hive: 'wind_blade',
  leg_storm: 'storm_coil',
  leg_blood: 'plague_chalice',
  leg_lunar: 'harmonic_lyre',
  leg_pearl_shrine: 'harmonic_lyre',
  leg_amber_axe: 'amber_halberd',
  leg_amber_vault: 'treasury_chalice',
  // Mythic 10 cuts
  myth_arbiter: 'prism_triad',
  myth_calamity: 'frost_crown',
  myth_solar: 'solar_core',
  myth_chrono: 'wind_blade',
  myth_treasury: 'treasury_chalice',
  myth_judge: 'war_hammer',
  myth_valkyrie: 'wind_blade',
  myth_mirror: 'storm_coil',
  myth_lunar: 'harmonic_lyre',
  myth_amber: 'amber_halberd',
  // Eternal 5 cuts
  trans_genesis: 'eternal_triad',
  trans_oblivion: 'eternal_singularity',
  trans_emperor: 'eternal_crown',
  trans_ragnarok: 'eternal_obelisk',
  eternal_eclipse: 'eternal_triad',
  // Relic & Order support cuts
  emerald: 'relic_lantern',
  immortal_sovereign: 'sovereign',
};

export class CrystalTowerManager {
  readonly group = new THREE.Group();
  private visuals = new Map<number, TowerVisual>();
  private geos = new Map<string, THREE.BufferGeometry>();
  private sharedRingGeos: THREE.TorusGeometry[] = [];
  private collarGeo: THREE.TorusGeometry;
  private sharedSatGeo: THREE.OctahedronGeometry;
  private sharedMandalaGeo: THREE.PlaneGeometry;
  private sharedStarGeo: THREE.OctahedronGeometry;
  private lastEffects = 0;
  private lastBoardVersion = -1;
  private activePointLights = 0;
  private accents = new Map<string, THREE.InstancedMesh>();
  private world = new THREE.Matrix4();
  private satelliteMat = new THREE.MeshBasicMaterial({ toneMapped: false });
  private accentTint = new THREE.Color();
  private seenIds = new Set<number>();
  private toRemove: number[] = [];

  constructor(private mats: MaterialPool) {
    this.sharedSatGeo = new THREE.OctahedronGeometry(0.135, 0);
    this.sharedMandalaGeo = new THREE.PlaneGeometry(1, 1);
    this.sharedStarGeo = new THREE.OctahedronGeometry(0.085, 0);
    this.collarGeo = new THREE.TorusGeometry(0.45, 0.042, 6, 20);
    this.collarGeo.rotateX(Math.PI / 2);
    this.sharedRingGeos = [
      new THREE.TorusGeometry(0.54, 0.024, 5, 26),
      new THREE.TorusGeometry(0.7, 0.026, 5, 30),
      new THREE.TorusGeometry(0.88, 0.03, 5, 34),
      new THREE.TorusGeometry(1.08, 0.032, 5, 38),
    ];
    this.buildCrystalGeometries();

    const batch = (key: string, geo: THREE.BufferGeometry, mat: THREE.Material, capacity: number) => {
      const mesh = new THREE.InstancedMesh(geo, mat, capacity);
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(mesh);
      this.accents.set(key, mesh);
    };

    // Quality tier pedestal collars (1 DC per metal tier)
    batch('collar_bronze', this.collarGeo, mats.ringBronze, CELLS);
    batch('collar_silver', this.collarGeo, mats.ringSilver, CELLS);
    batch('collar_gold', this.collarGeo, mats.ringGold, CELLS);
    batch('collar_mythic', this.collarGeo, mats.ringMythic, CELLS);
    batch('collar_platinum', this.collarGeo, mats.ringPlatinum, CELLS);

    // Rotating orbital filigree rings
    this.sharedRingGeos.forEach((geo, i) =>
      batch(`ring_${i}`, geo, i % 2 ? mats.ringPlatinum : mats.ringGold, CELLS * 2),
    );
    batch('star', this.sharedStarGeo, mats.ringGold, CELLS * 6 + 12);
    batch('sat', this.sharedSatGeo, this.satelliteMat, CELLS * 8);
  }

  private buildCrystalGeometries(): void {
    // === 10 BASE ELEMENT LAPIDARY CUTS ===
    // Ruby: Deep faceted cushion cut with broad lustrous table
    this.geos.set(
      'cushion',
      makeLapidaryCut({
        sides: 8,
        tableR: 0.25,
        girdleR: 0.42,
        crownY: 0.4,
        girdleTopY: 0.14,
        girdleBotY: 0.02,
        pavilionY: -0.46,
        stretchX: 1.06,
        stretchZ: 0.94,
      }),
    );

    // Sapphire: Tall hexagonal cathedral spire + 2 angled side crystal shards
    {
      const main = makeCrystalSpire(0.3, 1.15, 6, 0.34);
      const s1 = makeCrystalSpire(0.14, 0.56, 6, 0.38);
      s1.rotateZ(0.34);
      s1.translate(-0.22, -0.14, 0.08);
      const s2 = makeCrystalSpire(0.12, 0.48, 6, 0.38);
      s2.rotateZ(-0.38);
      s2.rotateY(0.8);
      s2.translate(0.2, -0.18, -0.09);
      this.geos.set('spire', mergePositions([main, s1, s2]));
    }

    // Emerald: Classic rectangular emerald step-cut
    this.geos.set(
      'step',
      makeLapidaryCut({
        sides: 8,
        tableR: 0.23,
        girdleR: 0.38,
        crownY: 0.46,
        girdleTopY: 0.22,
        girdleBotY: -0.12,
        pavilionY: -0.46,
        stretchX: 1.16,
        stretchZ: 0.86,
      }),
    );

    // Topaz: Sunlit tapered beveled obelisk prism
    this.geos.set(
      'obelisk',
      makeLapidaryCut({
        sides: 6,
        tableR: 0.08,
        girdleR: 0.35,
        crownY: 0.62,
        girdleTopY: 0.2,
        girdleBotY: -0.22,
        pavilionY: -0.52,
      }),
    );

    // Amethyst: Asymmetric 3-point druzy crystal cluster
    {
      const p0 = makeCrystalSpire(0.24, 1.04, 5, 0.34);
      p0.translate(0, 0.06, 0);
      const p1 = makeCrystalSpire(0.16, 0.7, 5, 0.38);
      p1.rotateZ(0.38);
      p1.translate(-0.21, -0.08, 0.12);
      const p2 = makeCrystalSpire(0.15, 0.62, 5, 0.38);
      p2.rotateZ(-0.42);
      p2.rotateY(1.2);
      p2.translate(0.2, -0.12, -0.1);
      this.geos.set('penta', mergePositions([p0, p1, p2]));
    }

    // Diamond: Classic 12-facet round brilliant cut (crisp crown + deep pavilion)
    this.geos.set(
      'brilliant',
      makeLapidaryCut({
        sides: 12,
        tableR: 0.24,
        girdleR: 0.44,
        crownY: 0.36,
        girdleTopY: 0.16,
        girdleBotY: 0.1,
        pavilionY: -0.52,
        twistCrown: Math.PI / 12,
      }),
    );

    // Opal: Multi-faceted cabochon dome nested over a subtle floating shard
    {
      const dome = new THREE.IcosahedronGeometry(0.38, 1);
      dome.scale(1.04, 1.18, 1.04);
      const base = makeLapidaryCut({
        sides: 6,
        tableR: 0.28,
        girdleR: 0.42,
        crownY: -0.14,
        girdleTopY: -0.22,
        girdleBotY: -0.28,
        pavilionY: -0.46,
      });
      this.geos.set('cabochon', mergePositions([dome, base]));
    }

    // Onyx: Cleaved obsidian stele (angled hexagonal monolith + dark side blade)
    {
      const stele = makeLapidaryCut({
        sides: 4,
        tableR: 0.14,
        girdleR: 0.36,
        crownY: 0.6,
        girdleTopY: 0.34,
        girdleBotY: -0.3,
        pavilionY: -0.52,
        stretchX: 1.08,
        stretchZ: 0.88,
      });
      const blade = makeCrystalSpire(0.14, 0.72, 4, 0.35);
      blade.rotateZ(-0.26);
      blade.translate(0.24, -0.06, 0);
      this.geos.set('monolith', mergePositions([stele, blade]));
    }

    // Pearl: Lustrous faceted orb cradled by 3 vertical crescent prongs
    {
      const orb = new THREE.IcosahedronGeometry(0.35, 2);
      orb.translate(0, 0.08, 0);
      const parts: THREE.BufferGeometry[] = [orb];
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const prong = makeCrystalSpire(0.08, 0.56, 4, 0.42);
        prong.rotateZ(0.28);
        prong.rotateY(a);
        prong.translate(Math.cos(a) * 0.32, -0.12, Math.sin(a) * 0.32);
        parts.push(prong);
      }
      this.geos.set('pearl_orb', mergePositions(parts));
    }

    // Amber: Faceted honey-amber bipyramidal hex crystal
    this.geos.set(
      'amber_hex',
      makeLapidaryCut({
        sides: 6,
        tableR: 0.16,
        girdleR: 0.38,
        crownY: 0.54,
        girdleTopY: 0.24,
        girdleBotY: -0.2,
        pavilionY: -0.52,
      }),
    );

    // === CURATED SPECIAL TOWER SILHOUETTES (ALL 60 SPECIALS) ===
    // 1. Prism Triad (Astral Prism / Celestial Arbiter)
    {
      const c0 = makeCrystalSpire(0.3, 1.3, 8, 0.36);
      const c1 = makeCrystalSpire(0.16, 0.72, 6, 0.4);
      c1.rotateZ(0.45);
      c1.translate(-0.28, -0.05, 0);
      const c2 = makeCrystalSpire(0.16, 0.72, 6, 0.4);
      c2.rotateZ(-0.45);
      c2.translate(0.28, -0.05, 0);
      this.geos.set('prism_triad', mergePositions([c0, c1, c2]));
    }

    // 2. Storm Coil (Voltaic Core / Storm Beacon / Cataclysm Mirror)
    {
      const core = makeCrystalSpire(0.24, 1.26, 6, 0.3);
      const parts: THREE.BufferGeometry[] = [core];
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const fin = makeCrystalSpire(0.12, 0.78, 4, 0.38);
        fin.rotateZ(0.32);
        fin.rotateY(a);
        fin.translate(Math.cos(a) * 0.28, 0.04, Math.sin(a) * 0.28);
        parts.push(fin);
      }
      this.geos.set('storm_coil', mergePositions(parts));
    }

    // 3. Frost Crown (Glacial Monolith / Permafrost Calamity)
    {
      const center = makeCrystalSpire(0.26, 1.2, 6, 0.36);
      const parts: THREE.BufferGeometry[] = [center];
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const icicle = makeCrystalSpire(0.13, 0.76, 5, 0.42);
        icicle.rotateZ(0.42);
        icicle.rotateY(a);
        icicle.translate(Math.cos(a) * 0.27, -0.08, Math.sin(a) * 0.27);
        parts.push(icicle);
      }
      this.geos.set('frost_crown', mergePositions(parts));
    }

    // 4. Solar Core (Magma Heart / Crimson Supernova / Solar Cataclysm)
    {
      const sun = new THREE.DodecahedronGeometry(0.4, 0);
      const top = makeCrystalSpire(0.16, 0.56, 6, 0.45);
      top.translate(0, 0.44, 0);
      const bot = makeCrystalSpire(0.15, 0.5, 6, 0.45);
      bot.translate(0, -0.42, 0);
      this.geos.set('solar_core', mergePositions([sun, top, bot]));
    }

    // 5. Plague Chalice (Plague Crown / Blood Prism)
    {
      const body = makeLapidaryCut({
        sides: 6,
        tableR: 0.32,
        girdleR: 0.42,
        crownY: 0.44,
        girdleTopY: 0.2,
        girdleBotY: -0.06,
        pavilionY: -0.56,
      });
      const parts: THREE.BufferGeometry[] = [body];
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const thorn = makeCrystalSpire(0.09, 0.52, 4, 0.45);
        thorn.rotateZ(-0.36);
        thorn.rotateY(a);
        thorn.translate(Math.cos(a) * 0.3, 0.34, Math.sin(a) * 0.3);
        parts.push(thorn);
      }
      this.geos.set('plague_chalice', mergePositions(parts));
    }

    // 6. Wind Blade (Emerald Tempest / Chrono Weaver / Swarm Hive / Valkyrie Carrier)
    {
      const body = makeCrystalSpire(0.24, 1.16, 4, 0.34);
      const wL = makeCrystalSpire(0.13, 0.96, 4, 0.4);
      wL.scale(0.65, 1, 1.35);
      wL.rotateZ(0.62);
      wL.translate(-0.3, 0.08, 0);
      const wR = makeCrystalSpire(0.13, 0.96, 4, 0.4);
      wR.scale(0.65, 1, 1.35);
      wR.rotateZ(-0.62);
      wR.translate(0.3, 0.08, 0);
      this.geos.set('wind_blade', mergePositions([body, wL, wR]));
    }

    // 7. Void Singularity (Void Rift / Siphon Eclipse)
    {
      const core = new THREE.OctahedronGeometry(0.26, 0);
      const top = makeLapidaryCut({
        sides: 6,
        tableR: 0.04,
        girdleR: 0.34,
        crownY: 0.66,
        girdleTopY: 0.28,
        girdleBotY: 0.22,
        pavilionY: 0.14,
      });
      const bot = makeLapidaryCut({
        sides: 6,
        tableR: 0.34,
        girdleR: 0.34,
        crownY: -0.14,
        girdleTopY: -0.22,
        girdleBotY: -0.28,
        pavilionY: -0.64,
      });
      this.geos.set('void_singularity', mergePositions([core, top, bot]));
    }

    // 8. Treasury Chalice (Midas Chalice / Molten Amber Vault / Sovereign Treasury)
    {
      const cup = makeLapidaryCut({
        sides: 8,
        tableR: 0.34,
        girdleR: 0.44,
        crownY: 0.38,
        girdleTopY: 0.22,
        girdleBotY: -0.02,
        pavilionY: -0.46,
      });
      const jewel = new THREE.OctahedronGeometry(0.24, 0);
      jewel.scale(1, 1.4, 1);
      jewel.translate(0, 0.48, 0);
      this.geos.set('treasury_chalice', mergePositions([cup, jewel]));
    }

    // 9. Harmonic Lyre (Harmonic Spire / Celestial Pearl Shrine / Lunar Ricochet / Lunar Eclipse Halo)
    {
      const gem = makeLapidaryCut({
        sides: 10,
        tableR: 0.2,
        girdleR: 0.38,
        crownY: 0.42,
        girdleTopY: 0.12,
        girdleBotY: -0.06,
        pavilionY: -0.46,
      });
      const hornL = makeCrystalSpire(0.11, 0.88, 5, 0.36);
      hornL.rotateZ(0.32);
      hornL.translate(-0.34, 0.08, 0);
      const hornR = makeCrystalSpire(0.11, 0.88, 5, 0.36);
      hornR.rotateZ(-0.32);
      hornR.translate(0.34, 0.08, 0);
      this.geos.set('harmonic_lyre', mergePositions([gem, hornL, hornR]));
    }

    // 10. War Hammer (Obsidian Hammer / Abyssal Judge)
    {
      const shaft = makeCrystalSpire(0.22, 1.24, 4, 0.28);
      const head = makeLapidaryCut({
        sides: 6,
        tableR: 0.24,
        girdleR: 0.46,
        crownY: 0.42,
        girdleTopY: 0.26,
        girdleBotY: 0.04,
        pavilionY: -0.14,
        stretchX: 1.22,
        stretchZ: 0.82,
      });
      this.geos.set('war_hammer', mergePositions([shaft, head]));
    }

    // 11. Aegis Spire (Aegis Bastion)
    {
      const ob = makeCrystalSpire(0.32, 1.28, 6, 0.32);
      const shieldF = makeLapidaryCut({
        sides: 6,
        tableR: 0.14,
        girdleR: 0.28,
        crownY: 0.24,
        girdleTopY: 0.06,
        girdleBotY: -0.06,
        pavilionY: -0.32,
      });
      shieldF.scale(1.1, 1.1, 0.42);
      shieldF.translate(0, 0, 0.28);
      const shieldB = shieldF.clone();
      shieldB.translate(0, 0, -0.56);
      this.geos.set('aegis_spire', mergePositions([ob, shieldF, shieldB]));
    }

    // 12. Amber Halberd (Amber Guillotine / Solar Amber Dynasty)
    {
      const spire = makeCrystalSpire(0.26, 1.32, 6, 0.32);
      const edgeL = makeCrystalSpire(0.14, 0.72, 4, 0.42);
      edgeL.scale(1.2, 1.0, 0.5);
      edgeL.rotateZ(0.5);
      edgeL.translate(-0.28, 0.14, 0);
      const edgeR = makeCrystalSpire(0.14, 0.72, 4, 0.42);
      edgeR.scale(1.2, 1.0, 0.5);
      edgeR.rotateZ(-0.5);
      edgeR.translate(0.28, 0.14, 0);
      this.geos.set('amber_halberd', mergePositions([spire, edgeL, edgeR]));
    }

    // 13. Relic Lantern & Order Sanctum (24 support towers)
    {
      const lantern = makeLapidaryCut({
        sides: 8,
        tableR: 0.22,
        girdleR: 0.4,
        crownY: 0.46,
        girdleTopY: 0.18,
        girdleBotY: -0.18,
        pavilionY: -0.46,
      });
      const cap = makeCrystalSpire(0.16, 0.38, 8, 0.48);
      cap.translate(0, 0.54, 0);
      this.geos.set('relic_lantern', mergePositions([lantern, cap]));

      const sanctumMain = makeCrystalSpire(0.32, 1.34, 8, 0.34);
      const parts: THREE.BufferGeometry[] = [sanctumMain];
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const fin = makeCrystalSpire(0.12, 0.64, 4, 0.42);
        fin.translate(Math.cos(a) * 0.3, -0.1, Math.sin(a) * 0.3);
        parts.push(fin);
      }
      this.geos.set('order_sanctum', mergePositions(parts));
    }

    // 14. Eternal 5 Grand Silhouettes
    {
      const center = makeCrystalSpire(0.36, 1.62, 8, 0.34);
      const parts: THREE.BufferGeometry[] = [center];
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const wing = makeCrystalSpire(0.16, 0.92, 6, 0.38);
        wing.rotateZ(0.36);
        wing.rotateY(a);
        wing.translate(Math.cos(a) * 0.36, -0.05, Math.sin(a) * 0.36);
        parts.push(wing);
      }
      this.geos.set('eternal_triad', mergePositions(parts));

      const core = new THREE.IcosahedronGeometry(0.36, 0);
      const top = makeCrystalSpire(0.26, 0.82, 6, 0.44);
      top.translate(0, 0.58, 0);
      const bot = makeCrystalSpire(0.26, 0.78, 6, 0.44);
      bot.translate(0, -0.54, 0);
      this.geos.set('eternal_singularity', mergePositions([core, top, bot]));

      const crownCore = makeLapidaryCut({
        sides: 12,
        tableR: 0.28,
        girdleR: 0.46,
        crownY: 0.64,
        girdleTopY: 0.22,
        girdleBotY: -0.14,
        pavilionY: -0.68,
      });
      const crownParts: THREE.BufferGeometry[] = [crownCore];
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const spire = makeCrystalSpire(0.14, 0.84, 5, 0.4);
        spire.rotateZ(0.28);
        spire.rotateY(a);
        spire.translate(Math.cos(a) * 0.36, 0.14, Math.sin(a) * 0.36);
        crownParts.push(spire);
      }
      this.geos.set('eternal_crown', mergePositions(crownParts));

      const ob = makeCrystalSpire(0.38, 1.7, 6, 0.32);
      const fl1 = makeCrystalSpire(0.18, 1.0, 4, 0.36);
      fl1.rotateZ(0.42);
      fl1.translate(-0.34, 0.04, 0);
      const fl2 = makeCrystalSpire(0.18, 1.0, 4, 0.36);
      fl2.rotateZ(-0.42);
      fl2.translate(0.34, 0.04, 0);
      this.geos.set('eternal_obelisk', mergePositions([ob, fl1, fl2]));
    }

    // 15. Immortal Sovereign Grand Monolith
    {
      const main = makeLapidaryCut({
        sides: 12,
        tableR: 0.16,
        girdleR: 0.54,
        crownY: 1.08,
        girdleTopY: 0.32,
        girdleBotY: -0.22,
        pavilionY: -0.96,
        twistCrown: Math.PI / 12,
      });
      const parts: THREE.BufferGeometry[] = [main];
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const pillar = makeCrystalSpire(0.16, 1.05, 6, 0.38);
        pillar.rotateZ(0.3);
        pillar.rotateY(a);
        pillar.translate(Math.cos(a) * 0.44, 0.02, Math.sin(a) * 0.44);
        parts.push(pillar);
      }
      this.geos.set('sovereign', mergePositions(parts));
    }
  }

  private pickGeo(cut: string, tier: string, specId: string | null): THREE.BufferGeometry {
    if (tier === 'immortal') return this.geos.get('sovereign')!;
    if (specId?.startsWith('order_')) return this.geos.get('order_sanctum')!;
    if (specId?.startsWith('relic_')) return this.geos.get('relic_lantern')!;
    const mapped = CUT_ALIASES[cut] || cut;
    return this.geos.get(mapped) || this.geos.get('brilliant')!;
  }

  private towerSignature(g: GemCell, isHighland: boolean): string {
    return `${g.level || 0}_${g.c}_${isHighland ? 1 : 0}_${g.specId || g.elem}_${g.q}_${g.star}_${g.cand ? 1 : 0}`;
  }

  private tagBatch(mesh: THREE.Mesh, key: string): THREE.Mesh {
    mesh.userData.batchKey = key;
    mesh.visible = false;
    return mesh;
  }

  private createVisual(g: GemCell, isHighland: boolean): TowerVisual {
    const root = new THREE.Group();
    const wx = gridToWorldX(gxOf(g.c) + 0.5);
    const wz = gridToWorldZ(gyOf(g.c) + 0.5);
    root.position.set(wx, isHighland ? 0.36 : 0.02, wz);

    const sp = g.specId ? SPECIALS[g.specId] : null;
    const E = g.elem ? ELEMENTS[g.elem] : null;
    const tier = sp ? sp.tier : 'base';
    const hex = sp ? sp.hex : E!.hex;
    const hi = sp ? sp.hi : E!.hi;
    const cut = sp ? sp.cut : E!.cut;
    const ior = sp ? (tier === 'immortal' || tier === 'eternal' ? 2.42 : 1.95) : E!.ior || 1.72;
    const iridescent =
      tier === 'immortal' ||
      tier === 'eternal' ||
      tier === 'mythic' ||
      g.elem === 'opal' ||
      g.elem === 'pearl';
    const qTier = sp ? 4 : g.q;

    // 1. Quality / Tier Collar at pedestal neck for instant glance readability
    if (!g.cand) {
      let collarKey: string | null = null;
      let collarY = 0.28;
      let collarScale = 1.0;
      if (tier === 'base') {
        if (g.q === 1) {
          collarKey = 'collar_bronze';
          collarY = 0.28;
          collarScale = 0.88;
        } else if (g.q === 2) {
          collarKey = 'collar_silver';
          collarY = 0.34;
          collarScale = 0.96;
        } else if (g.q >= 3) {
          collarKey = 'collar_gold';
          collarY = 0.4;
          collarScale = 1.05;
        }
      } else if (tier === 'legendary') {
        collarKey = 'collar_gold';
        collarY = 0.46;
        collarScale = 1.1;
      } else if (tier === 'mythic') {
        collarKey = 'collar_mythic';
        collarY = 0.48;
        collarScale = 1.16;
      } else if (tier === 'eternal' || tier === 'immortal') {
        collarKey = 'collar_platinum';
        collarY = 0.5;
        collarScale = 1.24;
      }
      if (collarKey) {
        const collar = this.tagBatch(new THREE.Mesh(this.collarGeo, this.mats.ringGold), collarKey);
        collar.position.y = collarY;
        collar.scale.setScalar(collarScale);
        root.add(collar);
      }
    }

    // 2. Main faceted PBR crystal + luminous inner heart core
    const crystalPivot = new THREE.Group();
    const scaleQ =
      tier === 'immortal'
        ? 1.56
        : tier === 'eternal'
          ? 1.38
          : tier === 'mythic'
            ? 1.28
            : tier === 'legendary'
              ? 1.16
              : [0.76, 0.9, 1.03, 1.16][g.q];
    const baseCrystalY =
      tier === 'immortal'
        ? 1.66
        : tier === 'eternal'
          ? 1.38
          : tier === 'mythic'
            ? 1.2
            : tier === 'legendary'
              ? 1.02
              : [0.58, 0.72, 0.86, 1.02][g.q];

    crystalPivot.position.y = baseCrystalY;

    const cGeo = this.pickGeo(cut, tier, g.specId);
    const cMat = this.mats.getCrystalMaterial(
      sp ? sp.id : g.elem!,
      hex,
      hi,
      ior,
      iridescent,
      g.cand,
      qTier,
    );
    const shell = new THREE.Mesh(cGeo, cMat);
    shell.scale.setScalar(scaleQ);
    shell.castShadow = true;
    crystalPivot.add(shell);

    const coreIntensity =
      tier === 'immortal'
        ? 2.4
        : tier === 'eternal'
          ? 2.05
          : tier === 'mythic'
            ? 1.75
            : tier === 'legendary'
              ? 1.48
              : 0.9 + g.q * 0.28;
    const coreMat = this.mats.getCoreMaterial(sp ? sp.id : g.elem!, hi, coreIntensity);
    const coreMesh = new THREE.Mesh(cGeo, coreMat);
    coreMesh.scale.setScalar(scaleQ * 0.48);
    crystalPivot.add(coreMesh);

    root.add(crystalPivot);

    // 3. Tiered rotating star rings, orbiting crystal shards & ground mandalas
    const rings: TowerVisual['rings'] = [];
    const satellites: TowerVisual['satellites'] = [];
    const mandalas: TowerVisual['mandalas'] = [];

    // Aura compass markers at pedestal foot
    if ((sp?.buffAuraR && tier !== 'immortal') || g.elem === 'opal') {
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        const rune = this.tagBatch(new THREE.Mesh(this.sharedSatGeo, coreMat), 'sat');
        rune.position.set(0.41 * Math.cos(a), 0.26, 0.41 * Math.sin(a));
        rune.scale.set(0.9, 0.34, 0.38);
        rune.rotation.y = -a;
        root.add(rune);
      }
    }

    // Q3 Flawless Base Gem: 2 delicate orbiting micro-facets so Flawless pops instantly!
    if (tier === 'base' && g.q >= 3 && !g.cand) {
      for (let i = 0; i < 2; i++) {
        const sat = this.tagBatch(new THREE.Mesh(this.sharedSatGeo, coreMat), 'sat');
        sat.scale.setScalar(0.68);
        root.add(sat);
        satellites.push({
          mesh: sat,
          radius: 0.56,
          height: baseCrystalY + 0.08,
          speed: 1.5,
          phase: i * Math.PI,
        });
      }
    }

    // Legendary: 1 tilted rotating golden filigree ring
    if (tier === 'legendary') {
      const rm = this.tagBatch(new THREE.Mesh(this.sharedRingGeos[0], this.mats.ringGold), 'ring_0');
      rm.position.y = baseCrystalY;
      rm.rotation.set(0.65, 0.3, 0.2);
      root.add(rm);
      rings.push({ mesh: rm, sx: 0.42, sy: 0.95, sz: 0.25 });
    }

    // Mythic: 2 counter-rotating rings + 2 orbiting elemental shards
    if (tier === 'mythic') {
      for (let i = 0; i < 2; i++) {
        const rm = this.tagBatch(
          new THREE.Mesh(this.sharedRingGeos[i], i === 0 ? this.mats.ringGold : this.mats.ringPlatinum),
          `ring_${i}`,
        );
        rm.position.y = baseCrystalY;
        rm.rotation.set(i * 0.8 + 0.4, i * 1.1, 0.2);
        root.add(rm);
        rings.push({
          mesh: rm,
          sx: (i === 0 ? 1 : -1) * 0.52,
          sy: (i === 0 ? -1 : 1) * 1.05,
          sz: i === 0 ? 0.25 : -0.32,
        });
      }
      for (let i = 0; i < 2; i++) {
        const sat = this.tagBatch(new THREE.Mesh(this.sharedSatGeo, coreMat), 'sat');
        sat.scale.setScalar(0.92);
        root.add(sat);
        satellites.push({
          mesh: sat,
          radius: 0.72,
          height: baseCrystalY + (i === 0 ? 0.14 : -0.1),
          speed: 1.85,
          phase: i * Math.PI,
        });
      }
    }

    // Eternal: 3 counter-rotating celestial rings + 4 satellites + ground arcane mandala
    if (tier === 'eternal') {
      for (let i = 0; i < 3; i++) {
        const rm = this.tagBatch(
          new THREE.Mesh(this.sharedRingGeos[i], i % 2 === 0 ? this.mats.ringGold : this.mats.ringPlatinum),
          `ring_${i}`,
        );
        rm.position.y = baseCrystalY;
        rm.rotation.set(i * 0.7 + 0.35, i * 0.9, i * 0.35);
        root.add(rm);
        rings.push({
          mesh: rm,
          sx: (i % 2 === 0 ? 1 : -1) * (0.48 + i * 0.14),
          sy: (i % 2 === 0 ? -1 : 1) * (1.0 + i * 0.15),
          sz: i % 2 === 0 ? 0.28 : -0.35,
        });
      }
      for (let i = 0; i < 4; i++) {
        const sat = this.tagBatch(new THREE.Mesh(this.sharedSatGeo, coreMat), 'sat');
        sat.scale.setScalar(1.08);
        root.add(sat);
        satellites.push({
          mesh: sat,
          radius: 0.88,
          height: baseCrystalY + (i % 2 === 0 ? 0.18 : -0.16),
          speed: i % 2 === 0 ? 1.9 : -1.55,
          phase: (i / 4) * Math.PI * 2,
        });
      }
      const mMat = this.mats.createMandalaShader(sp!.ringCol, false);
      const m = new THREE.Mesh(this.sharedMandalaGeo, mMat);
      m.rotation.x = -Math.PI / 2;
      m.scale.setScalar(1.75);
      m.position.y = 0.055;
      root.add(m);
      mandalas.push({ mesh: m, mat: mMat, speed: 0.85 });
    }

    // Immortal Sovereign: Grand Sanctuary Wonder
    if (tier === 'immortal') {
      for (let i = 0; i < ((g.level || 1) >= 51 ? 4 : 3); i++) {
        const rm = this.tagBatch(
          new THREE.Mesh(this.sharedRingGeos[i], i % 2 === 0 ? this.mats.ringGold : this.mats.ringPlatinum),
          `ring_${i}`,
        );
        rm.position.y = baseCrystalY;
        rm.rotation.set(i * 0.65, i * 0.9, i * 0.4);
        root.add(rm);
        rings.push({
          mesh: rm,
          sx: (i % 2 === 0 ? 1 : -1) * (0.55 + i * 0.18),
          sy: (i % 2 === 0 ? -1 : 1) * (1.1 + i * 0.16),
          sz: i % 2 === 0 ? 0.3 : -0.4,
        });
      }
      if ((g.level || 1) >= 51) {
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          const spike = this.tagBatch(new THREE.Mesh(this.sharedStarGeo, this.mats.ringGold), 'star');
          spike.position.set(0.42 * Math.cos(a), baseCrystalY + 1.2, 0.42 * Math.sin(a));
          spike.scale.set(1.1, i % 2 ? 2.2 : 3.6, 1.1);
          root.add(spike);
        }
      }
      const rainbowCols = ['#ffe48a', '#ff7096', '#8ef5ff', '#d49eff', '#7dffb2', '#ffb866'];
      for (let i = 0; i < 6; i++) {
        const sMat = this.mats.getCoreMaterial(`imm_sat_${i}`, rainbowCols[i], 2.2);
        const sat = this.tagBatch(new THREE.Mesh(this.sharedSatGeo, sMat), 'sat');
        sat.scale.setScalar(1.35);
        root.add(sat);
        satellites.push({
          mesh: sat,
          radius: 1.12,
          height: baseCrystalY + (i % 2 === 0 ? 0.24 : -0.18),
          speed: i % 2 === 0 ? 2.1 : -1.7,
          phase: (i / 6) * Math.PI * 2,
        });
      }
      const m1Mat = this.mats.createMandalaShader('#ffe48a', false);
      const m1 = new THREE.Mesh(this.sharedMandalaGeo, m1Mat);
      m1.rotation.x = -Math.PI / 2;
      m1.scale.setScalar(2.45);
      m1.position.y = 0.06;
      root.add(m1);
      mandalas.push({ mesh: m1, mat: m1Mat, speed: 1.0 });

      const m2Mat = this.mats.createMandalaShader('#d49eff', false);
      const m2 = new THREE.Mesh(this.sharedMandalaGeo, m2Mat);
      m2.rotation.x = -Math.PI / 2;
      m2.scale.setScalar(1.75);
      m2.position.y = 0.08;
      root.add(m2);
      mandalas.push({ mesh: m2, mat: m2Mat, speed: -1.6 });

      if (this.activePointLights < 5) {
        const pt = new THREE.PointLight(0xffe69c, 1.8, 7.2, 1.5);
        pt.position.y = baseCrystalY + 0.35;
        root.add(pt);
        this.activePointLights++;
      }
    }

    // 4. Star infusion indicator pips hovering around pedestal
    const starVis = Math.min(6, g.star || 0);
    for (let s = 0; s < starVis; s++) {
      const a = (s / Math.max(1, starVis)) * Math.PI * 2;
      const pip = this.tagBatch(new THREE.Mesh(this.sharedStarGeo, this.mats.ringGold), 'star');
      pip.position.set(Math.cos(a) * 0.46, 0.44, Math.sin(a) * 0.46);
      root.add(pip);
    }

    root.updateMatrix();
    this.group.add(root);
    return {
      sig: this.towerSignature(g, isHighland),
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
    for (const batch of this.accents.values()) batch.count = 0;
    const needSync = S.boardVersion !== this.lastBoardVersion;
    if (needSync) this.seenIds.clear();

    for (let i = 0; i < S.cells.length; i++) {
      const cell = S.cells[i];
      if (!cell || cell.type !== 'GEM') continue;
      if (needSync) this.seenIds.add(cell.id);
      const isHighland = S.terrain[cell.c] === 'highland';
      let vis = this.visuals.get(cell.id);
      if (!vis || (needSync && vis.sig !== this.towerSignature(cell, isHighland))) {
        if (vis) this.removeVisual(cell.id);
        vis = this.createVisual(cell, isHighland);
        this.visuals.set(cell.id, vis);
      }

      // Per-frame smooth bobbing, rotation, drop-in bounce, attack recoil & core breathing
      const dropOffset = cell.dropAnim > 0 ? cell.dropAnim * cell.dropAnim * 2.2 : 0;
      const bob = Math.sin(time * 2.4 + cell.id * 0.7) * (cell.specId ? 0.08 : 0.048);
      const recoilLift = cell.recoil * 0.16;
      vis.crystalPivot.position.y = vis.baseCrystalY + bob + dropOffset + recoilLift;
      vis.crystalPivot.rotation.y = cell.spin;

      const recoilScale = 1 + cell.recoil * 0.17;
      vis.crystalPivot.scale.set(
        1 / Math.sqrt(recoilScale),
        recoilScale,
        1 / Math.sqrt(recoilScale),
      );

      const pulse = 1 + Math.sin(time * 4.5 + cell.id) * 0.09 + cell.recoil * 0.28;
      const baseScale = cell.specId ? 1.15 : QUAL[cell.q].scale;
      vis.coreMesh.scale.setScalar(0.48 * pulse * baseScale);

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

      for (const child of vis.root.children) {
        if (child instanceof THREE.PointLight) {
          child.intensity = 1.8 * Math.max(0.4, S.effects);
          continue;
        }
        const batchKey = child.userData.batchKey as string | undefined;
        if (!batchKey || !(child instanceof THREE.Mesh)) continue;
        if (S.effects === 0.3 && (batchKey === 'star' || (cell.level && batchKey === 'sat'))) continue;
        const batch = this.accents.get(batchKey);
        if (!batch || batch.count >= batch.instanceMatrix.count) continue;
        child.updateMatrix();
        batch.setMatrixAt(batch.count, this.world.multiplyMatrices(vis.root.matrix, child.matrix));
        if (batchKey === 'sat') {
          const mat = child.material as THREE.MeshStandardMaterial;
          batch.setColorAt(batch.count, this.accentTint.copy(mat.color).multiplyScalar(1.55));
        }
        batch.count++;
      }

      for (const m of vis.mandalas) {
        m.mesh.visible = S.effects > 0.3;
        m.mat.uniforms.uTime.value = time * m.speed;
      }
    }

    for (const batch of this.accents.values()) {
      batch.visible = batch.count > 0;
      if (!batch.count) continue;
      batch.instanceMatrix.clearUpdateRanges();
      batch.instanceMatrix.addUpdateRange(0, batch.count * 16);
      batch.instanceMatrix.needsUpdate = true;
      if (batch.instanceColor && (needSync || this.lastEffects !== S.effects)) {
        batch.instanceColor.needsUpdate = true;
      }
    }
    this.lastEffects = S.effects;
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
    for (const batch of this.accents.values()) batch.dispose();
    this.collarGeo.dispose();
    this.satelliteMat.dispose();
    this.sharedSatGeo.dispose();
    this.sharedMandalaGeo.dispose();
    this.sharedStarGeo.dispose();
  }
}
