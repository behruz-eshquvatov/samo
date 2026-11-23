import { NavLink, Outlet } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { clearToken } from '../auth/token'
import { VENUE_STATUS, useMe, useVenues } from '../api/queries'
import { ErrorNotice, Pill } from '../components/ui'

export function PartnerLayout() {
  const me = useMe()
  const venues = useVenues()
  const queryClient = useQueryClient()
  const partner = me.data?.partner
  const staff = me.data?.staff

  function signOut() {
    clearToken()
    queryClient.clear()
  }

  const link = ({ isActive }: { isActive: boolean }) => `nav-link${isActive ? ' active' : ''}`

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <img className="brand-mark" src="/samo-bird.png" alt="" width={34} height={36} />
          <span className="brand-name">
            Samo <span className="muted">Partner</span>
          </span>
        </div>
        {partner && (
          <div className="inline">
            <span className="list-title">{partner.name}</span>
            {partner.status === 'pending' && <Pill tone="warn">Awaiting approval</Pill>}
          </div>
        )}
        <div className="topbar-end">
          {staff && (
            <span className="small muted">
              {staff.name} · {staff.role}
            </span>
          )}
          <button type="button" className="btn" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>
      <div className="body">
        <nav className="sidebar" aria-label="Partner sections">
          <NavLink to="/" end className={link}>
            Overview
          </NavLink>
          <span className="nav-group">Your venues</span>
          {venues.data?.map((venue) => (
            <NavLink key={venue.id} to={`/venues/${venue.id}`} className={link}>
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{venue.name}</span>
              {venue.verification_status === 'pending' && (
                <span className="nav-badge" title={VENUE_STATUS.pending.label}>
                  review
                </span>
              )}
            </NavLink>
          ))}
          {venues.data?.length === 0 && <span className="small muted" style={{ padding: '0 12px' }}>No venues yet</span>}
          <span className="nav-group">Account</span>
          <NavLink to="/billing" className={link}>
            Billing
          </NavLink>
        </nav>
        <main className="content">
          <ErrorNotice error={me.error} />
          {partner?.status === 'pending' && (
            <div className="notice notice-warn">
              <strong>Your business is awaiting approval.</strong> You can prepare your venue details and offers now.
              The Samo team reviews new businesses before travelers see them.
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  )
}
