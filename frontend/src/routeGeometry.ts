import type { CityData, Selection, State, Route } from './types'
export type RouteOption = {
  points: Point[]
  roads: number[]
  nodes: number[]
  cost: number
  selected: boolean
}
export function comparisonFraction(model: DisplayRoute): number {
  const p = model.planning
  return p && p.duration > 0
    ? Math.max(0, Math.min(1, (p.duration - p.remaining) / (p.duration * 0.68)))
    : 1
}
export function offsetPolyline(points: Point[], offset: number): Point[] {
  if (!offset || points.length < 3) return points
  const normal = (a: Point, b: Point): [number, number] => {
    const dx = b[0] - a[0],
      dz = b[2] - a[2],
      len = Math.hypot(dx, dz)
    return len > 1e-6 ? [-dz / len, dx / len] : [0, 0]
  }
  return points.map((p, i) => {
    if (i === 0 || i === points.length - 1) return p
    const [n1x, n1z] = normal(points[i - 1], p),
      [n2x, n2z] = normal(p, points[i + 1])
    let nx = n1x + n2x,
      nz = n1z + n2z
    const len = Math.hypot(nx, nz)
    if (len > 1e-6) {
      nx /= len
      nz /= len
    } else {
      nx = n1x
      nz = n1z
    }
    return [p[0] + nx * offset, p[1], p[2] + nz * offset] as Point
  })
}
export type Point = [number, number, number]
export type DisplayRoute = {
  key: string
  points: Point[]
  roads: number[]
  nodes: number[]
  cost: number | null
  eta: number | null
  status: string
  warning: boolean
  reason: string
  origin?: Point
  destination?: Point
  alternatives?: RouteOption[]
  planning?: { remaining: number; duration: number }
  drawComplete?: boolean
}
export function routeOptions(
  city: CityData,
  alternatives: Route[] = [],
  selectedRoads: number[],
): RouteOption[] {
  const laneOffsets = [0.42, -0.42, 0.72, -0.72]
  let ghostIndex = 0
  return alternatives
    .filter((r) => r.reachable && r.cost !== null && validatePath(city, r.nodes, r.roads))
    .map((r) => {
      const selected = r.roads.join(',') === selectedRoads.join(',')
      const y = selected ? 0.45 : 0.37
      const raw = r.nodes.map((n) => [city.nodes[n].x, y, city.nodes[n].z] as Point)
      const points = selected
        ? raw
        : offsetPolyline(raw, laneOffsets[ghostIndex++ % laneOffsets.length])
      return {
        points,
        nodes: r.nodes,
        roads: r.roads,
        cost: r.cost!,
        selected,
      }
    })
    .sort((a, b) => Number(a.selected) - Number(b.selected) || b.cost - a.cost)
}
export function validatePath(
  city: CityData,
  nodes: number[],
  roads: number[],
  enteredFirst = false,
): boolean {
  return (
    nodes.length > 0 &&
    roads.length === nodes.length - 1 &&
    nodes.every((n) => Boolean(city.nodes[n])) &&
    roads.every((id, i) => {
      const r = city.roads[id]
      return (
        r &&
        (!r.closed || (i === 0 && enteredFirst)) &&
        ((r.from === nodes[i] && r.to === nodes[i + 1]) ||
          (r.to === nodes[i] && r.from === nodes[i + 1]))
      )
    })
  )
}
export function displayRoute(
  state: State,
  selection: Selection,
  preferManual = true,
): DisplayRoute | null {
  // Dispatch does not create lastRoute (that field belongs to the manual planner).
  // Keep a live unit visible even before the user selects an entity.
  const v =
    selection?.kind === 'vehicle'
      ? state.vehicles.find((v) => v.id === selection.id)
      : selection?.kind === 'incident'
        ? state.vehicles.find((v) => v.incident === selection.id)
        : !state.lastRoute || !preferManual
          ? (state.vehicles.find(
              (v) => (v.incident >= 0 || v.returning) && v.status === 'dispatched',
            ) ??
            state.vehicles.find(
              (v) =>
                (v.incident >= 0 || v.returning) &&
                ['dispatched', 'en_route', 'returning'].includes(v.status),
            ) ??
            state.vehicles.find(
              (v) =>
                (v.incident >= 0 || v.returning) &&
                ['blocked', 'return_blocked'].includes(v.status),
            ))
          : undefined
  if (v && (v.incident >= 0 || v.returning)) {
    let nodes = v.route.slice(v.segment),
      roads = v.roads.slice(v.segment),
      warning = v.reroutePending
    const blocked = ['blocked', 'return_blocked'].includes(v.status)
    if (warning) {
      nodes = nodes.slice(0, 2)
      roads = roads.slice(0, 1)
    }
    const valid = !blocked && validatePath(state.city, nodes, roads, warning && v.progress > 0)
    const points: Point[] = valid
      ? nodes.map((n) => [state.city.nodes[n].x, 0.33, state.city.nodes[n].z])
      : []
    if (points.length) points[0] = [v.x, 0.33, v.z]
    return {
      key: `${state.runId}:v${v.id}:${v.routeVersion}:${warning}`,
      points,
      roads: valid ? roads : [],
      nodes: v.route,
      cost: warning || blocked ? null : v.routeCost,
      eta: warning || blocked ? null : v.eta,
      alternatives: warning || blocked ? [] : routeOptions(state.city, v.alternatives, v.roads),
      planning:
        v.status === 'dispatched'
          ? { remaining: v.planningRemaining, duration: v.planningDuration }
          : undefined,
      drawComplete: v.planningDuration > 0 && v.status !== 'dispatched',
      status: blocked
        ? v.status
        : warning
          ? 'rerouting'
          : v.status === 'on_scene'
            ? 'on_scene'
            : v.status === 'dispatched'
              ? 'dispatched'
              : v.returning
                ? 'returning'
                : 'ready',
      warning,
      reason: v.rerouteReason,
      origin: [v.x, 0.33, v.z],
      destination: state.city.nodes[v.destination]
        ? [state.city.nodes[v.destination].x, 0.33, state.city.nodes[v.destination].z]
        : undefined,
    }
  }
  const r = state.lastRoute
  if (!r) return null
  const valid = r.reachable && validatePath(state.city, r.nodes, r.roads)
  return {
    key: `${state.runId}:r${r.id}`,
    points: valid ? r.nodes.map((n) => [state.city.nodes[n].x, 0.33, state.city.nodes[n].z]) : [],
    roads: valid ? r.roads : [],
    nodes: r.nodes,
    cost: r.cost,
    eta: r.eta,
    status: valid ? 'ready' : 'unreachable',
    warning: false,
    reason: r.reason || 'manual',
    alternatives: routeOptions(state.city, r.alternatives, r.roads),
    origin: state.city.nodes[r.from ?? r.nodes[0]]
      ? [state.city.nodes[r.from ?? r.nodes[0]].x, 0.33, state.city.nodes[r.from ?? r.nodes[0]].z]
      : undefined,
    destination: state.city.nodes[r.to ?? r.nodes[r.nodes.length - 1]]
      ? [
          state.city.nodes[r.to ?? r.nodes[r.nodes.length - 1]].x,
          0.33,
          state.city.nodes[r.to ?? r.nodes[r.nodes.length - 1]].z,
        ]
      : undefined,
  }
}
// Every dispatched unit keeps its actual remaining route on the map. Selection
// only changes emphasis; selecting a road or clearing selection cannot hide it.
export function vehicleRoutes(state: State): DisplayRoute[] {
  return state.vehicles
    .filter(
      (v) =>
        (v.incident >= 0 || v.returning) &&
        ['dispatched', 'en_route', 'returning'].includes(v.status),
    )
    .map((v) => displayRoute(state, { kind: 'vehicle', id: v.id })!)
    .filter((route) => route.points.length > 1)
}
// Prefix interpolation along backend graph segments, never a shortcut from start to destination.
export function clipPolyline(points: Point[], fraction: number): Point[] {
  if (points.length < 2) return points
  const lengths = points
    .slice(1)
    .map((p, i) => Math.hypot(p[0] - points[i][0], p[2] - points[i][2]))
  let remaining = lengths.reduce((a, b) => a + b, 0) * Math.max(0, Math.min(1, fraction))
  const result: Point[] = [points[0]]
  for (let i = 0; i < lengths.length; i++) {
    if (remaining >= lengths[i]) {
      result.push(points[i + 1])
      remaining -= lengths[i]
    } else {
      const f = lengths[i] ? Math.max(1e-6, remaining / lengths[i]) : 1,
        a = points[i],
        b = points[i + 1]
      result.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f])
      break
    }
  }
  return result
}
