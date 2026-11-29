import { useMemo, useRef, useState } from 'react'
import { useApp, state, set, fmtDate, patientName, ageFrom, studyImageCount, studyStatus, openStudy, Study } from '../state/store'
import { importFiles, deleteStudy, loadRealCases } from '../core/dicomImport'
import { Icon } from '../ui/Icon'
import { Confirm } from '../ui/Modal'
import { Preview } from '../ui/Preview'
import { Thumb } from '../ui/Thumbs'

type SortKey = 'name' | 'dob' | 'id' | 'modality' | 'date' | 'desc' | 'series' | 'images' | 'status'

export function PatientBrowser({ worklist = false }: { worklist?: boolean }) {
  const lib = useApp((s) => s.lib)
  const reports = useApp((s) => s.reports)
  const currentUID = useApp((s) => s.currentStudyUID)
  const [q, setQ] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [mod, setMod] = useState('')
  const [statusF, setStatusF] = useState(worklist ? 'open' : '')
  const [sel, setSel] = useState<string | null>(currentUID)
  const [selSeries, setSelSeries] = useState<string | null>(null)
  const [group, setGroup] = useState(true)
  const [sort, setSort] = useState<{ k: SortKey; asc: boolean }>({ k: 'date', asc: false })
  const [confirmDel, setConfirmDel] = useState<Study | null>(null)
  const fileIn = useRef<HTMLInputElement>(null)
  const dirIn = useRef<HTMLInputElement>(null)
  void reports

  const modalities = useMemo(() => [...new Set(Object.values(lib.studies).flatMap((s) => s.modality.split(', ')))].sort(), [lib])
  const rows = useMemo(() => {
    const ql = q.trim().toLowerCase()
    let list = Object.values(lib.studies).filter((st) => {
      const p = lib.patients[st.patientKey]
      if (!p) return false
      if (ql && !(patientName(p.name).toLowerCase().includes(ql) || p.name.toLowerCase().includes(ql) || p.id.toLowerCase().includes(ql) || st.desc.toLowerCase().includes(ql) || st.accession.toLowerCase().includes(ql))) return false
      if (mod && !st.modality.split(', ').includes(mod)) return false
      if (from && st.date && st.date < from.replace(/-/g, '')) return false
      if (to && st.date && st.date > to.replace(/-/g, '')) return false
      const stt = studyStatus(st)
      if (statusF === 'open' && stt === 'Reported') return false
      if (statusF && statusF !== 'open' && stt !== statusF) return false
      return true
    })
    const val = (st: Study): string | number => {
      const p = lib.patients[st.patientKey]
      switch (sort.k) {
        case 'name': return patientName(p.name).toLowerCase()
        case 'dob': return p.dob
        case 'id': return p.id
        case 'modality': return st.modality
        case 'date': return st.date + st.time
        case 'desc': return st.desc
        case 'series': return st.seriesUIDs.length
        case 'images': return studyImageCount(st)
        case 'status': return studyStatus(st)
      }
    }
    list = list.sort((a, b) => {
      if (group) {
        const na = patientName(lib.patients[a.patientKey].name), nb = patientName(lib.patients[b.patientKey].name)
        if (na !== nb) return na.localeCompare(nb)
      }
      const va = val(a), vb = val(b)
      const c = va < vb ? -1 : va > vb ? 1 : 0
      return sort.asc ? c : -c
    })
    return list
  }, [lib, q, from, to, mod, statusF, sort, group, reports])

  const selStudy = sel ? lib.studies[sel] : undefined
  const selSer = selStudy ? selStudy.seriesUIDs.map((u) => lib.series[u]).filter(Boolean).sort((a, b) => a.number - b.number) : []
  const previewSeries = selSeries && lib.series[selSeries] && selStudy?.seriesUIDs.includes(selSeries) ? lib.series[selSeries] : selSer[0]
  const th = (k: SortKey, label: string) => (
    <th onClick={() => setSort((s) => ({ k, asc: s.k === k ? !s.asc : true }))}>{label}{sort.k === k ? (sort.asc ? ' ▲' : ' ▼') : ''}</th>
  )
  let lastPatient = ''
  const doImport = (files: FileList | null) => { if (files && files.length) importFiles(Array.from(files)); }

  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div className="toolbar" style={{ padding: '8px 10px', gap: 8 }}>
        <div style={{ fontSize: 16, marginRight: 10 }}>{worklist ? 'Worklist' : 'Patient Browser'}</div>
        <div className="tabs" style={{ borderBottom: 'none' }}><button className="tab on">Local Data</button></div>
        <div className="spacer" />
        <button className="btn" onClick={() => fileIn.current?.click()} title="Import DICOM files or ZIP archives"><Icon name="file-plus" />Import files / ZIP</button>
        <button className="btn" onClick={() => dirIn.current?.click()} title="Import a DICOM folder"><Icon name="folder-open" />Import folder</button>
        <button className="btn" onClick={() => loadRealCases()} title="Reload the bundled real public de-identified CT cases (TCIA, CC BY)"><Icon name="database" />Load real CT cases</button>
        <button className="btn pri" disabled={!selStudy} onClick={() => selStudy && openStudy(selStudy.uid, previewSeries?.uid)}><Icon name="play" />Open</button>
        <button className="btn danger" disabled={!selStudy} onClick={() => selStudy && setConfirmDel(selStudy)}><Icon name="trash-2" />Delete</button>
        <input ref={fileIn} type="file" multiple hidden accept=".dcm,.zip,application/dicom,application/zip,*/*" onChange={(e) => { doImport(e.target.files); e.target.value = '' }} />
        <input ref={dirIn} type="file" hidden {...({ webkitdirectory: '', directory: '' } as any)} multiple onChange={(e) => { doImport(e.target.files); e.target.value = '' }} />
      </div>
      <div className="row" style={{ padding: '6px 10px', gap: 8, borderBottom: '1px solid var(--line2)', flexWrap: 'wrap' }}>
        <div className="row" style={{ position: 'relative' }}>
          <Icon name="search" />
          <input style={{ width: 280 }} placeholder="Search by patient name, Patient ID, description" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <span className="dim">Study date</span>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <span className="dim">to</span>
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        <span className="dim">Modality</span>
        <select value={mod} onChange={(e) => setMod(e.target.value)}>
          <option value="">All</option>
          {modalities.map((m) => <option key={m}>{m}</option>)}
        </select>
        <span className="dim">Status</span>
        <select value={statusF} onChange={(e) => setStatusF(e.target.value)}>
          <option value="">All</option><option value="open">Not yet reported</option><option>Unread</option><option>Viewed</option><option>Report draft</option><option>Reported</option>
        </select>
        <label className="row"><input type="checkbox" checked={group} onChange={(e) => setGroup(e.target.checked)} />Group by patient</label>
        {(q || from || to || mod || statusF) && <button className="btn sm" onClick={() => { setQ(''); setFrom(''); setTo(''); setMod(''); setStatusF('') }}>Clear filters</button>}
      </div>
      <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <div className="row" style={{ padding: '6px 10px' }}>
            <span style={{ fontSize: 15 }}>Results</span><span className="dim">({rows.length} {rows.length === 1 ? 'study' : 'studies'})</span>
          </div>
          <div style={{ flex: 1, overflow: 'auto' }}>
            {rows.length === 0 ? (
              <div style={{ padding: 40, textAlign: 'center' }} className="dim">
                {Object.keys(lib.studies).length === 0 ? (
                  <>
                    <Icon name="database" size={34} />
                    <p>No studies yet. Import DICOM files, a folder or a ZIP archive (or drag them onto this window).</p>
                    <button className="btn pri" onClick={() => loadRealCases()}>Load real public CT cases</button>
                  </>
                ) : 'No studies match the current search/filters.'}
              </div>
            ) : (
              <table className="grid">
                <thead><tr>{th('name', 'Patient Name')}{th('dob', 'Date of Birth')}<th>Age</th><th>Sex</th>{th('id', 'Patient ID')}{th('modality', 'Modality')}{th('date', 'Study Date')}{th('desc', 'Study Description')}{th('series', 'Series')}{th('images', 'Images')}{th('status', 'Status')}</tr></thead>
                <tbody>
                  {rows.map((st) => {
                    const p = lib.patients[st.patientKey]
                    const header = group && lastPatient !== st.patientKey
                    lastPatient = st.patientKey
                    const stt = studyStatus(st)
                    return [
                      header && (
                        <tr key={'h' + st.patientKey}>
                          <td colSpan={11} style={{ background: '#0c1531', color: 'var(--acc2)', fontWeight: 600 }}>
                            <Icon name="user" size={12} /> {patientName(p.name)} <span className="dim">  ID {p.id || '-'} · {rows.filter((r) => r.patientKey === st.patientKey).length} stud{rows.filter((r) => r.patientKey === st.patientKey).length === 1 ? 'y' : 'ies'}</span>
                          </td>
                        </tr>
                      ),
                      <tr key={st.uid} className={sel === st.uid ? 'sel' : ''} onClick={() => { setSel(st.uid); setSelSeries(null) }} onDoubleClick={() => openStudy(st.uid)}>
                        <td>{patientName(p.name)}</td><td>{fmtDate(p.dob)}</td><td>{ageFrom(p.dob, st.date)}</td><td>{p.sex}</td><td>{p.id}</td><td>{st.modality}</td><td>{fmtDate(st.date)}</td><td title={st.desc}>{st.desc}</td><td>{st.seriesUIDs.length}</td><td>{studyImageCount(st)}</td>
                        <td><span className={'badge ' + stt.replace(' ', '.')}>{stt}</span></td>
                      </tr>,
                    ]
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>
        <div style={{ width: 360, flex: 'none', borderLeft: '1px solid var(--line)', display: 'flex', flexDirection: 'column', overflow: 'auto' }}>
          <div className="ptitle"><span>Series</span><span className="dim">{selStudy ? selSer.length : 0}</span></div>
          <div className="thumbs">
            {selSer.map((se) => <Thumb key={se.uid} series={se} sel={previewSeries?.uid === se.uid} onClick={() => setSelSeries(se.uid)} onDouble={() => selStudy && openStudy(selStudy.uid, se.uid)} />)}
            {!selStudy && <div className="dim">Select a study to browse its series.</div>}
          </div>
          <div className="ptitle"><span>Instances</span><span className="dim">{previewSeries ? previewSeries.instances.length : ''}</span></div>
          <div style={{ padding: 10 }}><Preview series={previewSeries} size={330} /></div>
          {selStudy && (
            <div style={{ padding: '0 10px 10px' }} className="kv">
              <span className="k">Patient</span><span>{patientName(lib.patients[selStudy.patientKey].name)}</span>
              <span className="k">Study</span><span>{selStudy.desc || '-'}</span>
              <span className="k">Date</span><span>{fmtDate(selStudy.date)}</span>
              <span className="k">Series</span><span>{previewSeries?.desc || '-'}</span>
            </div>
          )}
        </div>
      </div>
      {confirmDel && (
        <Confirm title="Delete study" ok="Delete" text={`Permanently delete the imported study "${confirmDel.desc || confirmDel.uid}" of ${patientName(lib.patients[confirmDel.patientKey]?.name || '')} from this workstation (${studyImageCount(confirmDel)} images, plus its report)? Original files outside RadView are not touched.`}
          onCancel={() => setConfirmDel(null)} onOk={async () => { const u = confirmDel.uid; setConfirmDel(null); await deleteStudy(u); if (sel === u) setSel(null) }} />
      )}
    </div>
  )
}
void state; void set
