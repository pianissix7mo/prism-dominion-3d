import * as T from 'three';
import { N, WAY } from '../data/constants';
import { mulberry } from '../sim/state';

export interface CourtTextureSet {
  map: T.CanvasTexture;
  roughnessMap: T.CanvasTexture;
  bumpMap: T.CanvasTexture;
}

// One baked PBR map trio (albedo, roughness, bump) for the entire 23x23 court.
// The gilded astrolabe crosses tile seams without repeating identical cracks or moss patches.
export function courtTextures(): CourtTextureSet {
  const unit = 64;
  const size = N * unit;
  const center = size / 2;
  const tau = Math.PI * 2;

  const colCanvas = document.createElement('canvas');
  const rghCanvas = document.createElement('canvas');
  const bmpCanvas = document.createElement('canvas');
  colCanvas.width = colCanvas.height = size;
  rghCanvas.width = rghCanvas.height = size;
  bmpCanvas.width = bmpCanvas.height = size;

  const c = colCanvas.getContext('2d')!;
  const rCtx = rghCanvas.getContext('2d')!;
  const bCtx = bmpCanvas.getContext('2d')!;
  const rand = mulberry(713);

  function drawLine(
    ctx: CanvasRenderingContext2D,
    points: number[],
    color: string,
    width = 1,
    fill = '',
  ) {
    ctx.beginPath();
    for (let j = 0; j < points.length; j += 2) ctx.lineTo(points[j], points[j + 1]);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.stroke();
  }

  function drawRing(ctx: CanvasRenderingContext2D, rad: number, color: string, width: number) {
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, tau);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  // Grout base
  c.fillStyle = '#0b141c';
  c.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e8e8e8'; // Rough dark mortar
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#242424'; // Recessed grout seams
  bCtx.fillRect(0, 0, size, size);

  // Per-tile hand-hewn slate slabs with variation, bevels, cracks, and rim lichen
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const tx = x * unit;
      const ty = y * unit;
      c.save();
      rCtx.save();
      bCtx.save();
      c.translate(tx, ty);
      rCtx.translate(tx, ty);
      bCtx.translate(tx, ty);

      const checker = (x + y) % 2;
      const light = 17.5 + rand() * 5.2 + checker * 2.2;
      const g = c.createLinearGradient(0, 0, 26, unit);
      g.addColorStop(0, `hsl(204, 24%, ${light + 3.5}%)`);
      g.addColorStop(0.55, `hsl(208, 22%, ${light}%)`);
      g.addColorStop(1, `hsl(214, 24%, ${light - 3.6}%)`);
      c.fillStyle = g;
      c.fillRect(1.5, 1.5, unit - 3, unit - 3);

      // Roughness per slab (matte stone with slight polished sheen variation)
      const rVal = Math.round(175 + rand() * 38 + (checker ? -10 : 8));
      rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
      rCtx.fillRect(2, 2, unit - 4, unit - 4);

      // Raised bevel tile body in bump map
      const bVal = Math.round(150 + rand() * 22);
      bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
      bCtx.fillRect(2.5, 2.5, unit - 5, unit - 5);

      // Top-left specular chamfer & bottom-right carved shadow
      drawLine(c, [2, unit - 3, 2, 6, 6, 2, unit - 2, 2], '#a8c6cb60', 1.8);
      drawLine(c, [3, unit - 2, unit - 5, unit - 2, unit - 2, unit - 5, unit - 2, 3], '#050b16b8', 2.6);
      drawLine(bCtx, [3, unit - 3, 3, 3, unit - 3, 3], '#dcdcdc', 2);
      drawLine(bCtx, [3, unit - 3, unit - 3, unit - 3, unit - 3, 3], '#686868', 2);

      // Subtle inner inset frame on alternating tiles for refined masonry feel
      if (checker === 0 && rand() < 0.55) {
        c.strokeStyle = 'rgba(130, 175, 184, 0.08)';
        c.lineWidth = 1;
        c.strokeRect(7, 7, unit - 14, unit - 14);
      }

      // Natural stone fracture lines
      if (rand() < 0.38) {
        const x0 = rand() * 42 + 10;
        const pts = [x0, 2, x0 - 4, 11, x0 + 3, 17, x0 - 7, 27, x0 - 4, 34];
        drawLine(c, pts, '#0c121caa', 1.2);
        drawLine(bCtx, pts, '#303030', 1.4);
      }

      // Mineral flecks & stone grain
      for (let j = 0; j < 26; j++) {
        const fx = 3 + rand() * (unit - 8);
        const fy = 3 + rand() * (unit - 8);
        const fw = 1.5 + rand() * 4;
        const fh = 1 + rand() * 2.5;
        c.fillStyle = j % 3 === 0 ? '#d8cca214' : '#02081420';
        c.fillRect(fx, fy, fw, fh);
      }

      // Edge moss & aged patina around outer sanctuary perimeter
      if (Math.min(x, y, N - 1 - x, N - 1 - y) <= 1 || rand() < 0.06) {
        const ax = rand() * unit;
        for (let j = 0; j < 36; j++) {
          c.fillStyle = ['#48664378', '#8ea05875', '#152e27a0'][j % 3];
          c.fillRect(ax + (rand() - 0.5) * 30, Math.pow(rand(), 2.8) * 18, 2 + rand() * 3.5, 1.5 + rand() * 3);
        }
      }

      c.restore();
      rCtx.restore();
      bCtx.restore();
    }
  }

  // Centered celestial astrolabe inlaid in brushed gold & luminous teal
  const sc = unit / 72;
  c.save();
  rCtx.save();
  bCtx.save();
  c.translate(center, center);
  rCtx.translate(center, center);
  bCtx.translate(center, center);

  const shade = c.createRadialGradient(0, 0, 70 * sc, 0, 0, center * 1.25);
  shade.addColorStop(0, 'rgba(94, 198, 186, 0.14)');
  shade.addColorStop(0.55, 'rgba(18, 38, 54, 0.06)');
  shade.addColorStop(1, 'rgba(4, 8, 22, 0.54)');
  c.fillStyle = shade;
  c.fillRect(-center, -center, size, size);

  const brass = '#d9b870aa';
  const brassHi = '#f4dc98b8';
  const glow = '#74ddd490';
  const metalRgh = '#4a4a4a'; // Smooth metallic inlay in roughness map
  const metalBmp = '#e6e6e6'; // Raised gilded inlay in bump map

  const rings = [82, 93, 178, 278, 285, 326, 335, 505, 510, 712, 721];
  for (const r of rings) {
    const sr = r * sc;
    const w = (r === 285 ? 5.5 : 2.8) * sc;
    drawRing(c, sr + 1.8 * sc, '#060e1fbb', 3.5 * sc);
    drawRing(c, sr, r === 326 ? glow : r === 285 ? brassHi : brass, w);
    drawRing(rCtx, sr, metalRgh, w + 1);
    drawRing(bCtx, sr, metalBmp, w);
  }

  for (let i = 0; i < 96; i++) {
    c.rotate(tau / 96);
    rCtx.rotate(tau / 96);
    bCtx.rotate(tau / 96);

    drawLine(c, [0, 293 * sc, 0, (i % 4 ? 300 : 321) * sc], brass, 2.5 * sc);
    drawLine(c, [0, 712 * sc, 0, (i % 4 ? 700 : 683) * sc], glow, 2.5 * sc);
    if (i % 12 === 0) {
      const length = (i % 24 ? 241 : 456) * sc;
      const starPts = [0, 60 * sc, -39 * sc, 118 * sc, 0, length, 39 * sc, 118 * sc, 0, 60 * sc];
      const halfPts = [0, 60 * sc, 0, length, -39 * sc, 118 * sc, 0, 60 * sc];
      const diaPts = [0, 476 * sc, 18 * sc, 512 * sc, 0, 548 * sc, -18 * sc, 512 * sc, 0, 476 * sc];
      drawLine(c, starPts, brassHi, 3.2 * sc, '#142d3e98');
      drawLine(c, halfPts, brass, 1.8 * sc, '#b99d5e66');
      drawLine(c, diaPts, brassHi, 3.2 * sc, '#59c7b482');
      drawLine(rCtx, starPts, metalRgh, 4 * sc, '#5e5e5e');
      drawLine(bCtx, starPts, metalBmp, 3 * sc);
    }
    if (i % 4 === 2) {
      drawLine(c, [-8 * sc, 302 * sc, 0, 314 * sc, 8 * sc, 302 * sc, -8 * sc, 302 * sc], glow, 2.4 * sc);
      drawLine(c, [-5 * sc, 337 * sc, 0, 363 * sc, 5 * sc, 337 * sc], brass, 1.8 * sc);
    }
  }

  for (let i = 0; i < 4; i++) {
    c.rotate(tau / 4);
    rCtx.rotate(tau / 4);
    bCtx.rotate(tau / 4);
    const framePts = [-815 * sc, 740 * sc, -815 * sc, 815 * sc, 815 * sc, 815 * sc, 815 * sc, 740 * sc];
    drawLine(c, framePts, brass, 5 * sc);
    drawLine(c, [-810 * sc, 708 * sc, -710 * sc, 808 * sc, 710 * sc, 808 * sc, 810 * sc, 708 * sc], glow, 2.5 * sc);
    drawLine(rCtx, framePts, metalRgh, 6 * sc);
    drawLine(bCtx, framePts, metalBmp, 5 * sc);
    for (let j = -9; j <= 9; j++) {
      const px = j * unit;
      drawLine(c, [px - 11 * sc, 803 * sc, px, 789 * sc, px + 11 * sc, 803 * sc], brassHi, 3.2 * sc);
    }
  }

  // Waypoint sanctum glowing pads
  for (const w of WAY) {
    c.save();
    rCtx.save();
    c.translate((w.x - 11) * unit, (w.y - 11) * unit);
    rCtx.translate((w.x - 11) * unit, (w.y - 11) * unit);
    const aura = c.createRadialGradient(0, 0, 8 * sc, 0, 0, 126 * sc);
    aura.addColorStop(0, w.col + 'a5');
    aura.addColorStop(0.55, w.col + '28');
    aura.addColorStop(1, w.col + '00');
    c.fillStyle = aura;
    c.fillRect(-126 * sc, -126 * sc, 252 * sc, 252 * sc);
    drawRing(c, 55 * sc, w.col + 'c8', 3 * sc);
    drawRing(c, 62 * sc, brassHi, 3 * sc);
    drawRing(rCtx, 58 * sc, '#383838', 10 * sc);
    c.restore();
    rCtx.restore();
  }

  c.restore();
  rCtx.restore();
  bCtx.restore();

  const map = new T.CanvasTexture(colCanvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;

  const roughnessMap = new T.CanvasTexture(rghCanvas);
  roughnessMap.anisotropy = 4;

  const bumpMap = new T.CanvasTexture(bmpCanvas);
  bumpMap.anisotropy = 4;

  return { map, roughnessMap, bumpMap };
}

// Backwards-compatible wrapper
export function courtMap(): T.CanvasTexture {
  const { map, roughnessMap, bumpMap } = courtTextures();
  roughnessMap.dispose();
  bumpMap.dispose();
  return map;
}

// Bake small architectural details into a single vertex-coloured mesh.
// Materials and transforms are shared by the whole batch.
export class Carving {
  private pos: number[] = [];
  private rgb: number[] = [];
  private color = new T.Color();
  private add(geo: T.BufferGeometry, tint: number, x: number, y: number, z: number, yaw: number, tilt: number, pitch = 0) {
    if (pitch) geo.rotateX(pitch);
    geo.rotateZ(tilt).rotateY(yaw).translate(x, y, z);
    const v = geo.attributes.position;
    this.color.setHex(tint);
    for (let i = 0; i < (geo.index?.count ?? v.count); i++) {
      const k = geo.index ? geo.index.getX(i) : i;
      this.pos.push(v.getX(k), v.getY(k), v.getZ(k));
      this.rgb.push(this.color.r, this.color.g, this.color.b);
    }
    geo.dispose();
  }
  block(color: number, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0, tilt = 0, pitch = 0) {
    this.add(new T.BoxGeometry(w, h, d), color, x, y, z, yaw, tilt, pitch);
  }
  column(color: number, x: number, y: number, z: number, top: number, base: number, h: number, n = 6, tilt = 0, pitch = 0) {
    this.add(new T.CylinderGeometry(top, base, h, n), color, x, y, z, Math.PI / n, tilt, pitch);
  }
  octa(color: number, x: number, y: number, z: number, r: number, sx = 1, sy = 1, sz = 1, yaw = 0, tilt = 0) {
    const g = new T.OctahedronGeometry(r, 0);
    g.scale(sx, sy, sz);
    this.add(g, color, x, y, z, yaw, tilt);
  }
  finish() {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3));
    geo.computeVertexNormals();
    return geo;
  }
}

const stone = 0x52637c;
const stoneHi = 0x7b92a8;
const dark = 0x1a2638;
const gold = 0xe4b868;
const pale = 0xb4cad0;

export function rampart(link = false) {
  const b = new Carving();
  if (link) {
    b.block(dark, 0, 0.14, 0, 0.56, 0.28, 0.5);
    b.block(stone, 0, 0.34, 0, 0.5, 0.2, 0.46);
    b.block(gold, 0, 0.46, 0, 0.54, 0.048, 0.48);
    b.block(stoneHi, 0, 0.52, 0, 0.58, 0.085, 0.5);
  } else {
    // Grounded stepped bastion with crisp chiseled pale cornice for instant maze legibility
    b.column(dark, 0, 0.075, 0, 0.61, 0.66, 0.15, 4);
    b.column(stone, 0, 0.29, 0, 0.51, 0.57, 0.34, 4);
    b.column(gold, 0, 0.48, 0, 0.56, 0.56, 0.055, 4);
    b.column(pale, 0, 0.55, 0, 0.56, 0.61, 0.095, 4);
    b.column(stoneHi, 0, 0.62, 0, 0.47, 0.52, 0.07, 4);
    b.block(dark, 0, 0.662, 0, 0.37, 0.022, 0.37, Math.PI / 4);
    b.block(gold, 0, 0.678, 0, 0.2, 0.02, 0.2, Math.PI / 4);
  }
  return b.finish();
}

export function shrine() {
  const b = new Carving();
  // Ornate octagonal crystal altar plinth
  b.column(dark, 0, 0.07, 0, 0.5, 0.55, 0.14, 8);
  b.column(gold, 0, 0.16, 0, 0.49, 0.49, 0.05, 8);
  b.column(stone, 0, 0.26, 0, 0.36, 0.45, 0.17, 8);
  b.column(gold, 0, 0.36, 0, 0.44, 0.36, 0.075, 8);
  b.column(dark, 0, 0.415, 0, 0.36, 0.4, 0.055, 8);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const x = Math.cos(a) * 0.4;
    const z = Math.sin(a) * 0.4;
    b.column(pale, x, 0.36, z, 0.052, 0.09, 0.42, 4);
    b.column(gold, x, 0.65, z, 0, 0.082, 0.22, 4);
  }
  return b.finish();
}

// Bastions, gilded buttresses and pine-covered ruins suspended in the mist.
export function prospector() {
  const b = new Carving();
  b.block(stone, 0, -0.045, 0, 0.29, 0.29, 0.31);
  b.column(0xfff1e6, 0, 0.155, 0, 0.13, 0.22, 0.15, 6);
  b.block(0xffffff, 0.17, 0.12, 0, 0.08, 0.09, 0.11);
  b.block(dark, -0.16, 0, 0, 0.14, 0.24, 0.28);
  for (const side of [-1, 1]) b.block(0xc8bc9e, 0.03, -0.2, side * 0.1, 0.26, 0.1, 0.12);
  return b.finish();
}

export function citadel() {
  const b = new Carving();
  const rand = mulberry(921);
  for (const side of [-1, 1]) {
    for (let j = -10; j <= 10; j += 2) {
      for (const vertical of [true, false]) {
        if ((vertical && side < 0 && !j) || (!vertical && side > 0 && Math.abs(j) === 6)) continue;
        const x = vertical ? side * 11.8 : j;
        const z = vertical ? j : side * 11.8;
        const h = j % 4 ? 0.22 : 0.43;
        b.column(dark, x, -0.52, z, 0.39, 0.23, 1.74, 4);
        b.column(gold, x, 0.14, z, 0.39, 0.42, 0.13, 4);
        b.column(stone, x, h / 2 + 0.18, z, 0.32, 0.37, h, 4);
        b.column(gold, x, h + 0.23, z, 0.19, 0.34, 0.14, 4);
        b.column(0x7af1d6, x, h + 0.38, z, 0, 0.14, 0.22, 4);
      }
    }
  }
  // Quarry track and tailings share the citadel's static draw call.
  for (let i = -13; i <= 13; i++) {
    b.block(0x634337, -16.98, -0.092, i * 0.48, 1.04, 0.08, 0.17);
    const z = i * 0.45;
    const r = 0.18 + 0.48 * Math.abs(Math.cos(z * 1.4));
    b.column(i % 2 ? stone : dark, -19.55 + Math.abs(z) * 0.21, 0.14, z, r * 0.4, r, 0.36 + r, 5, i * 0.045);
  }
  for (const x of [-17.3, -16.66]) b.block(gold, x, -0.03, 0, 0.069, 0.08, 12.7);
  for (const z of [-5, -1.8, 1.8, 5]) {
    b.column(dark, -18.35, 0.03, z, 0.93, 1.07, 0.31, 7);
    b.column(stone, -18.35, 0.21, z, 0.69, 0.9, 0.23, 7);
    b.column(gold, -18.35, 0.16, z, 0.92, 0.92, 0.07, 7);
  }
  for (let i = 0; i < 44; i++) {
    const a = i * 2.4;
    const r = 21 + rand() * 22;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = -6 - rand() * 9;
    const h = 3 + rand() * 9;
    b.column(0x1f3b4f, x, y - h / 2, z, 0.45, 2 + rand() * 4, h, 6, rand() * 0.45);
    b.column(0x193042, x, y - h, z, 2, 0, h, 6);
    if (i % 3) continue;
    for (let j = 0; j < 3; j++) {
      const bx = x + j * 1.12;
      const bz = z - j * 0.74;
      const top = y + rand() * 4;
      b.column(stone, bx, top - 2.5, bz, 0.56, 0.86, 5, 6);
      b.column(gold, bx, top, bz, 0.63, 0.63, 0.14, 6);
      b.column(0x275868, bx, top + 1.4, bz, 0, 0.74, 2.8, 6);
      b.column(gold, bx, top + 2.86, bz, 0, 0.08, 0.72, 4);
      b.block(0xffca7a, bx, top - 0.56, bz + 0.51, 0.15, 0.56, 0.08);
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 23; i++) {
      const x = side * (13.4 + rand() * 4);
      const z = i - 11;
      if (side < 0 && Math.abs(z) < 8) continue;
      const h = 1 + rand() * 2.6;
      b.column(dark, x, -4, z, 1.4, 0.1, 5, 6);
      for (let j = 0; j < 3; j++) {
        b.column([0x143b3b, 0x205954, 0x397669][j], x, -1.6 + h * (j * 0.23 + 0.36), z, 0, h * (0.28 - j * 0.04), h * 0.74, 6);
      }
    }
  }
  return b.finish();
}

export type EnemyArchetype = 'normal' | 'fast' | 'armor' | 'regen' | 'fly' | 'boss';

// Sculpted neutral-bright enemy archetypes so instanceColor creates crisp, readable silhouettes.
// All models face +Z.
export function enemyArchetypeGeo(kind: EnemyArchetype): T.BufferGeometry {
  const b = new Carving();
  const hi = 0xf4f8ff;
  const mid = 0xcfd9ea;
  const trim = 0xffe8a8;
  const shade = 0x62708a;

  if (kind === 'fast') {
    // Sleek crystal stalker hound: forward-leaning aerodynamic wedge + dorsal crystal fin
    b.block(mid, 0, 0.06, 0.04, 0.32, 0.22, 0.56, 0, 0, 0.12);
    b.octa(hi, 0, 0.16, 0.34, 0.18, 0.9, 0.75, 1.45); // pointed snout/head
    b.octa(trim, 0, 0.28, -0.02, 0.16, 0.45, 1.4, 1.5); // dorsal blade
    b.octa(hi, 0, 0.12, -0.34, 0.13, 0.5, 0.6, 1.4); // tail spike
    for (const s of [-1, 1]) {
      b.block(shade, s * 0.19, 0.04, 0.14, 0.1, 0.16, 0.22, 0, s * 0.2);
    }
    return b.finish();
  }

  if (kind === 'armor') {
    // Heavy bastion juggernaut: wide tower-shield carapace, thick armored pauldrons, visor slit
    b.column(mid, 0, 0.08, 0, 0.38, 0.32, 0.44, 6);
    b.block(hi, 0, 0.14, 0.26, 0.46, 0.46, 0.12); // front tower shield plate
    b.block(trim, 0, 0.16, 0.33, 0.24, 0.24, 0.05, 0, 0.785); // gilded crest
    b.block(shade, 0, 0.36, 0.02, 0.34, 0.22, 0.3); // recessed helm
    b.block(trim, 0, 0.37, 0.18, 0.24, 0.06, 0.04); // glowing visor
    for (const s of [-1, 1]) {
      b.block(hi, s * 0.32, 0.24, 0, 0.22, 0.28, 0.34, 0, s * 0.18); // massive shoulder pauldrons
      b.block(trim, s * 0.34, 0.37, 0, 0.16, 0.05, 0.28, 0, s * 0.18);
    }
    return b.finish();
  }

  if (kind === 'regen') {
    // Verdant crystal-bloom golem: rounded living core with radiant crystal spurs on shoulders & crown
    b.octa(mid, 0, 0.1, 0, 0.34, 1.05, 1.12, 0.95);
    b.octa(hi, 0, 0.38, 0.06, 0.2, 0.95, 1.0, 0.95);
    b.block(trim, 0, 0.38, 0.24, 0.2, 0.07, 0.05);
    // Sprouting emerald crystal clusters on back/shoulders
    b.octa(hi, 0, 0.38, -0.22, 0.2, 0.6, 1.75, 0.6, 0, 0);
    for (const s of [-1, 1]) {
      b.octa(trim, s * 0.26, 0.28, -0.1, 0.16, 0.55, 1.45, 0.55, 0, -s * 0.42);
      b.octa(hi, s * 0.18, 0.12, 0.18, 0.12, 0.7, 0.8, 0.7);
    }
    return b.finish();
  }

  if (kind === 'fly') {
    // Sleek sky-manta / crystal drake fuselage (paired with animated flapping wings)
    b.octa(hi, 0, 0.08, 0.1, 0.28, 1.25, 0.52, 1.75);
    b.octa(trim, 0, 0.14, 0.44, 0.14, 0.85, 0.55, 1.3); // crested beak
    b.octa(mid, 0, 0.08, -0.45, 0.15, 0.65, 0.4, 1.7); // tapered tail
    b.block(trim, 0, 0.19, 0.04, 0.12, 0.08, 0.34); // spine ridge
    return b.finish();
  }

  if (kind === 'boss') {
    // Colossal horned obsidian titan with furnace core & armored mantle
    b.column(mid, 0, 0.06, 0, 0.36, 0.24, 0.44, 6);
    b.block(shade, 0, 0.32, 0, 0.36, 0.26, 0.32);
    b.column(hi, 0, 0.44, 0, 0.18, 0.26, 0.16, 6);
    b.block(trim, 0, 0.33, 0.18, 0.28, 0.08, 0.05); // glowing titan eyes
    b.octa(trim, 0, 0.12, 0.26, 0.16, 1.0, 1.25, 0.65); // glowing chest core
    for (const s of [-1, 1]) {
      b.block(hi, s * 0.34, 0.24, -0.02, 0.22, 0.26, 0.34, 0, s * 0.24);
      b.column(trim, s * 0.26, 0.54, 0, 0.02, 0.1, 0.46, 5, -s * 0.52); // curved crown horns
      b.column(hi, s * 0.3, 0.06, -0.24, 0.06, 0.18, 0.66, 4, s * 0.28); // cape-fins
    }
    b.column(trim, 0, 0.58, 0, 0, 0.13, 0.36, 4); // central spire horn
    return b.finish();
  }

  // 'normal': Chiseled sentinel construct with clean bright torso & glowing core/visor
  b.column(mid, 0, 0.06, 0, 0.29, 0.19, 0.38, 6);
  b.block(shade, 0, 0.3, 0, 0.32, 0.23, 0.29);
  b.column(hi, 0, 0.42, 0, 0.14, 0.23, 0.15, 6);
  b.block(trim, 0, 0.31, 0.165, 0.24, 0.075, 0.045); // bright visor
  b.octa(trim, 0, 0.1, 0.22, 0.11, 0.9, 1.15, 0.5); // chest rune crystal
  b.column(shade, 0, -0.13, 0, 0.21, 0.22, 0.1, 6);
  return b.finish();
}

// Model faces +Z; the instanced limb pairs pivot about the shoulder or hip.
export function guardian(part: 'body' | 'wing' | 'arm' | 'leg' | 'helm') {
  if (part === 'body') return enemyArchetypeGeo('normal');
  const b = new Carving();
  const hi = 0xf4f8ff;
  const mid = 0xc5d2e6;
  const trim = 0xffe49c;
  const shade = 0x62708a;

  if (part === 'helm') {
    for (const side of [-1, 1]) {
      b.column(trim, 0.24 * side, 0.52, 0, 0.018, 0.095, 0.42, 5, -side * 0.56);
      b.column(0xeb4c5c, 0.28 * side, 0.02, -0.21, 0.06, 0.17, 0.64, 4, side * 0.3);
    }
    b.column(trim, 0, 0.56, 0, 0, 0.12, 0.34, 4);
  } else if (part === 'arm') {
    b.block(shade, 0, -0.12, 0, 0.14, 0.34, 0.14);
    b.column(hi, 0, 0.01, 0, 0.11, 0.18, 0.21, 5);
    b.block(trim, 0, -0.29, 0.035, 0.18, 0.19, 0.2);
  } else if (part === 'leg') {
    b.block(mid, 0, -0.1, 0, 0.145, 0.21, 0.16);
    b.block(shade, 0, -0.2, 0.036, 0.17, 0.11, 0.25);
  } else {
    // Swept faceted crystal wing feathers
    for (let i = 0; i < 3; i++) {
      b.column(i === 0 ? trim : hi, 0.36 - i * 0.05, 0, -i * 0.14, 0, 0.12, 0.86 - 0.12 * i, 4, -Math.PI / 2);
    }
  }
  return b.finish();
}
