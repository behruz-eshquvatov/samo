import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api, unwrap } from '../api/client'
import { Card, ErrorNotice, Loading, PageHeader, Pill, StatusPill, formatDateTime, shortId } from '../components/ui'

const FIELD_LABELS: Record<string, string> = {
  proposed_name: 'Name',
  proposed_description: 'Description',
  proposed_hours: 'Hours',
  proposed_phone: 'Phone',
  notes: 'Partner note',
}

function display(value: unknown): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'string') return value
  return JSON.stringify(value, null, 1)
}

export function ReviewQueue() {
  const queue = useQuery({
    queryKey: ['review-queue'],
    queryFn: () => unwrap(api.GET('/api/v1/admin/content-review-queue')),
  })
  const venues = queue.data?.pending_venues ?? []
  const offers = queue.data?.pending_offers ?? []

  return (
    <>
      <PageHeader
        title="Review queue"
        endpoint="GET /admin/content-review-queue"
        aside={
          queue.data && (
            <span className="small muted">
              Oldest first · {venues.length} venue edits · {offers.length} offers
            </span>
          )
        }
        actions={
          <button type="button" className="btn" onClick={() => void queue.refetch()}>
            Refresh
          </button>
        }
      />
      <div className="notice notice-warn">
        <strong>This queue is read-only for now.</strong> The API lists pending venue edits and offers but has no approve
        or reject operation. Apply an accepted venue edit by editing the place. Offer decisions need a new endpoint.
      </div>
      <ErrorNotice error={queue.error} />
      {queue.isPending && <Loading />}

      {queue.data && (
        <div className="row">
          <div className="col grow-3">
            <h2>Venue edits</h2>
            {venues.length === 0 && <Card>No venue edits are waiting.</Card>}
            {venues.map((venue) => (
              <Card
                key={venue.venue_id}
                title={
                  <div className="inline">
                    <h3>{venue.place_name}</h3>
                    <StatusPill status={venue.verification_status} />
                  </div>
                }
                aside={<span className="small muted">Submitted {formatDateTime(venue.created_at)}</span>}
              >
                <span className="mono muted">
                  venue {shortId(venue.venue_id)} · partner {shortId(venue.partner_id)} · place{' '}
                  {shortId(venue.place_id)}
                </span>
                <dl className="kv sub-box">
                  {Object.entries(venue.proposed_changes ?? {}).map(([key, value]) => (
                    <div key={key} style={{ display: 'contents' }}>
                      <dt>{FIELD_LABELS[key] ?? key}</dt>
                      <dd style={{ fontWeight: 400, whiteSpace: 'pre-wrap' }}>{display(value)}</dd>
                    </div>
                  ))}
                  {!venue.proposed_changes && (
                    <>
                      <dt>Changes</dt>
                      <dd>None submitted</dd>
                    </>
                  )}
                </dl>
                <div className="inline">
                  <Link className="btn btn-primary" to={`/places/${venue.place_id}`}>
                    Open place to apply
                  </Link>
                  <Link className="btn" to="/partners">
                    Open partners
                  </Link>
                </div>
              </Card>
            ))}
          </div>

          <div className="col grow-2">
            <h2>Offers</h2>
            {offers.length === 0 && <Card>No offers are waiting.</Card>}
            {offers.map((offer) => (
              <Card
                key={offer.offer_id}
                title={
                  <div className="inline">
                    <h3>{offer.title}</h3>
                    <StatusPill status={offer.status} />
                  </div>
                }
              >
                <p>{offer.description}</p>
                <div className="inline">
                  {offer.discount_percent != null && <Pill tone="info">{offer.discount_percent}% off</Pill>}
                  <Pill tone="neutral">{offer.is_sponsored ? 'Sponsored' : 'Not sponsored'}</Pill>
                </div>
                <span className="small muted">Submitted {formatDateTime(offer.created_at)}</span>
                <span className="mono muted">
                  offer {shortId(offer.offer_id)} · venue {shortId(offer.venue_id)}
                </span>
                <div className="inline">
                  <button type="button" className="btn" disabled>
                    Approve · needs endpoint
                  </button>
                  <button type="button" className="btn" disabled>
                    Reject · needs endpoint
                  </button>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}
    </>
  )
}
