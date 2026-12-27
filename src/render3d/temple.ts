import * as T from 'three';
import { N, WAY } from '../data/constants';
import { mulberry } from '../sim/state';

// One baked map for the entire court. The astrolabe crosses tile seams without
// repeating the same crack, mineral vein or moss patch on adjacent stones.
export function courtMap() {
  const canvas = document.createElement('canvas');
  const unit = 72, size = N * unit, center = size / 2;
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  const rand = mulberry(713);
  const tau = Math.PI * 2;
  function line(points: number[], color: string, width = 1, fill = '') {
    c.beginPath();
    for (let j = 0; j < points.length; j += 2) c.lineTo(points[j], points[j + 1]);
    c.lineWidth = width;
    c.strokeStyle = color;
    if (fill) { c.fillStyle = fill; c.fill(); }
    c.stroke();
  }
  function ring(r: number, color: string, width: number) {
    c.beginPath();
    c.arc(0, 0, r, 0, tau);
    c.strokeStyle = color;
    c.lineWidth = width;
    c.stroke();
  }
  c.fillStyle = '#101e24';
  c.fillRect(0, 0, size, size);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    c.save();
    c.translate(x * unit, y * unit);
    const light = 19 + rand() * 6 + ((x + y) % 2) * 2;
    const g = c.createLinearGradient(0, 0, 30, 72);
    g.addColorStop(0, 'hsl(198,22%,' + (light + 4) + '%)');
    g.addColorStop(1, 'hsl(210,21%,' + (light - 4) + '%)');
    c.fillStyle = g;
    c.fillRect(1, 1, 70, 70);
    line([2,68,2,7,7,2,69,2], '#9fb8b375', 2);
    line([3,69,65,69,69,65,69,3], '#060e1cb0', 3);
    if (rand() < .45) {
      const x0 = rand() * 50 + 10;
      line([x0,1,x0-5,11,x0+4,15,x0-8,27,x0-6,33], '#111621aa', 1.4);
      line([x0+4,15,x0+10,16,x0+14,23], '#0d15208a');
    }
    for (let j = 0; j < 42; j++) {
      c.fillStyle = j % 2 ? '#01081921' : '#d2c9a510';
      c.fillRect(rand()*68,rand()*69,rand()*6,rand()*3);
    }
    if (Math.min(x,y,N-1-x,N-1-y) <= 1 || rand() < .08) {
      const a = rand() * 72;
      for (let j = 0; j < 64; j++) {
        c.fillStyle = ['#526c4680','#a4ac6090','#152e27aa'][j % 3];
        c.fillRect(a + (rand()-.5)*37, rand()**3 * 22, rand()*5, rand()*4);
      }
    }
    c.restore();
  }
  c.translate(center, center);
  const brass = '#cbab6b98', glow = '#74c4bb85';
  const shade = c.createRadialGradient(0, 0, 100, 0, 0, center*1.3);
  shade.addColorStop(0,'#61af9c20');
  shade.addColorStop(1,'#06091d88');
  c.fillStyle = shade;
  c.fillRect(-center,-center,size,size);
  for (const r of [82,93,178,278,285,326,335,505,510,712,721]) {
    ring(r + 2,'#081326aa',4);
    ring(r, r === 326 ? glow : brass, r === 285 ? 6 : 3);
  }
  for (let i = 0; i < 96; i++) {
    c.rotate(tau/96);
    line([0,293,0,i%4 ? 300 : 321],brass,3);
    line([0,712,0,i%4 ? 700 : 683],glow,3);
    if (i%12 === 0) {
      const length = i%24 ? 241 : 456;
      line([0,60,-39,118,0,length,39,118,0,60],brass,4,'#162d3c90');
      line([0,60,0,length,-39,118,0,60],brass,2,'#a9945a62');
      line([0,476,18,512,0,548,-18,512,0,476],brass,4,'#5bb5a17a');
    }
    if (i%4 === 2) {
      line([-8,302,0,314,8,302,-8,302],glow,3);
      line([-5,337,0,363,5,337],brass,2);
    }
  }
  for (let i=0;i<4;i++) {
    c.rotate(tau/4);
    line([-815,740,-815,815,815,815,815,740],brass,6);
    line([-810,708,-710,808,710,808,810,708],glow,3);
    for (let j=-9;j<=9;j++) {
      const x = j*unit;
      line([x-12,803,x,789,x+12,803],brass,4);
    }
  }
  for (const w of WAY) {
    c.save();
    c.translate((w.x-11)*unit,(w.y-11)*unit);
    const aura = c.createRadialGradient(0,0,8,0,0,130);
    aura.addColorStop(0,w.col+'95');
    aura.addColorStop(1,w.col+'00');
    c.fillStyle = aura;
    c.fillRect(-130,-130,260,260);
    ring(55, w.col+'b0',3);
    ring(62, brass,3);
    c.restore();
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Bake small architectural details into a single vertex-coloured mesh.
// Materials and transforms are shared by the whole batch.
export class Carving {
  private pos: number[] = [];
  private rgb: number[] = [];
  private color = new T.Color();
  private add(geo: T.BufferGeometry, tint: number, x: number, y: number, z: number, yaw: number, tilt: number) {
    geo.rotateZ(tilt).rotateY(yaw).translate(x,y,z);
    const v = geo.attributes.position;
    this.color.setHex(tint);
    for (let i=0;i<(geo.index?.count ?? v.count);i++) {
      const k = geo.index ? geo.index.getX(i) : i;
      this.pos.push(v.getX(k),v.getY(k),v.getZ(k));
      this.rgb.push(this.color.r,this.color.g,this.color.b);
    }
    geo.dispose();
  }
  block(color: number,x: number,y: number,z: number,w: number,h: number,d: number,yaw=0,tilt=0) {
    this.add(new T.BoxGeometry(w,h,d),color,x,y,z,yaw,tilt);
  }
  column(color: number,x: number,y: number,z: number,top: number,base: number,h: number,n=6,tilt=0) {
    this.add(new T.CylinderGeometry(top,base,h,n),color,x,y,z,Math.PI/n,tilt);
  }
  finish() {
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(this.pos,3));
    geo.setAttribute('color', new T.Float32BufferAttribute(this.rgb,3));
    geo.computeVertexNormals();
    return geo;
  }
}
const stone = 0x445267, dark = 0x182435, gold = 0xd8a658, pale = 0x98b0b2;
export function rampart(link = false) {
  const b = new Carving();
  if (link) {
    b.block(stone,0,.18,0,.5,.36,.46);
    b.block(gold,0,.37,0,.54,.045,.46);
    b.block(dark,0,.43,0,.59,.09,.46);
  } else {
    b.column(dark,0,.07,0,.59,.64,.14,4);
    b.column(stone,0,.26,0,.49,.55,.32,4);
    b.column(gold,0,.43,0,.54,.54,.046,4);
    b.column(pale,0,.49,0,.55,.6,.084,4);
    b.column(stone,0,.55,0,.46,.51,.07,4);
    b.block(dark,0,.591,0,.36,.018,.36,Math.PI/4);
    b.block(gold,0,.603,0,.19,.014,.19,Math.PI/4);
  }
  return b.finish();
}

export function shrine() {
  const b = new Carving();
  b.column(dark,0,.065,0,.48,.53,.13,8);
  b.column(gold,0,.145,0,.47,.47,.045,8);
  b.column(stone,0,.24,0,.34,.43,.16,8);
  b.column(gold,0,.33,0,.42,.34,.07,8);
  b.column(dark,0,.38,0,.34,.38,.05,8);
  for(let i=0;i<4;i++){
    const x = Math.cos(i*Math.PI/2)*.4, z = Math.sin(i*Math.PI/2)*.4;
    b.column(pale,x,.36,z,.056,.094,.43,4);
    b.column(gold,x,.66,z,0,.086,.22,4);
  }
  return b.finish();
}

// Bastions, gilded buttresses and pine-covered ruins suspended in the mist.
export function prospector() {
  const b = new Carving();
  b.block(stone,0,-.045,0,.29,.29,.31);
  b.column(0xffefe4,0,.155,0,.13,.22,.15,6);
  b.block(0xffffff,.17,.12,0,.08,.09,.11);
  b.block(dark,-.16,0,0,.14,.24,.28);
  for (const side of [-1,1]) b.block(0xc2b798,.03,-.2,side*.1,.26,.1,.12);
  return b.finish();
}

export function citadel() {
  const b = new Carving(), rand = mulberry(921);
  for (const side of [-1,1]) {
    for (let j=-10;j<=10;j+=2) {
      for (const vertical of [true,false]) {
        if ((vertical && side<0 && !j) || (!vertical && side>0 && Math.abs(j)===6)) continue;
        const x = vertical ? side*11.8 : j, z = vertical ? j : side*11.8;
        const h = j%4 ? .22 : .43;
        b.column(dark,x,-.52,z,.39,.23,1.74,4);
        b.column(gold,x,.14,z,.39,.42,.13,4);
        b.column(stone,x,h/2+.18,z,.32,.37,h,4);
        b.column(gold,x,h+.23,z,.19,.34,.14,4);
        b.column(0x7af1d6,x,h+.38,z,0,.14,.22,4);
      }
    }
  }
  // Quarry track and tailings share the citadel's static draw call.
  for (let i=-13;i<=13;i++) {
    b.block(0x603f34,-16.98,-.092,i*.48,1.04,.08,.17);
    const z = i*.45;
    const r = .18+.48*Math.abs(Math.cos(z*1.4));
    b.column(i%2 ? stone : dark,-19.55+Math.abs(z)*.21,.14,z,r*.4,r,.36+r,5,i*.045);
  }
  for (const x of [-17.3,-16.66]) b.block(gold,x,-.03,0,.069,.08,12.7);
  for (const z of [-5,-1.8,1.8,5]) {
    b.column(dark,-18.35,.03,z,.93,1.07,.31,7);
    b.column(stone,-18.35,.21,z,.69,.9,.23,7);
    b.column(gold,-18.35,.16,z,.92,.92,.07,7);
  }
  for (let i=0;i<44;i++) {
    const a = i * 2.4;
    const r = 21 + rand()*22;
    const x = Math.cos(a)*r, z = Math.sin(a)*r;
    const y = -6-rand()*9, h = 3+rand()*9;
    b.column(0x1e394b,x,y-h/2,z,0.45,2+rand()*4,h,6,rand()*.45);
    b.column(0x1b3244,x,y-h,z,2,0,h,6);
    if (i%3) continue;
    for (let j=0;j<3;j++) {
      const bx = x+j*1.12, bz = z-j*.74, top = y+rand()*4;
      b.column(stone,bx,top-2.5,bz,.56,.86,5,6);
      b.column(gold,bx,top,bz,.63,.63,.14,6);
      b.column(0x275564,bx,top+1.4,bz,0,.74,2.8,6);
      b.column(gold,bx,top+2.86,bz,0,.08,.72,4);
      b.block(0xffc477,bx,top-.56,bz+.51,.15,.56,.08);
    }
  }
  for (const side of [-1,1]) for (let i=0;i<23;i++) {
    const x = side*(13.4+rand()*4), z = i-11;
    if (side<0 && Math.abs(z)<8) continue;
    const h = 1+rand()*2.6;
    b.column(dark,x,-4,z,1.4,.1,5,6);
    for(let j=0;j<3;j++) b.column([0x143939,0x205752,0x387065][j],x,-1.6+h*(j*.23+.36),z,0,h*(.28-j*.04),h*.74,6);
  }
  return b.finish();
}

// Model faces +Z; the instanced limb pairs pivot about the shoulder or hip.
export function guardian(part: 'body'|'wing'|'arm'|'leg'|'helm') {
  const b = new Carving(), enamel = 0xfff4df;
  if (part === 'body') {
    b.column(0xabb7d4,0,.04,0,.27,.16,.37,5);
    b.block(dark,0,.29,0,.32,.25,.3);
    b.column(enamel,0,.4,0,.14,.24,.16,5);
    b.block(0xffdb77,0,.3,.155,.24,.073,.04);
    b.block(gold,0,.08,.21,.14,.14,.05,0,.785);
    b.column(dark,0,-.13,0,.2,.21,.1,6);
  } else if (part === 'helm') {
    for (const side of [-1,1]) {
      b.column(gold,.23*side,.51,0,.016,.095,.4,5,-side*.57);
      b.column(0xb93237,.27*side,.02,-.2,.06,.17,.64,4,side*.31);
    }
    b.column(gold,0,.54,0,0,.12,.32,4);
  } else if (part === 'arm') {
    b.block(dark,0,-.12,0,.14,.34,.14);
    b.column(enamel,0,0,0,.11,.18,.21,5);
    b.block(gold,0,-.29,.035,.18,.19,.2);
  } else if (part === 'leg') {
    b.block(0x8296b7,0,-.1,0,.145,.21,.16);
    b.block(dark,0,-.2,.036,.17,.11,.25);
  } else {
    for (let i=0;i<3;i++) b.column(i===0 ? gold : enamel,.32-i*.05,0,-i*.13,0,.12,.75-.11*i,4,-Math.PI/2);
  }
  return b.finish();
}
