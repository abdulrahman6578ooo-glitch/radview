import { useEffect, useRef, useState } from 'react'
import { Series } from '../state/store'
import { loadImage, drawImage, defaultWL } from '../core/imageUtil'
import { ensureInstances } from '../core/dicomImport'

export function Preview({ series, size = 300 }: { series?: Series; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [i, setI] = useState(0)
  const [err, setErr] = useState('')
  const n = series?.instances.length || 0
  useEffect(() => { setI(Math.floor(n / 2)); setErr('') }, [series?.uid, n])
  useEffect(() => {
    let dead = false
    if (!series || !series.instances[i]) return
    ensureInstances([series.instances[i]]).then(() => loadImage(series.instances[i].imageId))
      .then((img) => {
        if (dead || !ref.current) return
        const { ww, wc } = defaultWL(img)
        drawImage(img, ref.current, ww, wc)
        setErr('')
      })
      .catch((e) => !dead && setErr('Cannot decode image: ' + (e?.message || e)))
    return () => { dead = true }
  }, [series, i])
  if (!series) return <div className="dim" style={{ padding: 20 }}>Select a series to preview its images.</div>
  return (
    <div className="col" style={{ alignItems: 'center' }}>
      <div style={{ width: size, height: size, background: '#000', border: '1px solid #3a4f86', position: 'relative' }}
        onWheel={(e) => setI((v) => Math.max(0, Math.min(n - 1, v + (e.deltaY > 0 ? 1 : -1))))}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
        {err && <div style={{ position: 'absolute', inset: 0, color: '#ff6b6b', padding: 10 }}>{err}</div>}
        <div className="ov tl">{i + 1} / {n}</div>
      </div>
      <input type="range" min={0} max={Math.max(0, n - 1)} value={i} onChange={(e) => setI(+e.target.value)} style={{ width: size }} />
    </div>
  )
}
