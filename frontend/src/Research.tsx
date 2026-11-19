import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { api, clock, domain, type State, type Selection, type Focus } from './types'
import type { Key } from './translations'
import { useI18n } from './i18n'
import { Panel, ErrorNotice, Events } from './ui'
import { displayRoute } from './routeGeometry'
const City = lazy(() => import('./City'))
type SavedRun = { runId: number; time: number; replayAvailable?: boolean }
type ReplayMeta = { lastTick: number; closed: boolean; engine: string }
export function Replay() {
  const { t } = useI18n(),
    [runs, setRuns] = useState<SavedRun[]>([]),
    [id, setId] = useState(0),
    [meta, setMeta] = useState<ReplayMeta | null>(null),
    [recorded, setRecorded] = useState<State | null>(null),
    [target, setTarget] = useState(0),
    [playing, setPlaying] = useState(false),
    [speed, setSpeed] = useState(1),
    [loading, setLoading] = useState(false),
    [error, setError] = useState<unknown>(null),
    [selection, setSelection] = useState<Selection>(null),
    [focus, setFocus] = useState<Focus | null>(null)
  const request = useRef(0),
    position = useRef(0),
    inflight = useRef(false)
  const refresh = useCallback(async () => {
    try {
      const items = await api<SavedRun[]>('/history')
      setRuns(items)
      setId((old) => old || items.find((h) => h.replayAvailable)?.runId || items[0]?.runId || 0)
    } catch (e) {
      setError(e)
    }
  }, [])
  useEffect(() => {
    void refresh()
  }, [refresh])
  const seek = useCallback(
    async (value: number) => {
      const sequence = ++request.current
      inflight.current = true
      setLoading(true)
      setError(null)
      position.current = value
      setTarget(value)
      try {
        const next = await api<State>(`/replay/${id}?time=${value.toFixed(3)}`)
        if (sequence === request.current) setRecorded(next)
      } catch (e) {
        if (sequence === request.current) {
          setError(e)
          setPlaying(false)
        }
      } finally {
        if (sequence === request.current) {
          setLoading(false)
          inflight.current = false
        }
      }
    },
    [id],
  )
  useEffect(() => {
    setPlaying(false)
    setRecorded(null)
    setSelection(null)
    setMeta(null)
    setTarget(0)
    position.current = 0
    const sequence = ++request.current
    let active = true
    if (id)
      void api<ReplayMeta>(`/replay/${id}/meta`)
        .then((m) => {
          if (active && sequence === request.current) {
            setMeta(m)
            void seek(0)
          }
        })
        .catch((e) => {
          if (active) setError(e)
        })
    return () => {
      active = false
      ++request.current
      inflight.current = false
    }
  }, [id, seek])
  useEffect(() => {
    if (!playing || !meta) return
    const timer = setInterval(() => {
      if (inflight.current) return
      const next = Math.min(meta.lastTick / 10, position.current + 0.25 * speed)
      void seek(next)
      if (next >= meta.lastTick / 10) setPlaying(false)
    }, 250)
    return () => clearInterval(timer)
  }, [playing, meta, speed, seek])
  return (
    <div className="research-page">
      <Panel title={t('replay.title')} eyebrow={t('replay.readOnly')}>
        <p className="notice">{t('replay.isolation')}</p>
        <div className="research-controls">
          <label>
            {t('replay.run')}
            <select
              aria-label={t('replay.run')}
              value={id || ''}
              onChange={(e) => setId(Number(e.target.value))}
            >
              <option value="">{t('replay.select')}</option>
              {runs.map((r) => (
                <option key={r.runId} value={r.runId}>
                  #{r.runId} · {clock(r.time)}
                  {r.replayAvailable ? '' : ` · ${t('replay.legacy')}`}
                </option>
              ))}
            </select>
          </label>
          <button onClick={() => void refresh()}>{t('history.refresh')}</button>
          <button
            disabled={!recorded || !meta || meta.lastTick === 0}
            onClick={() => setPlaying((p) => !p)}
          >
            {t(playing ? 'replay.pause' : 'replay.play')}
          </button>
          <label>
            {t('replay.speed')}
            <select
              aria-label={t('replay.speed')}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
            >
              {[0.25, 0.5, 1, 2, 5, 10].map((n) => (
                <option key={n} value={n}>
                  {n}×
                </option>
              ))}
            </select>
          </label>
          <button
            disabled={!recorded}
            onClick={() => setFocus({ x: 0, z: 0, home: true, nonce: Date.now() })}
          >
            {t('reset_camera')}
          </button>
        </div>
        <label>
          {t('replay.seek')}
          <input
            aria-label={t('replay.seek')}
            type="range"
            min="0"
            max={meta ? meta.lastTick / 10 : 0}
            step="0.1"
            value={target}
            disabled={!meta}
            onChange={(e) => {
              setPlaying(false)
              void seek(Number(e.target.value))
            }}
          />
        </label>
        <p data-testid="replay-clock">
          {recorded ? clock(recorded.time) : '—'} / {meta ? clock(meta.lastTick / 10) : '—'} ·{' '}
          {meta ? t(meta.closed ? 'replay.closed' : 'replay.durable') : ''}
        </p>
        {loading && <p className="muted">{t('busy')}</p>}
        <ErrorNotice error={error} />
        {!runs.length && <p>{t('replay.empty')}</p>}
      </Panel>
      {recorded && (
        <>
          <div className="map-panel replay-map" data-testid="replay-scene">
            <Suspense fallback={<p>{t('busy')}</p>}>
              <City
                state={recorded}
                selection={selection}
                onSelect={setSelection}
                model={displayRoute(recorded, selection, false)}
                focus={focus}
              />
            </Suspense>
          </div>
          <Panel title={t('all_events')}>
            <Events state={recorded} limit={25} />
          </Panel>
        </>
      )}
    </div>
  )
}

type Metric = number | string | null
type Experiment = {
  experimentId: number
  kind: string
  sourceRun?: number
  sourceTime?: number
  configuration: Record<string, unknown>
  rows: { [key: string]: Metric | number[] | Record<string, Metric>[] }[]
  summary?: { [key: string]: Metric }[]
  network?: {
    nodes: { id: number; x: number; z: number }[]
    roads: { id: number; from: number; to: number; closed: boolean }[]
    stations: { id: number; node: number }[]
  }
}
const metricKeys = [
  'responseSamples',
  'meanResponse',
  'medianResponse',
  'p95Response',
  'completionRate',
  'unserved',
  'unreachable',
  'utilization',
  'executionMs',
] as const
function metric(value: unknown, percent = false) {
  return typeof value === 'number'
    ? percent
      ? `${(value * 100).toFixed(1)}%`
      : value.toFixed(Number.isInteger(value) ? 0 : 2)
    : value == null
      ? '—'
      : String(value)
}
function StoredExperiments({
  kind,
  result,
  select,
  refresh,
}: {
  kind: string
  result: Experiment | null
  select: (e: Experiment) => void
  refresh: number
}) {
  const { t } = useI18n(),
    [items, setItems] = useState<Experiment[]>([]),
    [error, setError] = useState<unknown>(null)
  useEffect(() => {
    let active = true
    void api<Experiment[]>('/experiments')
      .then((r) => {
        if (active) setItems(r.filter((e) => e.kind === kind))
      })
      .catch((e) => {
        if (active) setError(e)
      })
    return () => {
      active = false
    }
  }, [kind, refresh])
  return (
    <>
      <label>
        {t('lab.saved')}
        <select
          aria-label={t('lab.saved')}
          value={result?.experimentId ?? ''}
          onChange={(e) => {
            void api<Experiment>(`/experiments/${e.target.value}`).then(select).catch(setError)
          }}
        >
          <option value="">{t('replay.select')}</option>
          {items.map((e) => (
            <option key={e.experimentId} value={e.experimentId}>
              #{e.experimentId}
            </option>
          ))}
        </select>
      </label>
      <ErrorNotice error={error} />
    </>
  )
}
export function BenchmarkLab() {
  const { t } = useI18n(),
    [scenario, setScenario] = useState('normal'),
    [duration, setDuration] = useState(120),
    [interval, setIntervalValue] = useState(6),
    [seeds, setSeeds] = useState('42,202,404'),
    [dynamic, setDynamic] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>(null),
    [result, setResult] = useState<Experiment | null>(null),
    [revision, setRevision] = useState(0)
  async function run() {
    setBusy(true)
    setError(null)
    try {
      setResult(
        await api<Experiment>('/benchmarks', 'POST', {
          scenario,
          duration,
          interval,
          seeds: seeds.split(',').map((s) => Number(s.trim())),
          dynamicTraffic: dynamic,
        }),
      )
      setRevision((r) => r + 1)
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="research-page">
      <Panel title={t('nav.benchmark')} eyebrow={t('lab.isolated')}>
        <p className="notice">{t('lab.method')}</p>
        <fieldset disabled={busy} className="research-controls">
          <label>
            {t('scenario')}
            <select
              aria-label={t('scenario')}
              value={scenario}
              onChange={(e) => setScenario(e.target.value)}
            >
              {['normal', 'simultaneous', 'main_closure', 'high_demand', 'isolated'].map((s) => (
                <option key={s} value={s}>
                  {domain(t, 'scenario', s)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('lab.duration')}
            <input
              type="number"
              min="10"
              max="600"
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
            />
          </label>
          <label>
            {t('interval')}
            <input
              type="number"
              min="1"
              max="60"
              value={interval}
              onChange={(e) => setIntervalValue(Number(e.target.value))}
            />
          </label>
          <label>
            {t('lab.seeds')}
            <input value={seeds} dir="ltr" onChange={(e) => setSeeds(e.target.value)} />
          </label>
          <label>
            <input
              type="checkbox"
              checked={dynamic}
              onChange={(e) => setDynamic(e.target.checked)}
            />
            {t('traffic.dynamic')}
          </label>
          <button className="primary" onClick={() => void run()}>
            {t('lab.run')}
          </button>
        </fieldset>
        {busy && <p role="status">{t('lab.running')}</p>}
        <ErrorNotice error={error} />
        <StoredExperiments kind="benchmark" result={result} select={setResult} refresh={revision} />
      </Panel>
      {result ? (
        <Panel
          title={t('lab.results')}
          action={
            <a className="button" href={`/api/experiments/${result.experimentId}/csv`} download>
              {t('lab.csv')}
            </a>
          }
        >
          <p className="hint">{t('lab.definitions')}</p>
          <p className="hint">
            {t('lab.record', { id: result.experimentId })} ·{' '}
            {domain(t, 'scenario', String(result.configuration.scenario))} · {t('lab.duration')}:{' '}
            {String(result.configuration.duration)} · {t('lab.seeds')}:{' '}
            {String(result.configuration.seeds)}
          </p>
          <div className="table-scroll">
            <table data-testid="benchmark-results">
              <thead>
                <tr>
                  <th>{t('seed')}</th>
                  <th>{t('lab.policy')}</th>
                  {metricKeys.map((k) => (
                    <th key={k}>{t(`lab.${k}` as Key)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.rows.map((r, i) => (
                  <tr key={i}>
                    <td>{String(r.seed)}</td>
                    <td>{domain(t, 'policy', String(r.policy))}</td>
                    {metricKeys.map((k) => (
                      <td key={k}>{metric(r[k], ['completionRate', 'utilization'].includes(k))}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="comparison-bars">
            {result.summary?.map((r) => (
              <div key={String(r.policy)}>
                <strong>{domain(t, 'policy', String(r.policy))}</strong>
                <div className="metric-bar">
                  <i
                    style={{
                      width: `${typeof r.completionRate === 'number' ? r.completionRate * 100 : 0}%`,
                    }}
                  />
                </div>
                <span>
                  {t('lab.completionRate')}: {metric(r.completionRate, true)} ·{' '}
                  {t('lab.responseSamples')}: {metric(r.responseSamples)}
                </span>
              </div>
            ))}
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>{t('seed')}</th>
                  <th>{t('lab.policy')}</th>
                  {[0, 1, 2, 3].map((d) => (
                    <th key={d}>
                      {domain(
                        t,
                        'district',
                        ['residential', 'commercial', 'industrial', 'downtown'][d],
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.rows.map((r, i) => (
                  <tr key={i}>
                    <td>{String(r.seed)}</td>
                    <td>{domain(t, 'policy', String(r.policy))}</td>
                    {(r.districtCoverage as Record<string, Metric>[]).map((d) => (
                      <td key={String(d.district)}>
                        {metric(d.coverage, true)} ({metric(d.arrivals)}/{metric(d.total)})
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : (
        <p className="notice">{t('lab.empty')}</p>
      )}
    </div>
  )
}
export function CoverageLab() {
  const { t } = useI18n(),
    [budget, setBudget] = useState(2),
    [samples, setSamples] = useState(60),
    [seed, setSeed] = useState(42),
    [threshold, setThreshold] = useState(30),
    [candidates, setCandidates] = useState(''),
    [strategy, setStrategy] = useState('greedy'),
    [result, setResult] = useState<Experiment | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>(null),
    [revision, setRevision] = useState(0)
  async function run() {
    setBusy(true)
    setError(null)
    try {
      setResult(
        await api<Experiment>('/coverage', 'POST', {
          budget,
          samples,
          seed,
          threshold,
          ...(candidates.trim() ? { candidates: candidates.split(',').map(Number) } : {}),
        }),
      )
      setRevision((r) => r + 1)
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  const row = result?.rows.find((r) => r.strategy === strategy),
    net = result?.network
  const positions = new Map(net?.nodes.map((n) => [n.id, { x: 40 + n.x * 6, z: 40 + n.z * 6 }]))
  const xs = [...positions.values()].map((n) => n.x),
    zs = [...positions.values()].map((n) => n.z),
    minX = Math.min(0, ...xs) - 20,
    minZ = Math.min(0, ...zs) - 20,
    width = Math.max(...xs, 100) - minX + 30,
    height = Math.max(...zs, 100) - minZ + 30
  return (
    <div className="research-page">
      <Panel title={t('nav.coverage')} eyebrow={t('lab.isolated')}>
        <p className="notice">{t('coverage.method')}</p>
        <fieldset disabled={busy} className="research-controls">
          {(
            [
              { key: 'coverage.budget', value: budget, set: setBudget, min: 1, max: 4 },
              { key: 'coverage.samples', value: samples, set: setSamples, min: 10, max: 200 },
              { key: 'seed', value: seed, set: setSeed, min: 0, max: 2147483647 },
              { key: 'coverage.threshold', value: threshold, set: setThreshold, min: 1, max: 600 },
            ] as const
          ).map((f) => (
            <label key={f.key}>
              {t(f.key)}
              <input
                type="number"
                min={f.min}
                max={f.max}
                value={f.value}
                onChange={(e) => f.set(Number(e.target.value))}
              />
            </label>
          ))}
          <label>
            {t('coverage.candidates')}
            <input value={candidates} dir="ltr" onChange={(e) => setCandidates(e.target.value)} />
          </label>
          <button className="primary" onClick={() => void run()}>
            {t('lab.run')}
          </button>
        </fieldset>
        {busy && <p role="status">{t('lab.running')}</p>}
        <ErrorNotice error={error} />
        <StoredExperiments kind="coverage" result={result} select={setResult} refresh={revision} />
      </Panel>
      {result && net && row ? (
        <Panel title={t('lab.results')}>
          <p className="hint">
            {t('lab.record', { id: result.experimentId })} · {t('coverage.threshold')}:{' '}
            {String(result.configuration.threshold)} · {t('seed')}:{' '}
            {String(result.configuration.seed)}
          </p>
          <p>
            {t('coverage.source', {
              run: result.sourceRun ?? 0,
              time: (result.sourceTime ?? 0).toFixed(1),
            })}
          </p>
          <label>
            {t('coverage.strategy')}
            <select
              aria-label={t('coverage.strategy')}
              value={strategy}
              onChange={(e) => setStrategy(e.target.value)}
            >
              {['baseline', 'greedy', 'simple'].map((s) => (
                <option key={s} value={s}>
                  {domain(t, 'strategy', s)}
                </option>
              ))}
            </select>
          </label>
          <svg
            className="coverage-map"
            role="img"
            aria-label={t('coverage.map')}
            viewBox={`${minX} ${minZ} ${width} ${height}`}
          >
            {net.roads.map((r) => {
              const a = positions.get(r.from)!,
                b = positions.get(r.to)!
              return (
                <line
                  key={r.id}
                  x1={a.x}
                  y1={a.z}
                  x2={b.x}
                  y2={b.z}
                  stroke={r.closed ? '#f87171' : '#344760'}
                  strokeWidth="2"
                />
              )
            })}
            {net.nodes.map((n) => {
              const p = positions.get(n.id)!,
                proposed = (row.addedNodes as number[]).includes(n.id),
                existing = net.stations.some((s) => s.node === n.id)
              return (
                <g key={n.id}>
                  <circle
                    cx={p.x}
                    cy={p.z}
                    r={proposed || existing ? 5 : 2}
                    fill={proposed ? '#fbbf24' : existing ? '#38d8eb' : '#8094ae'}
                  />
                  {(proposed || existing) && (
                    <text x={p.x + 6} y={p.z - 5} fontSize="9" fill="white">{`N${n.id}`}</text>
                  )}
                </g>
              )
            })}
          </svg>
          <p className="hint">{t('coverage.legend')}</p>
          <div className="table-scroll">
            <table data-testid="coverage-results">
              <thead>
                <tr>
                  {[
                    'coverage.strategy',
                    'coverage.samples',
                    'coverage.covered',
                    'coverage.ratio',
                    'lab.unreachable',
                    'coverage.travel',
                    'coverage.nodes',
                  ].map((k) => (
                    <th key={k}>{t(k as Key)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.rows.map((r) => (
                  <tr key={String(r.strategy)}>
                    <td>{domain(t, 'strategy', String(r.strategy))}</td>
                    <td>{metric(r.samples)}</td>
                    <td>{metric(r.covered)}</td>
                    <td>{metric(r.coverage, true)}</td>
                    <td>{metric(r.unreachable)}</td>
                    <td>{metric(r.meanTravel)}</td>
                    <td>{(r.addedNodes as number[]).map((n) => `N${n}`).join(', ') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="district-metrics">
            {(row.districts as Record<string, Metric>[]).map((d) => (
              <div key={String(d.district)}>
                <small>
                  {domain(
                    t,
                    'district',
                    ['residential', 'commercial', 'industrial', 'downtown'][Number(d.district)],
                  )}
                </small>
                <strong>{metric(d.coverage, true)}</strong>
                <span>
                  {metric(d.covered)}/{metric(d.samples)}
                </span>
              </div>
            ))}
          </div>
        </Panel>
      ) : (
        <p className="notice">{t('lab.empty')}</p>
      )}
    </div>
  )
}
