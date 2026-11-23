import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { useToken } from './auth/token'
import { SignIn } from './auth/SignIn'
import { PartnerLayout } from './layout/PartnerLayout'
import { Analytics } from './pages/Analytics'
import { Billing } from './pages/Billing'
import { Home } from './pages/Home'
import { Menu } from './pages/Menu'
import { Offers } from './pages/Offers'
import { Plan } from './pages/Plan'
import { Venue } from './pages/Venue'
import { VenueDetails } from './pages/VenueDetails'

export default function App() {
  const token = useToken()
  if (!token) return <SignIn />
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<PartnerLayout />}>
          <Route index element={<Home />} />
          <Route path="venues/:venueId" element={<Venue />}>
            <Route index element={<VenueDetails />} />
            <Route path="offers" element={<Offers />} />
            <Route path="menu" element={<Menu />} />
            <Route path="analytics" element={<Analytics />} />
            <Route path="plan" element={<Plan />} />
          </Route>
          <Route path="billing" element={<Billing />} />
          <Route
            path="*"
            element={
              <p>
                This page does not exist. <Link to="/">Back to the overview</Link>
              </p>
            }
          />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
