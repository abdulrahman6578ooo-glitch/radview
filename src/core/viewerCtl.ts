import { cornerstone as cs, csTools } from './cs'
import { state, Prefs, bumpMeasurements, toast } from '../state/store'

const T: any = csTools
const { MouseBindings } = T.Enums

export interface ToolDef {
  name: string
  label: string
  group: 'basic' | 'measure' | 'annot' | 'mpr'
  icon: string
  hint?: string
  cls: any
  cfg?: any
  mouse?: boolean // may be bound to mouse buttons from settings
}

class LineProfileTool extends T.LengthTool { static toolName = 'LineProfile' }
class MarkerTool extends T.ArrowAnnotateTool { static toolName = 'Marker' }
let markerCount = 0

export const TOOLS: ToolDef[] = [
  { name: 'WindowLevel', label: 'Window / Level', group: 'basic', icon: 'sun', cls: T.WindowLevelTool, mouse: true, hint: 'Drag: width (horizontal) and level (vertical)' },
  { name: 'Zoom', label: 'Zoom', group: 'basic', icon: 'zoom-in', cls: T.ZoomTool, mouse: true, hint: 'Drag up/down to zoom' },
  { name: 'Pan', label: 'Pan', group: 'basic', icon: 'move', cls: T.PanTool, mouse: true },
  { name: 'StackScroll', label: 'Scroll', group: 'basic', icon: 'layers', cls: T.StackScrollTool, mouse: true, hint: 'Drag or wheel to scroll slices' },
  { name: 'PlanarRotate', label: 'Free rotate', group: 'basic', icon: 'rotate-cw', cls: T.PlanarRotateTool, mouse: true },
  { name: 'Length', label: 'Distance', group: 'measure', icon: 'ruler', cls: T.LengthTool },
  { name: 'Angle', label: 'Angle', group: 'measure', icon: 'triangle', cls: T.AngleTool },
  { name: 'CobbAngle', label: 'Cobb angle', group: 'measure', icon: 'git-branch', cls: T.CobbAngleTool },
  { name: 'RectangleROI', label: 'Rect ROI', group: 'measure', icon: 'square', cls: T.RectangleROITool },
  { name: 'EllipticalROI', label: 'Ellipse ROI', group: 'measure', icon: 'circle-dashed', cls: T.EllipticalROITool },
  { name: 'CircleROI', label: 'Circle ROI', group: 'measure', icon: 'circle', cls: T.CircleROITool },
  { name: 'SplineROI', label: 'Polygon / Area', group: 'measure', icon: 'hexagon', cls: T.SplineROITool, cfg: { configuration: { spline: { type: 'LINEAR' } } }, hint: 'Click points; double-click to close' },
  { name: 'Probe', label: 'HU probe', group: 'measure', icon: 'crosshair', cls: T.ProbeTool },
  { name: 'LineProfile', label: 'Line profile', group: 'measure', icon: 'activity', cls: LineProfileTool },
  { name: 'Label', label: 'Text', group: 'annot', icon: 'type', cls: T.LabelTool },
  { name: 'ArrowAnnotate', label: 'Arrow', group: 'annot', icon: 'move-up-right', cls: T.ArrowAnnotateTool },
  { name: 'Marker', label: 'Marker', group: 'annot', icon: 'map-pin', cls: MarkerTool, cfg: { configuration: { getTextCallback: (cb: (t: string) => void) => cb(String(++markerCount)), changeTextCallback: (_d: any, _e: any, cb: (t: string) => void) => cb(String(markerCount)) } } },
  { name: 'PlanarFreehandROI', label: 'Freehand', group: 'annot', icon: 'pencil', cls: T.PlanarFreehandROITool },
  { name: 'Crosshairs', label: 'Crosshairs', group: 'mpr', icon: 'plus', cls: T.CrosshairsTool },
]
const ANNOTATION_TOOLS = TOOLS.filter((t) => t.group === 'measure' || t.group === 'annot').map((t) => t.name)
export const isAnnotationTool = (n: string) => ANNOTATION_TOOLS.includes(n)

let registered = false
export function registerTools() {
  if (registered) return
  registered = true
  for (const t of TOOLS) {
    try { T.addTool(t.cls) } catch (e) { console.warn('addTool', t.name, e) }
  }
  for (const c of [T.TrackballRotateTool, T.ReferenceLinesTool, T.ScaleOverlayTool]) {
    try { T.addTool(c) } catch { /* ignore */ }
  }
}
const nameOf = (t: ToolDef) => (t.cls as any).toolName as string

export type GroupKind = 'stack' | 'mpr' | '3d'
export function createGroup(id: string, kind: GroupKind) {
  registerTools()
  let g = T.ToolGroupManager.getToolGroup(id)
  if (g) T.ToolGroupManager.destroyToolGroup(id)
  g = T.ToolGroupManager.createToolGroup(id)
  if (kind === '3d') {
    g.addTool(T.TrackballRotateTool.toolName)
    g.addTool(T.ZoomTool.toolName)
    g.addTool(T.PanTool.toolName)
    return g
  }
  for (const t of TOOLS) {
    if (t.group === 'mpr' && kind !== 'mpr') continue
    g.addTool(nameOf(t), t.cfg)
  }
  if (kind === 'stack') {
    g.addTool(T.ReferenceLinesTool.toolName)
    g.addTool(T.ScaleOverlayTool.toolName)
  }
  return g
}

export function applyBindings(g: any, kind: GroupKind, primary: string, prefs: Prefs) {
  if (kind === '3d') {
    g.setToolActive(T.TrackballRotateTool.toolName, { bindings: [{ mouseButton: MouseBindings.Primary }] })
    g.setToolActive(T.PanTool.toolName, { bindings: [{ mouseButton: MouseBindings.Auxiliary }] })
    g.setToolActive(T.ZoomTool.toolName, { bindings: [{ mouseButton: MouseBindings.Secondary }, { mouseButton: MouseBindings.Wheel }] })
    return
  }
  const bind: Record<string, number[]> = {}
  const add = (tool: string, b: number) => { if (tool && tool !== 'None') (bind[tool] ||= []).push(b) }
  add(primary, MouseBindings.Primary)
  add(prefs.mouseRight, MouseBindings.Secondary)
  add(prefs.mouseMiddle, MouseBindings.Auxiliary)
  add(prefs.mouseWheel, MouseBindings.Wheel)
  for (const t of TOOLS) {
    if (t.group === 'mpr' && kind !== 'mpr') continue
    const n = nameOf(t)
    if (bind[n]) {
      g.setToolActive(n, { bindings: bind[n].map((mouseButton) => ({ mouseButton })) })
    } else if (isAnnotationTool(t.name)) {
      g.setToolPassive(n)
    } else {
      g.setToolPassive(n)
    }
  }
}

export function setReferenceLines(g: any, on: boolean, sourceViewportId?: string) {
  const n = T.ReferenceLinesTool.toolName
  if (!g.hasTool(n)) return
  if (on && sourceViewportId) {
    g.setToolConfiguration(n, { sourceViewportId })
    g.setToolEnabled(n)
  } else g.setToolDisabled(n)
}

// ---------- viewport helpers ----------
export function getVp(id: string): any {
  return (cs as any).getEnabledElementByViewportId(id)?.viewport
}
export function renderAll(engineId: string) {
  ;(cs as any).getRenderingEngine(engineId)?.render()
}
export function getWL(vp: any): { ww: number; wc: number } | null {
  const p = vp?.getProperties?.()
  const r = p?.voiRange
  if (!r) return null
  return { ww: r.upper - r.lower, wc: (r.upper + r.lower) / 2 }
}
export function setWL(vp: any, ww: number, wc: number) {
  vp.setProperties({ voiRange: { lower: wc - ww / 2, upper: wc + ww / 2 } })
  vp.render()
}
export function rotate90(vp: any, dir = 1) {
  const pres = vp.getViewPresentation?.() || {}
  const cur = pres.rotation || 0
  vp.setViewPresentation({ rotation: (cur + 90 * dir + 360) % 360 })
  vp.render()
}
export function flip(vp: any, axis: 'h' | 'v') {
  const cam = vp.getCamera()
  if (axis === 'h') vp.setCamera({ flipHorizontal: !cam.flipHorizontal })
  else vp.setCamera({ flipVertical: !cam.flipVertical })
  vp.render()
}
export function invert(vp: any) {
  const p = vp.getProperties()
  vp.setProperties({ invert: !p.invert })
  vp.render()
}
export function fitView(vp: any) {
  vp.resetCamera()
  vp.render()
}
export function resetView(vp: any) {
  vp.resetCamera()
  vp.resetProperties?.()
  vp.setViewPresentation?.({ rotation: 0 })
  vp.render()
}
export function actualSize(vp: any) {
  const img = vp.getImageData?.()
  const canvas = vp.getCanvas()
  if (!img || !canvas) return
  vp.resetCamera()
  const dim = img.dimensions
  const spacing = img.spacing
  const sizeW = dim[0] * spacing[0], sizeH = dim[1] * spacing[1]
  const dpr = window.devicePixelRatio || 1
  const cw = canvas.clientWidth * dpr, ch = canvas.clientHeight * dpr
  // fit scale in canvas px per image pixel
  const fit = Math.min(cw / dim[0], ch / dim[1]) * (spacing[0] > 0 ? 1 : 1)
  void sizeW; void sizeH
  const zoom = 1 / fit
  vp.setZoom(zoom)
  vp.render()
}
export function currentIndex(vp: any): number {
  return vp?.getCurrentImageIdIndex?.() ?? 0
}
export function scrollTo(vp: any, i: number) {
  const n = vp.getImageIds().length
  vp.setImageIdIndex(Math.max(0, Math.min(n - 1, i)))
}

export function orientationLabels(vp: any) {
  const el = vp?.canvas || vp?.element?.querySelector('canvas')
  if (!el) return { top: '', bottom: '', left: '', right: '' }
  const w = el.clientWidth, h = el.clientHeight
  const c = vp.canvasToWorld([w / 2, h / 2])
  const r = vp.canvasToWorld([w / 2 + 60, h / 2])
  const u = vp.canvasToWorld([w / 2, h / 2 - 60])
  const lab = (a: number[], b: number[]) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const n = Math.hypot(...d) || 1
    const v = d.map((x) => x / n)
    const out: string[] = []
    const pairs: [number, string, string][] = [[0, 'L', 'R'], [1, 'P', 'A'], [2, 'S', 'I']]
    pairs.sort((p, q) => Math.abs(v[q[0]]) - Math.abs(v[p[0]]))
    for (const [i, pos, neg] of pairs) if (Math.abs(v[i]) > 0.25) out.push(v[i] > 0 ? pos : neg)
    return out.join('')
  }
  const right = lab(c, r), top = lab(c, u)
  const inv = (s: string) => s.split('').map((ch) => ({ L: 'R', R: 'L', A: 'P', P: 'A', S: 'I', I: 'S' } as any)[ch]).join('')
  return { right, left: inv(right), top, bottom: inv(top) }
}

export function viewportScreenshot(vp: any): string {
  const el: HTMLElement = vp.element
  const cv = el.querySelector('canvas') as HTMLCanvasElement
  const out = document.createElement('canvas')
  out.width = cv.width; out.height = cv.height
  const ctx = out.getContext('2d')!
  ctx.drawImage(cv, 0, 0)
  return out.toDataURL('image/png')
}
export async function viewportScreenshotWithAnnotations(vp: any): Promise<string> {
  const el: HTMLElement = vp.element
  const cv = el.querySelector('canvas') as HTMLCanvasElement
  const out = document.createElement('canvas')
  out.width = cv.width; out.height = cv.height
  const ctx = out.getContext('2d')!
  ctx.drawImage(cv, 0, 0)
  const svg = el.querySelector('svg.svg-layer') as SVGSVGElement | null
  if (svg) {
    try {
      const clone = svg.cloneNode(true) as SVGSVGElement
      clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
      clone.setAttribute('width', String(cv.clientWidth))
      clone.setAttribute('height', String(cv.clientHeight))
      const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(clone))
      const img = new Image()
      await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(); img.src = url })
      ctx.drawImage(img, 0, 0, cv.width, cv.height)
    } catch { /* annotations optional */ }
  }
  return out.toDataURL('image/png')
}

// ---------- cine ----------
const cineTimers = new Map<string, number>()
export function isCine(id: string) { return cineTimers.has(id) }
export function toggleCine(vpId: string, fps: number, onChange?: () => void) {
  if (cineTimers.has(vpId)) {
    clearInterval(cineTimers.get(vpId))
    cineTimers.delete(vpId)
    onChange?.()
    return false
  }
  const t = window.setInterval(() => {
    const vp = getVp(vpId)
    if (!vp) { clearInterval(t); cineTimers.delete(vpId); return }
    const n = vp.getImageIds?.().length || 0
    if (n < 2) return
    const i = vp.getCurrentImageIdIndex()
    vp.setImageIdIndex((i + 1) % n)
  }, Math.max(30, 1000 / fps))
  cineTimers.set(vpId, t)
  onChange?.()
  return true
}
export function stopAllCine() {
  cineTimers.forEach((t) => clearInterval(t))
  cineTimers.clear()
}

// ---------- annotations / measurements ----------
export interface MeasurementRow {
  uid: string
  tool: string
  text: string
  imageId?: string
  stats?: Record<string, number | string>
  annotation: any
}
export function describeStats(ann: any): { text: string; stats: Record<string, number | string> } {
  const cs0 = ann.data?.cachedStats || {}
  const key = Object.keys(cs0)[0]
  const s = key ? cs0[key] : {}
  const f = (v: any, d = 1) => (typeof v === 'number' && isFinite(v) ? v.toFixed(d) : undefined)
  const tool = ann.metadata?.toolName
  const out: Record<string, number | string> = {}
  const parts: string[] = []
  if (tool === 'Length' || tool === 'LineProfile') {
    if (f(s.length) !== undefined) { out['Length (mm)'] = +s.length.toFixed(2); parts.push(`${f(s.length)} mm`) }
  } else if (tool === 'Angle' || tool === 'CobbAngle') {
    const a = s.angle ?? s.arc1Angle
    if (f(a) !== undefined) { out['Angle (deg)'] = +a.toFixed(2); parts.push(`${f(a)}°`) }
    if (tool === 'CobbAngle' && f(s.arc2Angle) !== undefined) { out['Angle 2 (deg)'] = +s.arc2Angle.toFixed(2) }
  } else if (tool === 'Probe') {
    const pv = Array.isArray(s.value) ? s.value[0] : s.value
    if (f(pv) !== undefined) { out['Value'] = +pv.toFixed(1); parts.push(`${f(pv, 0)} ${s.modalityUnit || 'HU'}`) }
  } else if (tool === 'Label' || tool === 'ArrowAnnotate' || tool === 'Marker') {
    parts.push(ann.data?.text || ann.data?.label || '')
  } else {
    if (f(s.area) !== undefined) { out['Area (mm2)'] = +s.area.toFixed(2); parts.push(`A ${f(s.area)} mm²`) }
    if (f(s.mean) !== undefined) { out['Mean'] = +s.mean.toFixed(1); parts.push(`mean ${f(s.mean)}`) }
    if (f(s.min) !== undefined) out['Min'] = +s.min.toFixed(1)
    if (f(s.max) !== undefined) { out['Max'] = +s.max.toFixed(1); parts.push(`min ${f(s.min, 0)} / max ${f(s.max, 0)}`) }
    if (f(s.stdDev) !== undefined) { out['StdDev'] = +s.stdDev.toFixed(2); parts.push(`SD ${f(s.stdDev)}`) }
    if (f(s.perimeter) !== undefined) out['Perimeter (mm)'] = +s.perimeter.toFixed(2)
  }
  return { text: parts.join('  ') || 'n/a', stats: out }
}
export function listMeasurements(imageIds?: Set<string>): MeasurementRow[] {
  const all = T.annotation.state.getAllAnnotations() as any[]
  const rows: MeasurementRow[] = []
  for (const a of all) {
    const id = a.metadata?.referencedImageId
    if (imageIds && id && !imageIds.has(id)) continue
    const { text, stats } = describeStats(a)
    rows.push({ uid: a.annotationUID, tool: a.metadata?.toolName, text, imageId: id, stats, annotation: a })
  }
  return rows
}
export function deleteAnnotation(uid: string) {
  T.annotation.state.removeAnnotation(uid)
  refreshAnnotationViews()
  bumpMeasurements()
}
export function deleteSelectedAnnotations(): number {
  const sel: string[] = T.annotation.selection.getAnnotationsSelected?.() || []
  sel.forEach((u) => T.annotation.state.removeAnnotation(u))
  if (sel.length) { refreshAnnotationViews(); bumpMeasurements() }
  return sel.length
}
export function refreshAnnotationViews() {
  for (const eng of (cs as any).getRenderingEngines?.() || []) {
    const ids = eng.getViewports().map((v: any) => v.id)
    T.utilities.triggerAnnotationRenderForViewportIds(ids)
  }
}
export function hookAnnotationEvents() {
  const E = T.Enums.Events
  const h = () => bumpMeasurements()
  for (const ev of [E.ANNOTATION_COMPLETED, E.ANNOTATION_MODIFIED, E.ANNOTATION_REMOVED]) (cs as any).eventTarget.addEventListener(ev, h)
  window.addEventListener('keydown', (e) => {
    if ((e.key === 'Delete' || e.key === 'Backspace') && !(e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable]')) {
      if (deleteSelectedAnnotations()) e.preventDefault()
    }
  })
}

export function toCsv(rows: MeasurementRow[], meta: Record<string, string>): string {
  const keys = new Set<string>()
  rows.forEach((r) => Object.keys(r.stats || {}).forEach((k) => keys.add(k)))
  const cols = ['Tool', 'Result', 'Image', ...keys]
  const esc = (v: any) => '"' + String(v ?? '').replace(/"/g, '""') + '"'
  const head = Object.entries(meta).map(([k, v]) => `# ${k}: ${v}`).join('\n')
  const lines = rows.map((r) => [r.tool, r.text, r.imageId || '', ...[...keys].map((k) => r.stats?.[k] ?? '')].map(esc).join(','))
  return head + '\n' + cols.map(esc).join(',') + '\n' + lines.join('\n')
}

// Line-profile helper: samples pixel values along a Length annotation
export function lineProfile(ann: any): { dist: number[]; val: number[] } | null {
  const id = ann.metadata?.referencedImageId
  const img = id ? (cs as any).cache.getImage(id) : null
  if (!img) return null
  const [p0, p1] = ann.data.handles.points
  // find the stack viewport showing this image to convert world->index
  let vp: any = null
  for (const eng of (cs as any).getRenderingEngines()) for (const v of eng.getViewports()) if (v.getImageIds?.().includes(id)) vp = v
  const imageData = vp?.getImageData?.()
  if (!imageData) return null
  const a = imageData.imageData.worldToIndex(p0), b = imageData.imageData.worldToIndex(p1)
  const px = img.getPixelData(), cols = img.columns, rows = img.rows
  const slope = img.preScale?.scaled ? 1 : (img.slope ?? 1), icpt = img.preScale?.scaled ? 0 : (img.intercept ?? 0)
  const len = Math.hypot(b[0] - a[0], b[1] - a[1])
  const n = Math.max(2, Math.ceil(len))
  const dist: number[] = [], val: number[] = []
  const sp = img.columnPixelSpacing ?? 1
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1)
    const x = Math.round(a[0] + (b[0] - a[0]) * t), y = Math.round(a[1] + (b[1] - a[1]) * t)
    if (x < 0 || y < 0 || x >= cols || y >= rows) continue
    dist.push(t * len * sp)
    val.push(px[y * cols + x] * slope + icpt)
  }
  return { dist, val }
}
export { toast }

// ---------- live tool-group registry ----------
const live = new Map<string, GroupKind>()
export function registerLive(id: string, kind: GroupKind) { live.set(id, kind) }
export function unregisterLive(id: string) { live.delete(id) }
export function applyAllBindings() {
  for (const [id, kind] of live) {
    const g = T.ToolGroupManager.getToolGroup(id)
    if (!g) continue
    let primary = state.activeTool
    const def = TOOLS.find((t) => t.name === primary)
    if (!def || (def.group === 'mpr' && kind !== 'mpr')) primary = 'WindowLevel'
    if (kind === 'mpr' && !TOOLS.find((t) => t.name === primary)) primary = 'Crosshairs'
    applyBindings(g, kind, primary, state.prefs)
  }
}
