import { useMemo, useState } from 'react'
import JSZip from 'jszip'
import { useApp, state, currentStudy, currentPatient, patientName, fmtDate, toast, set } from '../state/store'
import { fileBlobs, ensureSeriesLoaded } from '../core/dicomImport'
import { loadImage, defaultWL, drawImage } from '../core/imageUtil'
import { listMeasurements, toCsv } from '../core/viewerCtl'
import { studyImageIdSet } from '../core/measurements'
import { download, dataUrlToBlob, safe } from '../core/files'
import { buildPdf } from './Reporting'
import { Icon } from '../ui/Icon'

export function ExportWs() {
  const st = currentStudy(), pat = currentPatient()
  const captures = useApp((s) => s.captures)
  const reports = useApp((s) => s.reports)
  const [serUID, setSerUID] = useState('')
  const [fmt, setFmt] = useState<'png' | 'jpeg'>('png')
  const [all, setAll] = useState(true)
  const [from, setFrom] = useState(1), [to, setTo] = useState(1)
  const [custom, setCustom] = useState(false), [ww, setWw] = useState(400), [wc, setWc] = useState(40)
  const series = useMemo(() => (st ? st.seriesUIDs.map((u) => state.lib.series[u]) : []), [st?.uid])
  if (!st || !pat) return <div className="dim" style={{ padding: 30 }}>No study open. Open a study from the Patient Browser to export.</div>
  const ser = series.find((s) => s.uid === (serUID || state.currentSeriesUID)) || series[0]
  const meta = { Patient: patientName(pat.name), PatientID: pat.id, Study: st.desc, StudyDate: fmtDate(st.date), Series: ser?.desc || '', Software: 'RadView (independent software project)' }
  const rows = () => { try { return listMeasurements(studyImageIdSet(st.uid)) } catch { return [] } }
  const busy = (label: string | null) => set({ busy: label ? { label } : null })
  const exportImages = async () => {
    if (!ser) return
    busy('Exporting images...')
    try {
      const z = new JSZip(); const list: any[] = []
      const a = all ? 0 : Math.max(0, from - 1), b = all ? ser.instances.length : Math.min(ser.instances.length, to)
      await ensureSeriesLoaded(ser)
      for (let i = a; i < b; i++) {
        const img = await loadImage(ser.instances[i].imageId)
        const wl = custom ? { ww, wc } : defaultWL(img)
        const c = document.createElement('canvas'); drawImage(img, c, wl.ww, wl.wc)
        const blob: Blob = await new Promise((r) => c.toBlob((x) => r(x!), 'image/' + fmt, 0.92))
        const name = `img_${String(i + 1).padStart(4, '0')}.${fmt === 'png' ? 'png' : 'jpg'}`
        z.file(name, blob); list.push({ file: name, instance: ser.instances[i].number, ww: wl.ww, wc: wl.wc, rows: img.rows, columns: img.columns })
      }
      z.file('manifest.json', JSON.stringify({ ...meta, note: 'Exported pixel images; DICOM metadata not embedded.', images: list }, null, 2))
      download(await z.generateAsync({ type: 'blob' }), `radview-images-${safe(pat.id)}.zip`)
      toast(`Exported ${list.length} images`, 'ok')
    } catch (e: any) { toast('Export failed: ' + (e?.message || e), 'error') } finally { busy(null) }
  }
  const exportDicom = async () => {
    const z = new JSZip(); let n = 0
    const mine = ser ? [ser] : []
    for (const s of mine) await ensureSeriesLoaded(s)
    for (const s of mine) for (const i of s.instances) { const b = fileBlobs.get(i.sop); if (b) { z.file(`${safe(s.desc)}/${safe(i.sop)}.dcm`, b); n++ } }
    if (!n) return toast('Original DICOM files are not in memory (re-import the study to export originals).', 'error')
    download(await z.generateAsync({ type: 'blob' }), `radview-dicom-${safe(pat.id)}.zip`); toast(`Exported ${n} DICOM objects`, 'ok')
  }
  const exportMeas = (kind: 'csv' | 'json') => {
    const r = rows()
    if (!r.length) return toast('No measurements for this study yet.', 'info')
    if (kind === 'csv') download(new Blob([toCsv(r, meta)], { type: 'text/csv' }), `radview-measurements-${safe(pat.id)}.csv`)
    else download(new Blob([JSON.stringify({ meta, measurements: r.map((x) => ({ tool: x.tool, result: x.text, stats: x.stats, imageId: x.imageId })) }, null, 2)], { type: 'application/json' }), `radview-measurements-${safe(pat.id)}.json`)
  }
  const exportPdf = () => {
    const rep = reports[st.uid]
    if (!rep) return toast('No saved report for this study. Write one in Reporting first.', 'info')
    buildPdf(rep, rep.includeMeasurements ? rows() : [], { name: meta.Patient, id: pat.id, dob: fmtDate(pat.dob), sex: pat.sex, date: meta.StudyDate, desc: st.desc }).save(`radview-report-${safe(pat.id)}.pdf`)
  }
  const mine = captures.filter((c) => c.studyUID === st.uid)
  const exportCaps = async () => { const z = new JSZip(); mine.forEach((c) => z.file(safe(c.name) + '_' + c.id + '.png', dataUrlToBlob(c.dataUrl))); download(await z.generateAsync({ type: 'blob' }), 'radview-screenshots.zip') }
  return (
    <div style={{ padding: 12, overflow: 'auto', flex: 1, display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))', gap: 10, alignContent: 'start' }}>
      <div className="sect"><div className="h">Images (PNG / JPEG)</div><div className="b">
        <label className="f">Series<select value={ser?.uid} onChange={(e) => setSerUID(e.target.value)}>{series.map((s) => <option key={s.uid} value={s.uid}>{s.desc} ({s.instances.length})</option>)}</select></label>
        <div className="row"><label className="row"><input type="radio" checked={all} onChange={() => setAll(true)} />All images</label><label className="row"><input type="radio" checked={!all} onChange={() => setAll(false)} />Range</label>
          {!all && <><input type="number" min={1} style={{ width: 60 }} value={from} onChange={(e) => setFrom(+e.target.value)} />–<input type="number" min={1} style={{ width: 60 }} value={to} onChange={(e) => setTo(+e.target.value)} /></>}</div>
        <label className="f">Format<select value={fmt} onChange={(e) => setFmt(e.target.value as any)}><option value="png">PNG</option><option value="jpeg">JPEG</option></select></label>
        <label className="row"><input type="checkbox" checked={custom} onChange={(e) => setCustom(e.target.checked)} />Custom window/level</label>
        {custom && <div className="row">W <input type="number" style={{ width: 70 }} value={ww} onChange={(e) => setWw(+e.target.value)} /> L <input type="number" style={{ width: 70 }} value={wc} onChange={(e) => setWc(+e.target.value)} /></div>}
        <button className="btn pri" onClick={exportImages}><Icon name="download" />Export ZIP + manifest.json</button>
      </div></div>
      <div className="sect"><div className="h">Screenshots ({mine.length})</div><div className="b">
        <div className="dim">Screenshots captured in the viewer (Screenshot tool).</div>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>{mine.slice(-6).map((c) => <img key={c.id} src={c.dataUrl} style={{ height: 60 }} />)}</div>
        <button className="btn" disabled={!mine.length} onClick={exportCaps}><Icon name="download" />Export all (ZIP)</button>
      </div></div>
      <div className="sect"><div className="h">Report (PDF)</div><div className="b"><div className="dim">{reports[st.uid] ? `Saved ${reports[st.uid].status} report available.` : 'No saved report yet.'}</div><button className="btn" onClick={exportPdf}><Icon name="file-text" />Export report PDF</button></div></div>
      <div className="sect"><div className="h">Measurements</div><div className="b"><div className="row"><button className="btn" onClick={() => exportMeas('csv')}>CSV</button><button className="btn" onClick={() => exportMeas('json')}>JSON</button></div></div></div>
      <div className="sect"><div className="h">DICOM objects</div><div className="b"><div className="dim">Original DICOM files of the selected series (as imported). Modified/derived DICOM is unavailable (planned).</div><button className="btn" onClick={exportDicom}><Icon name="download" />Export original DICOM (ZIP)</button></div></div>
      <div className="sect"><div className="h">Distribution</div><div className="b dim">PACS send, e-mail and cloud sharing: unavailable (planned). Local export only.</div></div>
    </div>
  )
}
