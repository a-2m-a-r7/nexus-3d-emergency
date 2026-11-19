import { messages, type Key, type Translate } from './translations'
import { cloudRequest } from './cloudTransport'
export type Node = { id: number; x: number; z: number; district: number }
export type Road = {
  id: number
  from: number
  to: number
  cost: number
  baseCost: number
  factor: number
  dynamicFactor?: number
  manualClosed?: boolean
  trafficClosed?: boolean
  length: number
  closed: boolean
}
export type District = {
  id: number
  name: 'residential' | 'commercial' | 'industrial' | 'downtown'
  color: string
}
export type Station = {
  id: number
  node: number
  district: number
  type: string
  name: string
  available?: boolean
}
export type Block = {
  id: number
  x: number
  z: number
  width: number
  depth: number
  district: number
  park: boolean
}
export type CityData = {
  layoutKey: string
  size: number
  networkRevision: number
  nodes: Node[]
  roads: Road[]
  stations: Station[]
  districts: District[]
  blocks: Block[]
}
export type Incident = {
  id: number
  node: number
  district: number
  type: 'medical' | 'fire'
  source: 'manual' | 'automatic' | 'scenario'
  description: string
  severity: number
  status: string
  vehicle: number
  created: number
  assigned: number
  arrival: number
  resolved: number
  service: number
  wait: number
  reason: string
  reasonCode: string
}
export type Vehicle = {
  id: number
  type: 'ambulance' | 'fire_truck'
  status: string
  node: number
  destination: number
  incident: number
  station: number
  route: number[]
  roads: number[]
  routeVersion: number
  routeCost: number
  alternatives: Route[]
  planningRemaining: number
  planningDuration: number
  returning: boolean
  returnStation: number
  returnSeconds: number
  routeValid: boolean
  currentEdge: number
  segment: number
  progress: number
  x: number
  z: number
  eta: number | null
  history: number[]
  reroutePending: boolean
  rerouteReason: string
}
export type Activity = {
  id: number
  time: number
  kind: string
  code?: string
  params?: Record<string, unknown>
  message: string
  entity: number
}
export type Config = {
  automatic: boolean
  interval: number
  seed: number
  startDelay: number
  routePreviewSeconds: number
  returnToStation: boolean
  dynamicTraffic: boolean
  trafficPeriod: number
  districtPeaks: { district: number; start: number; end: number; factor: number }[]
  medicalProbability: number
  severityWeights: number[]
  locations: number[]
  citySize: number
  districtGeneration: boolean
  districtRules: { district: number; weight: number; medicalProbability: number }[]
}
export type Analytics = {
  total: number
  pending: number
  active: number
  resolved: number
  cancelled: number
  arrivals: number
  averageResponse: number | null
  routeSuccess: number
  routeFailed: number
  reroutes: number
  utilization: number
  units: { id: number; busySeconds: number; utilization: number }[]
  timeline: { time: number; id: number }[]
  districts?: {
    district: number
    total: number
    arrivals: number
    averageResponse: number | null
  }[]
}
export type Route = {
  alternatives?: Route[]
  id?: number
  from?: number
  to?: number
  networkRevision?: number
  reason?: string
  reachable: boolean
  nodes: number[]
  roads: number[]
  cost: number | null
  eta: number | null
  status: string
}
export type State = {
  cloud?: { ephemeral: boolean; session: string }
  runId: number
  revision: number
  time: number
  status: string
  speed: number
  preset: string
  config: Config
  city: CityData
  incidents: Incident[]
  vehicles: Vehicle[]
  analytics: Analytics
  activity: Activity[]
  lastRoute: Route | null
  trafficEvents?: {
    id: number
    road: number
    start: number
    end: number
    factor: number
    closed: boolean
  }[]
}
export type Selection = {
  kind: 'node' | 'road' | 'vehicle' | 'incident' | 'station'
  id: number
} | null
export type Focus = { x: number; z: number; nonce: number; home?: boolean }
export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message)
  }
}
export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  try {
    const timeout = path.startsWith('/ai/')
      ? 40000
      : path.startsWith('/benchmarks') || path.startsWith('/coverage')
        ? 120000
        : 8000
    const cloud =
      typeof document !== 'undefined' && document.querySelector('meta[name="nexus-cloud"]')
    const res = cloud
      ? await cloudRequest(path, method, body, timeout)
      : await fetch('/api' + path, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(
            path.startsWith('/ai/')
              ? 40000
              : path.startsWith('/benchmarks') || path.startsWith('/coverage')
                ? 120000
                : 8000,
          ),
        })
    const value = await res.json()
    if (!res.ok)
      throw new ApiError(value.error?.code || 'internal_error', value.error?.message || '')
    return value as T
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError('connection', '')
  }
}
export function errorText(error: unknown, t: Translate) {
  const e = error instanceof ApiError ? error : new ApiError('internal_error', '')
  if (e.message === 'city_requires_clean_run') return t('error.city_requires_clean_run')
  if (e.message.startsWith('only pending')) return t('error.pending_only')
  if (e.message === 'description too long') return t('error.description')
  const key = `error.${e.code}` as Key
  return key in messages ? t(key) : t('error.internal_error')
}
export const clock = (time: number) => {
  const s = Math.max(0, Math.floor(time + 1e-7))
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
}
export const unitName = (v: Pick<Vehicle, 'type' | 'id'>) =>
  (v.type === 'ambulance' ? 'AMB' : 'FIRE') + '–' + String(v.id).padStart(2, '0')
export const domain = (t: Translate, prefix: string, value: string) => {
  const key = `${prefix}.${value}` as Key
  return key in messages ? t(key) : value
}
export function eventText(e: Activity, t: Translate) {
  const key = `event.${e.code ?? ''}` as Key
  const p = { ...e.params } as Record<string, string | number>
  if (typeof p.status === 'string') p.status = domain(t, 'status', p.status)
  if (typeof p.reason === 'string' && ['unreachable', 'no_unit'].includes(p.reason))
    p.reason = domain(t, 'reason', p.reason)
  if (typeof p.scenario === 'string') p.scenario = domain(t, 'scenario', p.scenario)
  if (typeof p.district === 'number')
    p.district = domain(
      t,
      'district',
      ['residential', 'commercial', 'industrial', 'downtown'][p.district],
    )
  if (e.code === 'route_calculated')
    p.result = e.params?.reachable
      ? `${Number(e.params.cost).toFixed(1)} ${t('seconds')}`
      : t('status.unreachable')
  return key in messages
    ? t(key, p)
    : t('event.legacy', { kind: domain(t, 'kind', e.kind), entity: e.entity })
}
export function mergeState(old: State | null, next: State): State {
  if (old?.cloud?.session !== next.cloud?.session) return next
  if (old && (next.runId < old.runId || (next.runId === old.runId && next.revision < old.revision)))
    return old
  if (old?.city.layoutKey === next.city.layoutKey) {
    if (old.runId === next.runId && old.city.networkRevision === next.city.networkRevision)
      next.city = old.city
    else
      next.city = {
        ...next.city,
        nodes: old.city.nodes,
        blocks: old.city.blocks,
        districts: old.city.districts,
        stations: next.city.stations,
      }
  }
  return next
}
