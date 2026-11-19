import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Bot, RefreshCw, Route as RouteIcon, Send, Sparkles } from 'lucide-react'
import { useI18n } from './i18n'
import { api, clock, domain, unitName, type Activity, type State, type Selection } from './types'
import { Dialog, ErrorNotice, Events, EventEvidence, Panel, type Act } from './ui'
import type { DisplayRoute } from './routeGeometry'
import type { Key } from './translations'

export function RouteInfo({ model }: { model: DisplayRoute | null }) {
  const { t } = useI18n()
  return (
    <div className="entity route-info">
      {model ? (
        <>
          <dl>
            <dt>{t('route.status')}</dt>
            <dd>{domain(t, 'status', model.status)}</dd>
            <dt>{t('route.cost')}</dt>
            <dd>{model.cost === null ? '—' : `${model.cost.toFixed(1)} ${t('seconds')}`}</dd>
            <dt>{t('route.eta')}</dt>
            <dd>{model.eta === null ? '—' : `${model.eta.toFixed(1)} ${t('seconds')}`}</dd>
          </dl>
          {['unreachable', 'blocked', 'return_blocked'].includes(model.status) ? (
            <p className="notice">{t('route.unreachable')}</p>
          ) : model.warning ? (
            <p className="notice">{t('finish_edge')}</p>
          ) : (
            <p className="route-nodes" dir="ltr">
              {model.nodes.map((n) => 'N' + n).join(' → ')}
            </p>
          )}
          {model.reason && <p className="hint">{domain(t, 'route.reason', model.reason)}</p>}
          {model.alternatives && model.alternatives.length > 1 && (
            <div className="route-options">
              <strong>{t('route.optionsTitle')}</strong>
              {model.alternatives.map((option, i) => (
                <div key={option.roads.join(',')} className={option.selected ? 'best' : ''}>
                  <span>
                    {t(option.selected ? 'route.shortest' : 'route.option', { number: i + 1 })}
                  </span>
                  <b>
                    {option.cost.toFixed(1)} {t('seconds')}
                  </b>
                </div>
              ))}
            </div>
          )}
          <p className="hint">{t('route.actual')}</p>
        </>
      ) : (
        <p className="hint">{t('route.empty')}</p>
      )}
    </div>
  )
}
export function RouteManager({
  state,
  act,
  select,
}: {
  state: State
  act: Act
  select: (s: Selection) => void
}) {
  const { t } = useI18n(),
    [from, setFrom] = useState(0),
    [to, setTo] = useState(state.city.nodes.length - 1),
    [filter, setFilter] = useState('all')
  useEffect(() => {
    setFrom(0)
    setTo(state.city.nodes.length - 1)
  }, [state.runId, state.city.nodes.length])
  async function calculate() {
    try {
      await act('/routes/calculate', 'POST', { from, to })
      select(null)
    } catch {}
  }
  return (
    <>
      <Panel title={t('route.plan')} eyebrow={t('route.algorithm')}>
        <div className="route-form">
          <label>
            {t('origin')}
            <select
              aria-label={t('route.origin')}
              value={from}
              onChange={(e) => setFrom(Number(e.target.value))}
            >
              {state.city.nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  N{n.id}
                </option>
              ))}
            </select>
          </label>
          <ArrowRight size={18} />
          <label>
            {t('destination')}
            <select
              aria-label={t('route.destination')}
              value={to}
              onChange={(e) => setTo(Number(e.target.value))}
            >
              {state.city.nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  N{n.id}
                </option>
              ))}
            </select>
          </label>
          <button className="primary" onClick={calculate}>
            <RouteIcon size={16} />
            {t('route.calculate')}
          </button>
        </div>
        {state.lastRoute && (
          <div className={state.lastRoute.reachable ? 'route-result' : 'notice'}>
            {state.lastRoute.reachable ? (
              <>
                <strong>
                  {state.lastRoute.cost?.toFixed(1)} {t('seconds')}
                </strong>
                <p dir="ltr">{state.lastRoute.nodes.map((n) => 'N' + n).join(' → ')}</p>
              </>
            ) : (
              t('route.unreachable')
            )}
          </div>
        )}
        <p className="hint padded">{t('traffic_hint')}</p>
      </Panel>
      <Panel
        title={t('road_network')}
        action={
          <select
            aria-label={t('status_filter')}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">{t('all')}</option>
            <option value="closed">{t('status.closed')}</option>
            <option value="congested">{t('legend.congested')}</option>
          </select>
        }
      >
        <div className="road-grid">
          {state.city.roads
            .filter(
              (r) =>
                filter === 'all' ||
                (filter === 'closed' ? r.closed : r.factor * (r.dynamicFactor ?? 1) > 1),
            )
            .map((r) => (
              <div
                key={r.id}
                className={`road-item ${r.closed ? 'is-closed' : r.factor * (r.dynamicFactor ?? 1) > 1 ? 'is-congested' : ''}`}
              >
                <button onClick={() => select({ kind: 'road', id: r.id })}>
                  <strong>R{r.id}</strong>
                  <span dir="ltr">
                    N{r.from} ↔ N{r.to} · {r.cost.toFixed(1)} {t('seconds')}
                    {r.factor * (r.dynamicFactor ?? 1) > 1
                      ? ` ×${r.factor * (r.dynamicFactor ?? 1)}`
                      : ''}
                  </span>
                </button>
                <button
                  className={r.closed ? 'text-cyan' : 'text-red'}
                  aria-label={t(r.closed ? 'open_road_id' : 'close_road_id', { id: r.id })}
                  onClick={() =>
                    void act(`/roads/${r.id}/${r.closed ? 'open' : 'close'}`, 'POST', {}).catch(
                      () => {},
                    )
                  }
                >
                  {t(r.closed ? 'open_road' : 'close_road')}
                </button>
              </div>
            ))}
        </div>
      </Panel>
    </>
  )
}

type History = {
  runId: number
  created: string
  time: number
  analytics: State['analytics']
  preset?: string
  seed?: number
  nodes?: number
}
function Historical({ state }: { state: State }) {
  const { t } = useI18n(),
    [event, setEvent] = useState<Activity | null>(null)
  return (
    <div className="historical">
      <p className="notice">{t('history.readonly')}</p>
      <div className="metric-details">
        <div>
          <small>{t('run')}</small>
          <strong>#{state.runId}</strong>
        </div>
        <div>
          <small>{t('sim_time')}</small>
          <strong>{clock(state.time)}</strong>
        </div>
        <div>
          <small>{t('kpi.resolved')}</small>
          <strong>{state.analytics.resolved}</strong>
        </div>
      </div>
      <p className="hint">
        {domain(t, 'scenario', state.preset ?? 'custom')} · {t('seed')} {state.config.seed}
      </p>
      <p className="hint">{t('history.no_replay')}</p>
      <Events state={state} limit={200} onSelect={setEvent} />
      {event && <EventEvidence event={event} />}
    </div>
  )
}
export function Analytics({ state }: { state: State }) {
  const { t } = useI18n(),
    a = state.analytics,
    [history, setHistory] = useState<History[]>([]),
    [saved, setSaved] = useState<State | null>(null),
    [error, setError] = useState<unknown>(null)
  const refresh = () => api<History[]>('/history').then(setHistory).catch(setError)
  useEffect(() => {
    void refresh()
  }, [state.runId])
  let y = 170
  const points = ['30,170']
  for (const p of a.timeline) {
    const x = 30 + (p.time / Math.max(1, state.time)) * 700
    points.push(`${x},${y}`)
    y = 170 - (points.length / 2 / Math.max(1, a.resolved)) * 135
    points.push(`${x},${y}`)
  }
  points.push(`730,${y}`)
  async function inspect(id: number) {
    try {
      setSaved(await api<State>('/history/' + id))
    } catch (e) {
      setError(e)
    }
  }
  return (
    <>
      <div className="analytics-grid">
        <Panel title={t('analytics.completed')} eyebrow={t('analytics.cumulative')}>
          <svg
            className="chart"
            role="img"
            aria-label={t('analytics.chart', { count: a.resolved, time: state.time.toFixed(1) })}
            viewBox="0 0 770 205"
          >
            {[35, 80, 125, 170].map((y) => (
              <line key={y} x1="30" y1={y} x2="730" y2={y} stroke="#243144" />
            ))}
            <polyline points={points.join(' ')} fill="none" stroke="#48d8eb" strokeWidth="3" />
            <text x="30" y="198">
              {clock(0)}
            </text>
            <text x="660" y="198">
              {clock(state.time)}
            </text>
            <text x="3" y="35">
              {a.resolved}
            </text>
            <text x="8" y="175">
              {0}
            </text>
          </svg>
          <p className="hint padded">{t('analytics.chart_hint')}</p>
        </Panel>
        <Panel title={t('analytics.utilization')} eyebrow={t('analytics.util_formula')}>
          {a.units.map((u) => (
            <div className="utilization" key={u.id}>
              <span dir="ltr">{unitName(state.vehicles.find((v) => v.id === u.id)!)}</span>
              <div>
                <i style={{ width: `${u.utilization * 100}%` }} />
              </div>
              <strong>{(u.utilization * 100).toFixed(0)}%</strong>
            </div>
          ))}
        </Panel>
      </div>
      <Panel title={t('analytics.districts')}>
        <div className="district-metrics">
          {a.districts?.map((d) => (
            <div key={d.district} style={{ borderColor: state.city.districts[d.district].color }}>
              <small>{domain(t, 'district', state.city.districts[d.district].name)}</small>
              <strong>
                {d.averageResponse === null
                  ? '—'
                  : `${d.averageResponse.toFixed(1)} ${t('seconds')}`}
              </strong>
              <span>
                {t('arrivals_count', { count: d.arrivals })} ·{' '}
                {t('total_count', { count: d.total })}
              </span>
            </div>
          ))}
        </div>
      </Panel>
      <Panel title={t('analytics.routing')}>
        <div className="metric-details">
          {(
            [
              { key: 'analytics.success', value: a.routeSuccess },
              { key: 'analytics.failed', value: a.routeFailed },
              { key: 'analytics.reroutes', value: a.reroutes },
              { key: 'analytics.arrivals', value: a.arrivals },
              { key: 'analytics.cancelled', value: a.cancelled },
            ] as const
          ).map((r) => (
            <div key={r.key}>
              <small>{t(r.key)}</small>
              <strong>{r.value}</strong>
            </div>
          ))}
        </div>
        <p className="hint padded">{t('analytics.definitions')}</p>
      </Panel>
      <Panel
        title={t('history')}
        eyebrow={t('history.storage')}
        action={
          <button className="quiet" onClick={() => void refresh()}>
            <RefreshCw size={14} />
            {t('history.refresh')}
          </button>
        }
      >
        <ErrorNotice error={error} />
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{t('run')}</th>
                <th>{t('history.created')}</th>
                <th>{t('scenario')}</th>
                <th>{t('sim_time')}</th>
                <th>{t('kpi.resolved')}</th>
                <th>{t('kpi.response')}</th>
                <th>{t('history.inspect')}</th>
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.runId}>
                  <td>
                    #{h.runId}
                    {h.runId === state.runId ? ` · ${t('history.current')}` : ''}
                  </td>
                  <td dir="ltr">{h.created}</td>
                  <td>
                    {domain(t, 'scenario', h.preset ?? 'custom')}
                    <small className="block">
                      {t('seed')} {h.seed ?? '—'}
                    </small>
                  </td>
                  <td>
                    <bdi>{clock(h.time)}</bdi>
                  </td>
                  <td>{h.analytics.resolved}</td>
                  <td>{h.analytics.averageResponse?.toFixed(1) ?? '—'}</td>
                  <td>
                    <button
                      className="inline-link"
                      onClick={() => void inspect(h.runId)}
                      aria-label={`${t('history.inspect')} #${h.runId}`}
                    >
                      {t('history.inspect')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
      {saved && (
        <Dialog title={`${t('history.inspect')} #${saved.runId}`} onClose={() => setSaved(null)}>
          <Historical state={saved} />
        </Dialog>
      )}
    </>
  )
}
export function Timeline({ state }: { state: State }) {
  const { t } = useI18n(),
    [filter, setFilter] = useState('all'),
    [older, setOlder] = useState<Activity[]>([]),
    [cursor, setCursor] = useState(0),
    [loading, setLoading] = useState(false),
    [error, setError] = useState<unknown>(null),
    [event, setEvent] = useState<Activity | null>(null)
  const generation = useRef(0)
  useEffect(() => {
    ++generation.current
    setEvent(null)
    setOlder([])
    setCursor(0)
    setError(null)
    setLoading(false)
    return () => {
      ++generation.current
    }
  }, [state.runId, filter])
  async function loadOlder() {
    const version = generation.current
    setLoading(true)
    try {
      const before = cursor || Math.min(...state.activity.slice(-100).map((e) => e.id))
      const page = await api<{ items: Activity[]; nextCursor: number }>(
        `/events?run=${state.runId}&before=${before}&limit=100${filter === 'all' ? '' : `&kind=${encodeURIComponent(filter)}`}`,
      )
      if (version === generation.current) {
        setOlder((old) => [...old, ...page.items])
        setCursor(page.nextCursor || -1)
      }
    } catch (e) {
      if (version === generation.current) setError(e)
    } finally {
      if (version === generation.current) setLoading(false)
    }
  }
  const combined = {
    ...state,
    activity: [
      ...new Map([...older, ...state.activity.slice(-100)].map((e) => [e.id, e])).values(),
    ].sort((a, b) => a.id - b.id),
  }
  return (
    <div className="details-layout">
      <Panel
        title={t('all_events')}
        eyebrow={t('event_stream')}
        action={
          <select
            aria-label={t('activity_filter')}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">{t('all')}</option>
            {Array.from(new Set(state.activity.map((e) => e.kind))).map((k) => (
              <option key={k} value={k}>
                {domain(t, 'kind', k)}
              </option>
            ))}
          </select>
        }
      >
        <Events
          state={combined}
          limit={combined.activity.length}
          filter={filter === 'all' ? '' : filter}
          onSelect={setEvent}
        />
        <button
          disabled={loading || cursor === -1 || !state.activity.length}
          onClick={() => void loadOlder()}
        >
          {t(loading ? 'busy' : 'events.older')}
        </button>
        <ErrorNotice error={error} />
      </Panel>
      <Panel title={t('event_details')}>
        <EventEvidence event={event} />
      </Panel>
    </div>
  )
}
export function Assistant({ state }: { state: State }) {
  const { t, language } = useI18n(),
    [question, setQuestion] = useState(''),
    [runs, setRuns] = useState(''),
    [experiments, setExperiments] = useState(''),
    [allowOffline, setAllowOffline] = useState(true),
    [offlineOnly, setOfflineOnly] = useState(false),
    [busy, setBusy] = useState(false),
    [status, setStatus] = useState<{ available: boolean; configured: boolean } | null>(null),
    [messages, setMessages] = useState<
      {
        role: string
        text?: string
        error?: unknown
        run?: number
        revision?: number
        provider?: string
      }[]
    >([])
  async function checkStatus() {
    try {
      setStatus(await api('/ai/status'))
    } catch {
      setStatus({ available: false, configured: false })
    }
  }
  useEffect(() => {
    void checkStatus()
  }, [])
  async function ask(text: string) {
    if (!text.trim() || busy) return
    setQuestion('')
    setMessages((m) => [...m, { role: 'user', text }])
    setBusy(true)
    try {
      const r = await api<{ answer: string; runId: number; revision: number; provider?: string }>(
        '/ai/chat',
        'POST',
        {
          question: text,
          language,
          runIds: runs.trim() ? runs.split(',').map(Number) : [],
          experimentIds: experiments.trim() ? experiments.split(',').map(Number) : [],
          allowOffline,
          offlineOnly,
        },
      )
      setMessages((m) => [
        ...m,
        {
          role: 'assistant',
          text: r.answer,
          run: r.runId,
          revision: r.revision,
          provider: r.provider,
        },
      ])
    } catch (e) {
      setMessages((m) => [...m, { role: 'error', error: e }])
    } finally {
      setBusy(false)
    }
  }
  return (
    <Panel title={t('ai.title')} eyebrow={t('ai.subtitle')} action={<Bot size={22} />}>
      <div className="ai-intro">
        <span className="ai-orb">
          <Sparkles size={28} />
        </span>
        <h2>{t('ai.heading')}</h2>
        <p>{t('ai.intro')}</p>
        <small>{t('ai.source', { run: state.runId, revision: state.revision })}</small>
      </div>
      <div className="notice ai-setup" role="status">
        <strong>
          {t(
            !status
              ? 'ai.checking'
              : !status.available
                ? 'ai.offline'
                : status.configured
                  ? 'ai.ready'
                  : 'ai.needsKey',
          )}
        </strong>
        {status && !status.configured && (
          <>
            <p>{t('ai.setup')}</p>
            <code dir="ltr">{t('ai.keyTemplate')}</code>
            <p>
              <a href="https://platform.openai.com/api-keys" target="_blank" rel="noreferrer">
                {t('ai.createKey')}
              </a>
            </p>
          </>
        )}
        <button onClick={() => void checkStatus()}>
          <RefreshCw size={14} />
          {t('ai.checkConnection')}
        </button>
      </div>
      <div className="suggestions">
        {(['ai.prompt.routes', 'ai.prompt.unit', 'ai.prompt.district'] as const).map((key) => (
          <button key={key} disabled={busy} onClick={() => void ask(t(key))}>
            {t(key)}
            <ArrowRight size={14} />
          </button>
        ))}
      </div>
      <label>
        {t('ai.compare')}
        <input value={runs} dir="ltr" onChange={(e) => setRuns(e.target.value)} />
      </label>
      <label>
        {t('ai.experiments')}
        <input dir="ltr" value={experiments} onChange={(e) => setExperiments(e.target.value)} />
      </label>
      <label>
        <input
          type="checkbox"
          checked={allowOffline}
          onChange={(e) => setAllowOffline(e.target.checked)}
        />
        {t('ai.allowOffline')}
      </label>
      <label>
        <input
          type="checkbox"
          checked={offlineOnly}
          onChange={(e) => setOfflineOnly(e.target.checked)}
        />
        {t('ai.offlineOnly')}
      </label>
      <div className="chat" aria-live="polite">
        {messages.map((m, i) => (
          <div key={i} className={`message ${m.role}`}>
            <small>
              {t(m.role === 'user' ? 'ai.you' : m.role === 'error' ? 'ai.error' : 'ai.assistant')}
            </small>
            {m.provider && (
              <strong>{t(m.provider === 'offline' ? 'ai.localLabel' : 'ai.providerLabel')}</strong>
            )}
            {m.error ? (
              <ErrorNotice error={m.error} />
            ) : (
              <p style={{ whiteSpace: 'pre-wrap' }}>{m.text}</p>
            )}
            {m.run !== undefined && (
              <small>{t('ai.source', { run: m.run, revision: m.revision! })}</small>
            )}
          </div>
        ))}
        {busy && <p className="muted">{t('ai.thinking')}</p>}
      </div>
      <form
        className="chat-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void ask(question)
        }}
      >
        <input
          aria-label={t('ai.ask')}
          placeholder={t('ai.ask')}
          value={question}
          maxLength={2000}
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button className="primary" aria-label={t('ai.send')} disabled={busy || !question.trim()}>
          <Send size={17} />
        </button>
      </form>
      <p className="hint">{t('ai.hint')}</p>
    </Panel>
  )
}
export function Help() {
  const { t } = useI18n()
  return (
    <Panel title={t('help.title')} eyebrow={t('educational')}>
      <div className="help-content">
        {(
          [
            'help.intro',
            'help.start',
            'help.manual',
            'help.route',
            'help.close',
            'help.history',
            'help.policy',
            'help.limits',
          ] as Key[]
        ).map((key) => (
          <p key={key}>{t(key)}</p>
        ))}
      </div>
    </Panel>
  )
}
