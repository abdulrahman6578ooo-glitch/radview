import { useEffect, useMemo, useRef, useState } from 'react'
import JSZip from 'jszip'
import { useApp, set, state, currentSeries, toast, patientName, currentPatient } from '../state/store'
import { checkVolumeSeries, ensureVolume, toVol, Vol } from '../core/volumeLoad'
import * as P from '../core/proc'
import { Icon } from '../ui/Icon'
import { SliceCanvas, GrayCanvas } from '../ui/SliceCanvas'
import { Vtk3D } from '../ui/Vtk3D'
import { download, safe } from '../core/files'

type Tab = 'seg' | 'bone' | 'cpr' | 'par'
const TABS: [Tab, string][] = [['seg', 'Segmentation'], ['bone', 'Bone removal'], ['cpr', 'Curved MPR / Vessel'], ['par', 'Parallel ranges']]

export function Processing() {
  const serUID = useApp((s) => s.currentSeriesUID)
  const lib = useApp((s) => s.lib)
  const series = serUID ? lib.series[serUID] : currentSeries()
  const check = useMemo(() => checkVolumeSeries(series), [series])
  const [vol, setVol] = useState<Vol | null>(null)
  const [tab, setTab] = useState<Tab>((state.procTab as Tab) || 'seg')
  const reqTab = useApp((x) => x.procTab)
  useEffect(() => { if (reqTab) setTab(reqTab as Tab) }, [reqTab])
  const [err, setErr] = useState('')
  useEffect(() => {
    setVol(null); setErr('')
    if (!series || !check.ok) return
    let dead = false
    ;(async () => {
      try {
        set({ busy: { label: 'Loading volume for processing...' } })
        const v = await ensureVolume(series)
        if (!dead) setVol(toVol(v))
      } catch (e: any) { setErr('Could not load the volume: ' + (e?.message || e)) } finally { set({ busy: null }) }
    })()
    return () => { dead = true }
  }, [series?.uid])
  if (!series) return <Msg icon="cpu" text="No series open. Open a CT study from the Patient Browser first." />
  if (!check.ok) return <Msg icon="box" text={'Advanced processing needs a volumetric CT series. ' + check.reason} />
  if (err) return <Msg icon="triangle-alert" text={err} />
  if (!vol) return <Msg icon="loader" text="Preparing volume..." />
  return (
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div className="tabs" style={{ padding: '0 8px', background: '#080e1f' }}>
        {TABS.map(([id, l]) => <button key={id} className={'tab' + (tab === id ? ' on' : '')} onClick={() => setTab(id)}>{l}</button>)}
        <div className="spacer" />
        <span className="dim" style={{ alignSelf: 'center' }}>{patientName(currentPatient()?.name || '')} · {series.desc} · {vol.dims.join('×')} voxels · {vol.spacing.map((s) => s.toFixed(2)).join('×')} mm</span>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        {tab === 'seg' && <SegTab vol={vol} />}
        {tab === 'bone' && <BoneTab vol={vol} />}
        {tab === 'cpr' && <CprTab vol={vol} />}
        {tab === 'par' && <ParTab vol={vol} />}
      </div>
    </div>
  )
}
function Msg({ icon, text }: { icon: string; text: string }) {
  return <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 10, padding: 30, textAlign: 'center' }} className="dim"><Icon name={icon} size={36} /><div style={{ maxWidth: 520 }}>{text}</div></div>
}
function Slider({ label, min, max, step = 1, value, onChange, unit = '' }: { label: string; min: number; max: number; step?: number; value: number; onChange: (v: number) => void; unit?: string }) {
  return <label className="f">{label}: {value}{unit}<input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} /></label>
}
const Sect = ({ title, children }: { title: string; children: any }) => <div className="sect"><div className="h">{title}</div><div className="b">{children}</div></div>

// ============ Segmentation ============
function SegTab({ vol }: { vol: Vol }) {
  const [k, setK] = useState(Math.floor(vol.dims[2] / 2))
  const mask = useRef<Uint8Array>(new Uint8Array(vol.data.length))
  const [ver, setVer] = useState(0)
  const [lo, setLo] = useState(150), [hi, setHi] = useState(3000)
  const [z0, setZ0] = useState(0), [z1, setZ1] = useState(vol.dims[2] - 1)
  const [tool, setTool] = useState<'seed' | 'brush' | 'erase'>('seed')
  const [rad, setRad] = useState(6)
  const [ww, setWw] = useState(400), [wc, setWc] = useState(40)
  const [show3d, setShow3d] = useState<Int16Array | null>(null)
  const bump = () => setVer((v) => v + 1)
  const stats = useMemo(() => P.maskStats(vol, mask.current), [ver, vol])
  const overlays = useMemo(() => [{ mask: mask.current, color: [255, 60, 60] as [number, number, number] }], [ver])
  const onPtr = (x: number, y: number, kind: string) => {
    const i = Math.round(x), j = Math.round(y)
    if (tool === 'seed' && kind === 'down') {
      const r = P.regionGrow(vol, [i, j, k], lo, hi, mask.current)
      if (!r.count) toast(`Seed voxel is ${Math.round(vol.data[P.idx(vol, i, j, k)])} HU, outside [${lo}, ${hi}]. Adjust the range or click elsewhere.`, 'error')
      else toast(`Region grown: ${r.count} voxels`, 'ok')
      bump()
    } else if (tool !== 'seed' && (kind === 'down' || kind === 'move')) { P.paintDisc(vol, mask.current, i, j, k, rad, tool === 'brush' ? 1 : 0); bump() }
  }
  return (
    <div style={{ display: 'flex', gap: 8, padding: 8, alignItems: 'flex-start', flexWrap: 'wrap' }}>
      <div className="col" style={{ width: 250 }}>
        <Sect title="Threshold / region selection">
          <label className="f">HU range
            <div className="row"><input type="number" style={{ width: 80 }} value={lo} onChange={(e) => setLo(+e.target.value)} /><span>to</span><input type="number" style={{ width: 80 }} value={hi} onChange={(e) => setHi(+e.target.value)} /></div></label>
          <Slider label="First slice" min={0} max={vol.dims[2] - 1} value={z0} onChange={setZ0} />
          <Slider label="Last slice" min={0} max={vol.dims[2] - 1} value={z1} onChange={setZ1} />
          <button className="btn" onClick={() => { P.thresholdMask(vol, lo, hi, z0, z1, mask.current); bump() }}>Apply threshold to slice range</button>
          <div className="row"><button className={'btn' + (tool === 'seed' ? ' on' : '')} onClick={() => setTool('seed')}>Region growing (click seed)</button></div>
        </Sect>
        <Sect title="Manual editing">
          <div className="row"><button className={'btn' + (tool === 'brush' ? ' on' : '')} onClick={() => setTool('brush')}>Brush</button><button className={'btn' + (tool === 'erase' ? ' on' : '')} onClick={() => setTool('erase')}>Eraser</button></div>
          <Slider label="Brush radius" min={1} max={30} value={rad} onChange={setRad} unit=" mm" />
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <button className="btn sm" onClick={() => { mask.current = P.morph(vol, mask.current, 'dilate'); bump() }}>Dilate</button>
            <button className="btn sm" onClick={() => { mask.current = P.morph(vol, mask.current, 'erode'); bump() }}>Erode</button>
            <button className="btn sm" onClick={() => { const { labels, sizes } = P.components(vol, mask.current); let b = 1; sizes.forEach((s, i) => { if (i && s > sizes[b]) b = i }); const m = new Uint8Array(mask.current.length); for (let p = 0; p < m.length; p++) if (labels[p] === b) m[p] = 1; mask.current = m; bump() }}>Keep largest</button>
            <button className="btn sm" onClick={() => { const s = vol.dims[0] * vol.dims[1]; mask.current.fill(0, k * s, (k + 1) * s); bump() }}>Clear slice</button>
            <button className="btn sm danger" onClick={() => { mask.current.fill(0); bump(); setShow3d(null) }}>Clear all</button>
          </div>
        </Sect>
        <Sect title="Segment statistics">
          <div className="kv"><span className="k">Voxels</span><span>{stats.voxels}</span><span className="k">Volume</span><span>{stats.volumeMl.toFixed(2)} mL</span><span className="k">Mean HU</span><span>{stats.mean.toFixed(1)}</span><span className="k">Min / Max HU</span><span>{stats.min.toFixed(0)} / {stats.max.toFixed(0)}</span></div>
          <button className="btn pri" disabled={!stats.voxels} onClick={() => setShow3d(P.applyMask(vol, mask.current, null))}><Icon name="box" />Show segment in 3D</button>
        </Sect>
      </div>
      <div className="col" style={{ flex: 1, minWidth: 340, maxWidth: 600 }}>
        <SliceCanvas vol={vol} k={k} ww={ww} wc={wc} overlays={overlays} onPointer={onPtr} cursor={tool === 'seed' ? 'crosshair' : 'cell'} />
        <Slider label={`Axial slice ${k + 1}/${vol.dims[2]}`} min={0} max={vol.dims[2] - 1} value={k} onChange={setK} />
        <div className="row"><Slider label="Window" min={50} max={3000} value={ww} onChange={setWw} /><Slider label="Level" min={-1000} max={1000} value={wc} onChange={setWc} /></div>
      </div>
      <div style={{ flex: 1, minWidth: 340, height: 460, border: '1px solid var(--line)' }}>
        {show3d ? <Vtk3D vol={vol} data={show3d} preset="CT-Bone" /> : <div className="dim" style={{ padding: 20 }}>3D visualization of the segmented structure appears here after "Show segment in 3D". Only voxels inside the segment are rendered.</div>}
      </div>
    </div>
  )
}

// ============ Bone removal ============
function BoneTab({ vol }: { vol: Vol }) {
  const [k, setK] = useState(Math.floor(vol.dims[2] / 2))
  const [thr, setThr] = useState(400), [dil, setDil] = useState(2), [minV, setMinV] = useState(150)
  const [seeds, setSeeds] = useState<P.V3[]>([])
  const [res, setRes] = useState<{ bone: Uint8Array; removedVoxels: number; keptComponents: number; components: number } | null>(null)
  const [out, setOut] = useState<Int16Array | null>(null)
  const [before, setBefore] = useState(false)
  const run = () => {
    set({ busy: { label: 'Removing bone...' } })
    setTimeout(() => {
      const r = P.boneRemoval(vol, { threshold: thr, dilate: dil, minVoxels: minV, seeds })
      setRes(r); setOut(P.applyMask(vol, null, r.bone)); set({ busy: null })
      toast(`Removed ${r.removedVoxels} voxels (${(r.removedVoxels * vol.spacing[0] * vol.spacing[1] * vol.spacing[2] / 1000).toFixed(1)} mL)`, 'ok')
    }, 30)
  }
  const overlays = useMemo(() => (res ? [{ mask: res.bone, color: [60, 140, 255] as [number, number, number] }] : []), [res])
  return (
    <div style={{ display: 'flex', gap: 8, padding: 8, flexWrap: 'wrap', alignItems: 'flex-start' }}>
      <div className="col" style={{ width: 260 }}>
        <Sect title="Bone removal (CTA)">
          <div className="dim" style={{ fontSize: 11 }}>Threshold-based: structures above the HU threshold are classified as bone, except connected structures containing a vessel seed you place (contrast-filled vessel). Review the result: bone touching the vessel is kept with it.</div>
          <Slider label="Bone threshold" min={150} max={1500} step={10} value={thr} onChange={setThr} unit=" HU" />
          <Slider label="Grow removal margin" min={0} max={6} value={dil} onChange={setDil} unit=" vox" />
          <Slider label="Min. bone component" min={0} max={5000} step={50} value={minV} onChange={setMinV} unit=" vox" />
          <div className="dim">Vessel seeds ({seeds.length}): click the contrast-filled vessel on the slice</div>
          <div className="row"><button className="btn sm" onClick={() => setSeeds([])}>Clear seeds</button></div>
          <button className="btn pri" onClick={run}>Run bone removal</button>
          {res && <div className="kv"><span className="k">Components</span><span>{res.components}</span><span className="k">Protected (vessel)</span><span>{res.keptComponents}</span><span className="k">Removed voxels</span><span>{res.removedVoxels}</span></div>}
          {out && <div className="row"><label className="row"><input type="checkbox" checked={before} onChange={(e) => setBefore(e.target.checked)} />Show original in 3D</label></div>}
        </Sect>
      </div>
      <div className="col" style={{ flex: 1, minWidth: 340, maxWidth: 600 }}>
        <SliceCanvas vol={vol} k={k} ww={600} wc={200} overlays={overlays} points={seeds} onPointer={(x, y, kind) => { if (kind === 'down') setSeeds((s) => [...s, [Math.round(x), Math.round(y), k]]) }} />
        <Slider label={`Axial slice ${k + 1}/${vol.dims[2]} (blue = removed bone)`} min={0} max={vol.dims[2] - 1} value={k} onChange={setK} />
      </div>
      <div style={{ flex: 1, minWidth: 340, height: 460, border: '1px solid var(--line)' }}>
        {out ? <Vtk3D vol={vol} data={before ? vol.data : out} preset="CT-Chest-Vessels" /> : <div className="dim" style={{ padding: 20 }}>Run bone removal to see the 3D result.</div>}
      </div>
    </div>
  )
}

// ============ Curved MPR / vessel ============
function CprTab({ vol }: { vol: Vol }) {
  const [k, setK] = useState(Math.floor(vol.dims[2] / 2))
  const [pts, setPts] = useState<P.V3[]>([])
  const [path, setPath] = useState<P.V3[]>([]) // mm
  const [lumenLo, setLumenLo] = useState(150)
  const [lumenHi, setLumenHi] = useState(500)
  const [angle, setAngle] = useState(0), [half, setHalf] = useState(30)
  const [pos, setPos] = useState(0)
  const [prof, setProf] = useState<P.VesselProfile | null>(null)
  const pathIdx = useMemo(() => path.map((p) => P.toIdx(vol, p)), [path, vol])
  const ptsMm = () => pts.map((p) => P.toMm(vol, p))
  const gen = (refine: boolean) => {
    if (pts.length < 2) return toast('Add at least 2 centerline points on the vessel (proximal to distal).', 'error')
    set({ busy: { label: refine ? 'Tracking centerline...' : 'Building centerline...' } })
    setTimeout(() => {
      let p = P.resampleSpline(ptsMm(), 1)
      if (refine) p = P.resampleSpline(P.refinePath(vol, p, lumenLo, 6, lumenHi), 1)
      ;(window as any).__vp = { pts, mm: ptsMm(), p0: P.resampleSpline(ptsMm(), 1), p }
      setPath(p); setPos(0); setProf(null); set({ busy: null })
      toast(`Centerline: ${p.length} points, ${P.pathLength(p).toFixed(1)} mm`, 'ok')
    }, 30)
  }
  const analyse = () => {
    set({ busy: { label: 'Measuring lumen along the vessel...' } })
    setTimeout(() => { setProf(P.vesselProfile(vol, path, lumenLo, lumenHi)); set({ busy: null }) }, 30)
  }
  const cpr = useMemo(() => (path.length > 1 ? P.curvedMpr(vol, path, half, angle, 0.5) : null), [path, half, angle, vol])
  const tans = useMemo(() => P.tangents(path), [path])
  const cs = useMemo(() => (path.length ? P.crossSection(vol, path, tans, Math.min(pos, path.length - 1), 15, 0.25) : null), [path, pos, vol])
  const lum = useMemo(() => (cs ? P.lumen2D(cs.img, cs.N, cs.res, lumenLo, lumenHi) : null), [cs, lumenLo, lumenHi])
  const sten = prof ? P.stenosis(prof) : null
  const exportCsv = () => {
    if (!prof) return
    const rows = ['distance_mm,area_mm2,equiv_diameter_mm,min_diameter_mm,max_diameter_mm', ...prof.dist.map((d, i) => [d, prof.area[i], prof.dEq[i], prof.dMin[i], prof.dMax[i]].map((x) => (+x).toFixed(2)).join(','))]
    download(new Blob([`# RadView vessel analysis, lumen threshold ${lumenLo} HU, length ${prof.length.toFixed(1)} mm\n` + rows.join('\n')], { type: 'text/csv' }), 'radview-vessel-analysis.csv')
  }
  return (
    <div style={{ display: 'flex', gap: 8, padding: 8, flexWrap: 'wrap', alignItems: 'flex-start' }}>
      <div className="col" style={{ width: 270 }}>
        <Sect title="1. Define vessel centerline">
          <div className="dim" style={{ fontSize: 11 }}>Scroll the axial slice and click the vessel centre on several slices, in order from proximal to distal.</div>
          <div className="row"><b>{pts.length} points</b><button className="btn sm" onClick={() => setPts((p) => p.slice(0, -1))}>Undo</button><button className="btn sm" onClick={() => { setPts([]); setPath([]); setProf(null) }}>Clear</button></div>
          <Slider label="Lumen threshold" min={50} max={600} step={10} value={lumenLo} onChange={setLumenLo} unit=" HU" />
          <Slider label="Lumen max (excludes bone)" min={250} max={1500} step={10} value={lumenHi} onChange={setLumenHi} unit=" HU" />
          <button className="btn" onClick={() => gen(false)}>Build centerline (spline)</button>
          <button className="btn pri" onClick={() => gen(true)}>Build + snap to lumen centre</button>
        </Sect>
        <Sect title="2. Vessel analysis">
          <button className="btn pri" disabled={!path.length} onClick={analyse}>Measure along vessel</button>
          {prof && sten && (
            <div className="kv">
              <span className="k">Vessel length</span><span>{prof.length.toFixed(1)} mm</span>
              <span className="k">Ref. diameter</span><span>{sten.refDiam.toFixed(1)} mm</span>
              <span className="k">Ref. area</span><span>{sten.refArea.toFixed(1)} mm²</span>
              <span className="k">Min diameter</span><span>{sten.minDiam.toFixed(1)} mm @ {prof.dist[sten.minIndex]?.toFixed(0)} mm</span>
              <span className="k">Min area</span><span>{sten.minArea.toFixed(1)} mm²</span>
              <span className="k">Stenosis (area)</span><span><b>{sten.areaStenosis.toFixed(0)} %</b></span>
              <span className="k">Stenosis (diameter)</span><span><b>{sten.diamStenosis.toFixed(0)} %</b></span>
            </div>
          )}
          {prof && <div className="dim" style={{ fontSize: 10 }}>Basic geometric measurement vs. the mean of the proximal and distal 15 % of the vessel. Not a diagnosis.</div>}
          {prof && <button className="btn sm" onClick={exportCsv}><Icon name="download" size={12} />Export CSV</button>}
        </Sect>
      </div>
      <div className="col" style={{ minWidth: 340, maxWidth: 560, flex: 1 }}>
        <SliceCanvas vol={vol} k={k} ww={600} wc={200} points={pts} path={pathIdx} onPointer={(x, y, kind) => { if (kind === 'down') setPts((p) => [...p, [Math.round(x), Math.round(y), k]]) }} />
        <Slider label={`Axial slice ${k + 1}/${vol.dims[2]}`} min={0} max={vol.dims[2] - 1} value={k} onChange={setK} />
      </div>
      <div className="col" style={{ minWidth: 340, flex: 1 }}>
        <b style={{ color: 'var(--acc2)' }}>Curved MPR (straightened)</b>
        {cpr ? <GrayCanvas img={cpr.img} w={cpr.W} h={cpr.H} ww={600} wc={200} scale={Math.max(1, Math.min(3, 520 / cpr.W))} /> : <div className="dim">Build a centerline to generate the curved MPR.</div>}
        {cpr && <div className="row"><Slider label="Rotate plane" min={0} max={175} step={5} value={angle} onChange={setAngle} unit="°" /><Slider label="Half width" min={10} max={60} value={half} onChange={setHalf} unit=" mm" /></div>}
        {cs && lum && (
          <>
            <b style={{ color: 'var(--acc2)' }}>Cross-section at {pos} mm along vessel</b>
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <GrayCanvas img={cs.img} w={cs.N} h={cs.N} ww={600} wc={200} mask={lum.mask} scale={2} />
              <div className="kv" style={{ gridTemplateColumns: '80px 1fr' }}><span className="k">Area</span><span>{lum.area.toFixed(1)} mm²</span><span className="k">Eq. diam.</span><span>{lum.dEq.toFixed(1)} mm</span><span className="k">Min / max</span><span>{lum.dMin.toFixed(1)} / {lum.dMax.toFixed(1)} mm</span></div>
            </div>
            <Slider label="Position" min={0} max={path.length - 1} value={Math.min(pos, path.length - 1)} onChange={setPos} unit=" mm" />
          </>
        )}
        {prof && <Chart prof={prof} pos={pos} />}
      </div>
    </div>
  )
}
function Chart({ prof, pos }: { prof: P.VesselProfile; pos: number }) {
  const W = 420, H = 110
  const max = Math.max(...prof.dEq, 1), n = prof.dEq.length
  const pts = prof.dEq.map((d, i) => `${(i / (n - 1)) * W},${H - (d / max) * (H - 8) - 2}`).join(' ')
  return <div><b style={{ color: 'var(--acc2)' }}>Lumen diameter along vessel</b><br /><svg width={W} height={H} style={{ background: '#000', border: '1px solid var(--line)' }}><polyline points={pts} fill="none" stroke="#7fd1ff" strokeWidth="1.3" /><line x1={(pos / (n - 1)) * W} x2={(pos / (n - 1)) * W} y1="0" y2={H} stroke="#ffd24a" /></svg><div className="dim">0 – {prof.length.toFixed(0)} mm · max {max.toFixed(1)} mm</div></div>
}

// ============ Parallel ranges ============
function ParTab({ vol }: { vol: Vol }) {
  const [plane, setPlane] = useState<P.Plane>('axial')
  const info = P.planeInfo(vol, plane)
  const total = (info.n - 1) * info.step
  const [from, setFrom] = useState(Math.round(total * 0.2)), [to, setTo] = useState(Math.round(total * 0.8))
  const [step, setStep] = useState(Math.max(5, Math.round(total / 24))), [thick, setThick] = useState(5)
  const [proj, setProj] = useState<P.Proj>('avg')
  const [ww, setWw] = useState(400), [wc, setWc] = useState(40)
  const [imgs, setImgs] = useState<{ pos: number; img: Float32Array; w: number; h: number; aspect: number }[]>([])
  useEffect(() => { setFrom(Math.round(total * 0.2)); setTo(Math.round(total * 0.8)); setImgs([]) }, [plane])
  const gen = () => {
    const out: typeof imgs = []
    for (let p = from; p <= to + 1e-6; p += step) { const s = P.slabImage(vol, plane, p, thick, proj); out.push({ pos: p, ...s }) }
    if (out.length > 60) toast('Limited to the first 60 images; increase the interval.', 'info')
    setImgs(out.slice(0, 60))
  }
  const toBlob = (im: typeof imgs[0]) => new Promise<Blob>((res) => {
    const c = document.createElement('canvas'); c.width = im.w; c.height = im.h * im.aspect | 0
    const t = document.createElement('canvas'); t.width = im.w; t.height = im.h
    const x = t.getContext('2d')!, d = x.createImageData(im.w, im.h), lo = wc - ww / 2
    for (let p = 0; p < im.w * im.h; p++) { const v = Math.max(0, Math.min(255, ((im.img[p] - lo) / ww) * 255)); d.data[p * 4] = d.data[p * 4 + 1] = d.data[p * 4 + 2] = v; d.data[p * 4 + 3] = 255 }
    x.putImageData(d, 0, 0); c.getContext('2d')!.drawImage(t, 0, 0, c.width, c.height)
    c.toBlob((b) => res(b!), 'image/png')
  })
  const exportZip = async () => {
    const z = new JSZip()
    const man: string[] = [`RadView parallel ranges. Patient: ${patientName(currentPatient()?.name || '')}. Plane ${plane}, interval ${step} mm, thickness ${thick} mm, projection ${proj}, W/L ${ww}/${wc}`]
    for (const [i, im] of imgs.entries()) { z.file(`${safe(plane)}_${String(i + 1).padStart(2, '0')}_${im.pos.toFixed(0)}mm.png`, await toBlob(im)); man.push(`${i + 1}: ${im.pos.toFixed(1)} mm`) }
    z.file('manifest.txt', man.join('\n'))
    download(await z.generateAsync({ type: 'blob' }), 'radview-parallel-ranges.zip')
  }
  return (
    <div style={{ display: 'flex', gap: 8, padding: 8, alignItems: 'flex-start' }}>
      <div className="col" style={{ width: 260 }}>
        <Sect title="Parallel ranges">
          <label className="f">Orientation<select value={plane} onChange={(e) => setPlane(e.target.value as P.Plane)}><option>axial</option><option>coronal</option><option>sagittal</option></select></label>
          <Slider label="Start" min={0} max={Math.round(total)} value={from} onChange={setFrom} unit=" mm" />
          <Slider label="End" min={0} max={Math.round(total)} value={to} onChange={setTo} unit=" mm" />
          <Slider label="Interval" min={1} max={50} value={step} onChange={setStep} unit=" mm" />
          <Slider label="Slab thickness" min={1} max={40} value={thick} onChange={setThick} unit=" mm" />
          <label className="f">Projection<select value={proj} onChange={(e) => setProj(e.target.value as P.Proj)}><option value="normal">Thin MPR</option><option value="avg">Average (thick MPR)</option><option value="mip">MIP</option><option value="minip">MinIP</option></select></label>
          <div className="row"><Slider label="Window" min={50} max={3000} value={ww} onChange={setWw} /><Slider label="Level" min={-1000} max={1000} value={wc} onChange={setWc} /></div>
          <button className="btn pri" onClick={gen}>Generate</button>
          <button className="btn" disabled={!imgs.length} onClick={exportZip}><Icon name="download" size={12} />Export all (ZIP of PNG)</button>
        </Sect>
      </div>
      <div style={{ flex: 1, display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 6 }}>
        {imgs.length === 0 && <div className="dim">Choose a range and press Generate to create parallel slab images at the chosen interval.</div>}
        {imgs.map((im, i) => <div key={i}><GrayCanvas img={im.img} w={im.w} h={im.h} ww={ww} wc={wc} aspect={im.aspect} scale={150 / im.w} /><div className="dim" style={{ fontSize: 10 }}>{i + 1}: {im.pos.toFixed(0)} mm</div></div>)}
      </div>
    </div>
  )
}
void state
