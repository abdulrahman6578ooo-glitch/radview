import { useEffect, useState } from 'react'
import { useApp, set, state, toast, setWorkflow, currentPatient, currentStudy, patientName, fmtDate, ageFrom, Workflow, defaultPrefs } from './state/store'
import { initCornerstone } from './core/cs'
import { hookAnnotationEvents, applyAllBindings, TOOLS } from './core/viewerCtl'
import { startMeasurementPersistence } from './core/measurements'
import { restoreLibrary, importFiles, filesFromDataTransfer, loadRealCases, persistLibrary } from './core/dicomImport'
import * as db from './core/db'
import { Icon, Logo } from './ui/Icon'
import { Modal } from './ui/Modal'
import { PatientBrowser } from './workspaces/PatientBrowser'
import { ImageViewing } from './workspaces/ImageViewing'
import { Processing } from './workspaces/Processing'
import { Reporting } from './workspaces/Reporting'
import { ExportWs } from './workspaces/ExportWs'
import { Home } from './workspaces/Home'

const WF: { id: Workflow; label: string }[] = [
  { id: 'browser', label: 'Patient Browser' },
  { id: 'viewing', label: 'Image Viewing' },
  { id: 'processing', label: 'Advanced Processing' },
  { id: 'reporting', label: 'Reporting' },
  { id: 'export', label: 'Export and Distribution' },
]

export default function App() {
  const wf = useApp((s) => s.workflow)
  const ready = useApp((s) => s.ready)
  const busy = useApp((s) => s.busy)
  const packStatus = useApp((s) => s.packStatus)
  const toasts = useApp((s) => s.toasts)
  const modal = useApp((s) => s.modal)
  const studyUID = useApp((s) => s.currentStudyUID)
  const [fatal, setFatal] = useState('')
  const [drag, setDrag] = useState(false)
  const [full, setFull] = useState(false)

  useEffect(() => {
    ;(async () => {
      try {
        await initCornerstone()
        hookAnnotationEvents()
        startMeasurementPersistence()
        const prefs = await db.kvGet<any>('prefs')
        const reports = await db.kvGet<any>('reports')
        if (prefs) set({ prefs: { ...defaultPrefs, ...prefs } })
        if (reports) set({ reports })
        await restoreLibrary()
        set({ ready: true })
        if (!(await db.kvGet<boolean>('seededRealCases')) && Object.keys(state.lib.studies).length === 0) {
          await loadRealCases(true)
          setWorkflow('browser')
        }
      } catch (e: any) {
        console.error(e)
        setFatal(String(e?.message || e))
      }
    })()
    const fs = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', fs)
    return () => document.removeEventListener('fullscreenchange', fs)
  }, [])
  useEffect(() => { if (ready) db.kvSet('prefs', state.prefs) }, [useApp((s) => s.prefs), ready])
  useEffect(() => { if (ready) db.kvSet('reports', state.reports) }, [useApp((s) => s.reports), ready])
  useEffect(() => { applyAllBindings() }, [useApp((s) => s.prefs)])
  useEffect(() => { if (ready) persistLibrary() }, [studyUID])

  const pat = currentPatient(), st = currentStudy()
  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault(); setDrag(false)
    const files = await filesFromDataTransfer(e.dataTransfer)
    if (files.length) { await importFiles(files); setWorkflow('browser') }
  }
  if (fatal) return <div style={{ padding: 40 }}><h2>RadView could not start</h2><p>{fatal}</p><p className="dim">RadView needs a recent desktop browser with WebGL2 and IndexedDB enabled (Chrome, Edge or Firefox).</p></div>
  return (
    <div className={'app' + (drag ? ' drop' : '')} onDragOver={(e) => { e.preventDefault(); setDrag(true) }} onDragLeave={(e) => { if (e.currentTarget === e.target) setDrag(false) }} onDrop={onDrop}>
      <div className="topbar">
        <div className="logo" onClick={() => setWorkflow('home')} title="RadView home"><Logo size={26} /><div><b>RadView</b><small>Advanced Medical Imaging Workstation</small></div></div>
        <button className={'tbtn' + (wf === 'home' ? ' on' : '')} onClick={() => setWorkflow('home')}><Icon name="house" />Home</button>
        <button className={'tbtn' + (wf === 'browser' ? ' on' : '')} onClick={() => setWorkflow('browser')}><Icon name="users" />Patient Browser</button>
        <button className={'tbtn' + (wf === 'worklist' ? ' on' : '')} onClick={() => setWorkflow('worklist')}><Icon name="list-checks" />Worklist</button>
        <div className="spacer" />
        {pat && <div className="chip" onClick={() => set({ modal: 'patient' })} title="Current patient information"><Icon name="user" size={13} /><span>{patientName(pat.name)}</span><span className="k">{pat.sex} {ageFrom(pat.dob, st?.date)} · {pat.id}</span></div>}
        {st && <div className="chip" onClick={() => set({ modal: 'study' })} title="Current study information"><Icon name="file-text" size={13} /><span>{st.modality} {fmtDate(st.date)}</span><span className="k">{st.desc}</span></div>}
        <div className="spacer" />
        <button className="tbtn" onClick={() => set({ modal: 'settings' })} title="Application settings"><Icon name="settings" /></button>
        <button className="tbtn" onClick={() => set({ modal: 'help' })} title="Help"><Icon name="circle-help" /></button>
        <button className="tbtn" onClick={() => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => toast('Fullscreen is not allowed here', 'error')) }} title="Fullscreen mode"><Icon name={full ? 'minimize' : 'maximize'} /></button>
      </div>
      <div className="main">
        <div className="wfnav">
          {WF.map((w, i) => (
            <button key={w.id} className={'wfitem' + (wf === w.id ? ' on' : '')} onClick={() => setWorkflow(w.id)} title={w.label}>
              <span className="n">{i + 1}</span><span className="t">{w.label}</span>
            </button>
          ))}
        </div>
        <div className="workspace">
          {!ready ? <div style={{ padding: 40 }}><span className="spin" />Starting RadView...</div> : (
            <>
              {wf === 'home' && <Home />}
              {wf === 'browser' && <PatientBrowser />}
              {wf === 'worklist' && <PatientBrowser worklist />}
              {wf === 'viewing' && <ImageViewing />}
              {wf === 'processing' && <Processing />}
              {wf === 'reporting' && <Reporting />}
              {wf === 'export' && <ExportWs />}
            </>
          )}
        </div>
      </div>
      <div className="footer">
        <span>RadView is an independent software project developed by Abdelrahman Osama. It is not affiliated with, endorsed by or derived from any commercial imaging vendor.</span>
        <span className="spacer" />
        <span>Not for clinical diagnosis. Research and education use only.</span>
        <a onClick={() => set({ modal: 'about' })}>About</a>
      </div>
      {packStatus && <div style={{ position: 'fixed', left: 12, bottom: 12, zIndex: 90, background: '#0b1226', border: '1px solid #2a3a66', borderRadius: 4, padding: '6px 12px', fontSize: 12 }}><span className="spin" /> {packStatus}</div>}
      {busy && <div className="busy"><div className="box"><span className="spin" />{busy.label}{busy.progress !== undefined && <div className="bar"><i style={{ width: Math.round(busy.progress * 100) + '%' }} /></div>}</div></div>}
      <div className="toasts">{toasts.map((t) => <div key={t.id} className={'toast ' + t.kind}>{t.text}</div>)}</div>
      {modal && <Modals which={modal} />}
    </div>
  )
}

function Modals({ which }: { which: NonNullable<ReturnType<typeof useApp<any>>> }) {
  const close = () => set({ modal: null })
  const prefs = useApp((s) => s.prefs)
  const pat = currentPatient(), st = currentStudy()
  const mouseTools = [...TOOLS.filter((t) => t.mouse).map((t) => [t.name, t.label]), ['None', 'None']]
  if (which === 'patient')
    return <Modal title="Current patient" onClose={close}>{pat ? <div className="kv">
      <span className="k">Patient name</span><span>{patientName(pat.name)}</span><span className="k">Patient ID</span><span>{pat.id}</span><span className="k">Date of birth</span><span>{fmtDate(pat.dob)}</span><span className="k">Age</span><span>{ageFrom(pat.dob, st?.date)}</span><span className="k">Sex</span><span>{pat.sex}</span>
    </div> : 'No patient selected.'}</Modal>
  if (which === 'study')
    return <Modal title="Current study" onClose={close}>{st ? <div className="kv">
      <span className="k">Study description</span><span>{st.desc}</span><span className="k">Study date</span><span>{fmtDate(st.date)}</span><span className="k">Modality</span><span>{st.modality}</span><span className="k">Accession</span><span>{st.accession || '-'}</span><span className="k">Series</span><span>{st.seriesUIDs.length}</span><span className="k">Study UID</span><span style={{ wordBreak: 'break-all' }}>{st.uid}</span>
    </div> : 'No study open.'}</Modal>
  if (which === 'help')
    return <Modal title="RadView help" onClose={close} width={620}>
      <div className="col" style={{ lineHeight: 1.5 }}>
        <b>Workflow</b>
        <div>1 Patient Browser: import DICOM files, folders or ZIP archives (or drag them on the window), search, filter, preview and open studies. 2 Image Viewing: stack, MPR, MIP and comparison layouts. 3 Advanced Processing: segmentation, bone removal, curved MPR, vessel analysis, parallel ranges. 4 Reporting. 5 Export and Distribution.</div>
        <b>Default mouse</b>
        <div>Left drag: Window/Level (or the selected tool) · Right drag: Zoom · Middle drag: Pan · Wheel: scroll slices. Change in Settings.</div>
        <b>Keys</b>
        <div>Delete: remove the selected measurement · Esc: cancel a drawing.</div>
        <b>Measurements</b>
        <div>Pick a tool in the left panel and draw. Drag handles to edit. Results appear on the image and in the Measurements list (save, CSV/JSON export).</div>
        <b>Bundled CT cases</b>
        <div>RadView is a CT (computed tomography) workstation. It preloads real, de-identified public CT studies (TCIA, CC BY). "Load real CT cases" in the Patient Browser reloads them. Other modalities (MR, X-ray, PET...) are not supported and are skipped on import.</div>
        <b>Limits</b>
        <div>RadView is not a certified medical device and gives no diagnostic results. Features that are not implemented are labelled as planned.</div>
      </div></Modal>
  if (which === 'about')
    return <Modal title="About RadView" onClose={close} width={560}>
      <div className="col" style={{ lineHeight: 1.5 }}>
        <div className="row"><Logo size={40} /><div><b style={{ fontSize: 16 }}>RadView</b><div className="dim">Advanced Medical Imaging Workstation</div><div>Developed by <b>Abdelrahman Osama</b> (عبدالرحمن أسامة)</div></div></div>
        <div>RadView is an independent, open-source-based software project, developed from scratch. It is a general workstation design reference only; it contains no code, logos, trademarks, product names, branding or assets of any commercial imaging vendor, and is not affiliated with or endorsed by any of them.</div>
        <div>Built with Cornerstone3D, vtk.js, dicom-parser, JSZip, jsPDF, React and Lucide icons (all open-source; see THIRD_PARTY_LICENSES.txt).</div>
        <div>Not a medical device. Not for diagnostic use. Bundled real cases come from The Cancer Imaging Archive (de-identified, CC BY; see DATA_SOURCES.md in the project). Demo phantoms are synthetic. No images are uploaded anywhere: all processing runs locally in your browser.</div>
      </div></Modal>
  return <Modal title="Application settings" onClose={close} width={560}>
    <div className="col">
      <b>Mouse interaction</b>
      <div className="kv">
        <span className="k">Left button</span><span className="dim">Selected toolbar tool (currently {TOOLS.find((t) => t.name === state.activeTool)?.label})</span>
        {([['mouseRight', 'Right button'], ['mouseMiddle', 'Middle button']] as const).map(([k, l]) => (
          <><span className="k" key={k + 'l'}>{l}</span><select key={k} value={prefs[k]} onChange={(e) => set({ prefs: { ...prefs, [k]: e.target.value } })}>{mouseTools.map(([n, lab]) => <option key={n} value={n}>{lab}</option>)}</select></>
        ))}
        <span className="k">Mouse wheel</span>
        <select value={prefs.mouseWheel} onChange={(e) => set({ prefs: { ...prefs, mouseWheel: e.target.value } })}><option value="StackScroll">Scroll slices</option><option value="Zoom">Zoom</option><option value="None">None</option></select>
        <span className="k">Cine speed</span>
        <select value={prefs.cineFps} onChange={(e) => set({ prefs: { ...prefs, cineFps: +e.target.value } })}>{[4, 8, 12, 20, 30].map((f) => <option key={f} value={f}>{f} fps</option>)}</select>
        <span className="k">Image overlay</span>
        <label className="row"><input type="checkbox" checked={prefs.showOverlay} onChange={(e) => set({ prefs: { ...prefs, showOverlay: e.target.checked } })} />Show patient/image text on viewports</label>
      </div>
      <b>Data</b>
      <div className="dim">Mode: local mode. Studies, measurements, reports and preferences are stored in this browser (IndexedDB) only. Cloud persistence with Supabase is planned (schema included in the project, not connected).</div>
      <div className="row"><button className="btn" onClick={() => { set({ prefs: { ...defaultPrefs } }); toast('Preferences reset', 'ok') }}>Reset preferences</button>
        <button className="btn danger" onClick={async () => { if (confirm('Delete ALL locally stored studies, measurements and reports?')) { await db.clearAll(); location.reload() } }}>Erase all local data</button>
        <button className="btn" onClick={() => loadRealCases()}>Load real public cases</button></div>
    </div>
  </Modal>
}
