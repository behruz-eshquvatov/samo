import { Link, useOutletContext } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api, unwrap, type Schemas } from '../api/client'
import { Card, ErrorNotice, Loading, Pill } from '../components/ui'

type VenueDetail = Schemas['PartnerVenueDetail']
const PLANS: { id: Schemas['CheckoutSessionCreate']['plan']; label: string }[] = [
  { id: 'standard', label: 'Standard' },
  { id: 'premium', label: 'Premium' },
  { id: 'enterprise', label: 'Enterprise' },
]

const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Tashkent' })

export function Plan() {
  const venue = useOutletContext<VenueDetail>()
  const subscription = useQuery({
    queryKey: ['subscription', venue.id],
    queryFn: () =>
      unwrap(api.GET('/api/v1/partner/venues/{venue_id}/subscription', { params: { path: { venue_id: venue.id } } })),
  })
  if (subscription.isPending) return <Loading />
  if (subscription.error) return <ErrorNotice error={subscription.error} />
  const s = subscription.data
  const current = PLANS.find((p) => p.id === s.plan)?.label ?? s.plan

  return (
    <div className="row">
      <Card
        className="grow-2"
        title={
          <div className="inline">
            <h2>{current} plan</h2>
            <Pill tone={s.status === 'active' ? 'success' : 'warn'}>{s.status}</Pill>
          </div>
        }
      >
        <dl className="kv">
          <dt>This period</dt>
          <dd>
            {date.format(new Date(s.current_period_start))} to {date.format(new Date(s.current_period_end))}
          </dd>
          <dt>Renews</dt>
          <dd>{s.cancel_at_period_end ? 'No, it ends with this period' : 'Yes, automatically'}</dd>
        </dl>
        <Link to="/billing" className="small">
          See invoices
        </Link>
      </Card>
      <Card className="grow-2" title="Change plan">
        <div className="inline" role="group" aria-label="Plans">
          {PLANS.map((plan) => (
            <button key={plan.id} type="button" className="btn chip" aria-pressed={plan.id === s.plan} disabled>
              {plan.label}
            </button>
          ))}
        </div>
        <div className="notice notice-warn">
          <strong>Online payment is not connected yet.</strong> To change your plan, contact the Samo team.
        </div>
      </Card>
    </div>
  )
}
