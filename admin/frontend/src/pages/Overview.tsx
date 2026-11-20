import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api, unwrap } from '../api/client'
import { useDestinations, useOverview } from '../api/queries'
import { Card, ErrorNotice, Loading, PageHeader, formatDateTime } from '../components/ui'

export function Overview() {
  const overview = useOverview()
  const usage = useQuery({ queryKey: ['usage'], queryFn: () => unwrap(api.GET('/api/v1/admin/usage')) })
  const destinations = useDestinations()
  const queue = useQuery({
    queryKey: ['review-queue'],
    queryFn: () => unwrap(api.GET('/api/v1/admin/content-review-queue')),
  })
  const audit = useQuery({
    queryKey: ['audit', '', 5],
    queryFn: () => unwrap(api.GET('/api/v1/admin/audit-logs', { params: { query: { limit: 5 } } })),
  })

  const o = overview.data
  const pendingItems = [
    ...(queue.data?.pending_venues ?? []).map((v) => ({
      key: v.venue_id,
      title: v.place_name,
      meta: `Venue edit · ${Object.keys(v.proposed_changes ?? {}).join(', ') || 'no fields'}`,
      at: v.created_at,
    })),
    ...(queue.data?.pending_offers ?? []).map((offer) => ({
      key: offer.offer_id,
      title: offer.title,
      meta: `Offer · ${offer.is_sponsored ? 'sponsored' : 'not sponsored'}`,
      at: offer.created_at,
    })),
  ]
    .sort((a, b) => a.at.localeCompare(b.at))
    .slice(0, 4)

  return (
    <>
      <PageHeader
        title="Overview"
        endpoint="GET /admin/overview · GET /admin/usage"
        actions={
          <button
            type="button"
            className="btn"
            onClick={() => {
              void overview.refetch()
              void usage.refetch()
              void queue.refetch()
              void audit.refetch()
            }}
          >
            Refresh
          </button>
        }
      />
      <ErrorNotice error={overview.error} />
      {overview.isPending ? (
        <Loading />
      ) : o ? (
        <div className="stats">
          <Link to="/places" className="stat">
            <span className="stat-label">Places</span>
            <span className="stat-value">{o.places_count}</span>
            <span className="small muted">Published and drafts</span>
          </Link>
          <Link to="/guides" className="stat">
            <span className="stat-label">Guides</span>
            <span className="stat-value">{o.guides_count}</span>
            <span className="small muted">Stories attached to places</span>
          </Link>
          <div className="stat">
            <span className="stat-label">Saved trips</span>
            <span className="stat-value">{o.trips_count}</span>
            <span className="small muted">All guests, all time</span>
          </div>
          <Link to="/partners" className="stat">
            <span className="stat-label">Partners</span>
            <span className="stat-value">{o.partners_total}</span>
            <span className="small muted">
              {o.partners_active} active · {o.partners_pending} pending
            </span>
          </Link>
          <Link to="/review" className="stat stat-strong">
            <span className="stat-label">Pending reviews</span>
            <span className="stat-value">{o.pending_reviews_count}</span>
            <span className="small muted">Venue edits and offers · open queue</span>
          </Link>
        </div>
      ) : null}

      <div className="row">
        <Card title="Usage" aside={<span className="mono muted">GET /admin/usage</span>} className="grow-2">
          <ErrorNotice error={usage.error} />
          {usage.data && (
            <>
              <div className="stats">
                <div className="sub-box">
                  <span className="small muted">Guest sessions</span>
                  <span className="stat-value" style={{ fontSize: 22 }}>
                    {usage.data.active_guest_sessions}
                  </span>
                </div>
                <div className="sub-box">
                  <span className="small muted">AI requests</span>
                  <span className="stat-value muted" style={{ fontSize: 22 }}>
                    {usage.data.total_ai_requests}
                  </span>
                </div>
                <div className="sub-box">
                  <span className="small muted">Estimated AI cost</span>
                  <span className="stat-value muted" style={{ fontSize: 22 }}>
                    ${usage.data.estimated_ai_cost_usd}
                  </span>
                </div>
                <div className="sub-box">
                  <span className="small muted">Routing requests</span>
                  <span className="stat-value muted" style={{ fontSize: 22 }}>
                    {usage.data.total_routing_requests}
                  </span>
                </div>
              </div>
              <p className="small muted">
                The API reports fixed zeros for AI and routing until the backend records them. Use the language
                provider and OSRM logs for real figures.
              </p>
            </>
          )}
        </Card>
        <Card title="City coverage" aside={<span className="mono muted">GET /destinations</span>} className="grow-1">
          <ErrorNotice error={destinations.error} />
          <table>
            <thead>
              <tr>
                <th>City</th>
                <th>Places</th>
                <th>Transport</th>
                <th>Stays</th>
              </tr>
            </thead>
            <tbody>
              {destinations.data?.items.map((d) => (
                <tr key={d.id}>
                  <td style={{ fontWeight: 600 }}>{d.names.en ?? d.slug}</td>
                  <Coverage on={d.coverage?.places} />
                  <Coverage on={d.coverage?.transport} />
                  <Coverage on={d.coverage?.accommodation} />
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </div>

      <div className="row">
        <Card title="Needs review" aside={<Link to="/review">Open queue</Link>} flush className="grow-2">
          <ErrorNotice error={queue.error} />
          {queue.data && pendingItems.length === 0 && <p className="empty">Nothing is waiting for review.</p>}
          {pendingItems.map((item) => (
            <div key={item.key} className="list-row">
              <div className="grow">
                <div className="list-title">{item.title}</div>
                <div className="small muted">
                  {item.meta} · {formatDateTime(item.at)}
                </div>
              </div>
            </div>
          ))}
        </Card>
        <Card title="Recent activity" aside={<Link to="/audit">Audit log</Link>} flush className="grow-2">
          <ErrorNotice error={audit.error} />
          {audit.data?.length === 0 && <p className="empty">No staff actions recorded yet.</p>}
          {audit.data?.map((entry) => (
            <div key={entry.id} className="list-row">
              <span className="small muted" style={{ flex: '0 0 150px' }}>
                {formatDateTime(entry.created_at)}
              </span>
              <span className="mono grow">{entry.action}</span>
              <span className="small muted">{entry.actor_id}</span>
            </div>
          ))}
        </Card>
      </div>
    </>
  )
}

function Coverage({ on }: { on: boolean | undefined }) {
  return (
    <td style={{ fontWeight: 700, color: on ? 'var(--success-fg)' : 'var(--danger-fg)' }}>{on ? 'Yes' : 'No'}</td>
  )
}
