import { useEffect, useMemo, useRef, useState } from 'react'
import { useApp, set, state, currentStudy, currentPatient, patientName, fmtDate, ageFrom, openStudy, toast, Series } from '../state/store'
import { TOOLS, applyAllBindings, getVp, getWL, setWL, rotate90, flip, invert, fitView, resetView, actualSize, toggleCine, stopAllCine, viewportScreenshotWithAnnotations, setReferenceLines, isCine } from '../core/viewerCtl'
import { restoreMeasurements } from '../core/measurements'
import { Icon } from '../ui/Icon'
import { Thumb } from '../ui/Thumbs'
import { MeasurementsPanel } from '../ui/MeasurementsPanel'
import { StackVp } from '../ui/StackVp'
import { useEngine } from '../ui/useEngine'
import { download, dataUrlToBlob, safe } from '../core/files'
import { MprWorkspace } from './MprWorkspace'
import { CompareWorkspace } from './CompareWorkspace'
import { csTools } from '../core/cs'

export const LAYOUTS = [
  { id: 'stack1', label: 'Stack 1x1', icon: 'square' },
  { id: 'stack2', label: 'Stack 2x1', icon: 'columns-2' },
  { id: 'stack4', label: 'Stack 2x2', icon: 'layout-grid' },
  { id: 'stack6', label: 'Stack 3x2', icon: 'layout-grid' },
  { id: 'stack16', label: 'Stack 4x4', icon: 'grid-3x3' },
  { id: 'mpr', label: 'MPR + VRT', icon: 'layout-dashboard' },
  { id: 'mip', label: 'MPR MIP', icon: 'sun-medium' },
  { id: 'compare', label: 'Follow-up 2TP', icon: 'git-compare' },
  { id: 'vessel', label: 'Vessel', icon: 'activity' },
  { id: 'mprcmp', label: 'MPR Compare (planned)', icon: 'columns-3' },
]
const WL_PRESETS: [string, number, number][] = [
  ['Soft tissue', 400, 40], ['Lung', 1500, -600], ['Bone', 2000, 300], ['Brain', 80, 40], ['Liver', 150, 60], ['Angio', 600, 200], ['Mediastinum', 350, 50],
]

export function patientLine() {
  const p = currentPatient(), s = currentStudy()
  if (!p || !s) return []
  return [patientName(p.name), `${p.id}  ${p.sex}  ${ageFrom(p.dob, s.date)}`, `${fmtDate(s.date)}  ${s.desc}`]
}

export function ImageViewing() {
  const layout = useApp((s) => s.layout)
  const studyUID = useApp((s) => s.currentStudyUID)
  const serUID = useApp((s) => s.currentSeriesUID)
  const lib = useApp((s) => s.lib)
  const activeTool = useApp((s) => s.activeTool)
  const prefs = useApp((s) => s.prefs)
  const activeVp = useApp((s) => s.activeVpId)
  const syncScroll = useApp((s) => s.syncScroll)
  const refLines = useApp((s) => s.refLines)
  const study = studyUID ? lib.studies[studyUID] : undefined
  const seriesList = useMemo(() => (study ? study.seriesUIDs.map((u) => lib.series[u]).filter(Boolean).sort((a, b) => a.number - b.number) : []), [study, lib])
  const [, force] = useState(0)

  useEffect(() => { applyAllBindings() }, [activeTool, prefs.mouseLeft, prefs.mouseRight, prefs.mouseMiddle, prefs.mouseWheel, layout])
  useEffect(() => { if (studyUID) restoreMeasurements(studyUID) }, [studyUID])
  useEffect(() => () => stopAllCine(), [])
  useEffect(() => { stopAllCine(); set({ cine: false }) }, [layout, studyUID])

  if (!study) return <Empty />
  const vp = activeVp ? getVp(activeVp) : null
  const act = (fn: (v: any) => void) => () => { const v = activeVp && getVp(activeVp); if (v) fn(v); else toast('Click a viewport first', 'info') }
  const isMprLayout = layout === 'mpr' || layout === 'mip'
  const pickTool = (name: string) => {
    set({ activeTool: name })
    setTimeout(applyAllBindings, 0)
  }
  const shot = async () => {
    const v = activeVp && getVp(activeVp)
    if (!v) return toast('Click a viewport first', 'info')
    v.render()
    const u = await viewportScreenshotWithAnnotations(v)
    const name = `radview-${safe(patientName(currentPatient()?.name || ''))}-${Date.now()}.png`
    set({ captures: [...state.captures, { id: Date.now(), name, dataUrl: u, studyUID: studyUID! }] })
    download(dataUrlToBlob(u), name)
    toast('Screenshot saved (also added to Export list)', 'ok')
  }
  const hideG = useApp((x) => x.hideGraphics)
  const goProc = (t: string) => set({ procTab: t, workflow: 'processing' })
  const toggleGraphics = () => {
    const next = !state.hideGraphics
    try {
      const ann = (csTools as any).annotation
      for (const a of ann.state.getAllAnnotations()) ann.visibility.setAnnotationVisibility(a.annotationUID, !next)
      for (const eng of (window as any).__cs.getRenderingEngines()) eng.render()
    } catch { /* ignore */ }
    set({ hideGraphics: next })
  }
  const cineOn = activeVp ? isCine(activeVp) : false
  void force; void vp

  return (
    <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
      <div className="sidepanel">
        <div className="sect">
          <div className="h">Viewing</div>
          <div className="layoutgrid">
            {LAYOUTS.map((l) => (
              <button key={l.id} className={'tool' + (layout === l.id ? ' on' : '')} disabled={l.id === 'mprcmp'} style={l.id === 'mprcmp' ? { opacity: 0.45 } : undefined} onClick={() => (l.id === 'vessel' ? goProc('cpr') : set({ layout: l.id }))} title={l.id === 'mprcmp' ? 'Planned, not available yet' : l.id === 'compare' ? 'Compare two time points of the same patient (follow-up)' : l.label}>
                <Icon name={l.icon} size={20} /><span>{l.label}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="sect">
          <div className="h">Basic tools</div>
          <div className="toolgrid">
            {TOOLS.filter((t) => t.group === 'basic' || (t.group === 'mpr' && isMprLayout)).map((t) => (
              <button key={t.name} className={'tool' + (activeTool === t.name ? ' on' : '')} title={t.label + (t.hint ? ' - ' + t.hint : '')} onClick={() => pickTool(t.name)}>
                <Icon name={t.icon} size={18} /><span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="sect">
          <div className="h">Measurements</div>
          <div className="toolgrid">
            {TOOLS.filter((t) => t.group === 'measure').map((t) => (
              <button key={t.name} className={'tool' + (activeTool === t.name ? ' on' : '')} title={t.label + (t.hint ? ' - ' + t.hint : '')} onClick={() => pickTool(t.name)}>
                <Icon name={t.icon} size={18} /><span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="sect">
          <div className="h">Annotations</div>
          <div className="toolgrid">
            {TOOLS.filter((t) => t.group === 'annot').map((t) => (
              <button key={t.name} className={'tool' + (activeTool === t.name ? ' on' : '')} title={t.label} onClick={() => pickTool(t.name)}>
                <Icon name={t.icon} size={18} /><span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="sect">
          <div className="h">Favorite tools</div>
          <div className="toolgrid">
            <button className="tool" title="Distance line" onClick={() => pickTool('Length')}><Icon name="ruler" size={18} /><span>Distance</span></button>
            <button className="tool" title="Circle ROI" onClick={() => pickTool('CircleROI')}><Icon name="circle" size={18} /><span>ROI circle</span></button>
            <button className="tool" title="Parallel ranges (Advanced Processing)" onClick={() => goProc('par')}><Icon name="layers" size={18} /><span>Parallel ranges</span></button>
            <button className="tool" title="Snapshot of the active viewport" onClick={shot}><Icon name="camera" size={18} /><span>Snapshot</span></button>
            <button className="tool" title="Export images (Export workspace)" onClick={() => set({ workflow: 'export' })}><Icon name="share" size={18} /><span>Export image</span></button>
            <button className="tool" title="ROI with HU threshold: segmentation by HU range" onClick={() => goProc('seg')}><Icon name="pipette" size={18} /><span>ROI HU threshold</span></button>
            <button className={'tool' + (hideG ? ' on' : '')} title="Hide / show all measurements and annotations" onClick={toggleGraphics}><Icon name="eye-off" size={18} /><span>Hide graphics</span></button>
            <button className={'tool' + (refLines ? ' on' : '')} title="Toggle reference lines" onClick={() => set({ refLines: !refLines })}><Icon name="minus" size={18} /><span>Hide lines</span></button>
            <button className={'tool' + (prefs.showOverlay ? ' on' : '')} title="Full text overlay on / off" onClick={() => set({ prefs: { ...prefs, showOverlay: !prefs.showOverlay } })}><Icon name="text" size={18} /><span>Full text</span></button>
            <button className="tool" title="Bone removal (Advanced Processing)" onClick={() => goProc('bone')}><Icon name="bone" size={18} /><span>Remove bones</span></button>
            <button className="tool" title="Define vessels: centerline and curved MPR" onClick={() => goProc('cpr')}><Icon name="activity" size={18} /><span>Define vessels</span></button>
            <button className="tool" title="Region growing segmentation" onClick={() => goProc('seg')}><Icon name="sprout" size={18} /><span>Region growing</span></button>
            {([['Diameter (long/short axis)', 'ruler-dimension-line'], ['Remove table', 'bed'], ['Neuro subtraction angiography', 'brain'], ['Endoscopic (fly-through) view', 'scan-eye'], ['Visual alignment (registration)', 'align-center']] as [string, string][]).map(([t, ic]) => (
              <button key={t} className="tool" disabled title={t + ' - planned, not available yet'} style={{ opacity: 0.45 }}><Icon name={ic} size={18} /><span>{t.split(' (')[0]}<br />(planned)</span></button>
            ))}
          </div>
        </div>
        <div className="dim" style={{ fontSize: 10, padding: 4 }}>
          Mouse: left = {labelOf(activeTool)}, right = {labelOf(prefs.mouseRight)}, middle = {labelOf(prefs.mouseMiddle)}, wheel = {labelOf(prefs.mouseWheel)}. Change in Settings.
        </div>
      </div>

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
        <div className="toolbar">
          <button className="ib" title="Rotate 90° left" onClick={act((v) => rotate90(v, -1))}><Icon name="rotate-ccw" /></button>
          <button className="ib" title="Rotate 90° right" onClick={act((v) => rotate90(v, 1))}><Icon name="rotate-cw" /></button>
          <button className="ib" title="Flip horizontal" onClick={act((v) => flip(v, 'h'))}><Icon name="flip-horizontal-2" /></button>
          <button className="ib" title="Flip vertical" onClick={act((v) => flip(v, 'v'))}><Icon name="flip-vertical-2" /></button>
          <button className="ib" title="Invert image" onClick={act(invert)}><Icon name="contrast" /></button>
          <span className="sep" />
          <button className="ib" title="Fit image to window" onClick={act(fitView)}><Icon name="maximize" /></button>
          <button className="ib" title="Actual size (1 image pixel = 1 screen pixel)" onClick={act(actualSize)}><Icon name="scan" /></button>
          <button className="ib" title="Reset view (zoom, pan, rotation, W/L, invert)" onClick={act(resetView)}><Icon name="refresh-ccw" /></button>
          <span className="sep" />
          <select title="Window/Level preset" value="" onChange={(e) => { const p = WL_PRESETS.find((x) => x[0] === e.target.value); if (p) act((v) => setWL(v, p[1], p[2]))() }}>
            <option value="">W/L presets</option>
            {WL_PRESETS.map((p) => <option key={p[0]} value={p[0]}>{p[0]} ({p[1]}/{p[2]})</option>)}
          </select>
          <span className="sep" />
          {!isMprLayout && layout !== 'compare' && (
            <>
              <button className={'ib' + (cineOn ? ' on' : '')} title={cineOn ? 'Stop cine' : 'Cine playback'} onClick={() => { if (!activeVp) return toast('Click a viewport first'); toggleCine(activeVp, prefs.cineFps, () => { set({ cine: !state.cine }); force((n) => n + 1) }) }}><Icon name={cineOn ? 'pause' : 'play'} /></button>
              <select title="Cine speed" value={prefs.cineFps} onChange={(e) => set({ prefs: { ...prefs, cineFps: +e.target.value } })}>
                {[4, 8, 12, 20, 30].map((f) => <option key={f} value={f}>{f} fps</option>)}
              </select>
              <span className="sep" />
              <button className={'ib' + (syncScroll ? ' on' : '')} title="Synchronize scrolling between viewports" onClick={() => set({ syncScroll: !syncScroll })}><Icon name="link" /></button>
              <button className={'ib' + (refLines ? ' on' : '')} title="Reference lines (between non-parallel viewports)" onClick={() => set({ refLines: !refLines })}><Icon name="grid-3x3" /></button>
            </>
          )}
          <button className={'ib' + (prefs.showOverlay ? ' on' : '')} title="Toggle image overlay text" onClick={() => set({ prefs: { ...prefs, showOverlay: !prefs.showOverlay } })}><Icon name="info" /></button>
          <button className="ib" title="Screenshot (PNG with annotations)" onClick={shot}><Icon name="camera" /></button>
          <div className="spacer" />
          <span className="dim">{patientName(currentPatient()?.name || '')} · {study.desc}</span>
        </div>
        <div style={{ flex: 1, minHeight: 0, display: 'flex' }}>
          {layout.startsWith('stack') && <StackLayout key={layout} layout={layout} seriesList={seriesList} />}
          {isMprLayout && <MprWorkspace key={'mpr-' + serUID + layout} mode={layout as 'mpr' | 'mip'} />}
          {layout === 'compare' && <CompareWorkspace />}
        </div>
      </div>

      <div className="sidepanel right">
        <div className="sect">
          <div className="h">Series <span className="dim">{study.desc}</span></div>
          <div className="thumbs" style={{ padding: 6 }}>
            {seriesList.map((se) => (
              <Thumb key={se.uid} series={se} sel={serUID === se.uid} onClick={() => { (window as any).__assignSeries?.(se.uid); set({ currentSeriesUID: se.uid }) }} />
            ))}
          </div>
        </div>
        <MeasurementsPanel />
      </div>
    </div>
  )
}
function labelOf(n: string) { return TOOLS.find((t) => t.name === n)?.label || n }

function Empty() {
  return (
    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 10 }} className="dim">
      <Icon name="scan-line" size={40} />
      <div>No study is open. Select a study in the Patient Browser first.</div>
      <button className="btn pri" onClick={() => set({ workflow: 'browser' })}>Go to Patient Browser</button>
    </div>
  )
}

function StackLayout({ layout, seriesList }: { layout: string; seriesList: Series[] }) {
  const n = ({ stack1: 1, stack2: 2, stack4: 4, stack6: 6, stack16: 16 } as Record<string, number>)[layout] || 4
  const groupId = 'rv-stack-group'
  const engine = useEngine('rv-stack-engine', [{ id: groupId, kind: 'stack' }])
  const prefs = useApp((s) => s.prefs)
  const serUID = useApp((s) => s.currentSeriesUID)
  const activeVp = useApp((s) => s.activeVpId)
  const syncScroll = useApp((s) => s.syncScroll)
  const refLines = useApp((s) => s.refLines)
  const [assign, setAssign] = useState<string[]>([])
  const ids = useMemo(() => Array.from({ length: n }, (_, i) => 'stack-vp-' + i), [n])

  useEffect(() => {
    const first = serUID || seriesList[0]?.uid
    const rest = seriesList.filter((s) => s.uid !== first)
    setAssign(Array.from({ length: n }, (_, i) => (i === 0 ? first : rest[(i - 1) % Math.max(1, rest.length)]?.uid || first) as string))
  }, [n, seriesList.map((s) => s.uid).join()])
  useEffect(() => { if (!activeVp || !ids.includes(activeVp)) set({ activeVpId: ids[0] }) }, [ids])
  // assign series from panel to active viewport
  useEffect(() => {
    ;(window as any).__assignSeries = (uid: string) => {
      const i = Math.max(0, ids.indexOf(state.activeVpId || ''))
      setAssign((a) => { const b = [...a]; b[i] = uid; return b })
    }
    return () => { delete (window as any).__assignSeries }
  }, [ids])
  // sync scroll (relative position)
  useEffect(() => {
    if (!engine || !syncScroll || n < 2) return
    const E = (window as any).__cs.Enums.Events
    let busy = false
    const handlers: [HTMLElement, any][] = []
    for (const id of ids) {
      const vp = engine.getViewport(id)
      if (!vp) continue
      const h = () => {
        if (busy || state.activeVpId !== id) return
        busy = true
        const frac = vp.getImageIds().length > 1 ? vp.getCurrentImageIdIndex() / (vp.getImageIds().length - 1) : 0
        for (const o of ids) if (o !== id) {
          const ov = engine.getViewport(o)
          const cnt = ov?.getImageIds?.().length || 0
          if (cnt > 1) ov.setImageIdIndex(Math.round(frac * (cnt - 1)))
        }
        busy = false
      }
      vp.element.addEventListener(E.STACK_NEW_IMAGE, h)
      handlers.push([vp.element, h])
    }
    return () => handlers.forEach(([el, h]) => el.removeEventListener(E.STACK_NEW_IMAGE, h))
  }, [engine, syncScroll, n, assign.join()])
  useEffect(() => {
    const g = (csTools as any).ToolGroupManager.getToolGroup(groupId)
    if (g) setReferenceLines(g, refLines && n > 1, activeVp || ids[0])
  }, [refLines, activeVp, n, engine])
  // window resize
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!box.current || !engine) return
    const ro = new ResizeObserver(() => { try { engine.resize(true, true) } catch { /* */ } })
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [engine])
  const cols = ({ 1: 1, 2: 2, 4: 2, 6: 3, 16: 4 } as Record<number, number>)[n] || 2, rowsN = Math.ceil(n / cols)
  const pl = patientLine()
  return (
    <div ref={box} style={{ flex: 1, display: 'grid', gridTemplateColumns: `repeat(${cols},1fr)`, gridTemplateRows: `repeat(${rowsN},1fr)`, gap: 2, background: '#0a1226', minWidth: 0, minHeight: 0 }}>
      {ids.map((id, i) => (
        <StackVp key={id} engine={engine} viewportId={id} groupId={groupId} series={assign[i] ? state.lib.series[assign[i]] : undefined}
          active={activeVp === id} showOverlay={prefs.showOverlay} patientLine={pl} onActivate={() => set({ activeVpId: id })} />
      ))}
    </div>
  )
}
void openStudy; void useRef
