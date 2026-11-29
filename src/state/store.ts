import { useSyncExternalStore } from 'react'

export type Workflow = 'home' | 'browser' | 'worklist' | 'viewing' | 'processing' | 'reporting' | 'export'

export interface Instance {
  sop: string
  imageId: string // runtime only (dicomfile:N[?frame=k])
  number: number
  pos?: number // position along slice normal (mm)
  frame?: number
  rows: number
  cols: number
}
export interface Series {
  uid: string
  studyUID: string
  number: number
  desc: string
  modality: string
  bodyPart?: string
  instances: Instance[]
}
export interface Study {
  uid: string
  patientKey: string
  date: string // YYYYMMDD
  time: string
  desc: string
  modality: string
  accession: string
  seriesUIDs: string[]
  viewed?: boolean
}
export interface Patient {
  key: string
  name: string
  id: string
  dob: string
  sex: string
}
export interface Library {
  patients: Record<string, Patient>
  studies: Record<string, Study>
  series: Record<string, Series>
}
export interface Toast { id: number; kind: 'info' | 'error' | 'ok'; text: string }
export interface ReportData {
  studyUID: string
  template: string
  fields: Record<string, string>
  includeMeasurements: boolean
  status: 'draft' | 'final'
  updated: number
}
export interface Prefs {
  mouseLeft: string
  mouseRight: string
  mouseMiddle: string
  mouseWheel: string
  cineFps: number
  showOverlay: boolean
}
export const defaultPrefs: Prefs = {
  mouseLeft: 'WindowLevel',
  mouseRight: 'Zoom',
  mouseMiddle: 'Pan',
  mouseWheel: 'StackScroll',
  cineFps: 12,
  showOverlay: true,
}

export interface AppState {
  workflow: Workflow
  lib: Library
  currentStudyUID: string | null
  currentSeriesUID: string | null
  compareStudyUID: string | null
  compareSeriesUID: string | null
  layout: string // viewing layout
  activeTool: string
  prefs: Prefs
  toasts: Toast[]
  busy: { label: string; progress?: number } | null
  packStatus: string | null
  reports: Record<string, ReportData>
  measurementTick: number
  captures: { id: number; name: string; dataUrl: string; studyUID: string }[]
  modal: null | 'settings' | 'help' | 'about' | 'patient' | 'study'
  ready: boolean
  activeVpId: string | null
  syncScroll: boolean
  refLines: boolean
  cine: boolean
  procTab: string | null
  hideGraphics: boolean
}

export const state: AppState = {
  workflow: 'home',
  lib: { patients: {}, studies: {}, series: {} },
  currentStudyUID: null,
  currentSeriesUID: null,
  compareStudyUID: null,
  compareSeriesUID: null,
  layout: 'stack1',
  activeTool: 'WindowLevel',
  prefs: { ...defaultPrefs },
  toasts: [],
  busy: null,
  packStatus: null,
  reports: {},
  measurementTick: 0,
  captures: [],
  modal: null,
  ready: false,
  activeVpId: null,
  syncScroll: false,
  refLines: false,
  cine: false,
  procTab: null,
  hideGraphics: false,
}

const listeners = new Set<() => void>()
let snapshot: AppState = { ...state }
export function set(patch: Partial<AppState>) {
  Object.assign(state, patch)
  snapshot = { ...state }
  listeners.forEach((l) => l())
}
export function get(): AppState {
  return state
}
export function useApp<T>(sel: (s: AppState) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => sel(snapshot),
  )
}
let toastId = 1
export function toast(text: string, kind: Toast['kind'] = 'info') {
  const t = { id: toastId++, kind, text }
  set({ toasts: [...state.toasts, t] })
  setTimeout(() => set({ toasts: state.toasts.filter((x) => x.id !== t.id) }), kind === 'error' ? 8000 : 3500)
}
export function bumpMeasurements() {
  set({ measurementTick: state.measurementTick + 1 })
}

// ---------- helpers ----------
export function fmtDate(d: string) {
  if (!d) return ''
  if (d.length === 8) return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`
  return d
}
export function patientName(n: string) {
  return (n || '').replace(/\^+/g, ' ').trim() || 'Unknown'
}
export function ageFrom(dob: string, studyDate?: string) {
  if (!dob || dob.length < 8) return ''
  const b = new Date(+dob.slice(0, 4), +dob.slice(4, 6) - 1, +dob.slice(6, 8))
  const ref = studyDate && studyDate.length === 8 ? new Date(+studyDate.slice(0, 4), +studyDate.slice(4, 6) - 1, +studyDate.slice(6, 8)) : new Date()
  let a = ref.getFullYear() - b.getFullYear()
  const m = ref.getMonth() - b.getMonth()
  if (m < 0 || (m === 0 && ref.getDate() < b.getDate())) a--
  return a >= 0 ? `${a}Y` : ''
}
export function studyImageCount(st: Study) {
  return st.seriesUIDs.reduce((n, u) => n + (state.lib.series[u]?.instances.length || 0), 0)
}
export function studyStatus(st: Study): string {
  const r = state.reports[st.uid]
  if (r) return r.status === 'final' ? 'Reported' : 'Report draft'
  return st.viewed ? 'Viewed' : 'Unread'
}
export function currentStudy() {
  return state.currentStudyUID ? state.lib.studies[state.currentStudyUID] : undefined
}
export function currentSeries() {
  return state.currentSeriesUID ? state.lib.series[state.currentSeriesUID] : undefined
}
export function currentPatient() {
  const s = currentStudy()
  return s ? state.lib.patients[s.patientKey] : undefined
}
export function setWorkflow(w: Workflow) {
  set({ workflow: w })
}
export function openStudy(uid: string, seriesUID?: string, wf: Workflow = 'viewing') {
  const st = state.lib.studies[uid]
  if (!st) return
  st.viewed = true
  const sUID = seriesUID || st.seriesUIDs.map((u) => state.lib.series[u]).sort((a, b) => b.instances.length - a.instances.length)[0]?.uid
  set({ currentStudyUID: uid, currentSeriesUID: sUID || null, workflow: wf })
}
