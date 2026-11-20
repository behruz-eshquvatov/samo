import type { Schemas } from '../api/client'
import { Field } from './ui'

export type Source = Schemas['Source']
export type VerifiedSource = Schemas['VerifiedSource']

export const DATA_STATUSES: Source['data_status'][] = ['verified', 'published_listing', 'published_hours', 'estimated']

export function today(): string {
  return new Date().toISOString().slice(0, 10)
}

export function emptySource(): Source {
  return { name: '', url: '', checked_on: today(), data_status: 'verified' }
}

export function emptyVerifiedSource(): VerifiedSource {
  return { name: '', url: '', checked_on: today(), data_status: 'verified' }
}

export function sourceProblems(label: string, source: { name: string; url: string; checked_on: string }) {
  const problems: string[] = []
  if (!source.name.trim()) problems.push(`${label}: add a name.`)
  if (!/^https?:\/\/\S+$/.test(source.url.trim())) problems.push(`${label}: add a full URL starting with https://.`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(source.checked_on)) problems.push(`${label}: add the date it was checked.`)
  return problems
}

/** Edits a Source. Pass `verifiedOnly` for fields that accept only verified sources. */
export function SourceFields<S extends Source | VerifiedSource>(props: {
  value: S
  onChange: (value: S) => void
  verifiedOnly?: boolean
}) {
  const { value, onChange } = props
  const set = (patch: Partial<S>) => onChange({ ...value, ...patch })
  return (
    <div className="grid-fields">
      <Field label="Name">
        <input className="input" value={value.name} onChange={(e) => set({ name: e.target.value } as Partial<S>)} />
      </Field>
      <Field label="URL">
        <input
          className="input"
          type="url"
          value={value.url}
          placeholder="https://"
          onChange={(e) => set({ url: e.target.value } as Partial<S>)}
        />
      </Field>
      <Field label="Checked on">
        <input
          className="input"
          type="date"
          value={value.checked_on}
          onChange={(e) => set({ checked_on: e.target.value } as Partial<S>)}
        />
      </Field>
      {!props.verifiedOnly && (
        <Field label="Data status">
          <select
            className="select"
            value={value.data_status}
            onChange={(e) => set({ data_status: e.target.value } as Partial<S>)}
          >
            {DATA_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </Field>
      )}
    </div>
  )
}
