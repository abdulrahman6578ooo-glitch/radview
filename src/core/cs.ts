import * as cornerstone from '@cornerstonejs/core'
import * as csTools from '@cornerstonejs/tools'
import { init as dicomLoaderInit } from '@cornerstonejs/dicom-image-loader'

let initPromise: Promise<void> | null = null
export function initCornerstone(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      await cornerstone.init()
      dicomLoaderInit({ maxWebWorkers: Math.min(navigator.hardwareConcurrency || 2, 4), useLegacyMetadataProvider: true } as any)
      await csTools.init()
      ;(window as any).__csTools = csTools
      ;(window as any).__cs = cornerstone
    })()
  }
  return initPromise
}
export { cornerstone, csTools }
