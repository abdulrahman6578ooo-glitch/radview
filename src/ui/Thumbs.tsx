import { useEffect, useState } from 'react'
import { Series } from '../state/store'
import { renderThumb } from '../core/imageUtil'
import { ensureInstances } from '../core/dicomImport'

const cache = new Map<string, string>()
export function Thumb({ series, sel, onClick, onDouble, cap }: { series: Series; sel?: boolean; onClick?: () => void; onDouble?: () => void; cap?: string }) {
  const [src, setSrc] = useState(cache.get(series.uid) || '')
  const [bad, setBad] = useState(false)
  useEffect(() => {
    if (cache.has(series.uid)) { setSrc(cache.get(series.uid)!); return }
    const inst = series.instances[Math.floor(series.instances.length / 2)]
    if (!inst) return
    let dead = false
    ensureInstances([inst]).then(() => renderThumb(inst.imageId)).then((u) => { cache.set(series.uid, u); !dead && setSrc(u) }).catch(() => !dead && setBad(true))
    return () => { dead = true }
  }, [series.uid])
  return (
    <div className={'thumb' + (sel ? ' sel' : '')} onClick={onClick} onDoubleClick={onDouble} title={`${series.desc || 'Series ' + series.number} (${series.instances.length} images)`}>
      {src ? <img src={src} alt="" /> : <div style={{ width: 92, height: 92, display: 'flex', alignItems: 'center', justifyContent: 'center', color: bad ? '#ff6b6b' : '#8b98b8' }}>{bad ? 'N/A' : '...'}</div>}
      <div className="cap">{cap ?? `#${series.number} ${series.desc || series.modality}`}</div>
      <div className="cap">{series.instances.length} img</div>
    </div>
  )
}
export function clearThumbCache(uid?: string) { if (uid) cache.delete(uid); else cache.clear() }
