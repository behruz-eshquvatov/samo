import { Link, NavLink, Outlet, useParams } from 'react-router-dom'
import { VENUE_STATUS, useVenue } from '../api/queries'
import { ErrorNotice, Loading, PageHeader, Pill } from '../components/ui'

const TABS = [
  { to: '', label: 'Details', end: true },
  { to: 'offers', label: 'Offers' },
  { to: 'menu', label: 'Menu' },
  { to: 'analytics', label: 'Analytics' },
  { to: 'plan', label: 'Plan' },
]

export function Venue() {
  const { venueId = '' } = useParams()
  const venue = useVenue(venueId)

  if (venue.isPending) return <Loading />
  if (venue.error) {
    return (
      <>
        <PageHeader title="Venue" crumbs={<Link to="/">Overview</Link>} />
        <ErrorNotice error={venue.error} />
      </>
    )
  }
  const v = venue.data
  const status = VENUE_STATUS[v.verification_status] ?? { label: v.verification_status, tone: 'neutral' as const }

  return (
    <>
      <PageHeader
        crumbs={<Link to="/">Overview</Link>}
        title={v.name}
        aside={<Pill tone={status.tone}>{status.label}</Pill>}
      />
      <nav className="tabs" aria-label="Venue sections">
        {TABS.map((tab) => (
          <NavLink
            key={tab.label}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) => `btn chip${isActive ? ' tab-active' : ''}`}
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>
      <Outlet context={v} />
    </>
  )
}
