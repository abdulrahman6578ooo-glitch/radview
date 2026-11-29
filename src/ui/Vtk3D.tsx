import { useEffect, useRef } from 'react'
import '@kitware/vtk.js/Rendering/Profiles/Volume'
import vtkGenericRenderWindow from '@kitware/vtk.js/Rendering/Misc/GenericRenderWindow'
import vtkVolume from '@kitware/vtk.js/Rendering/Core/Volume'
import vtkVolumeMapper from '@kitware/vtk.js/Rendering/Core/VolumeMapper'
import vtkImageData from '@kitware/vtk.js/Common/DataModel/ImageData'
import vtkDataArray from '@kitware/vtk.js/Common/Core/DataArray'
import vtkColorTransferFunction from '@kitware/vtk.js/Rendering/Core/ColorTransferFunction'
import vtkPiecewiseFunction from '@kitware/vtk.js/Common/DataModel/PiecewiseFunction'
import type { Vol } from '../core/volumeLoad'

export function Vtk3D({ vol, data, preset = 'CT-Bone', resetKey }: { vol: Vol; data: Int16Array | Float32Array | any; preset?: string; resetKey?: number }) {
  const host = useRef<HTMLDivElement>(null)
  const st = useRef<any>({})
  useEffect(() => {
    const grw = vtkGenericRenderWindow.newInstance({ background: [0.02, 0.03, 0.08] })
    grw.setContainer(host.current!)
    const ren = grw.getRenderer(), rw = grw.getRenderWindow()
    const volume = vtkVolume.newInstance(), mapper = vtkVolumeMapper.newInstance()
    mapper.setSampleDistance(Math.min(...vol.spacing) * 0.8)
    volume.setMapper(mapper)
    ren.addVolume(volume)
    st.current = { grw, ren, rw, volume, mapper }
    const ro = new ResizeObserver(() => { grw.resize(); rw.render() })
    ro.observe(host.current!)
    return () => { ro.disconnect(); try { grw.delete() } catch { /* */ } }
  }, [])
  useEffect(() => {
    const { ren, rw, volume, mapper } = st.current
    if (!ren) return
    const img = vtkImageData.newInstance()
    img.setDimensions(...(vol.dims as [number, number, number]))
    img.setSpacing(vol.spacing as any)
    img.setOrigin(vol.origin as any)
    img.getPointData().setScalars(vtkDataArray.newInstance({ numberOfComponents: 1, values: data, name: 'HU' }))
    mapper.setInputData(img)
    const cfun = vtkColorTransferFunction.newInstance(), ofun = vtkPiecewiseFunction.newInstance()
    if (preset === 'CT-Chest-Vessels') {
      ;[[-1100, 0], [100, 0], [180, 0.15], [300, 0.7], [600, 0.95], [3100, 1]].forEach(([x, y]) => ofun.addPoint(x, y))
      ;[[-1100, 0.1, 0.1, 0.1], [150, 0.55, 0.1, 0.1], [300, 0.9, 0.25, 0.2], [600, 1, 0.85, 0.7], [3100, 1, 1, 1]].forEach(([x, r, g, b]) => cfun.addRGBPoint(x, r, g, b))
    } else {
      ;[[-1100, 0], [150, 0], [250, 0.3], [450, 0.85], [3100, 1]].forEach(([x, y]) => ofun.addPoint(x, y))
      ;[[-1100, 0.1, 0.1, 0.1], [150, 0.75, 0.55, 0.45], [450, 0.95, 0.9, 0.8], [3100, 1, 1, 1]].forEach(([x, r, g, b]) => cfun.addRGBPoint(x, r, g, b))
    }
    const prop = volume.getProperty()
    prop.setRGBTransferFunction(0, cfun); prop.setScalarOpacity(0, ofun)
    prop.setInterpolationTypeToLinear(); prop.setShade(true); prop.setAmbient(0.15); prop.setDiffuse(0.9); prop.setSpecular(0.2)
    const b = img.getBounds()
    const c = [(b[0] + b[1]) / 2, (b[2] + b[3]) / 2, (b[4] + b[5]) / 2]
    const cam = ren.getActiveCamera()
    cam.setFocalPoint(...(c as [number, number, number]))
    cam.setPosition(c[0], c[1] - 900, c[2])
    cam.setViewUp(0, 0, 1)
    ren.resetCamera()
    rw.render()
  }, [vol, data, preset, resetKey])
  return <div ref={host} style={{ width: '100%', height: '100%', minHeight: 260 }} />
}
