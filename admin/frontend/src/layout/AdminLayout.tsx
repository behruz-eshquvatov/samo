import { NavLink, Outlet } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { clearToken, useToken } from '../auth/token'
import { useOverview } from '../api/queries'

type Item = { to: string; label: string; badge?: number | null; end?: boolean }

export function AdminLayout() {
  const token = useToken()
  const overview = useOverview()
  const queryClient = useQueryClient()
  const pendingReviews = overview.data?.pending_reviews_count
  const pendingPartners = overview.data?.partners_pending

  const groups: { label?: string; items: Item[] }[] = [
    {
      items: [
        { to: '/', label: 'Overview', end: true },
        { to: '/review', label: 'Review queue', badge: pendingReviews },
      ],
    },
    {
      label: 'Catalog',
      items: [
        { to: '/places', label: 'Places' },
        { to: '/guides', label: 'Guides & audio' },
        { to: '/stations', label: 'Stations' },
        { to: '/experiences', label: 'Experiences' },
        { to: '/imports', label: 'Imports & offline packs' },
      ],
    },
    { label: 'Partners', items: [{ to: '/partners', label: 'Partners', badge: pendingPartners }] },
    {
      label: 'Quality',
      items: [
        { to: '/feedback', label: 'Translation feedback' },
        { to: '/audit', label: 'Audit log' },
      ],
    },
  ]

  function signOut() {
    clearToken()
    queryClient.clear()
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <img className="brand-mark" src="/samo-bird.png" alt="" width={34} height={36} />
          <span className="brand-name">
            Samo <span className="muted">Admin</span>
          </span>
        </div>
        <div className="topbar-end">
          <span className="small muted">Staff token ending {token?.slice(-4)}</span>
          <button type="button" className="btn" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>
      <div className="body">
        <nav className="sidebar" aria-label="Admin sections">
          {groups.map((group, index) => (
            <div key={group.label ?? index} style={{ display: 'contents' }}>
              {group.label && <span className="nav-group">{group.label}</span>}
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                >
                  {item.label}
                  {item.badge ? <span className="nav-badge">{item.badge}</span> : null}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <main className="content">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
