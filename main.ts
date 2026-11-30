// Rubik's Cube solver v3 — Kociemba two-phase, written from scratch.
// Entry for make.fun rubiks-cube-solver-01-run-20261129 (program/v1, Node 22).
// Reads /input/<id>/cube.txt (Kociemba 54-facelet strings), writes
// /output/<id>/solution.txt. Env MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR
// stand in for /input / /output outside the grader container.
// Cube model and move tables follow the competition kit's own spec
// (program/scorer/checker/cube.mjs: facelet order, BASIC quarter turns).
// Coordinates, pruning tables, search and orientations are original work.

import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const SOLVED = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';
export const FACES = 'URFDLB';
export const MOVE_NAMES = ['U', 'U2', "U'", 'R', 'R2', "R'", 'F', 'F2', "F'", 'D', 'D2', "D'", 'L', 'L2', "L'", 'B', 'B2', "B'"];
// Phase-2 moves: U, U2, U', D, D2, D', R2, L2, F2, B2.
const P2 = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
const OPP = [3, 4, 5, 0, 1, 2]; // opposite face of U R F D L B

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function C(n, k) {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}

// ---- Cubie model (kit cube.mjs spec) ----
// Corners URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB; edges UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR.
const CORNER_FACELET = [[8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11], [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51]];
const EDGE_FACELET = [[5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25], [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14]];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];
// The six quarter turns (kit cube.mjs BASIC, U R F D L B).
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

function newCubie() {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}
function cloneCubie(c) {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}
function isSolvedCubie(c) {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

export function faceletsToCubie(s) {
  const c = newCubie();
  for (let i = 0; i < 8; i++) {
    const fl = CORNER_FACELET[i];
    const cols = [s[fl[0]], s[fl[1]], s[fl[2]]];
    let j = -1;
    for (let k = 0; k < 8; k++) {
      const cc = CORNER_COLOR[k];
      if (cols.includes(cc[0]) && cols.includes(cc[1]) && cols.includes(cc[2])) { j = k; break; }
    }
    c.cp[i] = j;
    c.co[i] = (3 - CORNER_COLOR[j].indexOf(cols[0])) % 3;
  }
  for (let i = 0; i < 12; i++) {
    const fl = EDGE_FACELET[i];
    const cols = [s[fl[0]], s[fl[1]]];
    let j = -1;
    for (let k = 0; k < 12; k++) {
      const ec = EDGE_COLOR[k];
      if ((ec[0] === cols[0] && ec[1] === cols[1]) || (ec[0] === cols[1] && ec[1] === cols[0])) { j = k; break; }
    }
    c.ep[i] = j;
    c.eo[i] = (2 - EDGE_COLOR[j].indexOf(cols[0])) % 2;
  }
  return c;
}

export function cubieToFacelets(c) {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  return out.join('');
}

function applyBasic(c, b) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let to = 0; to < 8; to++) { const from = b.cp[to]; cp[to] = c.cp[from]; co[to] = (c.co[from] + b.co[to]) % 3; }
  for (let to = 0; to < 12; to++) { const from = b.ep[to]; ep[to] = c.ep[from]; eo[to] = (c.eo[from] + b.eo[to]) % 2; }
  c.cp = cp; c.co = co; c.ep = ep; c.eo = eo;
  return c;
}

// Move m = face*3 + power (0 quarter, 1 half, 2 counter-quarter).
export function applyMove(c, m) {
  const b = BASIC[(m / 3) | 0];
  for (let k = 0; k <= (m % 3); k++) applyBasic(c, b);
  return c;
}
export function inverseMove(m) {
  const face = (m / 3) | 0, p = m % 3;
  return face * 3 + (p === 1 ? 1 : 2 - p);
}

// ---- Kociemba coordinates ----
// twist 0..2186 (corner orientations), flip 0..2047 (edge orientations),
// slice 0..494 (which 4 slots hold the FR/FL/BL/BR edges, colex rank),
// cornerPerm 0..40319, edgePerm 0..40319 (UD edges), udSlice 0..23 (slice-edge order).
export function twistOf(c) { let v = 0; for (let i = 0; i < 7; i++) v = v * 3 + c.co[i]; return v; }
export function flipOf(c) { let v = 0; for (let i = 0; i < 11; i++) v = v * 2 + c.eo[i]; return v; }
export function sliceOf(c) {
  // Colex rank of the 4 slice-edge slots, flipped so the solved cube is 0.
  const pos = [];
  for (let i = 0; i < 12; i++) if (c.ep[i] >= 8) pos.push(i);
  return 494 - (C(pos[0], 1) + C(pos[1], 2) + C(pos[2], 3) + C(pos[3], 4));
}
function lehmer(arr, n) {
  let idx = 0;
  for (let i = 0; i < n; i++) {
    let cnt = 0;
    for (let j = i + 1; j < n; j++) if (arr[j] < arr[i]) cnt++;
    idx += cnt * FACT[n - 1 - i];
  }
  return idx;
}
function lehmerDecode(v, n) {
  const rem = [];
  for (let i = 0; i < n; i++) rem.push(i);
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const idx = (v / f) | 0;
    v %= f;
    out[i] = rem.splice(idx, 1)[0];
  }
  return out;
}
export function cornerPermOf(c) { return lehmer(c.cp, 8); }
export function edgePermOf(c) { // UD slots 0..7 hold UD edges 0..7 (phase-2 subgroup)
  const seq = [];
  for (let i = 0; i < 8; i++) seq.push(c.ep[i]);
  return lehmer(seq, 8);
}
export function udSliceOf(c) {
  const seq = [];
  for (let i = 8; i < 12; i++) seq.push(c.ep[i] - 8);
  return lehmer(seq, 4);
}

export function cubieFromTwist(v) {
  const c = newCubie();
  let s = 0;
  for (let i = 6; i >= 0; i--) { c.co[i] = v % 3; s += c.co[i]; v = (v / 3) | 0; }
  c.co[7] = (3 - (s % 3)) % 3;
  return c;
}
export function cubieFromFlip(v) {
  const c = newCubie();
  let s = 0;
  for (let i = 10; i >= 0; i--) { c.eo[i] = v % 2; s += c.eo[i]; v = (v / 2) | 0; }
  c.eo[11] = s % 2;
  return c;
}
export function cubieFromSlice(v) {
  const c = newCubie();
  const p = [0, 0, 0, 0];
  let rem = 494 - v; // sliceOf flips the colex rank, so unflip here
  for (let k = 4; k >= 1; k--) {
    let n = k - 1;
    while (C(n + 1, k) <= rem) n++;
    p[k - 1] = n;
    rem -= C(n, k);
  }
  const isSlice = new Set(p);
  let ui = 0, si = 0;
  for (let i = 0; i < 12; i++) c.ep[i] = isSlice.has(i) ? 8 + si++ : ui++;
  return c;
}
export function cubieFromCornerPerm(v) {
  const c = newCubie();
  c.cp = lehmerDecode(v, 8);
  return c;
}
export function cubieFromEdgePerm(v) {
  const c = newCubie();
  const p = lehmerDecode(v, 8);
  for (let i = 0; i < 8; i++) c.ep[i] = p[i];
  return c;
}
export function cubieFromUdSlice(v) {
  const c = newCubie();
  const p = lehmerDecode(v, 4);
  for (let i = 0; i < 4; i++) c.ep[8 + i] = 8 + p[i];
  return c;
}

// ---- Whole-cube rotations (3D coordinates) ----
// Facelet (face, row r, col c) 3D position; normal is the face direction.
function faceletPos(face, r, col) {
  switch (face) {
    case 0: return [col - 1, 1, r - 1];       // U
    case 1: return [1, 1 - r, 1 - col];       // R
    case 2: return [col - 1, 1 - r, 1];       // F
    case 3: return [col - 1, -1, 1 - r];      // D
    case 4: return [-1, 1 - r, col - 1];      // L
    default: return [1 - col, 1 - r, -1];     // B
  }
}
const FACE_NORMAL = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
const FACELET_XYZ = []; // [x, y, z, nx, ny, nz] per facelet index
for (let face = 0; face < 6; face++) {
  for (let r = 0; r < 3; r++) for (let col = 0; col < 3; col++) {
    const p = faceletPos(face, r, col);
    const n = FACE_NORMAL[face];
    FACELET_XYZ.push([p[0], p[1], p[2], n[0], n[1], n[2]]);
  }
}
const XYZ_KEY = new Map();
for (let i = 0; i < 54; i++) XYZ_KEY.set(FACELET_XYZ[i].join(','), i);
function matMul(a, b) { // 3x3 matrices, row-major
  const o = new Array(9);
  for (let r = 0; r < 3; r++) for (let col = 0; col < 3; col++) {
    o[r * 3 + col] = a[r * 3] * b[col] + a[r * 3 + 1] * b[3 + col] + a[r * 3 + 2] * b[6 + col];
  }
  return o;
}
function matVec(m, v) {
  return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
}
// rotX: (x,y,z)->(x,-z,y); rotY: (x,y,z)->(z,y,-x); rotZ: (x,y,z)->(-y,x,z).
const ROT_X = [1, 0, 0, 0, 0, -1, 0, 1, 0];
const ROT_Y = [0, 0, 1, 0, 1, 0, -1, 0, 0];
const ROT_Z = [0, -1, 0, 1, 0, 0, 0, 0, 1];
function permOfMatrix(m) {
  const perm = new Array(54);
  for (let i = 0; i < 54; i++) {
    const f = FACELET_XYZ[i];
    const p = matVec(m, [f[0], f[1], f[2]]);
    const n = matVec(m, [f[3], f[4], f[5]]);
    perm[i] = XYZ_KEY.get([p[0], p[1], p[2], n[0], n[1], n[2]].join(','));
  }
  return perm;
}
function faceMapOfPerm(perm) {
  const fm = new Array(6);
  for (let f = 0; f < 6; f++) fm[f] = (perm[9 * f + 4] / 9) | 0;
  return fm;
}
function rotationOfMatrix(m) {
  const perm = permOfMatrix(m);
  const fm = faceMapOfPerm(perm);
  const inv = new Array(6);
  for (let f = 0; f < 6; f++) inv[fm[f]] = f;
  const invPerm = new Array(54);
  for (let i = 0; i < 54; i++) invPerm[perm[i]] = i;
  return { perm, faceMap: fm, invFaceMap: inv, invPerm };
}
// A whole-cube rotation, as a valid cube string: rotate the facelets, then
// rename the colours by the face map so every centre matches its face again
// (a bare rotation moves centres, which the kit's facelet model forbids).
// A move on face f of the original cube is the same turn on face faceMap[f]
// of the rotated cube, so solutions map back through invFaceMap.
function applyRotation(facelets, rot) {
  const out = new Array(54);
  for (let j = 0; j < 54; j++) {
    const letter = facelets[rot.invPerm[j]];
    out[j] = FACES[rot.faceMap[FACES.indexOf(letter)]];
  }
  return out.join('');
}
let ROTATIONS_CACHE = null;
export function allRotations() {
  if (ROTATIONS_CACHE) return ROTATIONS_CACHE;
  const seen = new Map();
  const queue = [[1, 0, 0, 0, 1, 0, 0, 0, 1]];
  seen.set(queue[0].join(','), queue[0]);
  while (queue.length > 0) {
    const m = queue.shift();
    for (const g of [ROT_X, ROT_Y]) {
      const nm = matMul(g, m);
      const key = nm.join(',');
      if (!seen.has(key)) { seen.set(key, nm); queue.push(nm); }
    }
  }
  ROTATIONS_CACHE = [...seen.values()].map(rotationOfMatrix);
  // Order: round-robin across the six "which face becomes U" groups, so the
  // first orientations span all three axes (and both flips) before a rotation
  // about an already-tried axis repeats.
  const groups = [[], [], [], [], [], []];
  for (const r of ROTATIONS_CACHE) groups[r.invFaceMap[0]].push(r);
  const ordered = [];
  for (let k = 0; k < 4; k++) for (let g = 0; g < 6; g++) if (groups[g][k]) ordered.push(groups[g][k]);
  ROTATIONS_CACHE = ordered;
  return ROTATIONS_CACHE;
}
export function rotateFacelets(facelets, axis, turns) {
  const gen = axis === 0 ? ROT_X : axis === 1 ? ROT_Y : ROT_Z;
  let m = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let k = 0; k < ((turns % 4) + 4) % 4; k++) m = matMul(gen, m);
  return applyRotation(facelets, rotationOfMatrix(m));
}

// ---- Move + pruning tables ----
function buildMoveTable(size, fromCoord, toCoord, moves) {
  const tab = new Int32Array(size * moves.length);
  for (let v = 0; v < size; v++) {
    for (let j = 0; j < moves.length; j++) {
      const c = fromCoord(v);
      applyMove(c, moves[j]);
      tab[v * moves.length + j] = toCoord(c);
    }
  }
  return tab;
}
function bfsPrun(size, moveTab, numMoves) {
  const dist = new Int8Array(size).fill(-1);
  const queue = new Int32Array(size);
  let head = 0, tail = 0;
  dist[0] = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const cur = queue[head++];
    const d = dist[cur];
    for (let j = 0; j < numMoves; j++) {
      const nxt = moveTab[cur * numMoves + j];
      if (dist[nxt] === -1) { dist[nxt] = d + 1; queue[tail++] = nxt; }
    }
  }
  return dist;
}
function bfsPairPrun(moveA, moveB, sizeA, sizeB, numMoves) {
  // BFS over (a, b) pairs; index = a * sizeB + b.
  const total = sizeA * sizeB;
  const dist = new Int8Array(total).fill(-1);
  const queue = new Int32Array(total);
  let head = 0, tail = 0;
  dist[0] = 0;
  queue[tail++] = 0;
  while (head < tail) {
    const cur = queue[head++];
    const d = dist[cur];
    const a = (cur / sizeB) | 0, b = cur % sizeB;
    for (let j = 0; j < numMoves; j++) {
      const na = moveA[a * numMoves + j], nb = moveB[b * numMoves + j];
      const nxt = na * sizeB + nb;
      if (dist[nxt] === -1) { dist[nxt] = d + 1; queue[tail++] = nxt; }
    }
  }
  return dist;
}

let TABLES_CACHE = null;
export function buildTables() {
  if (TABLES_CACHE) return TABLES_CACHE;
  const ALL18 = [];
  for (let m = 0; m < 18; m++) ALL18.push(m);
  const twistMove = buildMoveTable(2187, cubieFromTwist, twistOf, ALL18);
  const flipMove = buildMoveTable(2048, cubieFromFlip, flipOf, ALL18);
  const sliceMove = buildMoveTable(495, cubieFromSlice, sliceOf, ALL18);
  const cpermMove = buildMoveTable(40320, cubieFromCornerPerm, cornerPermOf, P2);
  const epermMove = buildMoveTable(40320, cubieFromEdgePerm, edgePermOf, P2);
  const udsliceMove = buildMoveTable(24, cubieFromUdSlice, udSliceOf, P2);
  const twistPrun = bfsPrun(2187, twistMove, 18);
  const flipPrun = bfsPrun(2048, flipMove, 18);
  const slicePrun = bfsPrun(495, sliceMove, 18);
  // Phase-1 combined pruning: single coordinates are weak (diameter ~6 each)
  // while the true phase-1 distance is 11-12, so max() alone barely prunes.
  // Pairwise tables are far tighter and still cheap to build.
  const twistFlipPrun = bfsPairPrun(twistMove, flipMove, 2187, 2048, 18);
  const twistSlicePrun = bfsPairPrun(twistMove, sliceMove, 2187, 495, 18);
  const flipSlicePrun = bfsPairPrun(flipMove, sliceMove, 2048, 495, 18);
  // Phase-2 combined pruning: (udSlice, cornerPerm) and (udSlice, edgePerm).
  const sliceCornerPrun = bfsPairPrun(udsliceMove, cpermMove, 24, 40320, 10);
  const sliceEdgePrun = bfsPairPrun(udsliceMove, epermMove, 24, 40320, 10);
  TABLES_CACHE = { twistMove, flipMove, sliceMove, cpermMove, epermMove, udsliceMove, twistPrun, flipPrun, slicePrun, twistFlipPrun, twistSlicePrun, flipSlicePrun, sliceCornerPrun, sliceEdgePrun };
  return TABLES_CACHE;
}

// ---- Two-phase search ----
const BUDGET = {};
const P2CAP = {};
function solveOriented(cubie, tables, ctx) {
  const { twistMove, flipMove, sliceMove, cpermMove, epermMove, udsliceMove, twistFlipPrun, twistSlicePrun, flipSlicePrun, sliceCornerPrun, sliceEdgePrun } = tables;
  const path = [];
  const p2path = [];
  let p2CallStart = 0;
  let p1Solutions = 0;

  function h2of(cp, ep, ud) {
    const a = sliceCornerPrun[ud * 40320 + cp];
    const b = sliceEdgePrun[ud * 40320 + ep];
    return a > b ? a : b;
  }

  function dfs2(depth, maxDepth, prevFace, cp, ep, ud) {
    ctx.nodes++;
    ctx.p2Nodes++;
    if (ctx.nodes >= ctx.budget) throw BUDGET;
    if (ctx.nodes - p2CallStart > ctx.p2NodeCap) throw P2CAP;
    const h = h2of(cp, ep, ud);
    if (depth + h > maxDepth) return false;
    if (cp === 0 && ep === 0 && ud === 0) return true;
    if (depth === maxDepth) return false;
    for (let j = 0; j < 10; j++) {
      const m = P2[j];
      const f = (m / 3) | 0;
      if (f === prevFace) continue;
      if (prevFace >= 0 && f === OPP[prevFace] && prevFace > f) continue;
      p2path.push(m);
      if (dfs2(depth + 1, maxDepth, f, cpermMove[cp * 10 + j], epermMove[ep * 10 + j], udsliceMove[ud * 10 + j])) return true;
      p2path.pop();
    }
    return false;
  }

  function tryPhase2() {
    ctx.p2Calls++;
    const c = cloneCubie(cubie);
    for (const m of path) applyMove(c, m);
    const cp = cornerPermOf(c), ep = edgePermOf(c), ud = udSliceOf(c);
    const h2 = h2of(cp, ep, ud);
    const maxD2 = ctx.bestLen === Infinity ? 18 : ctx.bestLen - path.length - 1;
    if (h2 > maxD2) return;
    p2CallStart = ctx.nodes;
    try {
      for (let d2 = h2; d2 <= maxD2; d2++) {
        if (ctx.nodes >= ctx.budget) throw BUDGET;
        p2path.length = 0;
        if (dfs2(0, d2, -1, cp, ep, ud)) {
          const total = path.concat(p2path);
          if (total.length < ctx.bestLen) {
            ctx.bestLen = total.length;
            // Map moves back to the original frame (inverse face map of this orientation).
            ctx.bestMoves = total.map((m) => ctx.invFaceMap[(m / 3) | 0] * 3 + (m % 3));
          }
          return;
        }
      }
    } catch (e) {
      if (e === P2CAP) return; // this phase-1 state gives nothing within its call cap
      throw e;
    }
  }

  function h1of(twist, flip, slice) {
    const a = twistFlipPrun[twist * 2048 + flip];
    const b = twistSlicePrun[twist * 495 + slice];
    const c = flipSlicePrun[flip * 495 + slice];
    return a > b ? (a > c ? a : c) : (b > c ? b : c);
  }

  function dfs1(depth, maxDepth, prevFace, twist, flip, slice) {
    ctx.nodes++;
    ctx.p1Nodes++;
    if (ctx.nodes >= ctx.budget) throw BUDGET;
    const h = h1of(twist, flip, slice);
    if (depth + h > maxDepth) return;
    if (twist === 0 && flip === 0 && slice === 0) {
      p1Solutions++;
      ctx.p1Solutions++;
      tryPhase2();
      return;
    }
    if (depth === maxDepth) return;
    if (p1Solutions >= ctx.maxP1Solutions) return;
    for (let m = 0; m < 18; m++) {
      const f = (m / 3) | 0;
      if (f === prevFace) continue;
      if (prevFace >= 0 && f === OPP[prevFace] && prevFace > f) continue;
      path.push(m);
      dfs1(depth + 1, maxDepth, f, twistMove[twist * 18 + m], flipMove[flip * 18 + m], sliceMove[slice * 18 + m]);
      path.pop();
    }
  }

  const t0 = twistOf(cubie), f0 = flipOf(cubie), s0 = sliceOf(cubie);
  const h0 = h1of(t0, f0, s0);
  if (process.env.RUBIKS_DEBUG) console.error(`[dbg] phase1 start h0=${h0} twist=${t0} flip=${f0} slice=${s0}`);
  for (let maxD1 = Math.max(h0, 1); maxD1 <= ctx.maxPhase1Depth; maxD1++) {
    if (ctx.nodes >= ctx.budget) throw BUDGET;
    if (ctx.bestLen <= 17) return; // near-optimal: save the budget for other cubes
    p1Solutions = 0;
    const nodesBefore = ctx.nodes;
    dfs1(0, maxD1, -1, t0, f0, s0);
    if (process.env.RUBIKS_DEBUG) console.error(`[dbg] maxD1=${maxD1} nodes+${ctx.nodes - nodesBefore} p1sol=${p1Solutions} bestLen=${ctx.bestLen}`);
  }
}

// Solve one cube. opts: nodeBudget, maxPhase1Depth, orientations (facelet perms),
// p2NodeCap, maxP1Solutions, stats (filled with {nodes, bestLen, orientationsTried}).
export function solveCube(facelets, tables, opts = {}) {
  const globalBudget = opts.nodeBudget ?? 90000000;
  const rotations = opts.orientations ?? allRotations();
  const ctx = {
    nodes: 0,
    p1Nodes: 0,
    p2Nodes: 0,
    p1Solutions: 0,
    p2Calls: 0,
    budget: globalBudget,
    bestLen: Infinity,
    bestMoves: null,
    maxPhase1Depth: opts.maxPhase1Depth ?? 13,
    p2NodeCap: opts.p2NodeCap ?? 300000,
    maxP1Solutions: opts.maxP1Solutions ?? 500,
    perOrientationBudget: opts.perOrientationBudget ?? 3000000,
    invFaceMap: [0, 1, 2, 3, 4, 5],
  };
  const start = faceletsToCubie(facelets);
  if (isSolvedCubie(start)) {
    if (opts.stats) { opts.stats.nodes = 0; opts.stats.bestLen = 0; opts.stats.orientationsTried = 0; }
    return '';
  }
  let tried = 0;
  for (let oi = 0; oi < rotations.length; oi++) {
    if (ctx.nodes >= globalBudget) break;
    if (ctx.bestLen <= 17) break;
    const rot = rotations[oi];
    ctx.invFaceMap = rot.invFaceMap;
    // Each orientation gets a useful slice of the budget (a thin fair share
    // starves every orientation before phase 1 reaches depth 11-12).
    const softCap = ctx.nodes + Math.min(ctx.perOrientationBudget, globalBudget - ctx.nodes);
    ctx.budget = Math.min(globalBudget, softCap);
    const rotated = applyRotation(facelets, rot);
    const cubie = faceletsToCubie(rotated);
    tried++;
    try {
      solveOriented(cubie, tables, ctx);
    } catch (e) {
      if (e !== BUDGET) throw e;
      ctx.budget = globalBudget;
      if (ctx.nodes >= globalBudget) break;
    }
    ctx.budget = globalBudget;
  }
  if (opts.stats) { opts.stats.nodes = ctx.nodes; opts.stats.bestLen = ctx.bestLen; opts.stats.orientationsTried = tried; opts.stats.p1Nodes = ctx.p1Nodes; opts.stats.p2Nodes = ctx.p2Nodes; opts.stats.p1Solutions = ctx.p1Solutions; opts.stats.p2Calls = ctx.p2Calls; }
  if (!ctx.bestMoves) return null;
  return ctx.bestMoves.map((m) => MOVE_NAMES[m]).join(' ');
}

// ---- Driver: one run over a whole set ----
function main() {
  const inputDir = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const started = Date.now();
  const tables = buildTables();
  console.error(`[rubiks-v3] tables built in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  const ids = readdirSync(inputDir).filter((d) => { try { return statSync(join(inputDir, d)).isDirectory(); } catch { return false; } }).sort();
  const totalBudget = Number(process.env.RUBIKS_NODE_BUDGET ?? 180000000);
  let remaining = totalBudget;
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    const facelets = readFileSync(join(inputDir, id, 'cube.txt'), 'utf8').trim();
    // Wall-clock safety net: past 45s, shrink the budget so the run still finishes inside 60s.
    const elapsed = (Date.now() - started) / 1000;
    let budget = Math.floor(remaining / (ids.length - i));
    if (elapsed > 45) budget = Math.min(budget, 500000);
    const stats = {};
    const sol = solveCube(facelets, tables, { nodeBudget: budget, stats, perOrientationBudget: Number(process.env.RUBIKS_PER_ORIENT ?? 3000000) });
    remaining -= stats.nodes ?? budget;
    mkdirSync(join(outputDir, id), { recursive: true });
    writeFileSync(join(outputDir, id, 'solution.txt'), sol === null ? '' : sol + '\n');
    const len = sol === null ? 'FAIL' : sol === '' ? 0 : sol.split(/\s+/).length;
    console.error(`[rubiks-v3] ${id}: ${len} moves, ${(stats.nodes ?? 0).toLocaleString()} nodes, ${((Date.now() - started) / 1000).toFixed(1)}s elapsed`);
  }
  console.error(`[rubiks-v3] done in ${((Date.now() - started) / 1000).toFixed(1)}s`);
}

const entry = process.argv[1] ?? '';
if (entry.endsWith('main.ts')) main();
