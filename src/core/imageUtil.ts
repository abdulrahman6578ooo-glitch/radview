import { cornerstone as cs } from './cs'

export interface LoadedImage { img: any }
export async function loadImage(imageId: string): Promise<any> {
  return (cs as any).imageLoader.loadAndCacheImage(imageId)
}
// Cornerstone may already have applied the rescale to the pixel data (preScale.scaled)
export function rescale(img: any): [number, number] {
  if (img.preScale?.scaled) return [1, 0]
  return [img.slope ?? 1, img.intercept ?? 0]
}
export function defaultWL(img: any): { ww: number; wc: number } {
  const wc = Array.isArray(img.windowCenter) ? img.windowCenter[0] : img.windowCenter
  const ww = Array.isArray(img.windowWidth) ? img.windowWidth[0] : img.windowWidth
  if (typeof wc === 'number' && typeof ww === 'number' && ww > 1) return { ww, wc }
  // No usable window in the file: use robust percentiles of the pixel data (1%..99.5%)
  const px = img.getPixelData?.()
  const sc = rescale(img), slope = sc[0], icpt = sc[1]
  if (px && px.length > 16 && !img.color) {
    const step = Math.max(1, Math.floor(px.length / 20000))
    const v: number[] = []
    for (let i = 0; i < px.length; i += step) v.push(px[i] * slope + icpt)
    v.sort((a, b) => a - b)
    const lo = v[Math.floor(v.length * 0.01)], hi = v[Math.floor(v.length * 0.995)]
    if (hi > lo) return { ww: hi - lo, wc: (hi + lo) / 2 }
  }
  const min = img.minPixelValue * slope + icpt
  const max = img.maxPixelValue * slope + icpt
  return { ww: Math.max(1, max - min), wc: (max + min) / 2 }
}
export function drawImage(img: any, canvas: HTMLCanvasElement, ww: number, wc: number, invert = false) {
  const w = img.columns, h = img.rows
  canvas.width = w; canvas.height = h
  const ctx = canvas.getContext('2d')!
  const out = ctx.createImageData(w, h)
  const px = img.getPixelData()
  if (img.color) {
    // RGB(A) data
    const n = w * h
    const ch = px.length / n
    for (let i = 0; i < n; i++) {
      out.data[i * 4] = px[i * ch]; out.data[i * 4 + 1] = px[i * ch + 1]; out.data[i * 4 + 2] = px[i * ch + 2]; out.data[i * 4 + 3] = 255
    }
  } else {
    const [slope, icpt] = rescale(img)
    const lo = wc - ww / 2
    const inv = img.invert ? !invert : invert
    for (let i = 0, n = w * h; i < n; i++) {
      let v = ((px[i] * slope + icpt - lo) / ww) * 255
      v = v < 0 ? 0 : v > 255 ? 255 : v
      if (inv) v = 255 - v
      out.data[i * 4] = out.data[i * 4 + 1] = out.data[i * 4 + 2] = v
      out.data[i * 4 + 3] = 255
    }
  }
  ctx.putImageData(out, 0, 0)
}
export async function renderThumb(imageId: string, size = 96): Promise<string> {
  const img = await loadImage(imageId)
  const c = document.createElement('canvas')
  const { ww, wc } = defaultWL(img)
  drawImage(img, c, ww, wc)
  const t = document.createElement('canvas')
  t.width = size; t.height = size
  const ctx = t.getContext('2d')!
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, size, size)
  const s = Math.min(size / c.width, size / c.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(c, (size - c.width * s) / 2, (size - c.height * s) / 2, c.width * s, c.height * s)
  return t.toDataURL('image/jpeg', 0.85)
}
export async function renderImageBlob(imageId: string, fmt: 'png' | 'jpeg', ww?: number, wc?: number): Promise<Blob> {
  const img = await loadImage(imageId)
  const d = defaultWL(img)
  const c = document.createElement('canvas')
  drawImage(img, c, ww ?? d.ww, wc ?? d.wc)
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode failed'))), fmt === 'png' ? 'image/png' : 'image/jpeg', 0.92))
}
