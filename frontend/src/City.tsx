import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Html, Line, OrbitControls, PerspectiveCamera } from '@react-three/drei'
import React, {
  Component,
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
} from 'react'
import { Color, Group, InstancedMesh, Mesh, Object3D, Vector3 } from 'three'
import type { Line2, OrbitControls as Controls } from 'three-stdlib'
import { useI18n } from './i18n'
import {
  domain,
  unitName,
  type CityData,
  type Focus,
  type Selection,
  type State,
  type Vehicle,
} from './types'
import {
  clipPolyline,
  comparisonFraction,
  vehicleRoutes,
  type DisplayRoute,
  type Point,
  type RouteOption,
} from './routeGeometry'

const cyan = '#4cdef0'
function Box({ p, s, color }: { p: Point; s: Point; color: string }) {
  return (
    <mesh position={p} castShadow receiveShadow>
      <boxGeometry args={s} />
      <meshStandardMaterial color={color} roughness={0.8} />
    </mesh>
  )
}
type Instance = { p: Point; s: Point; color: string }
function Instances({ items }: { items: Instance[] }) {
  const ref = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    if (!ref.current) return
    const object = new Object3D()
    items.forEach((item, i) => {
      object.position.set(...item.p)
      object.scale.set(...item.s)
      object.updateMatrix()
      ref.current!.setMatrixAt(i, object.matrix)
      ref.current!.setColorAt(i, new Color(item.color))
    })
    ref.current.instanceMatrix.needsUpdate = true
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true
    ref.current.computeBoundingSphere()
  }, [items])
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, items.length]} castShadow receiveShadow>
      <boxGeometry />
      <meshStandardMaterial roughness={0.85} />
    </instancedMesh>
  )
}
const Buildings = memo(function Buildings({ city }: { city: CityData }) {
  const items = useMemo(() => {
    const list: Instance[] = []
    for (const block of city.blocks ?? []) {
      if (block.park) {
        list.push({
          p: [block.x, 0.07, block.z],
          s: [block.width, 0.15, block.depth],
          color: '#22463d',
        })
        for (let n = 0; n < 3; n++)
          list.push({
            p: [block.x + (n - 1) * 1.5, 0.8, block.z],
            s: [0.9, 1.5, 0.9],
            color: '#3a7c5c',
          })
        continue
      }
      const d = block.district
      for (let k = 0; k < 2; k++) {
        const h =
          d === 3
            ? 3.5 + (block.id % 5) * 0.7
            : d === 0
              ? 1.4 + (block.id % 3) * 0.4
              : d === 2
                ? 1.5 + (block.id % 2) * 0.6
                : 2.3 + (block.id % 4) * 0.5
        const x = block.x + ((k === 0 ? -1 : 1) * block.width) / 4,
          w = block.width * 0.37,
          depth = block.depth * 0.72
        list.push(
          {
            p: [x, h / 2, block.z],
            s: [w, h, depth],
            color: ['#355e60', '#3e5878', '#685b47', '#53577e'][d],
          },
          { p: [x, h + 0.12, block.z], s: [w + 0.12, 0.22, depth + 0.12], color: '#728190' },
        )
        for (let f = 0; f < Math.floor(h / 1.1); f++)
          list.push({
            p: [x, f * 1.1 + 0.7, block.z + depth / 2 + 0.015],
            s: [w * 0.73, 0.1, 0.035],
            color: d === 2 ? '#b69b63' : '#86adb9',
          })
        if (d === 2 && k === 0)
          list.push({ p: [x, h + 0.45, block.z], s: [0.35, 0.7, 0.35], color: '#a28e6d' })
      }
    }
    return list
  }, [city.blocks])
  return <Instances items={items} />
})
const RoadGeometry = memo(function RoadGeometry({
  city,
  onSelect,
}: {
  city: CityData
  onSelect: (selection: Selection) => void
}) {
  const markings = useMemo(
    () =>
      city.roads.flatMap((r) => {
        const a = city.nodes[r.from],
          b = city.nodes[r.to],
          horizontal = a.z === b.z
        return [0.25, 0.5, 0.75].map((f) => ({
          p: [a.x + (b.x - a.x) * f, 0.17, a.z + (b.z - a.z) * f] as Point,
          s: (horizontal ? [0.8, 0.02, 0.05] : [0.05, 0.02, 0.8]) as Point,
          color: r.closed
            ? '#e97679'
            : r.factor * (r.dynamicFactor ?? 1) > 1
              ? '#ceac6a'
              : '#789097',
        }))
      }),
    [city.roads, city.nodes],
  )
  return (
    <group>
      <Buildings city={city} />
      <Instances items={markings} />
      {city.roads.map((r) => {
        const a = city.nodes[r.from],
          b = city.nodes[r.to],
          horizontal = a.z === b.z
        return (
          <group
            key={r.id}
            onClick={(e) => {
              e.stopPropagation()
              onSelect({ kind: 'road', id: r.id })
            }}
          >
            <Box
              p={[(a.x + b.x) / 2, 0.05, (a.z + b.z) / 2]}
              s={horizontal ? [r.length, 0.16, 2] : [2, 0.16, r.length]}
              color={
                r.closed ? '#713642' : r.factor * (r.dynamicFactor ?? 1) > 1 ? '#56472d' : '#152735'
              }
            />
            {r.closed && (
              <Html position={[(a.x + b.x) / 2, 0.6, (a.z + b.z) / 2]} center distanceFactor={110}>
                <span className="closed-label">× R{r.id}</span>
              </Html>
            )}
          </group>
        )
      })}
      {city.nodes.map((n) => (
        <mesh
          key={n.id}
          position={[n.x, 0.19, n.z]}
          rotation={[-Math.PI / 2, 0, 0]}
          onClick={(e) => {
            e.stopPropagation()
            onSelect({ kind: 'node', id: n.id })
          }}
        >
          <circleGeometry args={[0.32, 10]} />
          <meshBasicMaterial color="#64818c" />
        </mesh>
      ))}
    </group>
  )
})
function CameraRig({ focus, extent }: { focus: Focus | null; extent: number }) {
  const camera = useThree((s) => s.camera),
    controls = useRef<Controls>(null)
  useEffect(() => {
    if (!controls.current) return
    const x = focus?.home ? 0 : (focus?.x ?? 0),
      z = focus?.home ? 0 : (focus?.z ?? 0),
      home = !focus || focus.home
    camera.position.set(
      x + (home ? extent : 18),
      home ? extent * 0.92 : 22,
      z + (home ? extent * 1.1 : 22),
    )
    controls.current.target.set(x, 0, z)
    controls.current.update()
  }, [focus?.nonce, extent, camera])
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      minDistance={12}
      maxDistance={extent * 2.3}
      maxPolarAngle={Math.PI / 2.2}
    />
  )
}
function Unit({
  v,
  city,
  selected,
  onSelect,
}: {
  v: Vehicle
  city: CityData
  selected: boolean
  onSelect: () => void
}) {
  const ref = useRef<Group>(null),
    initial = useRef<Point>([v.x, 0.5, v.z]),
    target = new Vector3(v.x, 0.5, v.z)
  const edge = `${v.route[v.segment]}:${v.route[v.segment + 1]}`,
    previous = useRef(edge)
  useFrame((_, dt) => {
    if (!ref.current) return
    if (previous.current !== edge) ref.current.position.copy(target)
    else ref.current.position.lerp(target, 1 - Math.exp(-dt * 18))
    previous.current = edge
  })
  const a = city.nodes[v.route[v.segment]],
    b = city.nodes[v.route[v.segment + 1]],
    angle = a && b ? Math.atan2(b.x - a.x, b.z - a.z) : 0,
    fire = v.type === 'fire_truck'
  return (
    <group
      ref={ref}
      position={initial.current}
      onClick={(e) => {
        e.stopPropagation()
        onSelect()
      }}
    >
      <group rotation={[0, angle, 0]}>
        <Box p={[0, 0, 0]} s={[0.9, 0.6, fire ? 1.9 : 1.55]} color={fire ? '#db6b6e' : '#e4f0f0'} />
        <Box p={[0, 0.1, 0.69]} s={[0.68, 0.25, 0.08]} color="#24556a" />
        <Box p={[0, 0.4, 0]} s={[0.7, 0.14, 0.2]} color={fire ? '#ff8084' : cyan} />
        {fire ? (
          <Box p={[0, 0.36, -0.15]} s={[0.44, 0.09, 1.25]} color="#a1acb3" />
        ) : (
          <>
            <Box p={[0, 0.12, -0.79]} s={[0.13, 0.4, 0.03]} color="#41bcd0" />
            <Box p={[0, 0.12, -0.8]} s={[0.4, 0.13, 0.04]} color="#41bcd0" />
          </>
        )}
        {[-0.48, 0.48].flatMap((x) =>
          [-0.53, 0.53].map((z) => (
            <mesh key={`${x}:${z}`} position={[x, -0.18, z]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.21, 0.21, 0.12, 8]} />
              <meshStandardMaterial color="#101923" />
            </mesh>
          )),
        )}
      </group>
      {selected && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.22, 0]}>
          <ringGeometry args={[0.9, 1.12, 24]} />
          <meshBasicMaterial color={cyan} depthTest={false} />
        </mesh>
      )}
      <Html center position={[0, 1.5, 0]} distanceFactor={100} style={{ pointerEvents: 'none' }}>
        <div className={`map-unit ${v.status}`}>
          {unitName(v)}
          <i />
        </div>
      </Html>
    </group>
  )
}
function AnimatedRoute({
  model,
  city,
  progress,
  emphasized = true,
}: {
  model: DisplayRoute | null
  city: CityData
  progress: React.RefObject<HTMLOutputElement | null>
  emphasized?: boolean
}) {
  const line = useRef<Line2>(null),
    haloLine = useRef<Line2>(null),
    oldLine = useRef<Line2>(null),
    elapsed = useRef(0),
    last = useRef<DisplayRoute | null>(null),
    old = useRef<DisplayRoute | null>(null)
  useLayoutEffect(() => {
    old.current = last.current
    last.current = model
    elapsed.current = 0
    if (progress.current) progress.current.dataset.progress = '0'
  }, [model?.key])
  useFrame((_, dt) => {
    elapsed.current += dt
    if (!model || model.points.length < 2) return
    const f = model.drawComplete ? 1 : Math.min(1, Math.max(0, (elapsed.current - 0.15) / 1.25))
    const visible = clipPolyline(model.points, f)
    const flat = visible.flat()
    if (line.current) {
      line.current.geometry.setPositions(flat)
      line.current.material.opacity = f > 0 ? (emphasized ? 1 : 0.72) : 0
    }
    if (haloLine.current) {
      haloLine.current.geometry.setPositions(flat)
      haloLine.current.material.opacity = f > 0 ? (emphasized ? 0.3 : 0.14) : 0
    }
    if (progress.current) {
      progress.current.dataset.progress = f.toFixed(3)
      progress.current.dataset.visiblePoints = String(visible.length)
    }
    if (oldLine.current) {
      const prior = old.current
      const valid = prior && prior.roads.every((id) => city.roads[id] && !city.roads[id].closed)
      oldLine.current.visible = Boolean(valid && elapsed.current < 0.3 && prior!.points.length > 1)
      if (valid && prior) {
        oldLine.current.geometry.setPositions(prior.points.flat())
        oldLine.current.material.opacity = Math.max(0, 0.35 * (1 - elapsed.current / 0.3))
      }
    }
  })
  if (!model || model.points.length < 2) return null
  const activeColor = model.warning ? '#e8b86f' : emphasized ? '#4cf3ff' : '#92bbc4'
  const ghostAlternatives = emphasized
    ? (model.alternatives ?? []).filter((opt) => !opt.selected && opt.points.length > 1)
    : []
  return (
    <group>
      {ghostAlternatives.map((alt) => (
        <Line
          key={`ghost:${alt.roads.join(',')}`}
          points={alt.points}
          color="#9cc5db"
          lineWidth={2.2}
          dashed
          dashScale={1}
          dashSize={0.85}
          gapSize={0.65}
          transparent
          opacity={0.28}
          depthTest={false}
          depthWrite={false}
          fog={false}
          toneMapped={false}
          frustumCulled={false}
          renderOrder={8}
        />
      ))}
      <Line
        ref={oldLine}
        points={model.points}
        color="#879ba7"
        transparent
        opacity={0}
        lineWidth={2}
        depthTest={false}
        depthWrite={false}
        fog={false}
        toneMapped={false}
        frustumCulled={false}
      />
      <Line
        ref={haloLine}
        points={model.points}
        color={activeColor}
        lineWidth={emphasized ? 12.5 : 6.5}
        transparent
        opacity={0}
        depthTest={false}
        depthWrite={false}
        fog={false}
        toneMapped={false}
        frustumCulled={false}
        renderOrder={9}
      />
      <Line
        ref={line}
        points={model.points}
        color={activeColor}
        lineWidth={emphasized ? 5.8 : 3.2}
        transparent
        depthTest={false}
        depthWrite={false}
        fog={false}
        toneMapped={false}
        frustumCulled={false}
        renderOrder={10}
      />
    </group>
  )
}
function PlanningLine({
  option,
  fraction,
  comparisonDone,
  showWinnerLabel,
}: {
  option: RouteOption
  fraction: number
  comparisonDone: boolean
  showWinnerLabel: boolean
}) {
  const { t } = useI18n(),
    line = useRef<Line2>(null),
    halo = useRef<Line2>(null),
    probe = useRef<Mesh>(null),
    probeRing = useRef<Mesh>(null),
    shown = useRef(0)
  // Step 1: scan every candidate as an animated dashed ghost line with a moving probe.
  // Step 2: only once all alternatives are checked (`comparisonDone`) lock the shortest path solid.
  const isWinner = option.selected && comparisonDone
  const scanning = fraction > 0 && fraction < 1
  useFrame(({ clock }, dt) => {
    shown.current += (fraction - shown.current) * Math.min(1, dt * 16)
    const clipped = clipPolyline(option.points, shown.current)
    const flat = clipped.flat()
    if (line.current) {
      line.current.geometry.setPositions(flat)
      if (!isWinner) {
        line.current.computeLineDistances()
        line.current.material.dashOffset -= dt * 3.6
      }
    }
    if (halo.current) halo.current.geometry.setPositions(flat)
    const tip = clipped[clipped.length - 1]
    if (probe.current && tip) {
      probe.current.position.set(tip[0], tip[1] + 0.35, tip[2])
      const s = 1 + 0.18 * Math.sin(clock.elapsedTime * 10)
      probe.current.scale.setScalar(s)
    }
    if (probeRing.current && tip) {
      probeRing.current.position.set(tip[0], tip[1] + 0.08, tip[2])
      const ringScale = 1 + 0.35 * ((clock.elapsedTime * 2) % 1)
      probeRing.current.scale.setScalar(ringScale)
    }
  })
  if (fraction <= 0 || option.points.length < 2) return null
  const ghostColor = scanning ? '#ffd166' : option.selected ? '#7ee8f5' : '#9cc5db'
  const ghostOpacity = scanning ? 0.96 : comparisonDone ? 0.52 : 0.78
  const mid = option.points[Math.floor(option.points.length / 2)]
  return (
    <group>
      {isWinner && (
        <Line
          ref={halo}
          points={option.points}
          color="#38f2ff"
          lineWidth={14}
          transparent
          opacity={0.34}
          depthTest={false}
          depthWrite={false}
          fog={false}
          toneMapped={false}
          frustumCulled={false}
          renderOrder={12}
        />
      )}
      <Line
        ref={line}
        points={option.points}
        color={isWinner ? '#4cf3ff' : ghostColor}
        lineWidth={isWinner ? 7 : scanning ? 4.2 : 2.8}
        dashed={!isWinner}
        dashScale={1}
        dashSize={0.95}
        gapSize={0.55}
        transparent
        opacity={isWinner ? 1 : ghostOpacity}
        depthTest={false}
        depthWrite={false}
        fog={false}
        toneMapped={false}
        frustumCulled={false}
        renderOrder={isWinner ? 13 : 11}
      />
      {(scanning || (option.selected && !comparisonDone)) && (
        <>
          <mesh ref={probe} position={option.points[0]}>
            <sphereGeometry args={[0.36, 14, 14]} />
            <meshBasicMaterial color={option.selected ? '#4cf3ff' : '#ffd166'} depthTest={false} />
          </mesh>
          <mesh ref={probeRing} position={option.points[0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.45, 0.72, 24]} />
            <meshBasicMaterial
              color={option.selected ? '#4cf3ff' : '#ffd166'}
              transparent
              opacity={0.75}
              depthTest={false}
            />
          </mesh>
        </>
      )}
      {isWinner && showWinnerLabel && mid && (
        <Html position={[mid[0], mid[1] + 1.35, mid[2]]} center distanceFactor={105} style={{ pointerEvents: 'none' }}>
          <span className="route-winner-badge">
            ✓ {t('route.shortest')} · {option.cost.toFixed(1)} {t('seconds')}
          </span>
        </Html>
      )}
    </group>
  )
}
function PlanningRoutes({
  model,
  running,
  speed,
  showWinnerLabel = true,
}: {
  model: DisplayRoute
  running: boolean
  speed: number
  showWinnerLabel?: boolean
}) {
  const options = model.alternatives ?? [],
    serverFraction = comparisonFraction(model),
    liveFraction = useRef(serverFraction),
    [smoothFraction, setSmoothFraction] = React.useState(serverFraction)
  useLayoutEffect(() => {
    liveFraction.current = serverFraction
    setSmoothFraction(serverFraction)
  }, [model.key, serverFraction])
  useFrame((_, dt) => {
    if (!running || !model.planning || model.planning.duration <= 0) return
    const rate = speed / (model.planning.duration * 0.68)
    const next = Math.min(1, liveFraction.current + dt * rate)
    if (Math.abs(next - liveFraction.current) > 0.008) {
      liveFraction.current = next
      setSmoothFraction(next)
    }
  })
  const f = running ? Math.max(serverFraction, smoothFraction) : serverFraction,
    comparisonDone = f >= 1
  return (
    <group>
      {options.map((option, i) => (
        <PlanningLine
          key={option.roads.join(',')}
          option={option}
          fraction={Math.max(0, Math.min(1, f * options.length - i))}
          comparisonDone={comparisonDone}
          showWinnerLabel={showWinnerLabel}
        />
      ))}
    </group>
  )
}
function RouteMarkers({ model }: { model: DisplayRoute | null }) {
  if (!model) return null
  return (
    <group>
      {[model.origin, model.destination].map(
        (p, i) =>
          p && (
            <mesh key={i} position={p} rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={i ? [0.85, 1.13, 32] : [0.48, 0.7, 24]} />
              <meshBasicMaterial
                color={i ? (model.status === 'unreachable' ? '#f47e85' : cyan) : '#e8eef1'}
                depthTest={false}
                transparent
                opacity={0.9}
              />
            </mesh>
          ),
      )}
    </group>
  )
}
function Landmarks({ city }: { city: CityData }) {
  const { t } = useI18n()
  const spots = useMemo(
    () =>
      city.districts.map((d) => ({
        district: d,
        block: city.blocks.find((b) => b.park && b.district === d.id),
      })),
    [city.blocks, city.districts],
  )
  return (
    <group>
      {spots.map(
        ({ district: d, block: b }) =>
          b && (
            <group key={d.id} position={[b.x, 0, b.z]}>
              {d.id === 3 ? (
                <>
                  <Box p={[0, 4, 0]} s={[1.25, 8, 1.25]} color="#64769b" />
                  <Box p={[0, 7, 0]} s={[1.8, 0.8, 1.8]} color="#9bcedb" />
                  <Box p={[0, 8.2, 0]} s={[0.7, 0.4, 0.7]} color={cyan} />
                </>
              ) : d.id === 2 ? (
                [-1.5, 0, 1.5].map((x, i) => (
                  <mesh key={i} position={[x, 1, 0]}>
                    <cylinderGeometry args={[0.55, 0.55, 2, 12]} />
                    <meshStandardMaterial color="#adb1b5" roughness={0.6} />
                  </mesh>
                ))
              ) : d.id === 1 ? (
                <>
                  <Box p={[0, 2.1, 0]} s={[3.7, 0.2, 3.7]} color="#718b9f" />
                  {[-1.5, 1.5].flatMap((x) =>
                    [-1.5, 1.5].map((z) => (
                      <Box key={`${x}:${z}`} p={[x, 1, z]} s={[0.25, 2, 0.25]} color="#afc4cb" />
                    )),
                  )}
                </>
              ) : (
                <>
                  <mesh position={[0, 0.2, 0]}>
                    <cylinderGeometry args={[1.3, 1.4, 0.3, 16]} />
                    <meshStandardMaterial color="#719dba" />
                  </mesh>
                  <mesh position={[0, 0.8, 0]}>
                    <coneGeometry args={[0.4, 1.1, 8]} />
                    <meshStandardMaterial color={cyan} />
                  </mesh>
                </>
              )}
              <Html
                position={[0, d.id === 3 ? 9.5 : 3.6, 0]}
                center
                distanceFactor={110}
                style={{ pointerEvents: 'none' }}
              >
                <span className="landmark-label">{domain(t, 'landmark', d.name)}</span>
              </Html>
            </group>
          ),
      )}
    </group>
  )
}
class Boundary extends Component<{ children: ReactNode; message: string }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    return this.state.failed ? (
      <div className="scene-error">{this.props.message}</div>
    ) : (
      this.props.children
    )
  }
}
export default function City({
  state,
  selection,
  onSelect,
  model,
  focus,
}: {
  state: State
  selection: Selection
  onSelect: (selection: Selection) => void
  model: DisplayRoute | null
  focus: Focus | null
}) {
  const { t, language } = useI18n(),
    city = state.city,
    extent = city.size * 8 + 8,
    progress = useRef<HTMLOutputElement>(null),
    inactiveProgress = useRef<HTMLOutputElement>(null),
    routes = useMemo(() => vehicleRoutes(state), [state])
  return (
    <div
      className="city-root"
      data-layout={city.layoutKey}
      data-node-count={city.nodes.length}
      data-road-count={city.roads.length}
      data-vehicle-route-count={routes.length}
      data-focus-target={focus && !focus.home ? `${focus.x},${focus.z}` : 'home'}
    >
      <Boundary message={t('map.unavailable')}>
        <Canvas
          shadows
          dpr={[1, 1.35]}
          gl={{ antialias: true }}
          onPointerMissed={(e) => {
            if ((e.target as HTMLElement)?.tagName === 'CANVAS') onSelect(null)
          }}
        >
          <color attach="background" args={['#0b1523']} />
          <fog attach="fog" args={['#0b1523', extent * 1.5, extent * 3.2]} />
          <PerspectiveCamera
            makeDefault
            position={[extent, extent * 0.92, extent * 1.1]}
            fov={43}
          />
          <CameraRig focus={focus} extent={extent} />
          <ambientLight intensity={1.5} />
          <hemisphereLight args={['#c2e6f4', '#243f49', 1.3]} />
          <directionalLight
            position={[20, 60, 30]}
            intensity={2.1}
            castShadow
            shadow-mapSize={[1024, 1024]}
            shadow-camera-left={-extent}
            shadow-camera-right={extent}
            shadow-camera-top={extent}
            shadow-camera-bottom={-extent}
          />
          <Box p={[2, -0.65, 2]} s={[extent + 2, 1.1, extent + 2]} color="#142b3a" />
          <gridHelper
            args={[extent + 12, Math.round(extent / 4), '#294154', '#182d3d']}
            position={[2, -1.22, 2]}
          />
          <RoadGeometry city={city} onSelect={onSelect} />
          <Landmarks city={city} />
          {city.districts?.map((d) => {
            const nodes = city.nodes.filter((n) => n.district === d.id),
              xs = nodes.map((n) => n.x),
              zs = nodes.map((n) => n.z),
              x = (Math.min(...xs) + Math.max(...xs)) / 2,
              z = (Math.min(...zs) + Math.max(...zs)) / 2
            return (
              <group key={d.id}>
                <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, -0.08, z]}>
                  <planeGeometry
                    args={[
                      Math.max(...xs) - Math.min(...xs) + 6,
                      Math.max(...zs) - Math.min(...zs) + 6,
                    ]}
                  />
                  <meshStandardMaterial
                    color={d.color}
                    transparent
                    opacity={0.15}
                    depthWrite={false}
                  />
                </mesh>
                <Html
                  position={[x, 0, z - (Math.max(...zs) - Math.min(...zs)) / 2 - 4]}
                  center
                  distanceFactor={125}
                  style={{ pointerEvents: 'none' }}
                >
                  <span className="district-label" style={{ color: d.color }}>
                    {domain(t, 'district', d.name)}
                  </span>
                </Html>
              </group>
            )
          })}
          {city.stations.map((s) => {
            const n = city.nodes[s.node],
              side = n.x < 0 ? -1 : 1,
              color = s.type === 'ambulance' ? cyan : '#f47e85'
            return (
              <group
                key={s.id}
                position={[n.x + side * 2.5, 0, n.z]}
                onClick={(e) => {
                  e.stopPropagation()
                  onSelect({ kind: 'station', id: s.id })
                }}
              >
                <Box p={[0, 0.85, 0]} s={[2.8, 1.7, 3]} color="#425c6f" />
                <Box p={[0, 1.8, 0]} s={[3, 0.18, 3.2]} color={color} />
                <Box p={[0, 0.65, 1.53]} s={[2, 1.1, 0.04]} color="#1a3447" />
                <Html
                  position={[0, 3, 0]}
                  center
                  distanceFactor={110}
                  style={{ pointerEvents: 'none' }}
                >
                  <div className="station-label" style={{ borderColor: color }}>
                    {domain(t, 'station', String(s.id))}
                  </div>
                </Html>
              </group>
            )
          })}
          {state.incidents
            .filter((i) => i.status !== 'cancelled')
            .map((i) => {
              const n = city.nodes[i.node],
                done = i.status === 'resolved',
                color = done ? '#60c9a2' : i.severity === 1 ? '#f77f88' : '#efc381'
              return (
                <group
                  key={`${state.runId}:${i.id}`}
                  position={[n.x, 0, n.z]}
                  onClick={(e) => {
                    e.stopPropagation()
                    onSelect({ kind: 'incident', id: i.id })
                  }}
                >
                  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.25, 0]}>
                    <ringGeometry args={[0.6, 0.8, 24]} />
                    <meshBasicMaterial color={color} transparent opacity={done ? 0.3 : 0.9} />
                  </mesh>
                  {!done && (
                    <>
                      <mesh position={[0, 1.7, 0]}>
                        <octahedronGeometry args={[0.5, 0]} />
                        <meshStandardMaterial
                          color={color}
                          emissive={color}
                          emissiveIntensity={0.35}
                        />
                      </mesh>
                      <Html center position={[0, 2.9, 0]} distanceFactor={110}>
                        <button
                          className="incident-label"
                          aria-label={`${t('incident')} #${i.id}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            onSelect({ kind: 'incident', id: i.id })
                          }}
                          style={{ color }}
                        >
                          #{i.id} · P{i.severity}
                        </button>
                      </Html>
                    </>
                  )}
                </group>
              )
            })}
          {state.vehicles.map((v) => (
            <Unit
              key={`${state.runId}:${v.id}`}
              v={v}
              city={city}
              selected={selection?.kind === 'vehicle' && selection.id === v.id}
              onSelect={() => onSelect({ kind: 'vehicle', id: v.id })}
            />
          ))}
          {routes
            .filter((route) => route.key !== model?.key)
            .map((route) =>
              route.planning ? (
                <PlanningRoutes
                  key={route.key}
                  model={route}
                  running={state.status === 'running'}
                  speed={state.speed}
                  showWinnerLabel={false}
                />
              ) : (
                <AnimatedRoute
                  key={route.key}
                  model={route}
                  city={city}
                  progress={inactiveProgress}
                  emphasized={false}
                />
              ),
            )}
          {model?.planning ? (
            <PlanningRoutes
              key={model.key}
              model={model}
              running={state.status === 'running'}
              speed={state.speed}
            />
          ) : (
            <AnimatedRoute model={model} city={city} progress={progress} />
          )}
          <RouteMarkers model={model} />
        </Canvas>
      </Boundary>
      {model?.planning && (
        <div
          className={`route-search ${comparisonFraction(model) >= 1 ? 'locked' : ''}`}
          dir={language === 'ar' ? 'rtl' : 'ltr'}
          data-testid="route-search"
          data-progress={comparisonFraction(model).toFixed(3)}
          data-option-count={model.alternatives?.length ?? 0}
          data-route-key={model.key}
        >
          <div className={`phase-pill ${comparisonFraction(model) >= 1 ? 'done' : 'checking'}`}>
            {t(comparisonFraction(model) >= 1 ? 'route.phaseSelected' : 'route.phaseChecking')}
          </div>
          <strong>
            {t(comparisonFraction(model) >= 1 ? 'route.selected' : 'route.comparing')}
          </strong>
          <p>{t('route.departAfter', { seconds: model.planning.remaining.toFixed(1) })}</p>
          <div className="search-track">
            <i style={{ width: `${comparisonFraction(model) * 100}%` }} />
          </div>
          {model.alternatives?.map((option, i) => {
            const count = model.alternatives?.length ?? 0
            const slice = comparisonFraction(model) * count - i
            const shown = slice > 0
            const activeScan = slice > 0 && slice < 1
            const won = comparisonFraction(model) >= 1 && option.selected
            return (
              <div
                key={option.roads.join(',')}
                className={`search-option ${shown ? 'shown' : ''} ${activeScan ? 'scanning' : ''} ${won ? 'best' : 'ghost'}`}
              >
                <span>
                  <i className={`option-swatch ${won ? 'solid' : 'dashed'}`} />
                  {t(option.selected ? 'route.shortest' : 'route.option', { number: i + 1 })}
                </span>
                <b>
                  {option.cost.toFixed(1)} {t('seconds')}
                </b>
              </div>
            )
          })}
          <small>{t('route.comparisonHint')}</small>
        </div>
      )}
      <output
        aria-hidden="true"
        className="sr-only"
        ref={progress}
        data-testid="route-animation"
        data-route-key={model?.key ?? ''}
        data-roads={model?.roads.join(',') ?? ''}
        data-progress="0"
        data-point-count={model?.points.length ?? 0}
      />
    </div>
  )
}
