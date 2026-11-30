import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import {
  Activity,
  Ambulance,
  ArrowRight,
  ChartNoAxesCombined,
  ChevronRight,
  Clock3,
  Crosshair,
  Gauge,
  HelpCircle,
  Layers3,
  Maximize2,
  Menu,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Route as RouteIcon,
  Search,
  Settings2,
  ShieldCheck,
  Siren,
  Sparkles,
  Truck,
  X,
  Zap,
} from 'lucide-react'
const City = lazy(() => import('./City'))
const Replay = lazy(() => import('./Research').then((m) => ({ default: m.Replay })))
const BenchmarkLab = lazy(() => import('./Research').then((m) => ({ default: m.BenchmarkLab })))
const CoverageLab = lazy(() => import('./Research').then((m) => ({ default: m.CoverageLab })))
import { useI18n } from './i18n'
import {
  api,
  clock,
  domain,
  mergeState,
  unitName,
  type Activity as ActivityData,
  type Focus,
  type Selection,
  type State,
} from './types'
import { displayRoute } from './routeGeometry'
import { Badge, ErrorNotice, Events, EventEvidence, IncidentCard, Panel, type Act } from './ui'
import { ConfigForm, IncidentForm, SelectionPanel } from './Entities'
import { Analytics, Assistant, Help, RouteInfo, RouteManager, Timeline } from './Management'
import type { Key } from './translations'

const pages = [
  { id: 'live', key: 'nav.live', icon: Layers3 },
  { id: 'incidents', key: 'nav.incidents', icon: Siren },
  { id: 'vehicles', key: 'nav.vehicles', icon: Ambulance },
  { id: 'routes', key: 'nav.routes', icon: RouteIcon },
  { id: 'analytics', key: 'nav.analytics', icon: ChartNoAxesCombined },
  { id: 'activity', key: 'nav.activity', icon: Activity },
  { id: 'replay', key: 'nav.replay', icon: Clock3 },
  { id: 'benchmark', key: 'nav.benchmark', icon: ChartNoAxesCombined },
  { id: 'coverage', key: 'nav.coverage', icon: Crosshair },
  { id: 'assistant', key: 'nav.assistant', icon: Sparkles },
  { id: 'help', key: 'nav.help', icon: HelpCircle },
] as const
type Page = (typeof pages)[number]['id']
const scenarios = ['normal', 'simultaneous', 'main_closure', 'high_demand', 'isolated']
export default function App() {
  const { t, language, setLanguage } = useI18n(),
    [state, setState] = useState<State | null>(null),
    [offline, setOffline] = useState(false),
    [error, setError] = useState<unknown>(null),
    [toast, setToast] = useState<Key | null>(null),
    [page, setPage] = useState<Page>('live'),
    [selection, setSelection] = useState<Selection>(null),
    [focus, setFocus] = useState<Focus | null>(null),
    [modal, setModal] = useState<'incident' | 'config' | null>(null),
    [mobile, setMobile] = useState(false),
    [working, setWorking] = useState(false),
    [collapsed, setCollapsed] = useState(() => {
      try {
        return localStorage.getItem('nexus.navCollapsed') === 'true'
      } catch {
        return false
      }
    }),
    [panels, setPanels] = useState(true),
    [focusCity, setFocusCity] = useState(false),
    [search, setSearch] = useState(''),
    [filter, setFilter] = useState('all'),
    [vehicleType, setVehicleType] = useState('all'),
    [district, setDistrict] = useState('all'),
    [scenario, setScenario] = useState('normal'),
    [event, setEvent] = useState<ActivityData | null>(null)
  const refresh = useCallback(async () => {
    const next = await api<State>('/simulation/state')
    setState((old) => mergeState(old, next))
    setOffline(false)
  }, [])
  useEffect(() => {
    let active = true
    let timer: ReturnType<typeof setTimeout>
    async function poll() {
      try {
        if (active) await refresh()
      } catch {
        if (active) setOffline(true)
      } finally {
        if (active) timer = setTimeout(poll, 250)
      }
    }
    void poll()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [refresh])
  useEffect(() => {
    setSelection(null)
    setEvent(null)
    setFocus({ x: 0, z: 0, home: true, nonce: Date.now() })
  }, [state?.runId])
  useEffect(() => {
    try {
      localStorage.setItem('nexus.navCollapsed', String(collapsed))
    } catch {}
  }, [collapsed])
  const act: Act = async (path, method = 'POST', body = {}) => {
    setWorking(true)
    setError(null)
    try {
      const result = await api(path, method, body)
      await refresh()
      if (path === '/incidents' && method === 'POST') setToast('created_notice')
      if (path === '/simulation/config') setToast('saved')
      if (path === '/simulation/reset') setToast('reset_done')
      if (path === '/simulation/scenario') setToast('scenario_loaded')
      return result
    } catch (e) {
      setError(e)
      throw e
    } finally {
      setWorking(false)
    }
  }
  function navigate(id: Page) {
    setPage(id)
    setSearch('')
    setFilter('all')
    setMobile(false)
  }
  const focusEntity = useCallback(
    (selected: Selection) => {
      if (!state || !selected) return
      let point: { x: number; z: number } | undefined
      if (selected.kind === 'vehicle') point = state.vehicles.find((v) => v.id === selected.id)
      if (selected.kind === 'incident') {
        const i = state.incidents.find((i) => i.id === selected.id)
        if (i) point = state.city.nodes[i.node]
      }
      if (point) {
        setFocus({ x: point.x, z: point.z, nonce: Date.now() })
        setPage('live')
        setMobile(false)
      }
    },
    [state],
  )
  const model = useMemo(
    () => (state ? displayRoute(state, selection, page === 'routes') : null),
    [state, selection, page],
  )
  const active =
      state?.incidents.filter((i) => !['resolved', 'cancelled'].includes(i.status)) ?? [],
    meta = pages.find((p) => p.id === page)!
  const cityView = state ? (
    <section className="map-panel">
      <div className="map-header">
        <div>
          <span className="live-indicator" />
          {t('map.live')}
        </div>
        <div className="map-actions">
          <span>
            {t('map.network', {
              nodes: state.city.nodes.length,
              roads: state.city.roads.filter((r) => !r.closed).length,
            })}
          </span>
          <button
            className="icon-button"
            aria-label={t('reset_camera')}
            title={t('reset_camera')}
            onClick={() => setFocus({ x: 0, z: 0, nonce: Date.now(), home: true })}
          >
            <Crosshair size={17} />
          </button>
          {page === 'live' && (
            <>
              <button
                className="icon-button"
                aria-label={t(panels ? 'collapse_panels' : 'expand_panels')}
                title={t(panels ? 'collapse_panels' : 'expand_panels')}
                onClick={() => setPanels((p) => !p)}
              >
                {panels ? <PanelRightClose size={17} /> : <PanelRightOpen size={17} />}
              </button>
              <button
                className="icon-button"
                aria-label={t(focusCity ? 'exit_focus' : 'focus_city')}
                title={t(focusCity ? 'exit_focus' : 'focus_city')}
                onClick={() => setFocusCity((f) => !f)}
              >
                {focusCity ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
              </button>
            </>
          )}
        </div>
      </div>
      <div className="city-canvas" data-testid="city-scene">
        <Suspense fallback={<p>{t('busy')}</p>}>
          <City
            state={state}
            selection={selection}
            onSelect={setSelection}
            model={model}
            focus={focus}
          />
        </Suspense>
      </div>
      <div className="map-footer">
        <div className="legend">
          {[
            { key: 'type.ambulance', color: 'cyan' },
            { key: 'type.fire_truck', color: 'red' },
            { key: 'legend.incident', color: 'amber' },
            { key: 'legend.congested', color: 'traffic' },
            { key: 'legend.closed', color: 'closed' },
            { key: 'legend.ghostRoute', color: 'ghost-route' },
            { key: 'legend.route', color: 'cyan' },
            { key: 'origin', color: 'route-origin' },
            { key: 'destination', color: 'route-destination' },
          ].map((item) => (
            <span key={item.key}>
              <i className={item.color} />
              {t(item.key as Key)}
            </span>
          ))}
        </div>
        <span className="map-help">{t('map.help')}</span>
      </div>
    </section>
  ) : null
  return (
    <div
      className={`app-shell ${collapsed ? 'nav-collapsed' : ''} ${focusCity && page === 'live' ? 'focus-mode' : ''}`}
    >
      <aside className={`sidebar ${mobile ? 'visible' : ''}`}>
        <a
          className="brand"
          href="#"
          onClick={(e) => {
            e.preventDefault()
            navigate('live')
          }}
          aria-label="NEXUS"
        >
          <span className="brand-icon">
            <Zap fill="currentColor" size={24} />
          </span>
          <div>
            NEXUS<span>{t('brand.subtitle')}</span>
          </div>
        </a>
        <div className="workspace-label">{t('workspace')}</div>
        <nav aria-label={t('workspace')}>
          {pages.map((p) => (
            <button
              key={p.id}
              className={page === p.id ? 'active' : ''}
              onClick={() => navigate(p.id)}
              title={t(p.key)}
              aria-label={t(p.key)}
            >
              <p.icon size={18} />
              <span>{t(p.key)}</span>
              {p.id === 'incidents' && active.length > 0 && (
                <b aria-hidden="true">{active.length}</b>
              )}
            </button>
          ))}
        </nav>
        <button
          className="nav-collapse quiet"
          aria-label={t(collapsed ? 'expand_nav' : 'collapse_nav')}
          onClick={() => setCollapsed((c) => !c)}
        >
          {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          <span>{t('collapse_nav')}</span>
        </button>
        <div className="sidebar-bottom">
          <div className="engine-info">
            <span className={`connection-dot ${offline ? 'offline' : ''}`} />
            <div>
              <strong>{t(offline ? 'offline' : 'engine')}</strong>
              <small>
                {t('seed')} {state?.config.seed ?? '—'}
              </small>
            </div>
          </div>
          <div className="education">
            <ShieldCheck size={17} />
            <span>
              {t('educational')}
              <br />
              <small>{t('fictional')}</small>
            </span>
          </div>
          <div className="version">{t('version')}</div>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              aria-label={t('toggle_nav')}
              onClick={() => setMobile((m) => !m)}
            >
              <Menu size={20} />
            </button>
            <span>{t('workspace')}</span>
            <ChevronRight size={13} />
            <strong>{t(meta.key)}</strong>
          </div>
          <div className="topbar-right">
            <div className="language-switch" role="group" aria-label={t('language')} dir="ltr">
              <button lang="ar" aria-pressed={language === 'ar'} onClick={() => setLanguage('ar')}>
                {t('language.ar')}
              </button>
              <span aria-hidden="true">|</span>
              <button lang="en" aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>
                {t('language.en')}
              </button>
            </div>
            <span className="local-badge">
              <span className={`connection-dot ${offline ? 'offline' : ''}`} />
              {t(offline ? 'offline' : state?.cloud ? 'cloud.online' : 'local')}
            </span>
            <span className="avatar">NX</span>
          </div>
        </header>
        <div className="content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">{t('eyebrow')}</div>
              <h1>
                {page === 'live' ? t('heading') : t(meta.key)}
                <span className="heading-dot">.</span>
              </h1>
              <p>{t('tagline')}</p>
            </div>
            <div className="heading-actions">
              <button
                className="quiet"
                disabled={!state || ['replay', 'benchmark', 'coverage'].includes(page)}
                onClick={() => setModal('config')}
                aria-label={t('configuration')}
              >
                <Settings2 size={16} />
                {t('configuration')}
              </button>
              <button
                className="primary"
                disabled={!state || ['replay', 'benchmark', 'coverage'].includes(page)}
                onClick={() => setModal('incident')}
                aria-label={t('new_incident')}
              >
                <Plus size={17} />
                {t('new_incident')}
              </button>
            </div>
          </div>
          {(offline || Boolean(error)) && (
            <div className="error-banner" role="alert">
              <Radio size={17} />
              {offline ? <span>{t('error.connection')}</span> : <ErrorNotice error={error} />}
              <button
                className="icon-button"
                aria-label={t('dismiss')}
                onClick={() => setError(null)}
              >
                <X size={15} />
              </button>
            </div>
          )}
          {toast && (
            <div className="toast" role="status">
              <ShieldCheck size={15} />
              <span>{t(toast)}</span>
              <button
                className="icon-button"
                aria-label={t('dismiss')}
                onClick={() => setToast(null)}
              >
                <X size={14} />
              </button>
            </div>
          )}
          {!state ? (
            <div className="loading">
              <div className="loader" />
              <h3>{t('connecting')}</h3>
              <p>{t('waiting_backend')}</p>
            </div>
          ) : (
            <>
              {state.cloud?.ephemeral && (
                <p className="notice" role="status">
                  {t('cloud.notice')}
                </p>
              )}
              {!['replay', 'benchmark', 'coverage'].includes(page) && (
                <>
                  <div className="kpis">
                    {[
                      {
                        key: 'kpi.active',
                        value: active.length,
                        detail: t('pending_count', { count: state.analytics.pending }),
                        icon: Siren,
                        color: 'red',
                      },
                      {
                        key: 'kpi.available',
                        value: state.vehicles.filter((v) => v.status === 'available').length,
                        suffix: `/ ${state.vehicles.length}`,
                        detail: t('fleet_types'),
                        icon: Ambulance,
                        color: 'cyan',
                      },
                      {
                        key: 'kpi.response',
                        value: state.analytics.averageResponse?.toFixed(1) ?? '—',
                        suffix: t('seconds'),
                        detail: t('arrivals_count', { count: state.analytics.arrivals }),
                        icon: Clock3,
                        color: 'amber',
                      },
                      {
                        key: 'kpi.resolved',
                        value: state.analytics.resolved,
                        detail: t('total_count', { count: state.analytics.total }),
                        icon: ShieldCheck,
                        color: 'green',
                      },
                    ].map((k) => (
                      <div className="kpi" key={k.key}>
                        <div className="kpi-top">
                          <small>{t(k.key as Key)}</small>
                          <k.icon size={17} className={`text-${k.color}`} />
                        </div>
                        <strong>
                          {k.value}
                          <span>{k.suffix}</span>
                        </strong>
                        <div className="kpi-detail">
                          <span className={`tiny-dot ${k.color}`} />
                          {k.detail}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="controlbar">
                    <div className="sim-controls">
                      <button
                        className={`run-button ${state.status === 'running' ? 'running' : ''}`}
                        disabled={working || offline}
                        onClick={() =>
                          void act(
                            '/simulation/' +
                              (state.status === 'running'
                                ? 'pause'
                                : state.status === 'paused'
                                  ? 'resume'
                                  : 'start'),
                          ).catch(() => {})
                        }
                      >
                        {state.status === 'running' ? (
                          <Pause size={15} fill="currentColor" />
                        ) : (
                          <Play size={15} fill="currentColor" />
                        )}
                        {t(
                          state.status === 'running'
                            ? 'pause'
                            : state.status === 'paused'
                              ? 'resume'
                              : 'start',
                        )}
                      </button>
                      <button
                        className="icon-button"
                        aria-label={t('reset')}
                        title={t('reset')}
                        disabled={working || offline}
                        onClick={() => void act('/simulation/reset').catch(() => {})}
                      >
                        <RotateCcw size={17} />
                      </button>
                      <span className="control-divider" />
                      <Gauge size={16} className="muted" />
                      <select
                        aria-label={t('speed')}
                        className="speed-select"
                        value={state.speed}
                        disabled={working}
                        onChange={(e) =>
                          void act('/simulation/speed', 'POST', {
                            speed: Number(e.target.value),
                          }).catch(() => {})
                        }
                      >
                        {[0.25, 0.5, 1, 2, 5, 10, 20].map((n) => (
                          <option key={n} value={n}>
                            {t('speed_value', { value: n })}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="control-clock">
                      <span className={'status-light ' + state.status} />
                      <span className="sim-status">{domain(t, 'status', state.status)}</span>
                      <Clock3 size={15} />
                      <strong data-testid="simulation-clock" dir="ltr">
                        {clock(state.time)}
                      </strong>
                      <small>{t('sim_time')}</small>
                    </div>
                    <div className="auto-control">
                      <label className="switch">
                        <input
                          type="checkbox"
                          aria-label={t('automatic')}
                          checked={state.config.automatic}
                          disabled={working || offline}
                          onChange={(e) =>
                            void act('/simulation/config', 'PUT', {
                              automatic: e.target.checked,
                            }).catch(() => {})
                          }
                        />
                        <span />
                      </label>
                      <span>{t('automatic')}</span>
                      <button
                        className="icon-button"
                        aria-label={t('generator')}
                        onClick={() => setModal('config')}
                      >
                        <Settings2 size={16} />
                      </button>
                    </div>
                  </div>
                </>
              )}
              {(page === 'live' || page === 'routes') && (
                <div className="scenario-bar">
                  <label htmlFor="scenario-select">{t('scenario')}</label>
                  <select
                    id="scenario-select"
                    value={scenario}
                    onChange={(e) => setScenario(e.target.value)}
                  >
                    {scenarios.map((s) => (
                      <option key={s} value={s}>
                        {domain(t, 'scenario', s)}
                      </option>
                    ))}
                  </select>
                  <button
                    className="quiet"
                    disabled={working || offline}
                    onClick={() =>
                      void act('/simulation/scenario', 'POST', { name: scenario }).catch(() => {})
                    }
                  >
                    {t('load_scenario')}
                  </button>
                  <p title={t('scenario_hint')}>
                    {domain(t, 'scenario', state.preset || 'custom')} · {t('seed')}{' '}
                    {state.config.seed}
                  </p>
                </div>
              )}
              {page === 'live' && (
                <>
                  <div className={`live-grid ${!panels ? 'panels-hidden' : ''}`}>
                    {cityView}
                    {panels && (
                      <div className="live-right">
                        <Panel
                          title={t('queue')}
                          eyebrow={t('awaiting_active')}
                          action={<span className="count-chip">{active.length}</span>}
                        >
                          <div className="queue">
                            {active
                              .slice()
                              .sort(
                                (a, b) =>
                                  a.severity - b.severity || a.created - b.created || a.id - b.id,
                              )
                              .map((i) => (
                                <IncidentCard
                                  key={i.id}
                                  incident={i}
                                  onClick={() => setSelection({ kind: 'incident', id: i.id })}
                                />
                              ))}
                            {!active.length && (
                              <div className="queue-empty">
                                <ShieldCheck size={30} />
                                <strong>{t('all_clear')}</strong>
                                <p>{t('queue_hint')}</p>
                              </div>
                            )}
                          </div>
                          <button className="panel-link" onClick={() => navigate('incidents')}>
                            {t('nav.incidents')}
                            <ArrowRight size={14} />
                          </button>
                        </Panel>
                        <Panel title={t('inspect')} action={<Crosshair size={16} />}>
                          <SelectionPanel
                            state={state}
                            selection={selection}
                            act={act}
                            focus={focusEntity}
                          />
                        </Panel>
                        <Panel title={t('authoritative_route')}>
                          <RouteInfo model={model} />
                        </Panel>
                      </div>
                    )}
                  </div>
                  <div className="bottom-grid">
                    <Panel
                      title={t('fleet')}
                      eyebrow={t('live_units')}
                      action={
                        <button className="inline-link" onClick={() => navigate('vehicles')}>
                          {t('manage_fleet')}
                          <ArrowRight size={13} />
                        </button>
                      }
                    >
                      <div className="fleet-list">
                        {state.vehicles.map((v) => (
                          <button
                            className="fleet-item"
                            key={v.id}
                            onClick={() => setSelection({ kind: 'vehicle', id: v.id })}
                          >
                            <span
                              className={`fleet-icon ${v.type === 'ambulance' ? 'cyan' : 'red'}`}
                            >
                              {v.type === 'ambulance' ? (
                                <Ambulance size={20} />
                              ) : (
                                <Truck size={20} />
                              )}
                            </span>
                            <strong>
                              <bdi>{unitName(v)}</bdi>
                              <small>
                                {v.destination < 0 ? 'N' + v.node : '→ N' + v.destination}
                              </small>
                            </strong>
                            <Badge value={v.status} />
                          </button>
                        ))}
                      </div>
                    </Panel>
                    <Panel
                      title={t('activity')}
                      eyebrow={t('event_stream')}
                      action={
                        <button className="inline-link" onClick={() => navigate('activity')}>
                          {t('view_all')}
                          <ArrowRight size={13} />
                        </button>
                      }
                    >
                      <Events
                        state={state}
                        onSelect={(e) => {
                          setEvent(e)
                          navigate('activity')
                        }}
                      />
                    </Panel>
                  </div>
                </>
              )}
              {page === 'incidents' && (
                <div className="details-layout">
                  <Panel
                    title={t('all_incidents')}
                    action={<span className="count-chip">{state.incidents.length}</span>}
                  >
                    <div className="filters">
                      <div className="search">
                        <Search size={16} />
                        <input
                          aria-label={t('search_incidents')}
                          placeholder={t('search_placeholder')}
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                        />
                      </div>
                      <select
                        aria-label={t('status_filter')}
                        value={filter}
                        onChange={(e) => setFilter(e.target.value)}
                      >
                        <option value="all">{t('all')}</option>
                        {[
                          'pending',
                          'assigned',
                          'en_route',
                          'on_scene',
                          'resolved',
                          'cancelled',
                        ].map((s) => (
                          <option key={s} value={s}>
                            {domain(t, 'status', s)}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label={t('district')}
                        value={district}
                        onChange={(e) => setDistrict(e.target.value)}
                      >
                        <option value="all">{t('all_districts')}</option>
                        {state.city.districts.map((d) => (
                          <option key={d.id} value={d.id}>
                            {domain(t, 'district', d.name)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="incident-list">
                      {state.incidents
                        .filter(
                          (i) =>
                            (filter === 'all' || i.status === filter) &&
                            (district === 'all' || i.district === Number(district)) &&
                            `${i.id} ${domain(t, 'type', i.type)} ${i.description} P${i.severity}`
                              .toLowerCase()
                              .includes(search.toLowerCase()),
                        )
                        .slice()
                        .reverse()
                        .map((i) => (
                          <div key={i.id}>
                            <IncidentCard
                              incident={i}
                              onClick={() => setSelection({ kind: 'incident', id: i.id })}
                            />
                            <div className="incident-row-status">
                              <Badge value={i.status} />
                              {i.vehicle > 0 && (
                                <span>
                                  {t('vehicle')} #{i.vehicle}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      {!state.incidents.length && <p className="empty">{t('empty_incidents')}</p>}
                    </div>
                  </Panel>
                  <Panel title={t('incident_details')}>
                    <SelectionPanel
                      state={state}
                      selection={selection?.kind === 'incident' ? selection : null}
                      act={act}
                      focus={focusEntity}
                    />
                  </Panel>
                </div>
              )}
              {page === 'vehicles' && (
                <div className="details-layout">
                  <Panel title={t('fleet')}>
                    <div className="filters">
                      <select
                        aria-label={t('status_filter')}
                        value={filter}
                        onChange={(e) => setFilter(e.target.value)}
                      >
                        <option value="all">{t('all')}</option>
                        {[
                          'available',
                          'dispatched',
                          'en_route',
                          'on_scene',
                          'blocked',
                          'returning',
                          'return_blocked',
                        ].map((s) => (
                          <option key={s} value={s}>
                            {domain(t, 'status', s)}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label={t('type_filter')}
                        value={vehicleType}
                        onChange={(e) => setVehicleType(e.target.value)}
                      >
                        <option value="all">{t('all')}</option>
                        {['ambulance', 'fire_truck'].map((s) => (
                          <option key={s} value={s}>
                            {domain(t, 'type', s)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="vehicle-cards">
                      {state.vehicles
                        .filter(
                          (v) =>
                            (filter === 'all' || v.status === filter) &&
                            (vehicleType === 'all' || v.type === vehicleType),
                        )
                        .map((v) => (
                          <button
                            className="vehicle-card"
                            key={v.id}
                            onClick={() => setSelection({ kind: 'vehicle', id: v.id })}
                          >
                            <div>
                              <span
                                className={`fleet-icon ${v.type === 'ambulance' ? 'cyan' : 'red'}`}
                              >
                                {v.type === 'ambulance' ? (
                                  <Ambulance size={24} />
                                ) : (
                                  <Truck size={24} />
                                )}
                              </span>
                              <Badge value={v.status} />
                            </div>
                            <h3 dir="ltr">{unitName(v)}</h3>
                            <p>
                              {domain(t, 'type', v.type)} · N{v.node}
                            </p>
                            <footer>
                              <span>
                                {v.incident < 0
                                  ? domain(t, 'status', v.status)
                                  : `${t('incident')} #${v.incident}`}
                              </span>
                              <ChevronRight size={15} />
                            </footer>
                          </button>
                        ))}
                    </div>
                    <h4>{t('stations')}</h4>
                    <div className="research-controls">
                      {state.city.stations.map((s) => (
                        <button
                          key={s.id}
                          onClick={() => setSelection({ kind: 'station', id: s.id })}
                        >
                          {domain(t, 'station', String(s.id))}
                        </button>
                      ))}
                    </div>
                  </Panel>
                  <Panel title={t('telemetry')}>
                    <SelectionPanel
                      state={state}
                      selection={
                        selection?.kind === 'vehicle' || selection?.kind === 'station'
                          ? selection
                          : null
                      }
                      act={act}
                      focus={focusEntity}
                    />
                  </Panel>
                </div>
              )}
              {page === 'routes' && (
                <>
                  <div className="details-layout">
                    <div className="stack">
                      <RouteManager state={state} act={act} select={setSelection} />
                    </div>
                    <div>
                      <Panel title={t('road_details')}>
                        <SelectionPanel
                          state={state}
                          selection={selection?.kind === 'road' ? selection : null}
                          act={act}
                          focus={focusEntity}
                        />
                      </Panel>
                      <Panel title={t('authoritative_route')}>
                        <RouteInfo model={model} />
                      </Panel>
                    </div>
                  </div>
                  <div className="route-map-wrap">{cityView}</div>
                </>
              )}
              {page === 'replay' && (
                <Suspense fallback={<p>{t('busy')}</p>}>
                  <Replay />
                </Suspense>
              )}
              {page === 'analytics' && <Analytics state={state} />}
              {page === 'benchmark' && (
                <Suspense fallback={<p>{t('busy')}</p>}>
                  <BenchmarkLab />
                </Suspense>
              )}
              {page === 'coverage' && (
                <Suspense fallback={<p>{t('busy')}</p>}>
                  <CoverageLab />
                </Suspense>
              )}
              {page === 'activity' && (
                <>
                  {event && (
                    <Panel
                      title={t('event_details')}
                      action={
                        <button
                          className="icon-button"
                          aria-label={t('dismiss')}
                          onClick={() => setEvent(null)}
                        >
                          <X size={14} />
                        </button>
                      }
                    >
                      <EventEvidence event={event} />
                    </Panel>
                  )}
                  <Timeline state={state} />
                </>
              )}
              {page === 'assistant' && <Assistant state={state} />} {page === 'help' && <Help />}
              <footer className="page-footer">
                <span>
                  <ShieldCheck size={13} />
                  {t('fictional')}
                </span>
                <span>
                  {t('run')} #{state.runId} · {t('revision')} {state.revision}
                </span>
              </footer>
              {modal === 'incident' && (
                <IncidentForm
                  state={state}
                  act={act}
                  onClose={() => setModal(null)}
                  node={
                    selection?.kind === 'node'
                      ? selection.id
                      : Math.min(14, state.city.nodes.length - 1)
                  }
                />
              )}
              {modal === 'config' && (
                <ConfigForm state={state} act={act} onClose={() => setModal(null)} />
              )}
            </>
          )}
        </div>
      </main>
    </div>
  )
}
