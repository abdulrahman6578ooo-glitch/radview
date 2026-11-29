import { useEffect, useRef } from 'react'
import type { Vol } from '../core/volumeLoad'

export interface Overlay { mask: Uint8Array; color: [number, number, number]; alpha?: number }
export function SliceCanvas({ vol, data, k, ww, wc, overlays = [], points = [], path = [], onPointer, cursor = 'crosshair', maxW = 560 }: {
  vol: Vol; data?: any; k: number; ww: number; wc: number; overlays?: Overlay[]; points?: [number, number, number][]; path?: [number, number, number][]
  onPointer?: (i: number, j: number, kind: 'down' | 'move' | 'up') => void; cursor?: string; maxW?: number
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [nx, ny] = vol.dims
  useEffect(() => {
    const c = ref.current!
    c.width = nx; c.height = ny
    const ctx = c.getContext('2d')!
    const im = ctx.createImageData(nx, ny)
    const d = data || vol.data
    const lo = wc - ww / 2, off = k * nx * ny
    for (let p = 0; p < nx * ny; p++) {
      let v = ((d[off + p] - lo) / ww) * 255
      v = v < 0 ? 0 : v > 255 ? 255 : v
      let r = v, g = v, b = v
      for (const o of overlays) if (o.mask[off + p]) { const a = o.alpha ?? 0.45; r = r * (1 - a) + o.color[0] * a; g = g * (1 - a) + o.color[1] * a; b = b * (1 - a) + o.color[2] * a }
      im.data[p * 4] = r; im.data[p * 4 + 1] = g; im.data[p * 4 + 2] = b; im.data[p * 4 + 3] = 255
    }
    ctx.putImageData(im, 0, 0)
    ctx.lineWidth = 1
    const mark = (pt: [number, number, number], col: string, r: number) => {
      if (Math.abs(pt[2] - k) > 0.6) return
      ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(pt[0], pt[1], r, 0, 7); ctx.stroke()
    }
    points.forEach((p) => mark(p, '#ffd24a', 3))
    ctx.fillStyle = '#4cd08a'
    path.forEach((p) => { if (Math.abs(p[2] - k) < 0.5) ctx.fillRect(p[0] - 0.5, p[1] - 0.5, 1.2, 1.2) })
  }, [vol, data, k, ww, wc, overlays, points, path])
  const handle = (kind: 'down' | 'move' | 'up') => (e: React.MouseEvent) => {
    if (!onPointer) return
    if (kind === 'move' && e.buttons !== 1) return
    const r = ref.current!.getBoundingClientRect()
    onPointer(((e.clientX - r.left) / r.width) * nx, ((e.clientY - r.top) / r.height) * ny, kind)
  }
  const aspect = (ny * vol.spacing[1]) / (nx * vol.spacing[0])
  return <canvas ref={ref} className="slice" style={{ width: '100%', maxWidth: maxW, aspectRatio: String(1 / aspect), cursor, border: '1px solid #243255' }} onMouseDown={handle('down')} onMouseMove={handle('move')} onMouseUp={handle('up')} />
}
export function GrayCanvas({ img, w, h, ww, wc, scale = 1, aspect = 1, mask, onClick }: { img: Float32Array; w: number; h: number; ww: number; wc: number; scale?: number; aspect?: number; mask?: Uint8Array; onClick?: (x: number, y: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current!
    c.width = w; c.height = h
    const ctx = c.getContext('2d')!
    const im = ctx.createImageData(w, h)
    const lo = wc - ww / 2
    for (let p = 0; p < w * h; p++) {
      let v = ((img[p] - lo) / ww) * 255
      v = v < 0 ? 0 : v > 255 ? 255 : v
      let r = v, g = v, b = v
      if (mask && mask[p]) { r = r * 0.6 + 255 * 0.4; g *= 0.6; b *= 0.6 }
      im.data[p * 4] = r; im.data[p * 4 + 1] = g; im.data[p * 4 + 2] = b; im.data[p * 4 + 3] = 255
    }
    ctx.putImageData(im, 0, 0)
  }, [img, w, h, ww, wc, mask])
  return <canvas ref={ref} style={{ width: w * scale, height: h * scale * aspect, maxWidth: '100%', background: '#000', border: '1px solid #243255' }}
    onClick={(e) => { if (!onClick) return; const r = ref.current!.getBoundingClientRect(); onClick(((e.clientX - r.left) / r.width) * w, ((e.clientY - r.top) / r.height) * h) }} />
}
