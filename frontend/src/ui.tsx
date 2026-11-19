import { useEffect, useRef, type ReactNode } from 'react'
import { Ambulance, ChevronRight, Crosshair, Flame, X } from 'lucide-react'
import { useI18n } from './i18n'
import {
  clock,
  domain,
  errorText,
  eventText,
  type Activity,
  type Incident,
  type State,
} from './types'
export type Act = (path: string, method?: string, body?: unknown) => Promise<unknown>
export function Badge({ value }: { value: string }) {
  const { t } = useI18n()
  return <span className={`badge ${value}`}>{domain(t, 'status', value)}</span>
}
export function Panel({
  title,
  eyebrow,
  children,
  action,
}: {
  title: string
  eyebrow?: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          {eyebrow && <small>{eyebrow}</small>}
          <h3>{title}</h3>
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}
export function ErrorNotice({ error }: { error: unknown }) {
  const { t } = useI18n()
  return error ? (
    <div className="notice error-notice" role="alert">
      {errorText(error, t)}
    </div>
  ) : null
}
export function Dialog({
  title,
  children,
  onClose,
}: {
  title: string
  children: ReactNode
  onClose: () => void
}) {
  const { t } = useI18n(),
    ref = useRef<HTMLElement>(null),
    close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const old = document.activeElement as HTMLElement
    ref.current?.querySelector<HTMLElement>('button,input,select,textarea')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        close.current()
      }
      if (e.key === 'Tab') {
        const all = Array.from(
          ref.current?.querySelectorAll<HTMLElement>(
            'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]',
          ) ?? [],
        )
        if (e.shiftKey && document.activeElement === all[0]) {
          e.preventDefault()
          all.at(-1)?.focus()
        } else if (!e.shiftKey && document.activeElement === all.at(-1)) {
          e.preventDefault()
          all[0]?.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      old?.focus()
    }
  }, [])
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        ref={ref}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="panel-heading">
          <h2>{title}</h2>
          <button className="icon-button" aria-label={t('close_dialog')} onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        {children}
      </section>
    </div>
  )
}
export function IncidentCard({
  incident: i,
  onClick,
}: {
  incident: Incident
  onClick: () => void
}) {
  const { t } = useI18n()
  return (
    <button className="incident-card" onClick={onClick}>
      <span className={`incident-icon p${i.severity}`}>
        {i.type === 'fire' ? <Flame size={18} /> : <Ambulance size={18} />}
      </span>
      <span className="grow">
        <strong>
          {domain(t, 'type', i.type)} <em>#{String(i.id).padStart(3, '0')}</em>
        </strong>
        <span className="muted">
          N{i.node} · {i.wait.toFixed(1)} {t('seconds')}
        </span>
      </span>
      <span className={`severity p${i.severity}`}>P{i.severity}</span>
      <ChevronRight size={14} />
    </button>
  )
}
export function EmptySelection() {
  const { t } = useI18n()
  return (
    <div className="selection-empty">
      <Crosshair size={28} />
      <h4>{t('explore')}</h4>
      <p>{t('explore_hint')}</p>
    </div>
  )
}
export function Events({
  state,
  limit = 6,
  filter = '',
  onSelect,
}: {
  state: State
  limit?: number
  filter?: string
  onSelect?: (event: Activity) => void
}) {
  const { t } = useI18n()
  const events = state.activity
    .filter((e) => !filter || e.kind === filter)
    .slice(-limit)
    .reverse()
  return (
    <div className="events">
      {events.map((e) => (
        <button key={`${state.runId}:${e.id}`} className="event" onClick={() => onSelect?.(e)}>
          <span className={`event-dot ${e.kind}`} />
          <span>
            <span className="event-message">{eventText(e, t)}</span>
            <small>
              {domain(t, 'kind', e.kind)} · <bdi>{clock(e.time)}</bdi>
            </small>
          </span>
        </button>
      ))}
      {!events.length && <p className="empty">{t('no_events')}</p>}
    </div>
  )
}
export function EventEvidence({ event }: { event: Activity | null }) {
  const { t } = useI18n()
  if (!event) return <p className="empty">{t('event_hint')}</p>
  const params = event.params ?? {}
  return (
    <div className="entity event-evidence">
      <p>{eventText(event, t)}</p>
      <dl>
        <dt>{t('sim_time')}</dt>
        <dd>
          <bdi>{clock(event.time)}</bdi>
        </dd>
        {['unit', 'incident', 'from', 'to', 'road', 'cost', 'factor', 'seed', 'scenario']
          .filter((k) => params[k] !== undefined)
          .map((k) => (
            <EventField key={k} name={k} value={params[k]} />
          ))}
      </dl>
      {Array.isArray(params.route) && (
        <>
          <h4>{t('authoritative_route')}</h4>
          <p className="route-nodes" dir="ltr">
            {params.route.map((n) => 'N' + n).join(' → ')}
          </p>
        </>
      )}
      {Array.isArray(params.candidates) && (
        <>
          <h4>{t('event_data')}</h4>
          <div className="candidate-list">
            {params.candidates.map((c: Record<string, unknown>, i) => (
              <div key={i}>
                <span>
                  {t('vehicle')} #{String(c.unit)}
                </span>
                <b>
                  {c.reachable
                    ? `${Number(c.cost).toFixed(1)} ${t('seconds')}`
                    : t('status.unreachable')}
                </b>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
function EventField({ name, value }: { name: string; value: unknown }) {
  const { t } = useI18n()
  const labels: Record<string, string> = {
    unit: t('vehicle'),
    incident: t('incident'),
    from: t('origin'),
    to: t('destination'),
    road: t('road'),
    cost: t('route.cost'),
    factor: t('factor'),
    seed: t('seed'),
    scenario: t('scenario'),
  }
  return (
    <>
      <dt>{labels[name]}</dt>
      <dd>
        {name === 'scenario' ? domain(t, 'scenario', String(value)) : String(value)}
        {name === 'cost' ? ` ${t('seconds')}` : ''}
      </dd>
    </>
  )
}
