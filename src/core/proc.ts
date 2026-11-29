// Pure volume-processing algorithms (run locally on the loaded CT volume, HU units).
import type { Vol } from './volumeLoad'

export type V3 = [number, number, number]
export const idx = (v: Vol, i: number, j: number, k: number) => i + j * v.dims[0] + k * v.dims[0] * v.dims[1]
export const inb = (v: Vol, i: number, j: number, k: number) => i >= 0 && j >= 0 && k >= 0 && i < v.dims[0] && j < v.dims[1] && k < v.dims[2]

/** Trilinear sample in voxel index coordinates. */
export function sample(v: Vol, x: number, y: number, z: number, outside = -1024): number {
  const [nx, ny, nz] = v.dims
  if (x < 0 || y < 0 || z < 0 || x > nx - 1 || y > ny - 1 || z > nz - 1) return outside
  const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z)
  const x1 = Math.min(nx - 1, x0 + 1), y1 = Math.min(ny - 1, y0 + 1), z1 = Math.min(nz - 1, z0 + 1)
  const fx = x - x0, fy = y - y0, fz = z - z0
  const d = v.data, s = nx * ny
  const c000 = d[x0 + y0 * nx + z0 * s], c100 = d[x1 + y0 * nx + z0 * s], c010 = d[x0 + y1 * nx + z0 * s], c110 = d[x1 + y1 * nx + z0 * s]
  const c001 = d[x0 + y0 * nx + z1 * s], c101 = d[x1 + y0 * nx + z1 * s], c011 = d[x0 + y1 * nx + z1 * s], c111 = d[x1 + y1 * nx + z1 * s]
  const c00 = c000 * (1 - fx) + c100 * fx, c10 = c010 * (1 - fx) + c110 * fx, c01 = c001 * (1 - fx) + c101 * fx, c11 = c011 * (1 - fx) + c111 * fx
  const c0 = c00 * (1 - fy) + c10 * fy, c1 = c01 * (1 - fy) + c11 * fy
  return c0 * (1 - fz) + c1 * fz
}

export function thresholdMask(v: Vol, lo: number, hi: number, z0 = 0, z1 = v.dims[2] - 1, into?: Uint8Array): Uint8Array {
  const [nx, ny, nz] = v.dims
  const m = into || new Uint8Array(nx * ny * nz)
  const s = nx * ny
  for (let k = Math.max(0, z0); k <= Math.min(nz - 1, z1); k++) for (let p = k * s, e = p + s; p < e; p++) if (v.data[p] >= lo && v.data[p] <= hi) m[p] = 1
  return m
}
export function regionGrow(v: Vol, seed: V3, lo: number, hi: number, into?: Uint8Array, maxVox = 5e7): { mask: Uint8Array; count: number } {
  const [nx, ny, nz] = v.dims
  const m = into || new Uint8Array(nx * ny * nz)
  const s0 = idx(v, seed[0], seed[1], seed[2])
  const val = v.data[s0]
  if (val < lo || val > hi) return { mask: m, count: 0 }
  const seen = new Uint8Array(nx * ny * nz)
  const stack = new Int32Array(Math.min(nx * ny * nz, 4e6))
  let sp = 0, count = 0
  stack[sp++] = s0; seen[s0] = 1
  const s = nx * ny
  while (sp) {
    const p = stack[--sp]
    m[p] = 1; count++
    if (count > maxVox) break
    const i = p % nx, j = ((p / nx) | 0) % ny, k = (p / s) | 0
    const nb = [i > 0 ? p - 1 : -1, i < nx - 1 ? p + 1 : -1, j > 0 ? p - nx : -1, j < ny - 1 ? p + nx : -1, k > 0 ? p - s : -1, k < nz - 1 ? p + s : -1]
    for (const q of nb) if (q >= 0 && !seen[q]) { seen[q] = 1; const d = v.data[q]; if (d >= lo && d <= hi && sp < stack.length) stack[sp++] = q }
  }
  return { mask: m, count }
}
export function morph(v: Vol, m: Uint8Array, mode: 'dilate' | 'erode', iters = 1): Uint8Array {
  const [nx, ny, nz] = v.dims, s = nx * ny
  let cur = m
  for (let it = 0; it < iters; it++) {
    const out = new Uint8Array(cur.length)
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const p = i + j * nx + k * s
      const nb = [i > 0 ? cur[p - 1] : 0, i < nx - 1 ? cur[p + 1] : 0, j > 0 ? cur[p - nx] : 0, j < ny - 1 ? cur[p + nx] : 0, k > 0 ? cur[p - s] : 0, k < nz - 1 ? cur[p + s] : 0]
      if (mode === 'dilate') out[p] = cur[p] || nb.some((x) => x) ? 1 : 0
      else out[p] = cur[p] && nb.every((x) => x) ? 1 : 0
    }
    cur = out
  }
  return cur
}
/** Connected components (6-neighbour) of a mask. Returns labels (0 = background) and sizes. */
export function components(v: Vol, m: Uint8Array): { labels: Int32Array; sizes: number[] } {
  const [nx, ny, nz] = v.dims, s = nx * ny
  const labels = new Int32Array(m.length)
  const sizes: number[] = [0]
  const stack = new Int32Array(m.length)
  let next = 1
  for (let start = 0; start < m.length; start++) {
    if (!m[start] || labels[start]) continue
    let sp = 0, n = 0
    stack[sp++] = start; labels[start] = next
    while (sp) {
      const p = stack[--sp]; n++
      const i = p % nx, j = ((p / nx) | 0) % ny, k = (p / s) | 0
      const nb = [i > 0 ? p - 1 : -1, i < nx - 1 ? p + 1 : -1, j > 0 ? p - nx : -1, j < ny - 1 ? p + nx : -1, k > 0 ? p - s : -1, k < nz - 1 ? p + s : -1]
      for (const q of nb) if (q >= 0 && m[q] && !labels[q]) { labels[q] = next; stack[sp++] = q }
    }
    sizes.push(n); next++
  }
  return { labels, sizes }
}
export function maskStats(v: Vol, m: Uint8Array) {
  let n = 0, sum = 0, mn = Infinity, mx = -Infinity
  for (let p = 0; p < m.length; p++) if (m[p]) { const d = v.data[p]; n++; sum += d; if (d < mn) mn = d; if (d > mx) mx = d }
  const vox = v.spacing[0] * v.spacing[1] * v.spacing[2]
  return { voxels: n, volumeMl: (n * vox) / 1000, mean: n ? sum / n : 0, min: n ? mn : 0, max: n ? mx : 0 }
}
export function paintDisc(v: Vol, m: Uint8Array, ci: number, cj: number, k: number, radiusMm: number, val: 0 | 1) {
  const [nx, ny] = v.dims
  const rx = radiusMm / v.spacing[0], ry = radiusMm / v.spacing[1]
  for (let j = Math.floor(cj - ry); j <= Math.ceil(cj + ry); j++) for (let i = Math.floor(ci - rx); i <= Math.ceil(ci + rx); i++) {
    if (i < 0 || j < 0 || i >= nx || j >= ny) continue
    if (((i - ci) / rx) ** 2 + ((j - cj) / ry) ** 2 <= 1) m[idx(v, i, j, k)] = val
  }
}
export function applyMask(v: Vol, keep: Uint8Array | null, remove: Uint8Array | null, fill = -1024): Int16Array {
  const out = new Int16Array(v.data.length)
  for (let p = 0; p < out.length; p++) {
    const hidden = (keep && !keep[p]) || (remove && remove[p])
    out[p] = hidden ? fill : v.data[p]
  }
  return out
}

// ---------- bone removal ----------
export interface BoneParams { threshold: number; dilate: number; minVoxels: number; seeds: V3[] }
export function boneRemoval(v: Vol, p: BoneParams): { bone: Uint8Array; removedVoxels: number; keptComponents: number; components: number } {
  const cand = thresholdMask(v, p.threshold, 1e9)
  const { labels, sizes } = components(v, cand)
  const protectedL = new Set<number>()
  for (const s of p.seeds) { const l = labels[idx(v, s[0], s[1], s[2])]; if (l) protectedL.add(l) }
  const bone = new Uint8Array(cand.length)
  let kept = 0
  for (let l = 1; l < sizes.length; l++) if (protectedL.has(l)) kept++
  for (let q = 0; q < cand.length; q++) { const l = labels[q]; if (l && !protectedL.has(l) && sizes[l] >= p.minVoxels) bone[q] = 1 }
  const grown = p.dilate > 0 ? morph(v, bone, 'dilate', p.dilate) : bone
  // never remove protected vessel voxels
  for (let q = 0; q < grown.length; q++) if (labels[q] && protectedL.has(labels[q])) grown[q] = 0
  let n = 0
  for (let q = 0; q < grown.length; q++) if (grown[q]) n++
  return { bone: grown, removedVoxels: n, keptComponents: kept, components: sizes.length - 1 }
}

// ---------- centerline / CPR ----------
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const len = (a: V3) => Math.hypot(a[0], a[1], a[2])
const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
export const toMm = (v: Vol, p: V3): V3 => [p[0] * v.spacing[0], p[1] * v.spacing[1], p[2] * v.spacing[2]]
export const toIdx = (v: Vol, p: V3): V3 => [p[0] / v.spacing[0], p[1] / v.spacing[1], p[2] / v.spacing[2]]

/** Catmull-Rom spline through control points (mm), resampled at `step` mm. */
export function resampleSpline(pts: V3[], step = 1): V3[] {
  if (pts.length < 2) return pts.slice()
  const P = [pts[0], ...pts, pts[pts.length - 1]]
  const dense: V3[] = []
  for (let i = 1; i < P.length - 2; i++) {
    const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2]
    for (let t = 0; t < 1; t += 0.02) {
      const t2 = t * t, t3 = t2 * t
      dense.push([0, 1, 2].map((a) => 0.5 * (2 * p1[a] + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3)) as V3)
    }
  }
  dense.push(pts[pts.length - 1])
  const out: V3[] = [dense[0]]
  let acc = 0
  for (let i = 1; i < dense.length; i++) {
    const d = len(sub(dense[i], dense[i - 1]))
    acc += d
    if (acc >= step) { out.push(dense[i]); acc = 0 }
  }
  if (len(sub(out[out.length - 1], dense[dense.length - 1])) > step * 0.4) out.push(dense[dense.length - 1])
  return out
}
export function pathLength(path: V3[]) { let L = 0; for (let i = 1; i < path.length; i++) L += len(sub(path[i], path[i - 1])); return L }
export function tangents(path: V3[]): V3[] {
  return path.map((_, i) => norm(sub(path[Math.min(path.length - 1, i + 2)], path[Math.max(0, i - 2)])))
}
/** Frame (u,w) perpendicular to tangent t; reference direction rotated by `angleDeg` around t. */
export function frame(t: V3, angleDeg: number, ref: V3 = [1, 0, 0]): { u: V3; w: V3 } {
  let r = ref
  if (Math.abs(dot(r, t)) > 0.95) r = [0, 1, 0]
  const u0 = norm(sub(r, mul(t, dot(r, t))))
  const w0 = cross(t, u0)
  const a = (angleDeg * Math.PI) / 180
  const u = add(mul(u0, Math.cos(a)), mul(w0, Math.sin(a)))
  const w = cross(t, u)
  return { u, w }
}
/** Straightened curved MPR. Returns image [len x (2*half/res+1)] in HU. */
export function curvedMpr(v: Vol, path: V3[], halfWidthMm: number, angleDeg: number, res = 0.5) {
  const tans = tangents(path)
  const H = Math.floor((2 * halfWidthMm) / res) + 1
  const W = path.length
  const img = new Float32Array(W * H)
  // keep frame continuity: fixed reference direction rotated by angle (straightened CPR in a plane containing u)
  for (let c = 0; c < W; c++) {
    const { u } = frame(tans[c], angleDeg)
    for (let r = 0; r < H; r++) {
      const off = -halfWidthMm + r * res
      const pm = add(path[c], mul(u, off))
      const pi = toIdx(v, pm)
      img[r * W + c] = sample(v, pi[0], pi[1], pi[2])
    }
  }
  return { img, W, H }
}
/** Cross-section perpendicular to the path at index c. */
export function crossSection(v: Vol, path: V3[], tans: V3[], c: number, halfMm: number, res = 0.25) {
  const { u, w } = frame(tans[c], 0)
  const N = Math.floor((2 * halfMm) / res) + 1
  const img = new Float32Array(N * N)
  for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) {
    const pm = add(path[c], add(mul(u, -halfMm + a * res), mul(w, -halfMm + b * res)))
    const pi = toIdx(v, pm)
    img[b * N + a] = sample(v, pi[0], pi[1], pi[2])
  }
  return { img, N, res }
}
/** Lumen = connected region (2D, 4-neigh.) containing the centre, with HU >= lo (and <= hi). */
export function lumen2D(img: Float32Array, N: number, res: number, lo: number, hi = 1e9, seedR = 4) {
  const mask = new Uint8Array(N * N)
  const c = (N - 1) >> 1
  // start at brightest pixel near centre
  let sx = c, sy = c, best = -1e9
  if (seedR <= 4) {
    for (let y = c - 4; y <= c + 4; y++) for (let x = c - 4; x <= c + 4; x++) { const val = img[y * N + x]; if (val > best && val <= hi) { best = val; sx = x; sy = y } }
  } else {
    let bd = 1e9
    for (let y = Math.max(0, c - seedR); y <= Math.min(N - 1, c + seedR); y++) for (let x = Math.max(0, c - seedR); x <= Math.min(N - 1, c + seedR); x++) {
      const val = img[y * N + x]
      const d = (x - c) ** 2 + (y - c) ** 2
      if (val >= lo && val <= hi && d < bd && d <= seedR * seedR) { bd = d; sx = x; sy = y; best = val }
    }
  }
  if (best < lo) return { mask, area: 0, dMin: 0, dMax: 0, dEq: 0, cx: c, cy: c }
  const st = [sy * N + sx]; mask[st[0]] = 1
  let n = 0, sxm = 0, sym = 0
  while (st.length) {
    const p = st.pop()!; n++
    const x = p % N, y = (p / N) | 0
    sxm += x; sym += y
    for (const q of [x > 0 ? p - 1 : -1, x < N - 1 ? p + 1 : -1, y > 0 ? p - N : -1, y < N - 1 ? p + N : -1]) {
      if (q >= 0 && !mask[q] && img[q] >= lo && img[q] <= hi) { mask[q] = 1; st.push(q) }
    }
  }
  const cx = sxm / n, cy = sym / n
  // calipers widths over angles
  let dMin = Infinity, dMax = 0
  for (let a = 0; a < 180; a += 6) {
    const ca = Math.cos((a * Math.PI) / 180), sa = Math.sin((a * Math.PI) / 180)
    let mn = Infinity, mx = -Infinity
    for (let p = 0; p < mask.length; p++) if (mask[p]) { const x = p % N, y = (p / N) | 0; const t = x * ca + y * sa; if (t < mn) mn = t; if (t > mx) mx = t }
    const wdt = (mx - mn + 1) * res
    if (wdt < dMin) dMin = wdt
    if (wdt > dMax) dMax = wdt
  }
  const area = n * res * res
  return { mask, area, dMin, dMax, dEq: 2 * Math.sqrt(area / Math.PI), cx, cy }
}
/** Refine path points to the lumen centre in the perpendicular plane. */
export function refinePath(v: Vol, path: V3[], lo: number, iters = 2, hi = 500): V3[] {
  let cur = path.map((p) => [...p] as V3)
  for (let it = 0; it < iters; it++) {
    const tans = tangents(cur)
    const next: V3[] = cur.map((p, c) => {
      const cs = crossSection(v, cur, tans, c, 22, 0.5)
      const L = lumen2D(cs.img, cs.N, cs.res, lo, hi, 36)
      if (!L.area) return p
      const { u, w } = frame(tans[c], 0)
      const du = (L.cx - (cs.N - 1) / 2) * cs.res, dw = (L.cy - (cs.N - 1) / 2) * cs.res
      return add(p, add(mul(u, du), mul(w, dw)))
    })
    // light smoothing
    cur = next.map((p, i) => (i === 0 || i === next.length - 1 ? p : mul(add(add(next[i - 1], mul(p, 2)), next[i + 1]), 0.25)))
  }
  return cur
}
export interface VesselProfile { dist: number[]; area: number[]; dEq: number[]; dMin: number[]; dMax: number[]; length: number }
export function vesselProfile(v: Vol, path: V3[], lo: number, hi = 500): VesselProfile {
  const tans = tangents(path)
  const out: VesselProfile = { dist: [], area: [], dEq: [], dMin: [], dMax: [], length: pathLength(path) }
  let d = 0
  for (let c = 0; c < path.length; c++) {
    if (c) d += len(sub(path[c], path[c - 1]))
    const cs = crossSection(v, path, tans, c, 12, 0.25)
    const L = lumen2D(cs.img, cs.N, cs.res, lo, hi)
    out.dist.push(d); out.area.push(L.area); out.dEq.push(L.dEq); out.dMin.push(L.dMin); out.dMax.push(L.dMax)
  }
  return out
}
export function stenosis(p: VesselProfile, refFrac = 0.15) {
  const n = p.area.length
  const a = Math.max(1, Math.floor(n * refFrac))
  const mean = (arr: number[], s: number, e: number) => { let t = 0, c = 0; for (let i = s; i < e; i++) if (arr[i] > 0) { t += arr[i]; c++ } return c ? t / c : 0 }
  const refA = (mean(p.area, 0, a) + mean(p.area, n - a, n)) / 2
  const refD = (mean(p.dEq, 0, a) + mean(p.dEq, n - a, n)) / 2
  let minI = -1, minA = Infinity
  for (let i = 0; i < n; i++) if (p.area[i] > 0 && p.area[i] < minA) { minA = p.area[i]; minI = i }
  const minD = minI >= 0 ? p.dEq[minI] : 0
  return { refArea: refA, refDiam: refD, minArea: minA === Infinity ? 0 : minA, minDiam: minD, minIndex: minI,
    areaStenosis: refA > 0 && minI >= 0 ? (1 - minA / refA) * 100 : 0, diamStenosis: refD > 0 && minI >= 0 ? (1 - minD / refD) * 100 : 0 }
}

// ---------- parallel ranges ----------
export type Plane = 'axial' | 'coronal' | 'sagittal'
export type Proj = 'normal' | 'avg' | 'mip' | 'minip'
export function planeInfo(v: Vol, plane: Plane) {
  const [nx, ny, nz] = v.dims, [sx, sy, sz] = v.spacing
  if (plane === 'axial') return { n: nz, w: nx, h: ny, step: sz, aspect: sy / sx }
  if (plane === 'coronal') return { n: ny, w: nx, h: nz, step: sy, aspect: sz / sx }
  return { n: nx, w: ny, h: nz, step: sx, aspect: sz / sy }
}
/** One slab image at plane position `posMm` (from start of volume along the plane normal). */
export function slabImage(v: Vol, plane: Plane, posMm: number, thickMm: number, proj: Proj) {
  const info = planeInfo(v, plane)
  const { w, h } = info
  const out = new Float32Array(w * h)
  const half = thickMm / 2
  const nSamp = proj === 'normal' ? 1 : Math.max(1, Math.round(thickMm / info.step))
  for (let s = 0; s < nSamp; s++) {
    const off = nSamp === 1 ? 0 : -half + ((s + 0.5) * thickMm) / nSamp
    const pIdx = (posMm + off) / info.step
    for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) {
      const [x, y, z] = plane === 'axial' ? [a, b, pIdx] : plane === 'coronal' ? [a, pIdx, h - 1 - b] : [pIdx, a, h - 1 - b]
      const val = sample(v, x, y, z)
      const q = b * w + a
      if (s === 0) out[q] = val
      else if (proj === 'mip') out[q] = Math.max(out[q], val)
      else if (proj === 'minip') out[q] = Math.min(out[q], val)
      else out[q] += val
    }
  }
  if (proj === 'avg') for (let q = 0; q < out.length; q++) out[q] /= nSamp
  return { img: out, w, h, aspect: info.aspect }
}
