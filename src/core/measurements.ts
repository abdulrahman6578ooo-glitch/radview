import { csTools } from './cs'
import * as db from './db'
import { state, Library, toast, bumpMeasurements } from '../state/store'
import { listMeasurements, refreshAnnotationViews } from './viewerCtl'

const T: any = csTools

function studyMaps(studyUID: string, lib: Library) {
  const st = lib.studies[studyUID]
  const byImage = new Map<string, { sop: string; frame?: number }>()
  const bySop = new Map<string, string>()
  for (const su of st?.seriesUIDs || []) for (const i of lib.series[su]?.instances || []) {
    byImage.set(i.imageId, { sop: i.sop, frame: i.frame })
    bySop.set(i.sop + '#' + (i.frame || 0), i.imageId)
  }
  return { byImage, bySop }
}

export function studyImageIdSet(studyUID: string | null): Set<string> {
  if (!studyUID) return new Set()
  return new Set(studyMaps(studyUID, state.lib).byImage.keys())
}

export async function saveMeasurements(studyUID: string) {
  const { byImage } = studyMaps(studyUID, state.lib)
  const rows = listMeasurements(new Set(byImage.keys())).filter((r) => r.imageId)
  const out = rows.map((r) => {
    const a = JSON.parse(JSON.stringify(r.annotation))
    const ref = byImage.get(r.imageId!)!
    return { ann: a, sop: ref.sop, frame: ref.frame }
  })
  await db.kvSet('meas:' + studyUID, out)
  return out.length
}

export async function restoreMeasurements(studyUID: string) {
  const saved = await db.kvGet<{ ann: any; sop: string; frame?: number }[]>('meas:' + studyUID)
  if (!saved?.length) return 0
  const { bySop } = studyMaps(studyUID, state.lib)
  const existing = new Set((T.annotation.state.getAllAnnotations() as any[]).map((a) => a.annotationUID))
  let n = 0
  for (const s of saved) {
    const id = bySop.get(s.sop + '#' + (s.frame || 0))
    if (!id || existing.has(s.ann.annotationUID)) continue
    s.ann.metadata.referencedImageId = id
    s.ann.data.cachedStats = {}
    s.ann.invalidated = true
    try { T.annotation.state.addAnnotation(s.ann, s.ann.metadata.FrameOfReferenceUID); n++ } catch (e) { console.warn('restore annotation', e) }
  }
  if (n) { refreshAnnotationViews(); bumpMeasurements() }
  return n
}

let timer: any
export function startMeasurementPersistence() {
  const E = T.Enums.Events
  const h = () => {
    clearTimeout(timer)
    timer = setTimeout(() => { if (state.currentStudyUID) saveMeasurements(state.currentStudyUID).catch(() => { /* */ }) }, 600)
  }
  const et = (window as any).__cs?.eventTarget
  if (!et) return
  for (const ev of [E.ANNOTATION_COMPLETED, E.ANNOTATION_MODIFIED, E.ANNOTATION_REMOVED]) et.addEventListener(ev, h)
}
void toast
