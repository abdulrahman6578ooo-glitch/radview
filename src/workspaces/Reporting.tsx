import { useEffect, useMemo, useState } from 'react'
import { jsPDF } from 'jspdf'
import { useApp, set, state, currentStudy, currentPatient, patientName, fmtDate, toast, ReportData } from '../state/store'
import { listMeasurements, MeasurementRow } from '../core/viewerCtl'
import { studyImageIdSet } from '../core/measurements'
import { download } from '../core/files'
import { Icon } from '../ui/Icon'

const FIELDS: [string, string][] = [['examination', 'Examination'], ['clinical', 'Clinical information'], ['technique', 'Technique'], ['findings', 'Findings'], ['impression', 'Impression'], ['notes', 'Notes']]
const BUILTIN: Record<string, Record<string, string>> = {
  'CT Chest': { examination: 'CT chest', technique: 'Axial CT of the chest. Multiplanar reformats reviewed.', findings: 'Lungs:\nMediastinum:\nPleura:\nBones:', impression: '' },
  'CT Angiography': { examination: 'CT angiography', technique: 'Contrast-enhanced CT angiography with multiplanar and curved reformats.', findings: 'Vessel course and calibre:\nWall / lumen:\nMeasurements (see table):\nAdjacent structures:', impression: '' },
  'CT Abdomen': { examination: 'CT abdomen', technique: 'Axial CT of the abdomen with multiplanar reformats.', findings: 'Liver:\nSpleen:\nPancreas:\nKidneys:\nBowel:', impression: '' },
  'Blank': { examination: '', technique: '', findings: '', impression: '' },
}
const CUSTOM_KEY = 'radview.reportTemplates'
const loadCustom = (): Record<string, Record<string, string>> => { try { return JSON.parse(localStorage.getItem(CUSTOM_KEY) || '{}') } catch { return {} } }

export function buildPdf(rep: ReportData, rows: MeasurementRow[], meta: { name: string; id: string; dob: string; sex: string; date: string; desc: string }) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  let y = 15
  const W = 180
  const line = (t: string, size = 10, bold = false, gap = 5) => {
    doc.setFontSize(size); doc.setFont('helvetica', bold ? 'bold' : 'normal')
    for (const l of doc.splitTextToSize(t || ' ', W)) { if (y > 280) { doc.addPage(); y = 15 } doc.text(l, 15, y); y += gap }
  }
  line('RadView - Imaging Report', 16, true, 8)
  line(`Status: ${rep.status.toUpperCase()}   |   Generated: ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`, 8)
  y += 2
  line(`Patient: ${meta.name}   ID: ${meta.id}   Sex: ${meta.sex}   DOB: ${meta.dob}`, 10, true)
  line(`Study: ${meta.desc}   Date: ${meta.date}`, 10)
  y += 3
  for (const [k, l] of FIELDS) { if (!rep.fields[k]) continue; line(l, 11, true, 6); line(rep.fields[k], 10); y += 2 }
  if (rep.includeMeasurements && rows.length) {
    line('Measurements', 11, true, 6)
    rows.forEach((r, i) => line(`${i + 1}. ${r.tool}: ${r.text}`, 9, false, 4.5))
    y += 2
  }
  y += 4
  line('Findings are entered by the reporting user. RadView does not perform automatic diagnosis. Independent research and education software, not for clinical diagnosis. Not affiliated with any commercial imaging vendor.', 8, false, 4)
  return doc
}

export function Reporting() {
  const st = currentStudy(), pat = currentPatient()
  const reports = useApp((s) => s.reports)
  const [tplName, setTplName] = useState('CT Angiography')
  const [custom, setCustom] = useState(loadCustom())
  const [fields, setFields] = useState<Record<string, string>>({})
  const [incl, setIncl] = useState(true)
  const [rows, setRows] = useState<MeasurementRow[]>([])
  useEffect(() => {
    if (!st) return
    const r = state.reports[st.uid]
    if (r) { setFields(r.fields); setIncl(r.includeMeasurements); setTplName(r.template) } else setFields({ examination: st.desc, ...BUILTIN['CT Angiography'], examination_: '' })
    try { setRows(listMeasurements(studyImageIdSet(st.uid))) } catch { setRows([]) }
  }, [st?.uid])
  if (!st || !pat) return <div className="dim" style={{ padding: 30 }}>No study open. Open a study from the Patient Browser to write a report.</div>
  const tpls = { ...BUILTIN, ...custom }
  const applyTpl = (n: string) => { setTplName(n); setFields({ ...fields, ...tpls[n], examination: tpls[n].examination || st.desc }) }
  const save = (status: 'draft' | 'final') => {
    const r: ReportData = { studyUID: st.uid, template: tplName, fields, includeMeasurements: incl, status, updated: Date.now() }
    set({ reports: { ...state.reports, [st.uid]: r } })
    toast(status === 'final' ? 'Report saved as final' : 'Draft saved', 'ok')
  }
  const saveTpl = () => {
    const n = prompt('Template name'); if (!n) return
    const c = { ...custom, [n]: { examination: fields.examination || '', technique: fields.technique || '', findings: fields.findings || '', impression: '' } }
    localStorage.setItem(CUSTOM_KEY, JSON.stringify(c)); setCustom(c); setTplName(n); toast('Template saved', 'ok')
  }
  const meta = { name: patientName(pat.name), id: pat.id, dob: fmtDate(pat.dob), sex: pat.sex, date: fmtDate(st.date), desc: st.desc }
  const pdf = () => {
    const rep: ReportData = { studyUID: st.uid, template: tplName, fields, includeMeasurements: incl, status: reports[st.uid]?.status || 'draft', updated: Date.now() }
    const doc = buildPdf(rep, incl ? rows : [], meta)
    download(doc.output('blob'), `radview-report-${pat.id}.pdf`)
  }
  const cur = reports[st.uid]
  return (
    <div style={{ display: 'flex', gap: 10, padding: 10, overflow: 'auto', flex: 1, alignItems: 'flex-start' }}>
      <div className="col" style={{ width: 260 }}>
        <div className="sect"><div className="h">Patient / study (auto)</div><div className="b kv" style={{ gridTemplateColumns: "70px 1fr" }}>
          <span className="k">Patient</span><span>{meta.name}</span><span className="k">ID</span><span>{meta.id}</span><span className="k">Sex / DOB</span><span>{meta.sex} · {meta.dob}</span><span className="k">Study</span><span>{meta.desc}</span><span className="k">Date</span><span>{meta.date}</span>
          <span className="k">Status</span><span>{cur ? cur.status + ' · ' + new Date(cur.updated).toLocaleString() : 'not saved'}</span></div></div>
        <div className="sect"><div className="h">Template</div><div className="b">
          <select value={tplName} onChange={(e) => applyTpl(e.target.value)}>{Object.keys(tpls).map((n) => <option key={n}>{n}</option>)}</select>
          <button className="btn sm" onClick={saveTpl}>Save current as template</button>
        </div></div>
        <div className="dim" style={{ fontSize: 11 }}>RadView does not generate diagnoses. All text is written by the user.</div>
      </div>
      <div className="col" style={{ flex: 1, minWidth: 380 }}>
        {FIELDS.map(([k, l]) => <label className="f" key={k}>{l}<textarea rows={k === 'findings' ? 7 : 3} value={fields[k] || ''} onChange={(e) => setFields({ ...fields, [k]: e.target.value })} style={{ width: '100%' }} /></label>)}
        <label className="row"><input type="checkbox" checked={incl} onChange={(e) => setIncl(e.target.checked)} />Include measurements table ({rows.length})</label>
        {incl && rows.length > 0 && <table className="tbl"><thead><tr><th>#</th><th>Tool</th><th>Result</th></tr></thead><tbody>{rows.map((r, i) => <tr key={r.uid}><td>{i + 1}</td><td>{r.tool}</td><td>{r.text}</td></tr>)}</tbody></table>}
        {incl && rows.length === 0 && <div className="dim">No measurements found for this study. Open the viewer and measure first.</div>}
        <div className="row"><button className="btn" onClick={() => save('draft')}><Icon name="save" />Save draft</button><button className="btn pri" onClick={() => save('final')}><Icon name="check" />Save as final</button><button className="btn" onClick={pdf}><Icon name="download" />Export PDF</button></div>
      </div>
    </div>
  )
}
