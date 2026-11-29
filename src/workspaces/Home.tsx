import { useApp, set, openStudy, patientName, fmtDate, studyStatus, studyImageCount, state } from '../state/store'
import { loadRealCases } from '../core/dicomImport'
import { Icon, Logo } from '../ui/Icon'

export function Home() {
  const lib = useApp((s) => s.lib)
  const reports = useApp((s) => s.reports)
  void reports
  const studies = Object.values(lib.studies).sort((a, b) => (a.date < b.date ? 1 : -1))
  const cur = useApp((s) => s.currentStudyUID)
  return (
    <div style={{ padding: 24, overflow: 'auto', flex: 1 }}>
      <div className="row" style={{ gap: 14, marginBottom: 18 }}>
        <Logo size={54} />
        <div><div style={{ fontSize: 24, fontWeight: 600 }}>RadView</div><div className="dim">Advanced Medical Imaging Workstation</div></div>
      </div>
      <div className="row" style={{ gap: 10, marginBottom: 18, flexWrap: 'wrap' }}>
        <button className="btn pri" onClick={() => set({ workflow: 'browser' })}><Icon name="users" />Open Patient Browser</button>
        <button className="btn" onClick={() => loadRealCases().then(() => set({ workflow: 'browser' }))}><Icon name="database" />Load real public CT cases</button>
        {cur && <button className="btn" onClick={() => openStudy(cur)}><Icon name="play" />Resume current study</button>}
      </div>
      <div className="panel" style={{ maxWidth: 820 }}>
        <div className="ptitle"><span>Local studies</span><span className="dim">{studies.length}</span></div>
        {studies.length === 0 ? <div className="dim" style={{ padding: 16 }}>No studies imported yet. Import DICOM from the Patient Browser or drag files, folders or a ZIP anywhere onto the window.</div> : (
          <table className="grid"><tbody>
            {studies.slice(0, 12).map((s) => (
              <tr key={s.uid} onDoubleClick={() => openStudy(s.uid)} onClick={() => openStudy(s.uid)} style={{ cursor: 'pointer' }}>
                <td>{patientName(lib.patients[s.patientKey]?.name || '')}</td><td>{fmtDate(s.date)}</td><td>{s.modality}</td><td>{s.desc}</td><td>{studyImageCount(s)} img</td><td>{studyStatus(s)}</td>
              </tr>))}
          </tbody></table>)}
      </div>
      <p className="dim" style={{ maxWidth: 820, marginTop: 18 }}>RadView runs entirely in your browser. DICOM data never leaves this computer. This is an independent project for viewing and post-processing research and education images, not a medical device.</p>
    </div>
  )
}
void state
