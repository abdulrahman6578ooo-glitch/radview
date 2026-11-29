import dicomParser from 'dicom-parser'
import JSZip from 'jszip'
import { wadouri } from '@cornerstonejs/dicom-image-loader'
import * as db from './db'
import { state, set, toast, Library, Instance, Series, Study, Patient } from '../state/store'

export const fileBlobs = new Map<string, Blob>() // sop -> blob
const baseIds = new Map<string, string>() // sop -> dicomfile:N (registered lazily, only for images that are actually opened)
const seenSops = new Set<string>()

// Register the stored DICOM file for an instance on demand (keeps memory low with 50+ cases).
export async function ensureInstances(insts: Instance[]) {
  for (const inst of insts) {
    let base = baseIds.get(inst.sop)
    if (!base) {
      const buf = await db.getFile(inst.sop)
      if (!buf) continue
      const blob = new Blob([buf], { type: 'application/dicom' })
      base = wadouri.fileManager.add(blob)
      baseIds.set(inst.sop, base)
      fileBlobs.set(inst.sop, blob)
    }
    inst.imageId = inst.frame ? `${base}?frame=${inst.frame}` : base
  }
}
export const ensureSeriesLoaded = (se: { instances: Instance[] }) => ensureInstances(se.instances)

function str(ds: dicomParser.DataSet, tag: string) {
  try { return (ds.string(tag) || '').trim() } catch { return '' }
}
function nums(ds: dicomParser.DataSet, tag: string, n: number): number[] | undefined {
  const out: number[] = []
  for (let i = 0; i < n; i++) {
    let v: number | undefined
    try { v = ds.floatString(tag, i) } catch { v = undefined }
    if (v === undefined || Number.isNaN(v)) return undefined
    out.push(v)
  }
  return out
}

export interface ParsedInstance {
  sop: string; studyUID: string; seriesUID: string
  patient: Patient; study: Omit<Study, 'seriesUIDs'>
  series: Omit<Series, 'instances'>
  number: number; pos?: number; frames: number; rows: number; cols: number
}

export function parseBytes(bytes: Uint8Array): ParsedInstance {
  const ds = dicomParser.parseDicom(bytes, { untilTag: 'x7fe00010' })
  const sop = str(ds, 'x00080018')
  const studyUID = str(ds, 'x0020000d')
  const seriesUID = str(ds, 'x0020000e')
  const rows = ds.uint16('x00280010') || 0
  const cols = ds.uint16('x00280011') || 0
  if (!sop || !studyUID || !seriesUID) throw new Error('Missing required DICOM identifiers (SOP/Study/Series UID)')
  if (!rows || !cols) throw new Error('Not an image object (no Rows/Columns)')
  const pid = str(ds, 'x00100020')
  const name = str(ds, 'x00100010') || pid
  const patient: Patient = { key: (pid || 'noid') + '|' + name, name, id: pid, dob: str(ds, 'x00100030'), sex: str(ds, 'x00100040') }
  const iop = nums(ds, 'x00200037', 6)
  const ipp = nums(ds, 'x00200032', 3)
  let pos: number | undefined
  if (iop && ipp) {
    const r = iop.slice(0, 3), c = iop.slice(3, 6)
    const n = [r[1] * c[2] - r[2] * c[1], r[2] * c[0] - r[0] * c[2], r[0] * c[1] - r[1] * c[0]]
    pos = n[0] * ipp[0] + n[1] * ipp[1] + n[2] * ipp[2]
  }
  const modality = str(ds, 'x00080060') || 'OT'
  return {
    sop, studyUID, seriesUID, patient,
    study: { uid: studyUID, patientKey: patient.key, date: str(ds, 'x00080020'), time: str(ds, 'x00080030'), desc: str(ds, 'x00081030'), modality, accession: str(ds, 'x00080050') },
    series: { uid: seriesUID, studyUID, number: parseInt(str(ds, 'x00200011')) || 0, desc: str(ds, 'x0008103e'), modality, bodyPart: str(ds, 'x00180015') },
    number: parseInt(str(ds, 'x00200013')) || 0,
    pos,
    frames: parseInt(str(ds, 'x00280008')) || 1,
    rows, cols,
  }
}

function addToLibrary(lib: Library, p: ParsedInstance, blob: Blob): boolean {
  const base = baseIds.get(p.sop) || ''
  const isNew = !seenSops.has(p.sop)
  seenSops.add(p.sop)
  lib.patients[p.patient.key] ||= p.patient
  let st = lib.studies[p.studyUID]
  if (!st) st = lib.studies[p.studyUID] = { ...p.study, seriesUIDs: [] }
  if (!st.seriesUIDs.includes(p.seriesUID)) st.seriesUIDs.push(p.seriesUID)
  const mods = new Set(st.seriesUIDs.map((u) => (lib.series[u]?.modality || p.series.modality)).concat(p.series.modality))
  st.modality = [...mods].join(', ')
  let se = lib.series[p.seriesUID]
  if (!se) se = lib.series[p.seriesUID] = { ...p.series, instances: [] }
  const have = new Set(se.instances.map((i) => i.sop + '#' + (i.frame || 0)))
  for (let f = 1; f <= p.frames; f++) {
    const key = p.sop + '#' + (p.frames > 1 ? f : 0)
    if (have.has(key)) continue
    const inst: Instance = {
      sop: p.sop,
      imageId: base ? (p.frames > 1 ? `${base}?frame=${f}` : base) : '',
      number: p.frames > 1 ? f : p.number,
      pos: p.frames > 1 ? undefined : p.pos,
      frame: p.frames > 1 ? f : undefined,
      rows: p.rows, cols: p.cols,
    }
    se.instances.push(inst)
  }
  return isNew
}

export function sortSeries(lib: Library) {
  for (const se of Object.values(lib.series)) {
    se.instances.sort((a, b) => {
      if (a.pos !== undefined && b.pos !== undefined && a.pos !== b.pos) return a.pos - b.pos
      return a.number - b.number
    })
  }
}

async function collect(files: File[]): Promise<{ name: string; data: Uint8Array }[]> {
  const out: { name: string; data: Uint8Array }[] = []
  for (const f of files) {
    const lower = f.name.toLowerCase()
    if (lower.endsWith('.zip')) {
      try {
        const zip = await JSZip.loadAsync(f)
        const entries = Object.values(zip.files).filter((e) => !e.dir && !/(^|\/)(__MACOSX|\.DS_Store)/.test(e.name))
        for (const e of entries) out.push({ name: e.name, data: await e.async('uint8array') })
      } catch (e) {
        toast(`Could not read ZIP "${f.name}": ${(e as Error).message}`, 'error')
      }
    } else {
      out.push({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) })
    }
  }
  return out
}

export interface ImportResult { imported: number; duplicates: number; invalid: { name: string; reason: string }[] }

export async function importFiles(files: File[], quiet = false): Promise<ImportResult> {
  const res: ImportResult = { imported: 0, duplicates: 0, invalid: [] }
  if (!quiet) set({ busy: { label: 'Reading files...' } })
  try {
    const entries = await collect(files)
    const lib = state.lib
    let done = 0
    for (const e of entries) {
      done++
      if (done % 20 === 0) {
        if (!quiet) set({ busy: { label: `Importing DICOM ${done}/${entries.length}`, progress: done / entries.length } })
        await new Promise((r) => setTimeout(r, 0))
      }
      if (/\.(txt|json|md|html|png|jpe?g|csv|xml|pdf)$/i.test(e.name)) { res.invalid.push({ name: e.name, reason: 'Not a DICOM file' }); continue }
      try {
        const p = parseBytes(e.data)
        if (p.series.modality !== 'CT') { res.invalid.push({ name: e.name, reason: `RadView is a CT workstation; ${p.series.modality} images are not supported` }); continue }
        const blob = new Blob([e.data as BlobPart], { type: 'application/dicom' })
        const isNew = addToLibrary(lib, p, blob)
        if (isNew) {
          res.imported++
          await db.putFile(p.sop, e.data.buffer.slice(e.data.byteOffset, e.data.byteOffset + e.data.byteLength) as ArrayBuffer)
        } else res.duplicates++
      } catch (err) {
        res.invalid.push({ name: e.name, reason: (err as Error).message || 'Unreadable DICOM' })
      }
    }
    sortSeries(lib)
    await persistLibrary()
    set({ lib: { ...lib } })
  } finally {
    if (!quiet) set({ busy: null })
  }
  if (quiet) return res
  if (res.imported) toast(`Imported ${res.imported} DICOM instance(s)` + (res.duplicates ? `, ${res.duplicates} duplicate(s) skipped` : ''), 'ok')
  else if (res.duplicates && !res.invalid.length) toast('Those images are already imported', 'info')
  if (res.invalid.length)
    toast(`${res.invalid.length} file(s) skipped (invalid or unsupported DICOM). First: ${res.invalid[0].name} - ${res.invalid[0].reason}`, 'error')
  return res
}

export async function persistLibrary() {
  const slim: Library = JSON.parse(JSON.stringify(state.lib, (k, v) => (k === 'imageId' ? undefined : v)))
  await db.kvSet('library', slim)
  await db.kvSet('viewed', Object.values(state.lib.studies).filter((s) => s.viewed).map((s) => s.uid))
}

export async function restoreLibrary() {
  const slim = await db.kvGet<Library>('library')
  if (!slim) return
  const lib: Library = { patients: slim.patients, studies: slim.studies, series: slim.series }
  const viewed = new Set((await db.kvGet<string[]>('viewed')) || [])
  for (const s of Object.values(lib.studies)) s.viewed = viewed.has(s.uid)
  for (const se of Object.values(lib.series)) {
    const keep: Instance[] = []
    for (const inst of se.instances) {
      inst.imageId = ''
      keep.push(inst)
      seenSops.add(inst.sop)
    }
    se.instances = keep
  }
  set({ lib })
}

export async function deleteStudy(uid: string) {
  const lib = state.lib
  const st = lib.studies[uid]
  if (!st) return
  for (const su of st.seriesUIDs) {
    const se = lib.series[su]
    for (const i of se?.instances || []) {
      await db.delFile(i.sop)
      const b = baseIds.get(i.sop)
      if (b) {
        try { wadouri.fileManager.remove(parseInt(b.split(':')[1])) } catch { /* ignore */ }
        baseIds.delete(i.sop); fileBlobs.delete(i.sop)
      }
    }
    delete lib.series[su]
  }
  delete lib.studies[uid]
  const pk = st.patientKey
  if (!Object.values(lib.studies).some((s) => s.patientKey === pk)) delete lib.patients[pk]
  const reports = { ...state.reports }; delete reports[uid]
  await db.kvSet('reports', reports)
  await persistLibrary()
  set({
    lib: { ...lib }, reports,
    currentStudyUID: state.currentStudyUID === uid ? null : state.currentStudyUID,
    currentSeriesUID: state.currentStudyUID === uid ? null : state.currentSeriesUID,
    compareStudyUID: state.compareStudyUID === uid ? null : state.compareStudyUID,
  })
}

export interface CasePackInfo { file: string; title: string; cases: number; mb: number }

// Case data folder: default ./samples/, or set VITE_DATA_BASE at build time (e.g. https://my-host/radview-data/) or localStorage 'rvDataBase' at runtime.
const dataBase = () => (localStorage.getItem('rvDataBase') || (import.meta.env.VITE_DATA_BASE as string) || import.meta.env.BASE_URL + 'samples/').replace(/\/?$/, '/')

async function fetchPack(file: string): Promise<File> {
  const r = await fetch(dataBase() + file)
  if (!r.ok) throw new Error(file + ' not found (HTTP ' + r.status + ')')
  return new File([await r.blob()], file)
}

// First the small core set (blocking, so the app is usable fast), then the remaining case packs
// are fetched and imported one by one in the background (lazy), without blocking the UI.
export async function loadRealCases(auto = false) {
  set({ busy: { label: 'Loading real public de-identified CT cases...' } })
  let packs: CasePackInfo[] = []
  try {
    const r = await fetch(dataBase() + 'index.json')
    if (r.ok) packs = (await r.json()).packs || []
    await importFiles([await fetchPack('radview-real-cases.zip')])
    await db.kvSet('seededRealCases', true)
  } catch (e) {
    set({ busy: null })
    if (!auto) toast('Could not load real cases: ' + (e as Error).message, 'error')
    return
  }
  if (packs.length) void loadPacksBackground(packs, auto)
}

async function loadPacksBackground(packs: CasePackInfo[], auto: boolean) {
  const done = new Set((await db.kvGet<string[]>('seededPacks')) || [])
  let added = 0
  for (const p of packs) {
    if (auto && done.has(p.file)) continue
    try {
      set({ packStatus: `Loading case pack: ${p.title} (${packs.indexOf(p) + 1}/${packs.length})...` })
      const res = await importFiles([await fetchPack(p.file)], true)
      added += res.imported
      done.add(p.file); await db.kvSet('seededPacks', [...done])
    } catch (e) { toast('Case pack failed: ' + (e as Error).message, 'error') }
  }
  set({ packStatus: null })
  toast(added ? `Case packs loaded: ${added} more DICOM images` : 'Case packs already loaded', 'ok')
}

// Drag & drop folder traversal
export async function filesFromDataTransfer(dt: DataTransfer): Promise<File[]> {
  const out: File[] = []
  const walk = async (entry: any): Promise<void> => {
    if (entry.isFile) {
      await new Promise<void>((res) => entry.file((f: File) => { out.push(f); res() }, () => res()))
    } else if (entry.isDirectory) {
      const reader = entry.createReader()
      const readAll = async () => {
        const batch: any[] = await new Promise((res) => reader.readEntries(res, () => res([])))
        if (batch.length) { for (const b of batch) await walk(b); await readAll() }
      }
      await readAll()
    }
  }
  const items = Array.from(dt.items || [])
  if (items.length && (items[0] as any).webkitGetAsEntry) {
    const entries = items.map((i) => (i as any).webkitGetAsEntry()).filter(Boolean)
    for (const e of entries) await walk(e)
  } else out.push(...Array.from(dt.files))
  return out
}
