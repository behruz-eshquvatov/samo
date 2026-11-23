import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, unwrap } from '../api/client'
import { Chips, ErrorNotice, Field, Loading, PageHeader, formatDateTime, shortId } from '../components/ui'

// Action names the backend writes today.
const KNOWN_ACTIONS = [
  'partner_active',
  'partner_pending',
  'partner_suspended',
  'place_photo.upload',
  'place_photo.update',
  'place_photo.remove',
  'guide_audio.upload',
  'offline_pack.upload',
  'media.remove',
  'catalog.save',
  'place_import.queue',
  'place_import.complete',
]

export function AuditLog() {
  const [action, setAction] = useState('')
  const [draft, setDraft] = useState('')
  const [limit, setLimit] = useState<'50' | '100'>('50')
  const logs = useQuery({
    queryKey: ['audit', action, Number(limit)],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/admin/audit-logs', {
          params: { query: { limit: Number(limit), action: action || undefined } },
        }),
      ),
  })

  function apply(event: FormEvent) {
    event.preventDefault()
    setAction(draft.trim())
  }

  return (
    <>
      <PageHeader
        title="Audit log"
        endpoint="GET /admin/audit-logs?action=&limit="
        aside={<span className="small muted">Newest first</span>}
        actions={
          <Chips
            label="Entries to load"
            value={limit}
            onChange={setLimit}
            options={[
              { value: '50', label: 'Latest 50' },
              { value: '100', label: 'Latest 100' },
            ]}
          />
        }
      />
      <form className="inline" onSubmit={apply} style={{ alignItems: 'flex-end' }}>
        <Field label="Action" hint="matches one exact name" className="grow-1">
          <input
            className="input"
            list="audit-actions"
            value={draft}
            placeholder="All actions"
            onChange={(e) => setDraft(e.target.value)}
          />
          <datalist id="audit-actions">
            {KNOWN_ACTIONS.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </Field>
        <button type="submit" className="btn btn-primary">
          Filter
        </button>
        {action && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              setDraft('')
              setAction('')
            }}
          >
            Clear
          </button>
        )}
      </form>
      <ErrorNotice error={logs.error} />
      <div className="table-wrap">
        {logs.isPending ? (
          <Loading />
        ) : logs.data?.length === 0 ? (
          <p className="empty">{action ? `No entries named ${action}.` : 'No staff actions recorded yet.'}</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Actor</th>
                <th>Action</th>
                <th>Target</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {logs.data?.map((entry) => (
                <tr key={entry.id}>
                  <td className="muted" style={{ whiteSpace: 'nowrap' }}>
                    {formatDateTime(entry.created_at)}
                  </td>
                  <td>
                    <div className="list-title">{entry.actor_id}</div>
                    <div className="small muted">{entry.actor_type}</div>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-sm mono"
                      title="Show only this action"
                      onClick={() => {
                        setDraft(entry.action)
                        setAction(entry.action)
                      }}
                    >
                      {entry.action}
                    </button>
                  </td>
                  <td>
                    <div>{entry.target_type}</div>
                    <div className="mono muted">{shortId(entry.target_id)}</div>
                  </td>
                  <td className="mono" style={{ overflowWrap: 'anywhere', minWidth: 200 }}>
                    {Object.keys(entry.details ?? {}).length ? JSON.stringify(entry.details) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="small muted">
        Partner status changes and media, photo, catalog and import actions are recorded. Place and guide text edits are
        tracked by their version number instead.
      </p>
    </>
  )
}
