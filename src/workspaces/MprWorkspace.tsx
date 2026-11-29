import { useEffect, useMemo, useRef, useState } from 'react'
import { cornerstone as cs, csTools } from '../core/cs'
import { useApp, set, state, currentSeries, toast } from '../state/store'
import { checkVolumeSeries, ensureVolume, volumeIdFor } from '../core/volumeLoad'
import { createGroup, registerLive, unregisterLive, applyAllBindings, orientationLabels, getWL } from '../core/viewerCtl'
import { Icon } from '../ui/Icon'
import { patientLine } from './ImageViewing'

const C: any = cs
const T: any = csTools
const IDS = { a: 'mpr-axial', c: 'mpr-coronal', s: 'mpr-sagittal', v: 'mpr-3d' }
const ORTHO = [IDS.a, IDS.c, IDS.s]
const NAMES: Record<string, string> = { [IDS.a]: 'AXIAL', [IDS.c]: 'CORONAL', [IDS.s]: 'SAGITTAL', [IDS.v]: '3D VRT' }
const COLORS: Record<string, string> = { [IDS.a]: 'rgb(200,50,90)', [IDS.c]: 'rgb(210,170,40)', [IDS.s]: 'rgb(60,190,90)' }
export const ENGINE_ID = 'rv-mpr-engine'
const GROUP = 'rv-mpr-group', GROUP3D = 'rv-mpr3d-group'

type SlabMode = 'thin' | 'avg' | 'mip' | 'minip'
export interface VrtParams { preset: string; opacity: number; shift: number; color: string; shade: boolean }

export function parsePreset(p: any) {
  const num = (s: string) => s.split(' ').slice(1).map(parseFloat)
  return { op: num(p.scalarOpacity), ct: num(p.colorTransfer) }
}
export function buildPreset(base: any, vp: VrtParams) {
  const { op, ct } = parsePreset(base)
  const op2: number[] = []
  for (let i = 0; i < op.length; i += 2) op2.push(op[i] + vp.shift, Math.min(1, op[i + 1] * vp.opacity))
  let ct2: number[] = []
  const xs: number[] = []
  for (let i = 0; i < ct.length; i += 4) xs.push(ct[i] + vp.shift)
  if (vp.color === 'preset') {
    for (let i = 0; i < ct.length; i += 4) ct2.push(ct[i] + vp.shift, ct[i + 1], ct[i + 2], ct[i + 3])
  } else {
    const lo = xs[0], hi = xs[xs.length - 1]
    const ramps: Record<string, number[][]> = {
      gray: [[0, 0, 0, 0], [1, 1, 1, 1]],
      hot: [[0, 0.1, 0, 0], [0.45, 0.85, 0.15, 0.05], [0.7, 1, 0.75, 0.2], [1, 1, 1, 0.9]],
      bone: [[0, 0.1, 0.08, 0.06], [0.55, 0.85, 0.78, 0.62], [1, 1, 0.98, 0.92]],
      cool: [[0, 0, 0, 0.2], [0.5, 0.1, 0.55, 0.9], [1, 0.8, 1, 1]],
    }
    const r = ramps[vp.color] || ramps.gray
    for (const [t, rr, g, b] of r) ct2.push(lo + (hi - lo) * t, rr, g, b)
  }
  return {
    ...base,
    scalarOpacity: `${op2.length} ${op2.join(' ')}`,
    colorTransfer: `${ct2.length} ${ct2.join(' ')}`,
    shade: vp.shade ? '1' : '0',
  }
}

export function MprWorkspace({ mode }: { mode: 'mpr' | 'mip' }) {
  const serUID = useApp((s) => s.currentSeriesUID)
  const prefs = useApp((s) => s.prefs)
  const activeVp = useApp((s) => s.activeVpId)
  const series = serUID ? state.lib.series[serUID] : currentSeries()
  const check = useMemo(() => checkVolumeSeries(series), [series])
  const els = useRef<Record<string, HTMLDivElement | null>>({})
  const [engine, setEngine] = useState<any>(null)
  const [ready, setReady] = useState(false)
  const [err, setErr] = useState('')
  const [layout, setLayout] = useState<'2x2' | '1+3' | '1x4'>('2x2')
  const [maxVp, setMaxVp] = useState<string | null>(null)
  const [slab, setSlab] = useState<{ mode: SlabMode; mm: number; target: 'all' | 'active' }>({ mode: mode === 'mip' ? 'mip' : 'thin', mm: mode === 'mip' ? 20 : 1, target: 'all' })
  const [vrt, setVrt] = useState<VrtParams>({ preset: 'CT-Bone', opacity: 1, shift: 0, color: 'preset', shade: true })
  const [tick, setTick] = useState(0)

  // ----- build engine + volume -----
  useEffect(() => {
    if (!check.ok || !series) return
    let dead = false
    let eng: any = null
    ;(async () => {
      try {
        set({ busy: { label: 'Loading volume...' } })
        const vol = await ensureVolume(series)
        if (dead) return
        const volumeId = volumeIdFor(series)
        eng = new C.RenderingEngine(ENGINE_ID)
        createGroup(GROUP, 'mpr'); registerLive(GROUP, 'mpr')
        createGroup(GROUP3D, '3d'); registerLive(GROUP3D, '3d')
        const O = C.Enums.OrientationAxis
        eng.setViewports([
          { viewportId: IDS.a, type: C.Enums.ViewportType.ORTHOGRAPHIC, element: els.current[IDS.a]!, defaultOptions: { orientation: O.AXIAL, background: [0, 0, 0] } },
          { viewportId: IDS.c, type: C.Enums.ViewportType.ORTHOGRAPHIC, element: els.current[IDS.c]!, defaultOptions: { orientation: O.CORONAL, background: [0, 0, 0] } },
          { viewportId: IDS.s, type: C.Enums.ViewportType.ORTHOGRAPHIC, element: els.current[IDS.s]!, defaultOptions: { orientation: O.SAGITTAL, background: [0, 0, 0] } },
          { viewportId: IDS.v, type: C.Enums.ViewportType.VOLUME_3D, element: els.current[IDS.v]!, defaultOptions: { background: [0.02, 0.03, 0.08] } },
        ])
        const g = T.ToolGroupManager.getToolGroup(GROUP), g3 = T.ToolGroupManager.getToolGroup(GROUP3D)
        for (const id of ORTHO) g.addViewport(id, ENGINE_ID)
        g3.addViewport(IDS.v, ENGINE_ID)
        try {
          g.setToolConfiguration(T.CrosshairsTool.toolName, {
            getReferenceLineColor: (id: string) => COLORS[id] || '#fff',
            getReferenceLineControllable: () => true,
            getReferenceLineDraggableRotatable: () => true,
            getReferenceLineSlabThicknessControlsOn: () => false,
          })
        } catch (e) { console.warn(e) }
        await C.setVolumesForViewports(eng, [{ volumeId }], ORTHO)
        await C.setVolumesForViewports(eng, [{ volumeId }], [IDS.v])
        applyVrt(eng, vrt)
        if (!['Crosshairs'].includes(state.activeTool)) set({ activeTool: 'Crosshairs' })
        applyAllBindings()
        eng.renderViewports([...ORTHO, IDS.v])
        applySlab(eng, slab, IDS.a)
        set({ activeVpId: IDS.a, busy: null })
        ;(window as any).__mprEngine = eng
        setEngine(eng)
        setReady(true)
      } catch (e: any) {
        console.error(e)
        set({ busy: null })
        setErr('Could not build the volume: ' + (e?.message || e))
      }
    })()
    return () => {
      dead = true
      set({ busy: null })
      try { eng?.destroy() } catch { /* */ }
      for (const id of [GROUP, GROUP3D]) { try { T.ToolGroupManager.destroyToolGroup(id) } catch { /* */ } unregisterLive(id) }
    }
  }, [series?.uid])

  // resize when layout / maximize changes
  useEffect(() => { if (engine) setTimeout(() => { try { engine.resize(true, true) } catch { /* */ } }, 60) }, [layout, maxVp, engine])
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!box.current || !engine) return
    const ro = new ResizeObserver(() => { try { engine.resize(true, false) } catch { /* */ } })
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [engine])

  // overlay data
  const [ov, setOv] = useState<Record<string, any>>({})
  useEffect(() => {
    if (!engine) return
    const E = C.Enums.Events
    const hs: [HTMLElement, any][] = []
    let raf = 0
    const upd = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const o: Record<string, any> = {}
        for (const id of ORTHO) {
          const vp = engine.getViewport(id)
          if (!vp) continue
          try {
            const cam = vp.getCamera()
            const n = cam.viewPlaneNormal, f = cam.focalPoint
            o[id] = { wl: getWL(vp), pos: n[0] * f[0] + n[1] * f[1] + n[2] * f[2], idx: vp.getSliceIndex?.(), n: vp.getNumberOfSlices?.(), lab: orientationLabels(vp), slab: vp.getSlabThickness?.() }
          } catch { /* */ }
        }
        setOv(o)
      })
    }
    for (const id of ORTHO) {
      const vp = engine.getViewport(id)
      if (!vp) continue
      for (const ev of [E.CAMERA_MODIFIED, E.VOI_MODIFIED, E.IMAGE_RENDERED]) { vp.element.addEventListener(ev, upd); hs.push([vp.element, upd]) }
    }
    upd()
    return () => { cancelAnimationFrame(raf); hs.forEach(([el]) => { for (const ev of [E.CAMERA_MODIFIED, E.VOI_MODIFIED, E.IMAGE_RENDERED]) el.removeEventListener(ev, upd) }) }
  }, [engine, tick])

  // slab apply
  useEffect(() => { if (engine && ready) applySlab(engine, slab, state.activeVpId || IDS.a) }, [slab, activeVp, engine, ready])
  useEffect(() => { if (engine && ready) applyVrt(engine, vrt) }, [vrt, engine, ready])

  if (!check.ok) return <Unavailable reason={check.reason || ''} />
  const gridStyle: any = layout === '2x2'
    ? { gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr', gridTemplateAreas: '"a c" "s v"' }
    : layout === '1+3'
      ? { gridTemplateColumns: '2fr 1fr', gridTemplateRows: '1fr 1fr 1fr', gridTemplateAreas: '"a c" "a s" "a v"' }
      : { gridTemplateColumns: 'repeat(4,1fr)', gridTemplateRows: '1fr', gridTemplateAreas: '"a c s v"' }
  if (maxVp) { gridStyle.gridTemplateColumns = '1fr'; gridStyle.gridTemplateRows = '1fr'; gridStyle.gridTemplateAreas = '"x"' }
  const area = (id: string) => (maxVp ? (maxVp === id ? 'x' : undefined) : ({ [IDS.a]: 'a', [IDS.c]: 'c', [IDS.s]: 's', [IDS.v]: 'v' } as any)[id])
  const pl = patientLine()
  const resetAll = () => {
    if (!engine) return
    setMaxVp(null); setLayout('2x2')
    const O = C.Enums.OrientationAxis
    const def: any = { [IDS.a]: O.AXIAL, [IDS.c]: O.CORONAL, [IDS.s]: O.SAGITTAL }
    for (const id of ORTHO) { const vp = engine.getViewport(id); vp.setOrientation(def[id]); vp.resetCamera(); vp.resetProperties?.() }
    engine.getViewport(IDS.v).resetCamera()
    setSlab({ mode: mode === 'mip' ? 'mip' : 'thin', mm: mode === 'mip' ? 20 : 1, target: 'all' })
    setVrt({ preset: 'CT-Bone', opacity: 1, shift: 0, color: 'preset', shade: true })
    try { T.ToolGroupManager.getToolGroup(GROUP).getToolInstance(T.CrosshairsTool.toolName).resetCrosshairs() } catch { /* */ }
    engine.renderViewports([...ORTHO, IDS.v])
    setTick((t) => t + 1)
    toast('MPR layout reset', 'ok')
  }
  const act = state.activeVpId || IDS.a
  const actIsOrtho = ORTHO.includes(act)
  const setOrient = (o: string) => {
    const vp = engine?.getViewport(act); if (!vp || !actIsOrtho) return
    vp.setOrientation(o); vp.resetCamera(); vp.render(); setTick((t) => t + 1)
  }
  const view3d = (n: number[], up: number[]) => { const vp = engine.getViewport(IDS.v); vp.setCamera({ viewPlaneNormal: n, viewUp: up }); vp.resetCamera(); vp.render() }

  return (
    <div style={{ flex: 1, display: 'flex', minWidth: 0 }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <div className="toolbar" style={{ background: '#070c1b' }}>
          <b style={{ color: 'var(--acc2)' }}>Projection</b>
          <select value={slab.mode} onChange={(e) => { const m = e.target.value as SlabMode; setSlab((s) => ({ ...s, mode: m, mm: m === 'thin' ? 1 : s.mm <= 1 ? 15 : s.mm })) }} title="Slab projection method">
            <option value="thin">MPR (thin)</option><option value="avg">Thick MPR / Average (AvgIP)</option><option value="mip">MIP (maximum)</option><option value="minip">MinIP (minimum)</option>
          </select>
          <span className="dim">Thickness</span>
          <input type="range" min={1} max={100} value={slab.mm} disabled={slab.mode === 'thin'} onChange={(e) => setSlab((s) => ({ ...s, mm: +e.target.value }))} style={{ width: 110 }} />
          <span style={{ width: 44 }}>{slab.mode === 'thin' ? 'thin' : slab.mm + ' mm'}</span>
          <select value={slab.target} onChange={(e) => setSlab((s) => ({ ...s, target: e.target.value as any }))} title="Apply projection to"><option value="all">All 3 planes</option><option value="active">Active plane only</option></select>
          <span className="sep" />
          <span className="dim">Orientation (active plane)</span>
          <select disabled={!actIsOrtho} value="" onChange={(e) => setOrient(e.target.value)}>
            <option value="">{actIsOrtho ? NAMES[act].toLowerCase() : 'n/a'}</option><option value="axial">axial</option><option value="coronal">coronal</option><option value="sagittal">sagittal</option>
          </select>
          <span className="sep" />
          <select value={layout} onChange={(e) => { setLayout(e.target.value as any); setMaxVp(null) }} title="MPR layout"><option value="2x2">Layout 2x2</option><option value="1+3">Layout 1 + 3</option><option value="1x4">Layout 1 x 4</option></select>
          <button className="btn sm" onClick={resetAll}><Icon name="refresh-ccw" size={12} />Reset MPR</button>
        </div>
        <div ref={box} style={{ flex: 1, display: 'grid', gap: 2, background: '#0a1226', minHeight: 0, ...gridStyle }}>
          {[IDS.a, IDS.c, IDS.s, IDS.v].map((id) => {
            const o = ov[id] || {}
            return (
              <div key={id} className={'vp' + (activeVp === id ? ' active' : '')} style={{ gridArea: area(id), display: area(id) ? 'block' : 'none' }} onMouseDown={() => set({ activeVpId: id })}>
                <div ref={(el) => { els.current[id] = el }} className="cv" onContextMenu={(e) => e.preventDefault()} />
                {prefs.showOverlay && (
                  <>
                    <div className="ov tl">{pl.join('\n')}</div>
                    <div className="ov tr" style={{ color: COLORS[id] || '#7fd1ff', fontWeight: 700 }}>{NAMES[id]}</div>
                    {id !== IDS.v && <div className="ov bl">{[o.wl ? `W ${Math.round(o.wl.ww)}  L ${Math.round(o.wl.wc)}` : '', o.pos !== undefined ? `Pos ${o.pos.toFixed(1)} mm` : '', o.slab > 1.01 ? `${slabLabel(slab.mode)} ${o.slab.toFixed(0)} mm` : ''].filter(Boolean).join('\n')}</div>}
                    {id !== IDS.v && <div className="ov br">{o.idx !== undefined ? `Slice ${o.idx + 1}/${o.n}` : ''}</div>}
                    {id !== IDS.v && o.lab && (<><div className="ori t">{o.lab.top}</div><div className="ori b">{o.lab.bottom}</div><div className="ori l">{o.lab.left}</div><div className="ori r">{o.lab.right}</div></>)}
                  </>
                )}
                <button className="ib" style={{ position: 'absolute', right: 4, top: 22, background: '#0008', zIndex: 3 }} title={maxVp ? 'Restore layout' : 'Fullscreen viewport'} onClick={(e) => { e.stopPropagation(); setMaxVp(maxVp ? null : id); set({ activeVpId: id }) }}>
                  <Icon name={maxVp ? 'minimize-2' : 'maximize-2'} size={13} />
                </button>
              </div>
            )
          })}
          {!ready && !err && <div style={{ position: 'absolute', inset: 0 }} />}
          {err && <div style={{ position: 'absolute', inset: 0, padding: 30, color: '#ff6b6b' }}>{err}</div>}
        </div>
      </div>
      <div className="sidepanel right" style={{ width: 236 }}>
        <VrtPanel vrt={vrt} setVrt={setVrt} onView={view3d} onReset={() => { engine?.getViewport(IDS.v).resetCamera(); engine?.getViewport(IDS.v).render() }} />
        <div className="sect"><div className="h">MPR help</div><div className="b dim" style={{ fontSize: 11 }}>
          Crosshairs: left-drag the centre to move the point; drag a line to move a plane; drag line ends to rotate. Wheel scrolls the active plane. 3D: left-drag rotates, right-drag zooms, middle-drag pans.
        </div></div>
      </div>
    </div>
  )
}
const slabLabel = (m: SlabMode) => ({ thin: 'MPR', avg: 'AvgIP', mip: 'MIP', minip: 'MinIP' }[m])

function applySlab(eng: any, slab: { mode: SlabMode; mm: number; target: 'all' | 'active' }, activeId: string) {
  const B = C.Enums.BlendModes
  const targets = slab.target === 'all' || !ORTHO.includes(activeId) ? ORTHO : [activeId]
  for (const id of ORTHO) {
    const vp = eng.getViewport(id)
    if (!vp) continue
    const on = targets.includes(id)
    const mode = on ? slab.mode : 'thin'
    const bm = mode === 'mip' ? B.MAXIMUM_INTENSITY_BLEND : mode === 'minip' ? B.MINIMUM_INTENSITY_BLEND : mode === 'avg' ? B.AVERAGE_INTENSITY_BLEND : B.COMPOSITE
    try {
      vp.setBlendMode(bm)
      vp.setSlabThickness(mode === 'thin' ? 0.1 : Math.max(1, slab.mm))
      vp.render()
    } catch (e) { console.warn('slab', e) }
  }
}
function applyVrt(eng: any, p: VrtParams) {
  const vp = eng.getViewport(IDS.v)
  if (!vp) return
  try {
    const presets: any[] = C.CONSTANTS.VIEWPORT_PRESETS
    const base = presets.find((x) => x.name === p.preset) || presets[0]
    const mod = buildPreset(base, p)
    const actor = vp.getDefaultActor().actor
    C.utilities.applyPreset(actor, mod)
    vp.render()
  } catch (e) { console.warn('vrt', e) }
}
export const VRT_PRESETS: [string, string][] = [
  ['CT-Bone', 'Bone'], ['CT-Soft-Tissue', 'Soft tissue'], ['CT-Chest-Vessels', 'Chest vessels'], ['CT-Chest-Contrast-Enhanced', 'Chest contrast'],
  ['CT-Pulmonary-Arteries', 'Pulmonary arteries'], ['CT-AAA', 'Aorta (AAA)'], ['CT-Lung', 'Lung'], ['CT-MIP', 'MIP-like'], ['CT-Muscle', 'Muscle'], ['CT-Fat', 'Fat'], ['CT-Air', 'Air'], ['CT-Cardiac', 'Cardiac'],
]
function VrtPanel({ vrt, setVrt, onView, onReset }: { vrt: VrtParams; setVrt: (v: VrtParams) => void; onView: (n: number[], up: number[]) => void; onReset: () => void }) {
  return (
    <div className="sect">
      <div className="h">3D Volume Rendering</div>
      <div className="b">
        <label className="f">Preset
          <select value={vrt.preset} onChange={(e) => setVrt({ ...vrt, preset: e.target.value, opacity: 1, shift: 0 })}>
            {VRT_PRESETS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
          </select>
        </label>
        <div className="row"><button className="btn sm" onClick={() => setVrt({ ...vrt, preset: 'CT-Bone', opacity: 1, shift: 0, color: 'preset' })}>Bone</button><button className="btn sm" onClick={() => setVrt({ ...vrt, preset: 'CT-Soft-Tissue', opacity: 1, shift: 0, color: 'preset' })}>Soft tissue</button></div>
        <label className="f">Opacity ×{vrt.opacity.toFixed(2)}<input type="range" min={0.1} max={2} step={0.05} value={vrt.opacity} onChange={(e) => setVrt({ ...vrt, opacity: +e.target.value })} /></label>
        <label className="f">Threshold shift {vrt.shift} HU<input type="range" min={-500} max={500} step={10} value={vrt.shift} onChange={(e) => setVrt({ ...vrt, shift: +e.target.value })} /></label>
        <label className="f">Color map
          <select value={vrt.color} onChange={(e) => setVrt({ ...vrt, color: e.target.value })}>
            <option value="preset">Preset colors</option><option value="gray">Grayscale</option><option value="hot">Hot</option><option value="bone">Bone ivory</option><option value="cool">Cool blue</option>
          </select>
        </label>
        <label className="row"><input type="checkbox" checked={vrt.shade} onChange={(e) => setVrt({ ...vrt, shade: e.target.checked })} />Shading</label>
        <div className="dim">View</div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <button className="btn sm" onClick={() => onView([0, -1, 0], [0, 0, 1])}>Ant</button>
          <button className="btn sm" onClick={() => onView([0, 1, 0], [0, 0, 1])}>Post</button>
          <button className="btn sm" onClick={() => onView([-1, 0, 0], [0, 0, 1])}>Right</button>
          <button className="btn sm" onClick={() => onView([1, 0, 0], [0, 0, 1])}>Left</button>
          <button className="btn sm" onClick={() => onView([0, 0, 1], [0, -1, 0])}>Sup</button>
          <button className="btn sm" onClick={() => onView([0, 0, -1], [0, -1, 0])}>Inf</button>
        </div>
        <button className="btn sm" onClick={onReset}><Icon name="refresh-ccw" size={12} />Reset camera</button>
      </div>
    </div>
  )
}

function Unavailable({ reason }: { reason: string }) {
  return (
    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 8, padding: 30, textAlign: 'center' }}>
      <Icon name="box" size={36} />
      <b>MPR / 3D is not available for this series</b>
      <div className="dim" style={{ maxWidth: 440 }}>{reason}</div>
      <div className="dim">Choose a volumetric CT series in the Series panel, or use a Stack layout.</div>
    </div>
  )
}
