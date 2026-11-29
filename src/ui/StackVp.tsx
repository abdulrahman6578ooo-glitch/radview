import { useEffect, useRef, useState } from 'react'
import { cornerstone as cs } from '../core/cs'
import { Series, set, state } from '../state/store'
import { ensureSeriesLoaded } from '../core/dicomImport'
import { getWL, orientationLabels } from '../core/viewerCtl'

const E: any = (cs as any).Enums.Events

export interface StackVpHandle { engine: any; viewportId: string }

function useOverlayData(elRef: React.RefObject<HTMLDivElement | null>, viewportId: string, engine: any) {
  const [d, setD] = useState<any>({})
  useEffect(() => {
    const el = elRef.current
    if (!el) return
    let raf = 0
    const upd = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const vp = engine?.getViewport?.(viewportId)
        if (!vp || !vp.getImageIds) return
        const ids = vp.getImageIds()
        const idx = vp.getCurrentImageIdIndex?.() ?? 0
        const wl = getWL(vp)
        let zoom = 1
        try { zoom = vp.getZoom?.() ?? 1 } catch { /* */ }
        let plane: any = null
        try { plane = (cs as any).metaData.get('imagePlaneModule', ids[idx]) } catch { /* */ }
        setD({ idx, n: ids.length, wl, zoom, plane, lab: orientationLabels(vp), invert: vp.getProperties?.().invert })
      })
    }
    const evs = [E.STACK_NEW_IMAGE, E.IMAGE_RENDERED, E.CAMERA_MODIFIED, E.VOI_MODIFIED]
    evs.forEach((ev) => el.addEventListener(ev, upd))
    upd()
    return () => { evs.forEach((ev) => el.removeEventListener(ev, upd)); cancelAnimationFrame(raf) }
  }, [engine, viewportId])
  return d
}

export function StackVp({ engine, viewportId, groupId, series, active, label, showOverlay, patientLine, onActivate, onReady }: {
  engine: any; viewportId: string; groupId: string; series?: Series; active?: boolean; label?: string
  showOverlay: boolean; patientLine?: string[]; onActivate: () => void; onReady?: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [err, setErr] = useState('')
  const d = useOverlayData(ref, viewportId, engine)

  useEffect(() => {
    const el = ref.current
    if (!el || !engine) return
    engine.enableElement({ viewportId, type: (cs as any).Enums.ViewportType.STACK, element: el, defaultOptions: { background: [0, 0, 0] } })
    const g = (window as any).__csTools?.ToolGroupManager.getToolGroup(groupId)
    g?.addViewport(viewportId, engine.id)
    return () => { try { engine.disableElement(viewportId) } catch { /* */ } }
  }, [engine, viewportId, groupId])

  useEffect(() => {
    const vp = engine?.getViewport?.(viewportId)
    if (!vp) return
    setErr('')
    if (!series || !series.instances.length) { return }
    const cur = series.uid
    ensureSeriesLoaded(series).then(() => {
    const ids = series.instances.map((i) => i.imageId)
    const mid = Math.floor(ids.length / 2)
    return vp.setStack(ids, mid)
    })
      .then(() => { vp.render(); onReady?.() })
      .catch((e: any) => setErr('Could not display this series: ' + (e?.message || e)))
  }, [engine, viewportId, series?.uid, series?.instances.length])

  const ob = d.lab || {}
  const p = d.plane
  return (
    <div className={'vp' + (active ? ' active' : '')} onMouseDown={onActivate} style={{ display: 'flex' }} data-vp={viewportId}>
      <div ref={ref} className="cv" onContextMenu={(e) => e.preventDefault()} />
      {err && <div style={{ position: 'absolute', inset: 0, padding: 20, color: '#ff6b6b' }}>{err}</div>}
      {!series && <div className="dim" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>No series assigned. Click a series in the Series panel.</div>}
      {showOverlay && series && (
        <>
          <div className="ov tl">{(patientLine || []).join('\n')}{label ? '\n' + label : ''}</div>
          <div className="ov tr">{`${series.desc || 'Series ' + series.number}\nSeries ${series.number}`}</div>
          <div className="ov bl">{[
            p?.sliceThickness ? `Thk ${(+p.sliceThickness).toFixed(1)} mm` : '',
            p?.imagePositionPatient ? `Loc ${(+p.imagePositionPatient[2]).toFixed(1)} mm` : '',
            d.wl ? `W ${Math.round(d.wl.ww)}  L ${Math.round(d.wl.wc)}` : '',
          ].filter(Boolean).join('\n')}</div>
          <div className="ov br">{`Im ${(d.idx ?? 0) + 1}/${d.n ?? series.instances.length}\nZoom ${((d.zoom ?? 1) * 100).toFixed(0)}%`}</div>
          <div className="ori t">{ob.top}</div><div className="ori b">{ob.bottom}</div><div className="ori l">{ob.left}</div><div className="ori r">{ob.right}</div>
        </>
      )}
    </div>
  )
}
void set; void state
