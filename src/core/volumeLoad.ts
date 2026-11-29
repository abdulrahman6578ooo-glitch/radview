import { cornerstone as cs } from './cs'
import { Series, set } from '../state/store'
import { loadImage } from './imageUtil'
import { ensureSeriesLoaded } from './dicomImport'

export interface VolumeCheck { ok: boolean; reason?: string }
export function checkVolumeSeries(se?: Series): VolumeCheck {
  if (!se) return { ok: false, reason: 'No series selected.' }
  const ins = se.instances
  if (ins.length < 5) return { ok: false, reason: `This series has only ${ins.length} image(s). MPR/3D needs a volumetric stack of at least 5 slices.` }
  if (ins.some((i) => i.pos === undefined)) return { ok: false, reason: 'Slice positions (ImagePositionPatient) are missing, so the stack cannot be reconstructed as a volume.' }
  const r = ins[0].rows, c = ins[0].cols
  if (ins.some((i) => i.rows !== r || i.cols !== c)) return { ok: false, reason: 'Images in this series have different sizes. It cannot be reconstructed as a volume.' }
  return { ok: true }
}
export const volumeIdFor = (se: Series) => `cornerstoneStreamingImageVolume:rv-${se.uid}-${se.instances.length}`

export async function ensureVolume(se: Series): Promise<any> {
  const id = volumeIdFor(se)
  const cached = (cs as any).cache.getVolume(id)
  if (cached) return cached
  await ensureSeriesLoaded(se)
  const ids = se.instances.map((i) => i.imageId)
  let done = 0
  const batch = 16
  for (let i = 0; i < ids.length; i += batch) {
    await Promise.all(ids.slice(i, i + batch).map((x) => loadImage(x)))
    done = Math.min(ids.length, i + batch)
    set({ busy: { label: `Loading volume ${done}/${ids.length} slices...`, progress: done / ids.length } })
  }
  set({ busy: { label: 'Building volume...' } })
  const vol = await (cs as any).volumeLoader.createAndCacheVolumeFromImages(id, ids)
  return vol
}

export interface Vol {
  dims: [number, number, number]
  spacing: [number, number, number]
  origin: [number, number, number]
  dir: number[] // 9: i, j, k axes in world
  data: Float32Array | Int16Array | Uint16Array | Int32Array | Uint8Array
}
export function toVol(volume: any): Vol {
  let data: any
  try { data = volume.voxelManager?.getCompleteScalarDataArray?.() } catch { /* */ }
  if (!data) data = volume.getScalarData?.() || volume.scalarData
  return { dims: volume.dimensions, spacing: volume.spacing, origin: volume.origin, dir: Array.from(volume.direction), data }
}
