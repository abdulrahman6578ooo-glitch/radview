import { useEffect, useMemo, useRef, useState } from 'react'
import { useApp, set, state, patientName, fmtDate, ageFrom, Study } from '../state/store'
import { StackVp } from '../ui/StackVp'
import { useEngine } from '../ui/useEngine'
import { Icon } from '../ui/Icon'

function pickSeries(st?: Study) {
  if (!st) return undefined
  return st.seriesUIDs.map((u) => state.lib.series[u]).filter(Boolean).sort((a, b) => b.instances.length - a.instances.length)[0]?.uid
}

export function CompareWorkspace() {
  const lib = useApp((s) => s.lib)
  const cur = useApp((s) => s.currentStudyUID)
  const prefs = useApp((s) => s.prefs)
  const activeVp = useApp((s) => s.activeVpId)
  const engine = useEngine('rv-cmp-engine', [{ id: 'rv-cmp-group', kind: 'stack' }])
  const studies = useMemo(() => Object.values(lib.studies).sort((a, b) => (a.date < b.date ? 1 : -1)), [lib])
  const curStudy = cur ? lib.studies[cur] : undefined
  const [sel, setSel] = useState<{ study: string; series: string }[]>([])
  const [syncScroll, setSyncScroll] = useState(true)
  const [syncZoom, setSyncZoom] = useState(true)

  useEffect(() => {
    if (!curStudy) return
    // previous exam of same patient (older date) else the same study
    const prior = studies.filter((s) => s.patientKey === curStudy.patientKey && s.uid !== curStudy.uid).sort((a, b) => (a.date < b.date ? 1 : -1))
    const older = prior.find((s) => s.date < curStudy.date) || prior[0]
    const cs0 = state.currentSeriesUID || pickSeries(curStudy)!
    const right = older ? { study: older.uid, series: pickSeries(older)! } : { study: curStudy.uid, series: curStudy.seriesUIDs.find((u) => u !== cs0) || cs0 }
    setSel([{ study: curStudy.uid, series: cs0 }, right])
    set({ activeVpId: 'cmp-vp-0' })
  }, [cur])

  const ids = ['cmp-vp-0', 'cmp-vp-1']
  useEffect(() => {
    if (!engine || !syncScroll) return
    const E = (window as any).__cs.Enums.Events
    let busy = false
    const hs: [HTMLElement, any][] = []
    ids.forEach((id) => {
      const vp = engine.getViewport(id)
      if (!vp) return
      const h = () => {
        if (busy || state.activeVpId !== id) return
        busy = true
        const n = vp.getImageIds().length
        const frac = n > 1 ? vp.getCurrentImageIdIndex() / (n - 1) : 0
        const o = engine.getViewport(ids.find((x) => x !== id)!)
        const c = o?.getImageIds?.().length || 0
        if (c > 1) o.setImageIdIndex(Math.round(frac * (c - 1)))
        busy = false
      }
      vp.element.addEventListener(E.STACK_NEW_IMAGE, h)
      hs.push([vp.element, h])
    })
    return () => hs.forEach(([el, h]) => el.removeEventListener(E.STACK_NEW_IMAGE, h))
  }, [engine, syncScroll, sel.map((s) => s.series).join()])
  useEffect(() => {
    if (!engine || !syncZoom) return
    const E = (window as any).__cs.Enums.Events
    let busy = false
    const hs: [HTMLElement, any][] = []
    ids.forEach((id) => {
      const vp = engine.getViewport(id)
      if (!vp) return
      const h = () => {
        if (busy || state.activeVpId !== id) return
        busy = true
        const o = engine.getViewport(ids.find((x) => x !== id)!)
        try {
          o.setZoom(vp.getZoom()); o.setPan(vp.getPan()); o.render()
        } catch { /* */ }
        busy = false
      }
      vp.element.addEventListener(E.CAMERA_MODIFIED, h)
      hs.push([vp.element, h])
    })
    return () => hs.forEach(([el, h]) => el.removeEventListener(E.CAMERA_MODIFIED, h))
  }, [engine, syncZoom, sel.map((s) => s.series).join()])
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!box.current || !engine) return
    const ro = new ResizeObserver(() => { try { engine.resize(true, true) } catch { /* */ } })
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [engine])

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
      <div className="row" style={{ padding: '4px 8px', background: '#080e1f', borderBottom: '1px solid var(--line2)', flexWrap: 'wrap' }}>
        <Icon name="git-compare" /> <b>Study comparison</b>
        <label className="row"><input type="checkbox" checked={syncScroll} onChange={(e) => setSyncScroll(e.target.checked)} />Sync scrolling</label>
        <label className="row"><input type="checkbox" checked={syncZoom} onChange={(e) => setSyncZoom(e.target.checked)} />Sync zoom / pan</label>
        <span className="dim">Scrolling is synchronized by relative position through each series.</span>
      </div>
      <div ref={box} style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2, background: '#0a1226', minHeight: 0 }}>
        {ids.map((id, i) => {
          const s = sel[i]
          const st = s ? lib.studies[s.study] : undefined
          const p = st ? lib.patients[st.patientKey] : undefined
          const se = s ? lib.series[s.series] : undefined
          return (
            <div key={id} style={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0 }}>
              <div className="row" style={{ padding: 4, background: '#0a1226' }}>
                <span style={{ color: i === 0 ? '#e8d98a' : '#7fd1ff', fontWeight: 700 }}>{i === 0 ? 'CURRENT' : 'COMPARE'}</span>
                <select style={{ flex: 1, minWidth: 0 }} value={s?.study || ''} onChange={(e) => { const stu = lib.studies[e.target.value]; setSel((a) => a.map((x, k) => (k === i ? { study: stu.uid, series: pickSeries(stu)! } : x))) }}>
                  {studies.map((x) => <option key={x.uid} value={x.uid}>{patientName(lib.patients[x.patientKey]?.name || '')} · {fmtDate(x.date)} · {x.desc}</option>)}
                </select>
                <select value={s?.series || ''} onChange={(e) => setSel((a) => a.map((x, k) => (k === i ? { ...x, series: e.target.value } : x)))}>
                  {(st?.seriesUIDs || []).map((u) => <option key={u} value={u}>#{lib.series[u]?.number} {lib.series[u]?.desc} ({lib.series[u]?.instances.length})</option>)}
                </select>
              </div>
              <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
              <StackVp engine={engine} viewportId={id} groupId="rv-cmp-group" series={se} active={activeVp === id} showOverlay={prefs.showOverlay}
                patientLine={st && p ? [patientName(p.name), `${p.id}  ${p.sex}  ${ageFrom(p.dob, st.date)}`, `Study date ${fmtDate(st.date)}`, st.desc] : []}
                label={st ? `${i === 0 ? 'Current' : 'Compare'}: ${fmtDate(st.date)}` : ''} onActivate={() => set({ activeVpId: id })} />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
