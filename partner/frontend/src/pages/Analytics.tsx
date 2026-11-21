import { useOutletContext } from 'react-router-dom'
import type { Schemas } from '../api/client'
import { useAnalytics } from '../api/queries'
import { Card, ErrorNotice, Loading } from '../components/ui'

type VenueDetail = Schemas['PartnerVenueDetail']

function rate(part: number, whole: number) {
  return whole > 0 ? `${((part / whole) * 100).toFixed(1)}%` : '–'
}

const day = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

export function Analytics() {
  const venue = useOutletContext<VenueDetail>()
  const analytics = useAnalytics(venue.id)
  if (analytics.isPending) return <Loading />
  if (analytics.error) return <ErrorNotice error={analytics.error} />
  const a = analytics.data
  const days = [...a.daily].reverse()

  return (
    <>
      <div className="stats">
        <div className="stat">
          <span className="stat-label">Times shown to travelers</span>
          <span className="stat-value">{a.total_impressions}</span>
          <span className="small muted">In lists, maps and suggestions</span>
        </div>
        <div className="stat">
          <span className="stat-label">Travelers sent to you</span>
          <span className="stat-value">{a.total_referrals}</span>
          <span className="small muted">{rate(a.total_referrals, a.total_impressions)} of times shown</span>
        </div>
        <div className="stat">
          <span className="stat-label">Visits counted</span>
          <span className="stat-value">{a.total_conversions}</span>
          <span className="small muted">{rate(a.total_conversions, a.total_referrals)} of travelers sent</span>
        </div>
      </div>
      <Card title="By day" flush aside={<span className="small muted">Newest first</span>}>
        {days.length === 0 ? (
          <p className="empty">No activity recorded yet. Numbers appear here once travelers start seeing your venue.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Day</th>
                  <th>Shown</th>
                  <th>Sent to you</th>
                  <th>Visits</th>
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d.date}>
                    <td>{day.format(new Date(`${d.date}T12:00:00`))}</td>
                    <td>{d.impressions}</td>
                    <td>{d.referrals}</td>
                    <td>{d.conversions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  )
}
