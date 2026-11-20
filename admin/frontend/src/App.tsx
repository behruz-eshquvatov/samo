import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { useToken } from './auth/token'
import { SignIn } from './auth/SignIn'
import { AdminLayout } from './layout/AdminLayout'
import { AuditLog } from './pages/AuditLog'
import { Experiences } from './pages/Experiences'
import { Feedback } from './pages/Feedback'
import { GuideEditor } from './pages/GuideEditor'
import { Guides } from './pages/Guides'
import { Imports } from './pages/Imports'
import { Overview } from './pages/Overview'
import { Partners } from './pages/Partners'
import { PlaceEditor } from './pages/PlaceEditor'
import { Places } from './pages/Places'
import { ReviewQueue } from './pages/ReviewQueue'
import { Stations } from './pages/Stations'

export default function App() {
  const token = useToken()
  if (!token) return <SignIn />
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AdminLayout />}>
          <Route index element={<Overview />} />
          <Route path="review" element={<ReviewQueue />} />
          <Route path="places" element={<Places />} />
          <Route path="places/:placeId" element={<PlaceEditor />} />
          <Route path="guides" element={<Guides />} />
          <Route path="guides/:guideId" element={<GuideEditor />} />
          <Route path="partners" element={<Partners />} />
          <Route path="stations" element={<Stations />} />
          <Route path="experiences" element={<Experiences />} />
          <Route path="imports" element={<Imports />} />
          <Route path="feedback" element={<Feedback />} />
          <Route path="audit" element={<AuditLog />} />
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
