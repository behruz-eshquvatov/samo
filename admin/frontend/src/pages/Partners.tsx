import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, unwrap, type Schemas } from '../api/client'
import { useOverview } from '../api/queries'
import { Card, Chips, ErrorNotice, Field, Loading, PageHeader, StatusPill, formatDateTime, shortId } from '../components/ui'

type Status = Schemas['AdminPartnerUpdate']['status']
type Filter = 'all' | Status

const STATUSES: { value: Status; label: string }[] = [
  { value: 'active', label: 'Active' },
  { value: 'pending', label: 'Pending' },
  { value: 'suspended', label: 'Suspended' },
]

export function Partners() {
  const [filter, setFilter] = useState<Filter>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const overview = useOverview()
  const partners = useQuery({
    queryKey: ['partners', filter],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/admin/partners', {
          params: { query: { limit: 100, status: filter === 'all' ? undefined : filter } },
        }),
      ),
  })
  const selected = partners.data?.find((p) => p.id === selectedId) ?? null
  const o = overview.data

  return (
    <>
      <PageHeader
        title="Partners"
        endpoint="GET /admin/partners · PATCH /admin/partners/{partner_id}"
        aside={<span className="small muted">Newest first · up to 100</span>}
      />
      <Chips
        label="Filter by status"
        value={filter}
        onChange={(value) => {
          setFilter(value)
          setSelectedId(null)
        }}
        options={[
          { value: 'all', label: o ? `All · ${o.partners_total}` : 'All' },
          { value: 'active', label: o ? `Active · ${o.partners_active}` : 'Active' },
          { value: 'pending', label: o ? `Pending · ${o.partners_pending}` : 'Pending' },
          { value: 'suspended', label: 'Suspended' },
        ]}
      />
      <ErrorNotice error={partners.error} />
      <div className="row">
        <div className="table-wrap grow-2">
          {partners.isPending ? (
            <Loading />
          ) : partners.data?.length === 0 ? (
            <p className="empty">No partners with this status.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Organization</th>
                  <th>Venues</th>
                  <th>Created</th>
                  <th>Status</th>
                  <th>
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {partners.data?.map((p) => (
                  <tr key={p.id} className={p.id === selectedId ? 'selected' : undefined}>
                    <td>
                      <div className="list-title">{p.name}</div>
                      <div className="small muted">{p.contact_email}</div>
                    </td>
                    <td>{p.venues_count}</td>
                    <td className="muted">{formatDateTime(p.created_at)}</td>
                    <td>
                      <StatusPill status={p.status} />
                    </td>
                    <td>
                      <button type="button" className="btn btn-sm" onClick={() => setSelectedId(p.id)}>
                        Review
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="col grow-1">
          {selected ? (
            <PartnerPanel key={selected.id} partner={selected} />
          ) : (
            <Card>
              <p className="muted">Choose a partner to change its status.</p>
            </Card>
          )}
        </div>
      </div>
    </>
  )
}

function PartnerPanel({ partner }: { partner: Schemas['AdminPartnerItem'] }) {
  const queryClient = useQueryClient()
  const initial = STATUSES.some((s) => s.value === partner.status) ? (partner.status as Status) : 'pending'
  const [status, setStatus] = useState<Status>(initial)
  const [reason, setReason] = useState('')
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        api.PATCH('/api/v1/admin/partners/{partner_id}', {
          params: { path: { partner_id: partner.id } },
          body: { status, reason: reason.trim() || null },
        }),
      ),
    onSuccess: () => {
      setReason('')
      void queryClient.invalidateQueries({ queryKey: ['partners'] })
      void queryClient.invalidateQueries({ queryKey: ['overview'] })
      void queryClient.invalidateQueries({ queryKey: ['audit'] })
    },
  })
  const label = STATUSES.find((s) => s.value === status)?.label ?? status

  return (
    <Card
      title={
        <div className="inline">
          <h2>{partner.name}</h2>
          <StatusPill status={partner.status} />
        </div>
      }
    >
      <dl className="kv">
        <dt>Contact</dt>
        <dd>{partner.contact_email}</dd>
        <dt>Venues</dt>
        <dd>{partner.venues_count}</dd>
        <dt>Applied</dt>
        <dd>{formatDateTime(partner.created_at)}</dd>
        <dt>Partner ID</dt>
        <dd className="mono">{shortId(partner.id)}</dd>
      </dl>
      <span className="small muted" style={{ fontWeight: 600 }}>
        Set status
      </span>
      <Chips label="Partner status" value={status} onChange={setStatus} options={STATUSES} />
      <Field label="Reason" hint="optional, up to 500 characters">
        <textarea
          className="textarea"
          rows={3}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </Field>
      <ErrorNotice error={save.error} />
      {save.isSuccess && <p className="notice notice-success">Saved. The partner is now {save.data.status}.</p>}
      <button type="button" className="btn btn-primary" disabled={save.isPending} onClick={() => save.mutate()}>
        {save.isPending ? 'Saving…' : `Set to ${label}`}
      </button>
      <p className="small muted">
        Saving writes an audit entry named partner_{status} with your reason. See the{' '}
        <Link to="/audit">audit log</Link>.
      </p>
      <p className="small muted sub-box">
        The partner response has name, email, status, venue count and date. Venues, offers and subscription are not
        included; pending venue edits are in the <Link to="/review">review queue</Link>.
      </p>
    </Card>
  )
}
