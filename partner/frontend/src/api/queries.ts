import { useQuery } from '@tanstack/react-query'
import { api, unwrap, type Schemas } from './client'

export function useMe() {
  return useQuery({ queryKey: ['me'], queryFn: () => unwrap(api.GET('/api/v1/partner/me')) })
}

export function useVenues() {
  return useQuery({ queryKey: ['venues'], queryFn: () => unwrap(api.GET('/api/v1/partner/venues')) })
}

export function useVenue(venueId: string) {
  return useQuery({
    queryKey: ['venue', venueId],
    queryFn: () => unwrap(api.GET('/api/v1/partner/venues/{venue_id}', { params: { path: { venue_id: venueId } } })),
  })
}

export function useOffers(venueId: string) {
  return useQuery({
    queryKey: ['offers', venueId],
    queryFn: () =>
      unwrap(api.GET('/api/v1/partner/venues/{venue_id}/offers', { params: { path: { venue_id: venueId } } })),
  })
}

export function useAnalytics(venueId: string) {
  return useQuery({
    queryKey: ['analytics', venueId],
    queryFn: () =>
      unwrap(api.GET('/api/v1/partner/venues/{venue_id}/analytics', { params: { path: { venue_id: venueId } } })),
  })
}

export function useDestinations() {
  return useQuery({
    queryKey: ['destinations'],
    queryFn: () => unwrap(api.GET('/api/v1/destinations', { params: { query: { limit: 100 } } })),
    staleTime: 10 * 60_000,
  })
}

export function useCategories() {
  return useQuery({
    queryKey: ['place-categories'],
    queryFn: () => unwrap(api.GET('/api/v1/place-categories')),
    staleTime: 10 * 60_000,
  })
}

export function cityName(list: Schemas['Destination'][] | undefined, id: string | undefined) {
  const match = list?.find((d) => d.id === id)
  return match?.names.en ?? match?.slug ?? ''
}

export function categoryName(list: Schemas['PlaceCategory'][] | undefined, code: string | undefined) {
  return list?.find((c) => c.code === code)?.names.en ?? code ?? ''
}

/** What a venue's verification status means to the venue owner. */
export const VENUE_STATUS: Record<string, { label: string; tone: 'success' | 'warn' | 'danger' | 'neutral' }> = {
  verified: { label: 'Live on Samo', tone: 'success' },
  pending: { label: 'Changes in review', tone: 'warn' },
  rejected: { label: 'Changes declined', tone: 'danger' },
}

/** What an offer status means to the venue owner. */
export const OFFER_STATUS: Record<string, { label: string; tone: 'success' | 'warn' | 'danger' | 'neutral' }> = {
  pending_review: { label: 'In review', tone: 'warn' },
  active: { label: 'Live', tone: 'success' },
  draft: { label: 'Draft', tone: 'neutral' },
  rejected: { label: 'Declined', tone: 'danger' },
  expired: { label: 'Ended', tone: 'neutral' },
}
