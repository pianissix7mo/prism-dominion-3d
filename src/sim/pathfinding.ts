import { N, CELLS, at, gxOf, gyOf, WAY } from '../data/constants';

export interface RouteResult {
  legs: number[][];
  cells: number[];
  steps: number;
  cellSet?: Set<number>;
}

const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];
const aG = new Int32Array(CELLS * 4);
const aFrom = new Int32Array(CELLS * 4);
const aStamp = new Int32Array(CELLS * 4);
const aClosed = new Int32Array(CELLS * 4);
let aGen = 0;
const hK: number[] = [];
const hV: number[] = [];

function hPush(k: number, v: number): void {
  let i = hK.length;
  hK.push(k);
  hV.push(v);
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (hK[p] <= k) break;
    hK[i] = hK[p];
    hV[i] = hV[p];
    i = p;
  }
  hK[i] = k;
  hV[i] = v;
}

function hPop(): number {
  const v = hV[0];
  const k = hK.pop()!;
  const w = hV.pop()!;
  const n = hK.length;
  if (n > 0) {
    let i = 0;
    for (;;) {
      let c = i * 2 + 1;
      if (c >= n) break;
      if (c + 1 < n && hK[c + 1] < hK[c]) c++;
      if (hK[c] >= k) break;
      hK[i] = hK[c];
      hV[i] = hV[c];
      i = c;
    }
    hK[i] = k;
    hV[i] = w;
  }
  return v;
}

export function astarSeg(
  blockedFn: (c: number) => boolean,
  startC: number,
  goalC: number,
): number[] | null {
  aGen++;
  hK.length = 0;
  hV.length = 0;
  const gx = gxOf(goalC);
  const gy = gyOf(goalC);
  const h = (c: number) => (Math.abs(gxOf(c) - gx) + Math.abs(gyOf(c) - gy)) * 1000;
  for (let d = 0; d < 4; d++) {
    const s = startC * 4 + d;
    aG[s] = 0;
    aStamp[s] = aGen;
    aFrom[s] = -1;
    hPush(h(startC), s);
  }
  while (hK.length > 0) {
    const s = hPop();
    if (aClosed[s] === aGen) continue;
    aClosed[s] = aGen;
    const c = s >> 2;
    const d = s & 3;
    if (c === goalC) {
      const out: number[] = [];
      for (let k = s; k >= 0; k = aFrom[k]) out.push(k >> 2);
      return out.reverse();
    }
    const x = gxOf(c);
    const y = gyOf(c);
    for (let e = 0; e < 4; e++) {
      const nx = x + DX[e];
      const ny = y + DY[e];
      if (nx < 0 || ny < 0 || nx >= N || ny >= N) continue;
      const nc = at(nx, ny);
      if (nc !== goalC && blockedFn(nc)) continue;
      const ns = nc * 4 + e;
      const ng = aG[s] + 1000 + (e === d ? 0 : 1);
      if (aStamp[ns] !== aGen || ng < aG[ns]) {
        aStamp[ns] = aGen;
        aG[ns] = ng;
        aFrom[ns] = s;
        hPush(ng + h(nc), ns);
      }
    }
  }
  return null;
}

export function computeRoute(blockedFn: (c: number) => boolean, waypoints = WAY): RouteResult | null {
  const legs: number[][] = [];
  const cells: number[] = [waypoints[0].c];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const seg = astarSeg(blockedFn, waypoints[i].c, waypoints[i + 1].c);
    if (!seg) return null;
    legs.push(seg);
    for (let k = 1; k < seg.length; k++) cells.push(seg[k]);
  }
  return { legs, cells, steps: cells.length - 1, cellSet: new Set(cells) };
}
