import { useEffect, useState } from 'react'
import { cornerstone as cs, csTools } from '../core/cs'
import { createGroup, registerLive, unregisterLive, applyAllBindings, GroupKind } from '../core/viewerCtl'

export function useEngine(engineId: string, groups: { id: string; kind: GroupKind }[]) {
  const [eng, setEng] = useState<any>(null)
  useEffect(() => {
    const e = new (cs as any).RenderingEngine(engineId)
    for (const g of groups) { createGroup(g.id, g.kind); registerLive(g.id, g.kind) }
    applyAllBindings()
    setEng(e)
    return () => {
      try { e.destroy() } catch { /* */ }
      for (const g of groups) { try { (csTools as any).ToolGroupManager.destroyToolGroup(g.id) } catch { /* */ } unregisterLive(g.id) }
      setEng(null)
    }
  }, [engineId])
  return eng
}
