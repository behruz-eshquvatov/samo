import type { ReactNode } from 'react'
import { describeError } from '../api/client'

export function PageHeader(props: {
  title: ReactNode
  endpoint?: string
  crumbs?: ReactNode
  aside?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="page-header">
      <div className="page-title">
        {props.crumbs && <div className="crumbs">{props.crumbs}</div>}
        <h1>{props.title}</h1>
        {props.endpoint && <span className="mono muted">{props.endpoint}</span>}
      </div>
      {props.aside}
      {props.actions && <div className="page-actions">{props.actions}</div>}
    </div>
  )
}

export function Card(props: {
  title?: ReactNode
  aside?: ReactNode
  flush?: boolean
  className?: string
  children?: ReactNode
}) {
  return (
    <section className={`card ${props.flush ? 'card-flush' : ''} ${props.className ?? ''}`}>
      {(props.title || props.aside) && (
        <div className="card-head">
          {typeof props.title === 'string' ? <h2>{props.title}</h2> : props.title}
          {props.aside && <span className="card-aside">{props.aside}</span>}
        </div>
      )}
      {props.children}
    </section>
  )
}

export type Tone = 'success' | 'warn' | 'danger' | 'neutral' | 'info'

export function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`pill pill-${tone}`}>{children}</span>
}

export function PublishedPill({ published }: { published: boolean | undefined }) {
  return published ? <Pill tone="success">Published</Pill> : <Pill tone="neutral">Draft</Pill>
}

const STATUS_TONES: Record<string, Tone> = {
  active: 'success',
  completed: 'success',
  imported: 'success',
  pending: 'warn',
  pending_review: 'warn',
  queued: 'warn',
  duplicate: 'warn',
  suspended: 'danger',
  rejected: 'danger',
  invalid: 'danger',
}

export function StatusPill({ status }: { status: string }) {
  return <Pill tone={STATUS_TONES[status] ?? 'neutral'}>{status}</Pill>
}

export function ErrorNotice({ error }: { error: unknown }) {
  if (!error) return null
  const { title, lines } = describeError(error)
  return (
    <div className="notice notice-danger" role="alert">
      <strong>{title}</strong>
      {lines.length > 0 && (
        <ul>
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="empty" role="status">
      {label}
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}

export function Field(props: { label: ReactNode; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`field ${props.className ?? ''}`}>
      <span>
        {props.label}
        {props.hint && <span className="field-hint"> · {props.hint}</span>}
      </span>
      {props.children}
    </label>
  )
}

export function Chips<T extends string>(props: {
  value: T
  options: { value: T; label: ReactNode }[]
  onChange: (value: T) => void
  label: string
}) {
  return (
    <div className="inline" role="group" aria-label={props.label}>
      {props.options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="btn chip"
          aria-pressed={props.value === option.value}
          onClick={() => props.onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

const dateTime = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Tashkent',
})

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—'
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : dateTime.format(date)
}

export function shortId(id: string | null | undefined): string {
  return id ? `${id.slice(0, 8)}…` : '—'
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
