import { useEffect, useState, type FormEvent } from 'react'
import { Crosshair, Plus } from 'lucide-react'
import { useI18n } from './i18n'
import { clock, domain, unitName, type Selection, type State } from './types'
import { Badge, Dialog, EmptySelection, ErrorNotice, type Act } from './ui'

export function IncidentForm({
  state,
  act,
  onClose,
  node,
}: {
  state: State
  act: Act
  onClose: () => void
  node: number
}) {
  const { t } = useI18n(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<unknown>(null)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const d = new FormData(e.currentTarget)
    setBusy(true)
    setError(null)
    try {
      await act('/incidents', 'POST', {
        type: d.get('type'),
        severity: Number(d.get('severity')),
        node: Number(d.get('node')),
        description: d.get('description'),
        service: Number(d.get('service')),
      })
      onClose()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog title={t('create_incident')} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <div className="form-grid">
          <label>
            {t('incident_type')}
            <select name="type" aria-label={t('incident_type')}>
              <option value="medical">{t('type.medical')}</option>
              <option value="fire">{t('type.fire')}</option>
            </select>
          </label>
          <label>
            {t('priority')}
            <select name="severity" aria-label={t('priority')}>
              {[1, 2, 3, 4].map((n) => (
                <option value={n} key={n}>
                  P{n} · {domain(t, 'severity', String(n))}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('intersection')}
            <select name="node" aria-label={t('intersection')} defaultValue={node}>
              {state.city.nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  N{n.id} ·{' '}
                  {domain(t, 'district', state.city.districts?.[n.district]?.name ?? 'residential')}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('service')}
            <input name="service" type="number" min="0.1" max="3600" step="0.1" defaultValue="12" />
          </label>
        </div>
        <label>
          {t('description')}
          <textarea
            name="description"
            maxLength={500}
            placeholder={t('description_placeholder')}
            rows={3}
          />
        </label>
        <p className="hint">{t('manual_hint')}</p>
        <ErrorNotice error={error} />
        <button className="primary" disabled={busy}>
          <Plus size={16} />
          {t(busy ? 'creating' : 'create_incident')}
        </button>
      </form>
    </Dialog>
  )
}
export function ConfigForm({
  state,
  act,
  onClose,
}: {
  state: State
  act: Act
  onClose: () => void
}) {
  const { t } = useI18n(),
    [error, setError] = useState<unknown>(null),
    [busy, setBusy] = useState(false),
    c = state.config
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const d = new FormData(e.currentTarget)
    setBusy(true)
    try {
      await act('/simulation/config', 'PUT', {
        interval: Number(d.get('interval')),
        seed: Number(d.get('seed')),
        startDelay: Number(d.get('startDelay')),
        routePreviewSeconds: Number(d.get('routePreviewSeconds')),
        returnToStation: d.get('returnToStation') === 'on',
        dynamicTraffic: d.get('dynamicTraffic') === 'on',
        trafficPeriod: Number(d.get('trafficPeriod')),
        districtPeaks: c.districtPeaks.map((p) => ({
          district: p.district,
          start: Number(d.get(`peakStart${p.district}`)),
          end: Number(d.get(`peakEnd${p.district}`)),
          factor: Number(d.get(`peakFactor${p.district}`)),
        })),
        medicalProbability: Number(d.get('medicalProbability')),
        citySize: Number(d.get('citySize') ?? c.citySize),
        severityWeights: String(d.get('weights')).split(',').map(Number),
        locations: String(d.get('locations')).trim()
          ? String(d.get('locations')).split(',').map(Number)
          : [],
        districtGeneration: d.get('districtGeneration') === 'on',
        districtRules: c.districtRules.map((r) => ({
          district: r.district,
          weight: Number(d.get(`weight${r.district}`)),
          medicalProbability: Number(d.get(`medical${r.district}`)),
        })),
      })
      onClose()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog title={t('generator')} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <div className="form-grid">
          {(
            [
              { name: 'interval', key: 'interval', step: 1 },
              { name: 'seed', key: 'seed', step: 1 },
              { name: 'startDelay', key: 'delay', step: 1 },
              { name: 'routePreviewSeconds', key: 'route.previewSeconds', step: 0.5 },
              { name: 'medicalProbability', key: 'medical_probability', step: 0.05 },
            ] as const
          ).map((f) => (
            <label key={f.name}>
              {t(f.key)}
              <input name={f.name} type="number" step={f.step} defaultValue={c[f.name]} />
            </label>
          ))}
          <label>
            {t('city_size')}
            <select
              name="citySize"
              defaultValue={c.citySize}
              disabled={state.time > 0 || state.incidents.length > 0 || state.status !== 'stopped'}
            >
              {[6, 9, 10, 11, 12].map((size) => (
                <option key={size} value={size}>
                  {t('size_value', { count: size * size })}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          {t('weights')}
          <input name="weights" defaultValue={c.severityWeights.join(',')} />
        </label>
        <label>
          {t('locations')}
          <input name="locations" defaultValue={c.locations.join(',')} />
        </label>
        <label className="checkbox-label">
          <input type="checkbox" name="returnToStation" defaultChecked={c.returnToStation} />
          {t('return.enabled')}
        </label>
        <label className="checkbox-label">
          <input type="checkbox" name="districtGeneration" defaultChecked={c.districtGeneration} />
          {t('district_generation')}
        </label>
        <div className="district-rules">
          {c.districtRules.map((r) => (
            <fieldset key={r.district}>
              <legend>{domain(t, 'district', state.city.districts[r.district].name)}</legend>
              <label>
                {t('district_weight')}
                <input
                  name={`weight${r.district}`}
                  type="number"
                  step="0.1"
                  defaultValue={r.weight}
                />
              </label>
              <label>
                {t('medical_probability')}
                <input
                  name={`medical${r.district}`}
                  type="number"
                  step="0.05"
                  defaultValue={r.medicalProbability}
                />
              </label>
            </fieldset>
          ))}
        </div>
        <label className="checkbox-label">
          <input type="checkbox" name="dynamicTraffic" defaultChecked={c.dynamicTraffic} />
          {t('traffic.dynamic')}
        </label>
        <label>
          {t('traffic.period')}
          <input
            type="number"
            name="trafficPeriod"
            defaultValue={c.trafficPeriod ?? 120}
            min="10"
            max="3600"
          />
        </label>
        <div className="district-rules">
          {c.districtPeaks?.map((p) => (
            <fieldset key={p.district}>
              <legend>{domain(t, 'district', state.city.districts[p.district].name)}</legend>
              <label>
                {t('traffic.start')}
                <input
                  name={`peakStart${p.district}`}
                  type="number"
                  step="0.1"
                  defaultValue={p.start}
                />
              </label>
              <label>
                {t('traffic.end')}
                <input
                  name={`peakEnd${p.district}`}
                  type="number"
                  step="0.1"
                  defaultValue={p.end}
                />
              </label>
              <label>
                {t('traffic.factor')}
                <input
                  name={`peakFactor${p.district}`}
                  type="number"
                  step="0.1"
                  defaultValue={p.factor}
                />
              </label>
            </fieldset>
          ))}
        </div>
        <p className="hint">
          {t('simulated_probability')} {t('config_hint')}
        </p>
        <ErrorNotice error={error} />
        <button className="primary" disabled={busy}>
          {t(busy ? 'busy' : 'save_config')}
        </button>
      </form>
    </Dialog>
  )
}

function StationReception({ id, available, act }: { id: number; available: boolean; act: Act }) {
  const { t } = useI18n(),
    [choice, setChoice] = useState(available),
    [pending, setPending] = useState(false),
    [error, setError] = useState<unknown>(null)
  useEffect(() => setChoice(available), [available])
  async function change(value: boolean) {
    setChoice(value)
    setPending(true)
    setError(null)
    try {
      await act(`/stations/${id}/availability`, 'POST', { available: value })
    } catch (e) {
      setChoice(available)
      setError(e)
    } finally {
      setPending(false)
    }
  }
  return (
    <>
      <label className="checkbox-label">
        <input
          aria-label={t('return.stationAvailable')}
          type="checkbox"
          checked={choice}
          disabled={pending}
          onChange={(e) => void change(e.target.checked)}
        />
        {t('return.stationAvailable')}
      </label>
      <ErrorNotice error={error} />
    </>
  )
}
export function SelectionPanel({
  state,
  selection,
  act,
  focus,
}: {
  state: State
  selection: Selection
  act: Act
  focus: (selection: Selection) => void
}) {
  const { t } = useI18n()
  if (!selection) return <EmptySelection />
  const { kind, id } = selection
  const run = (path: string, method = 'POST', body: unknown = {}) =>
    void act(path, method, body).catch(() => {})
  if (kind === 'incident') {
    const i = state.incidents.find((i) => i.id === id)
    if (!i) return <EmptySelection />
    return (
      <div className="entity">
        <div className="entity-title">
          <h3>
            {t('incident')} #{id}
          </h3>
          <Badge value={i.status} />
        </div>
        <p>{i.description || domain(t, 'source', i.source || 'manual')}</p>
        <button className="quiet focus-action" onClick={() => focus(selection)}>
          <Crosshair size={14} />
          {t('focus_incident')}
        </button>
        <dl>
          <dt>{t('priority')}</dt>
          <dd>
            P{i.severity} · {domain(t, 'severity', String(i.severity))}
          </dd>
          <dt>{t('location')}</dt>
          <dd>N{i.node}</dd>
          <dt>{t('district')}</dt>
          <dd>
            {domain(t, 'district', state.city.districts?.[i.district]?.name ?? 'residential')}
          </dd>
          <dt>{t('assigned_unit')}</dt>
          <dd>{i.vehicle < 0 ? t('awaiting_dispatch') : '#' + i.vehicle}</dd>
          <dt>{t('waiting')}</dt>
          <dd>
            {i.wait.toFixed(1)} {t('seconds')}
          </dd>
          {(
            [
              { key: 'created', time: i.created },
              { key: 'assigned', time: i.assigned },
              { key: 'arrival', time: i.arrival },
              { key: 'resolved', time: i.resolved },
            ] as const
          ).map((row) => (
            <Row key={row.key} name={t(row.key)} value={row.time < 0 ? '—' : clock(row.time)} />
          ))}
          <dt>{t('service_time')}</dt>
          <dd>
            {i.service} {t('seconds')}
          </dd>
        </dl>
        {i.reasonCode && <p className="notice">{domain(t, 'reason', i.reasonCode)}</p>}
        {i.status === 'pending' && (
          <div className="entity-actions">
            <label>
              {t('change_priority')}
              <select
                aria-label={t('change_priority')}
                value={i.severity}
                onChange={(e) =>
                  run('/incidents/' + i.id, 'PATCH', { severity: Number(e.target.value) })
                }
              >
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    P{n}
                  </option>
                ))}
              </select>
            </label>
            <button className="danger" onClick={() => run('/incidents/' + id + '/cancel')}>
              {t('cancel_incident')}
            </button>
          </div>
        )}
      </div>
    )
  }
  if (kind === 'vehicle') {
    const v = state.vehicles.find((v) => v.id === id)
    if (!v) return <EmptySelection />
    return (
      <div className="entity">
        <div className="entity-title">
          <h3>{unitName(v)}</h3>
          <Badge value={v.status} />
        </div>
        <button className="quiet focus-action" onClick={() => focus(selection)}>
          <Crosshair size={14} />
          {t('focus_vehicle')}
        </button>
        <dl>
          <dt>{t('type_filter')}</dt>
          <dd>{domain(t, 'type', v.type)}</dd>
          <dt>{t('last_node')}</dt>
          <dd>N{v.node}</dd>
          <dt>{t('destination')}</dt>
          <dd>{v.destination < 0 ? '—' : 'N' + v.destination}</dd>
          <dt>{t('incident')}</dt>
          <dd>{v.incident < 0 ? '—' : '#' + v.incident}</dd>
          <dt>{t('current_edge')}</dt>
          <dd>{v.currentEdge < 0 ? '—' : 'R' + v.currentEdge}</dd>
          <dt>{t('remaining')}</dt>
          <dd>
            {v.eta === null
              ? domain(t, 'status', v.reroutePending ? 'rerouting' : v.status)
              : `${v.eta.toFixed(1)} ${t('seconds')}`}
          </dd>
          <dt>{t('edge_progress')}</dt>
          <dd>{Math.round(v.progress * 100)}%</dd>
        </dl>
        <h4>{t('authoritative_route')}</h4>
        <p className="route-nodes" dir="ltr">
          {v.route.length ? v.route.map((n) => 'N' + n).join(' → ') : t('no_route')}
        </p>
        {v.reroutePending && <p className="notice">{t('finish_edge')}</p>}
        <h4>{t('dispatch_history')}</h4>
        <p>{v.history.length ? v.history.map((n) => '#' + n).join(', ') : t('no_assignments')}</p>
      </div>
    )
  }
  if (kind === 'road') {
    const r = state.city.roads[id]
    return r ? (
      <RoadDetail key={`${state.runId}:${id}`} state={state} id={id} act={act} />
    ) : (
      <EmptySelection />
    )
  }
  if (kind === 'node') {
    const n = state.city.nodes[id]
    if (!n) return <EmptySelection />
    return (
      <div className="entity">
        <h3>
          {t('intersection')} N{id}
        </h3>
        <dl>
          <dt>{t('position')}</dt>
          <dd dir="ltr">
            ({n.x}, {n.z})
          </dd>
          <dt>{t('district')}</dt>
          <dd>
            {domain(t, 'district', state.city.districts?.[n.district]?.name ?? 'residential')}
          </dd>
          <dt>{t('connected_roads')}</dt>
          <dd>
            {state.city.roads
              .filter((r) => r.from === id || r.to === id)
              .map((r) => 'R' + r.id)
              .join(', ')}
          </dd>
          <dt>{t('incidents_here')}</dt>
          <dd>{state.incidents.filter((i) => i.node === id).length}</dd>
        </dl>
      </div>
    )
  }
  const s = state.city.stations.find((s) => s.id === id)
  return s ? (
    <div className="entity">
      <h3>{domain(t, 'station', String(id))}</h3>
      <dl>
        <dt>{t('intersection')}</dt>
        <dd>N{s.node}</dd>
        <dt>{t('type_filter')}</dt>
        <dd>{domain(t, 'type', s.type)}</dd>
        <dt>{t('available_units')}</dt>
        <dd>
          {state.vehicles.filter((v) => v.station === id && v.status === 'available').length} /{' '}
          {state.vehicles.filter((v) => v.station === id).length}
        </dd>
      </dl>
      <p className="hint">{t('station_hint')}</p>
      <StationReception
        key={`${state.runId}:${s.id}`}
        id={s.id}
        available={s.available !== false}
        act={act}
      />
    </div>
  ) : (
    <EmptySelection />
  )
}
function Row({ name, value }: { name: string; value: string }) {
  return (
    <>
      <dt>{name}</dt>
      <dd>
        <bdi>{value}</bdi>
      </dd>
    </>
  )
}
function RoadDetail({ state, id, act }: { state: State; id: number; act: Act }) {
  const { t } = useI18n(),
    r = state.city.roads[id],
    [factor, setFactor] = useState(r.factor),
    [duration, setDuration] = useState(20),
    [temporaryClosed, setTemporaryClosed] = useState(false)
  return (
    <div className="entity">
      <div className="entity-title">
        <h3>
          {t('road')} R{id}
        </h3>
        <Badge value={r.closed ? 'closed' : 'open'} />
      </div>
      <dl>
        <dt>{t('connects')}</dt>
        <dd dir="ltr">
          N{r.from} ↔ N{r.to}
        </dd>
        <dt>{t('route.cost')}</dt>
        <dd>
          {r.cost.toFixed(1)} {t('seconds')}
        </dd>
        <dt>{t('base_cost')}</dt>
        <dd>
          {r.baseCost.toFixed(1)} {t('seconds')}
        </dd>
        <dt>{t('traffic.dynamicFactor')}</dt>
        <dd>{r.dynamicFactor ?? 1}×</dd>
        <dt>{t('length')}</dt>
        <dd>{r.length.toFixed(1)}</dd>
      </dl>
      <button
        className={r.closed ? 'primary' : 'danger'}
        onClick={() =>
          void act(`/roads/${id}/${r.closed ? 'open' : 'close'}`, 'POST', {}).catch(() => {})
        }
      >
        {t(r.closed ? 'open_road' : 'close_road')}
      </button>
      <p className="hint">{t('closure_hint')}</p>
      <label>
        {t('factor')}
        <input
          aria-label={t('factor')}
          type="number"
          min="1"
          max="8"
          step="0.25"
          value={factor}
          onChange={(e) => setFactor(Number(e.target.value))}
        />
      </label>
      <button
        className="quiet traffic-apply"
        onClick={() => void act(`/roads/${id}/traffic`, 'POST', { factor }).catch(() => {})}
      >
        {t('apply_traffic')}
      </button>
      <p className="hint">{t('traffic_hint')}</p>
      <label>
        {t('traffic.duration')}
        <input
          aria-label={t('traffic.duration')}
          type="number"
          value={duration}
          min="1"
          max="3600"
          onChange={(e) => setDuration(Number(e.target.value))}
        />
      </label>
      <label className="checkbox-label">
        <input
          aria-label={t('traffic.close')}
          type="checkbox"
          checked={temporaryClosed}
          onChange={(e) => setTemporaryClosed(e.target.checked)}
        />
        {t('traffic.close')}
      </label>
      <button
        onClick={() =>
          void act('/traffic/events', 'POST', {
            road: id,
            duration,
            factor,
            closed: temporaryClosed,
          }).catch(() => {})
        }
      >
        {t('traffic.apply')}
      </button>
      {r.trafficClosed && <p className="notice">{t('traffic.closedHint')}</p>}
      {(state.trafficEvents ?? [])
        .filter((e) => e.road === id)
        .map((event) => (
          <button
            key={event.id}
            onClick={() => void act(`/traffic/events/${event.id}`, 'DELETE').catch(() => {})}
          >
            {t('traffic.cancel')} #{event.id} · {Math.max(0, event.end - state.time).toFixed(1)}{' '}
            {t('seconds')}
          </button>
        ))}
      <p className="hint">{t('traffic.hint')}</p>
    </div>
  )
}
