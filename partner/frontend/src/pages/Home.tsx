import { Link } from 'react-router-dom'
import { useQueries } from '@tanstack/react-query'
import { api, unwrap } from '../api/client'
import { VENUE_STATUS, categoryName, cityName, useCategories, useDestinations, useMe, useVenues } from '../api/queries'
import { Card, ErrorNotice, Loading, PageHeader, Pill, formatDateTime } from '../components/ui'

export function Home() {
  const me = useMe()
  const venues = useVenues()
  const destinations = useDestinations()
  const categories = useCategories()
  const list = venues.data ?? []
  const analytics = useQueries({
    queries: list.map((venue) => ({
      queryKey: ['analytics', venue.id],
      queryFn: () =>
        unwrap(api.GET('/api/v1/partner/venues/{venue_id}/analytics', { params: { path: { venue_id: venue.id } } })),
    })),
  })
  const totals = analytics.reduce(
    (sum, q) => ({
      impressions: sum.impressions + (q.data?.total_impressions ?? 0),
      referrals: sum.referrals + (q.data?.total_referrals ?? 0),
      conversions: sum.conversions + (q.data?.total_conversions ?? 0),
    }),
    { impressions: 0, referrals: 0, conversions: 0 },
  )
  const partner = me.data?.partner

  return (
    <>
      <PageHeader
        title={partner ? `Welcome, ${me.data?.staff.name}` : 'Overview'}
        aside={partner && <span className="small muted">{partner.name}</span>}
      />
      <ErrorNotice error={venues.error} />

      <div className="stats">
        <div className="stat">
          <span className="stat-label">Venues</span>
          <span className="stat-value">{venues.data ? list.length : '–'}</span>
          <span className="small muted">Listed on Samo</span>
        </div>
        <div className="stat">
          <span className="stat-label">Times shown to travelers</span>
          <span className="stat-value">{totals.impressions}</span>
          <span className="small muted">All venues, all time</span>
        </div>
        <div className="stat">
          <span className="stat-label">Travelers sent to you</span>
          <span className="stat-value">{totals.referrals}</span>
          <span className="small muted">Opened your venue from Samo</span>
        </div>
        <div className="stat">
          <span className="stat-label">Visits counted</span>
          <span className="stat-value">{totals.conversions}</span>
          <span className="small muted">Used an offer or checked in</span>
        </div>
      </div>

      <Card title="Your venues" flush>
        {venues.isPending && <Loading />}
        {venues.data && list.length === 0 && (
          <p className="empty">
            No venues are linked to your business yet. The Samo team links your venue after checking it.
          </p>
        )}
        {list.map((venue) => {
          const status = VENUE_STATUS[venue.verification_status] ?? {
            label: venue.verification_status,
            tone: 'neutral' as const,
          }
          return (
            <Link key={venue.id} to={`/venues/${venue.id}`} className="list-row">
              <div className="grow">
                <div className="list-title">{venue.name}</div>
                <div className="small muted">
                  {[categoryName(categories.data, venue.category), cityName(destinations.data?.items, venue.destination_id)]
                    .filter(Boolean)
                    .join(' · ')}{' '}
                  · on Samo since {formatDateTime(venue.created_at).split(',')[0]}
                </div>
              </div>
              <Pill tone={status.tone}>{status.label}</Pill>
              <span className="btn btn-soft btn-sm">Manage</span>
            </Link>
          )
        })}
      </Card>

      {partner && (
        <Card title="Business account">
          <dl className="kv">
            <dt>Business</dt>
            <dd>{partner.name}</dd>
            <dt>Contact email</dt>
            <dd>{partner.contact_email}</dd>
            <dt>Status</dt>
            <dd>{partner.status === 'active' ? 'Approved' : partner.status === 'pending' ? 'Awaiting approval' : partner.status}</dd>
            <dt>Joined</dt>
            <dd>{formatDateTime(partner.created_at).split(',')[0]}</dd>
            <dt>Signed in as</dt>
            <dd>
              {me.data?.staff.name} ({me.data?.staff.email})
            </dd>
          </dl>
        </Card>
      )}
    </>
  )
}
