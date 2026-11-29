import { useMemo, useState } from 'react'
import { useApp, state, currentStudy, currentPatient, patientName, fmtDate, toast } from '../state/store'
import { listMeasurements, deleteAnnotation, toCsv, lineProfile, TOOLS, getVp } from '../core/viewerCtl'
import { saveMeasurements, studyImageIdSet } from '../core/measurements'
import { Icon } from './Icon'
import { download } from '../core/files'

const HIDE = ['Crosshairs', 'ReferenceLines', 'ScaleOverlay', 'ScaleOverlayTool']
export function MeasurementsPanel() {
  const tick = useApp((s) => s.measurementTick)
  const studyUID = useApp((s) => s.currentStudyUID)
  const lib = useApp((s) => s.lib)
  const [prof, setProf] = useState<{ dist: number[]; val: number[] } | null>(null)
  const rows = useMemo(() => listMeasurements(studyImageIdSet(studyUID)).filter((r) => !HIDE.includes(r.tool)), [tick, studyUID, lib])
  void tick
  const go = (r: any) => {
    // navigate the viewport that holds this image to the slice
    for (const eng of (window as any).__cs.getRenderingEngines()) for (const vp of eng.getViewports()) {
      const ids = vp.getImageIds?.()
      const i = ids?.indexOf(r.imageId)
      if (i >= 0) { vp.setImageIdIndex(i); vp.render() }
    }
  }
  const meta = () => {
    const p = currentPatient(), s = currentStudy()
    return { Application: 'RadView (independent software project)', Patient: p ? patientName(p.name) : '', PatientID: p?.id || '', StudyDate: s ? fmtDate(s.date) : '', StudyDescription: s?.desc || '', StudyInstanceUID: s?.uid || '', Exported: new Date().toISOString() }
  }
  const exportCsv = () => { download(new Blob([toCsv(rows, meta())], { type: 'text/csv' }), `radview-measurements-${state.currentStudyUID?.slice(-8)}.csv`) }
  const exportJson = () => {
    const out = { ...meta(), measurements: rows.map((r) => ({ tool: r.tool, result: r.text, values: r.stats, imageId: r.imageId, points: r.annotation.data?.handles?.points })) }
    download(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }), `radview-measurements-${state.currentStudyUID?.slice(-8)}.json`)
  }
  return (
    <div className="sect">
      <div className="h"><span>Measurements ({rows.length})</span>
        <span className="row">
          <button className="ib" title="Save measurements to this study" onClick={async () => { if (studyUID) { const n = await saveMeasurements(studyUID); toast(`Saved ${n} measurement(s) with the study`, 'ok') } }}><Icon name="save" size={13} /></button>
          <button className="ib" title="Export CSV" onClick={exportCsv} disabled={!rows.length}><Icon name="file-spreadsheet" size={13} /></button>
          <button className="ib" title="Export JSON" onClick={exportJson} disabled={!rows.length}><Icon name="braces" size={13} /></button>
        </span>
      </div>
      <div style={{ maxHeight: 260, overflow: 'auto' }}>
        {rows.length === 0 && <div className="dim" style={{ padding: 8 }}>No measurements yet. Pick a measurement tool and draw on the image. Select an annotation and press Delete to remove it; drag its handles to edit.</div>}
        {rows.map((r) => (
          <div key={r.uid} className="mrow">
            <span title={r.tool} style={{ color: 'var(--acc2)' }}>{TOOLS.find((t) => t.name === r.tool)?.label || r.tool}</span>
            <span style={{ wordBreak: 'break-word', fontSize: 11 }} title={r.text}>{r.text}</span>
            <span className="row" style={{ gap: 0 }}>
              {r.tool === 'LineProfile' && <button className="ib" title="Show line profile" onClick={() => setProf(lineProfile(r.annotation))}><Icon name="activity" size={13} /></button>}
              <button className="ib" title="Go to image" onClick={() => go(r)}><Icon name="locate" size={13} /></button>
              <button className="ib" title="Delete" onClick={() => deleteAnnotation(r.uid)}><Icon name="trash-2" size={13} /></button>
            </span>
          </div>
        ))}
      </div>
      {prof && <ProfileChart p={prof} onClose={() => setProf(null)} />}
    </div>
  )
}

function ProfileChart({ p, onClose }: { p: { dist: number[]; val: number[] }; onClose: () => void }) {
  const W = 200, H = 90
  const min = Math.min(...p.val), max = Math.max(...p.val), dmax = p.dist[p.dist.length - 1] || 1
  const pts = p.val.map((v, i) => `${(p.dist[i] / dmax) * W},${H - ((v - min) / (max - min || 1)) * (H - 6) - 3}`).join(' ')
  return (
    <div style={{ padding: 8, borderTop: '1px solid var(--line2)' }}>
      <div className="row" style={{ justifyContent: 'space-between' }}><b style={{ color: 'var(--acc2)' }}>Line profile</b><button className="ib" onClick={onClose}><Icon name="x" size={12} /></button></div>
      <svg width={W} height={H} style={{ background: '#000', border: '1px solid var(--line)' }}><polyline points={pts} fill="none" stroke="#7fd1ff" strokeWidth="1.2" /></svg>
      <div className="dim">min {min.toFixed(0)} · max {max.toFixed(0)} · length {dmax.toFixed(1)} mm</div>
    </div>
  )
}
void getVp
