import { Platform } from 'react-native';

/**
 * Samo Backend API Types and Client
 * Connected to: https://samo-backend-production.up.railway.app
 */

export interface DestinationNames {
  uz?: string;
  ru?: string;
  en?: string;
}

export interface Destination {
  id: string;
  slug: string;
  names: DestinationNames;
  timezone: string;
  coverage: {
    places: boolean;
    transport: boolean;
    accommodation: boolean;
  };
}

export interface DestinationListResponse {
  items: Destination[];
  next_cursor: string | null;
}

export interface Coordinates {
  lat: number;
  lon: number;
}

export interface PlaceCategory {
  code: 'market' | 'religious_site' | 'restaurant' | 'landmark' | 'museum';
  names: {
    uz?: string;
    ru?: string;
    en?: string;
  };
}

export interface OpeningHours {
  opens_at?: string | null;
  closes_at?: string | null;
  timezone?: string;
  open_weekdays?: number[] | null;
  valid_through?: string | null;
  closed_dates?: string[];
  entry_note?: string | null;
}

export interface PriceRange {
  currency: string;
  min_price?: number | null;
  max_price?: number | null;
  min_amount?: string | number | null;
  max_amount?: string | number | null;
}

export interface PlaceSummary {
  place_id: string;
  destination_id: string;
  category: 'market' | 'religious_site' | 'restaurant' | 'landmark' | 'museum' | 'accommodation';
  tags?: string[];
  name: string;
  coordinates?: Coordinates;
  lat?: number | null;
  lon?: number | null;
  image_url?: string;
  short_description?: string;
  rating?: number | null;
  reviews_count?: number;
  location_source?: {
    name?: string;
    url?: string;
    checked_on?: string;
    data_status?: string;
  };
  wheelchair_accessible?: boolean | null;
  price_range?: PriceRange | null;
  opening_hours?: OpeningHours | null;
  dishes?: Record<string, any>;
  is_partner?: boolean;
  is_sponsored?: boolean;
  travel_duration_s?: number | null;
  road_distance_m?: number | null;
  routing_profile?: 'walking' | 'driving' | null;
  travel_time_status?: 'not_requested' | 'estimated' | 'unreachable' | 'unavailable';
}

export interface PlaceDetail extends PlaceSummary {
  description?: string;
  identity_source?: {
    name?: string;
    url?: string;
    checked_on?: string;
    data_status?: string;
  };
}

export interface PlaceListResponse {
  items: PlaceSummary[];
  next_cursor: string | null;
  ranking_scope?: string;
}

export interface PlaceOffer {
  id: string;
  title: string;
  description: string;
  discount_percent?: number | null;
  promo_code?: string | null;
  terms?: string | null;
  valid_from?: string;
  valid_through?: string;
  is_sponsored?: boolean;
  sponsorship_disclosure?: string | null;
}

export interface PlacePhoto {
  photo_id: string;
  place_id: string;
  url: string;
  author?: string;
  license?: string;
  caption?: string | null;
}

export interface StayCatalogItem {
  stay_id: string;
  destination_id: string;
  name: string;
  address: string;
  coordinates?: Coordinates | null;
  amenities: string[];
  website_url?: string | null;
  nightly_estimate?: {
    price: {
      amount: string | number;
      currency: string;
    };
    data_status?: string;
  } | null;
  rating?: number | null;
  review_count?: number;
}

export interface TransportLeg {
  origin_id: string;
  destination_id: string;
  departure_at: string;
  arrival_at: string;
  timezone: string;
}

export interface TransportOptionItem {
  option_id: string;
  mode: 'train' | 'bus' | 'flight' | 'taxi';
  service_name: string;
  service_date: string;
  legs: TransportLeg[];
  duration_minutes: number;
  data_status?: string;
  fare?: {
    amount: string | number;
    currency: string;
  } | null;
}

const REMOTE_BASE_URL = 'https://samo-backend-production.up.railway.app';

const BASE_URL =
  Platform.OS === 'web' &&
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ? '/samo-proxy'
    : REMOTE_BASE_URL;

export function resolveBackendLanguage(language?: string): 'en' | 'uz' | 'ru' {
  const norm = (language || '').toLowerCase();
  if (norm.includes('uzbek') || norm === 'uz' || norm.includes('oʻzbek')) return 'uz';
  if (norm.includes('russian') || norm === 'ru' || norm.includes('рус')) return 'ru';
  return 'en';
}

export function resolveMapLanguage(language?: string): string {
  const norm = (language || '').toLowerCase();
  if (norm.includes('uzbek') || norm === 'uz' || norm.includes('oʻzbek')) return 'uz';
  if (norm.includes('russian') || norm === 'ru' || norm.includes('рус')) return 'ru';
  if (norm.includes('german') || norm === 'de' || norm.includes('deutsch')) return 'de';
  if (norm.includes('french') || norm === 'fr' || norm.includes('français')) return 'fr';
  if (norm.includes('spanish') || norm === 'es' || norm.includes('español')) return 'es';
  if (norm.includes('italian') || norm === 'it' || norm.includes('italiano')) return 'it';
  if (norm.includes('japanese') || norm === 'ja' || norm.includes('日本')) return 'ja';
  return 'en';
}

export class SamoApi {
  private static guestToken: string | null = null;
  private static tokenExpiresAt: number = 0;

  /**
   * Fetch destinations supported by Samo (e.g. Tashkent, Samarkand)
   */
  static async getDestinations(): Promise<Destination[]> {
    try {
      const res = await fetch(`${BASE_URL}/api/v1/destinations`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: DestinationListResponse = await res.json();
      return data.items || [];
    } catch (err) {
      console.warn('[SamoApi] Failed to fetch destinations:', err);
      return [
        {
          id: '11111111-1111-4111-8111-111111111111',
          slug: 'tashkent',
          names: { en: 'Tashkent', uz: 'Toshkent', ru: 'Ташкент' },
          timezone: 'Asia/Tashkent',
          coverage: { places: true, transport: false, accommodation: true },
        },
        {
          id: '22222222-2222-4222-8222-222222222222',
          slug: 'samarkand',
          names: { en: 'Samarkand', uz: 'Samarqand', ru: 'Самарканд' },
          timezone: 'Asia/Tashkent',
          coverage: { places: true, transport: false, accommodation: true },
        },
      ];
    }
  }

  /**
   * Fetch place categories
   */
  static async getCategories(): Promise<PlaceCategory[]> {
    try {
      const res = await fetch(`${BASE_URL}/api/v1/place-categories`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      console.warn('[SamoApi] Failed to fetch categories:', err);
      return [
        { code: 'landmark', names: { en: 'Landmark', uz: 'Diqqatga sazovor joy', ru: 'Достопримечательность' } },
        { code: 'market', names: { en: 'Market', uz: 'Bozor', ru: 'Базар' } },
        { code: 'museum', names: { en: 'Museum', uz: 'Muzey', ru: 'Музей' } },
        { code: 'religious_site', names: { en: 'Religious site', uz: 'Ziyoratgoh', ru: 'Религиозный объект' } },
        { code: 'restaurant', names: { en: 'Restaurant', uz: 'Restoran', ru: 'Ресторан' } },
      ];
    }
  }

  /**
   * Browse places filtered by destination and/or category
   */
  private static readonly STAY_DESTINATION_IDS = [
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222',
    '33333333-3333-4333-8333-333333333333',
    '44444444-4444-4444-8444-444444444444',
  ];

  static async getStays(params?: { destination_id?: string; limit?: number }): Promise<PlaceSummary[]> {
    try {
      const token = await this.getGuestToken();
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const destIds = params?.destination_id
        ? [params.destination_id]
        : this.STAY_DESTINATION_IDS;
      const limit = params?.limit ?? 10;

      const responses = await Promise.all(
        destIds.map(async (destId) => {
          const res = await fetch(
            `${BASE_URL}/api/v1/stays?destination_id=${destId}&limit=${limit}`,
            { headers }
          );
          if (!res.ok) return [];
          const data = await res.json();
          return data.items || data || [];
        })
      );

      return responses.flat().map((s: any) => {
        const lat = s.coordinates?.lat ?? s.lat ?? s.latitude ?? null;
        const lon = s.coordinates?.lon ?? s.coordinates?.lng ?? s.lon ?? s.lng ?? s.longitude ?? null;
        return {
          place_id: s.stay_id || s.place_id || s.id,
          destination_id: s.destination_id || '',
          name: s.name || s.title || 'Accommodation',
          category: 'accommodation',
          rating: s.rating ?? null,
          reviews_count: s.review_count ?? s.reviews_count ?? 0,
          image_url: s.image_url || s.photo_url || s.photos?.[0]?.url || '',
          short_description: s.address || s.short_description || s.description || '',
          coordinates: lat != null && lon != null ? { lat, lon } : undefined,
          lat,
          lon,
        };
      });
    } catch (err) {
      console.warn('[SamoApi] Failed to fetch stays:', err);
      return [];
    }
  }

  /**
   * Fetch raw stay listings with nightly price estimates for trip planning
   */
  static async getDetailedStays(params: {
    destination_id: string;
    limit?: number;
  }): Promise<StayCatalogItem[]> {
    try {
      const token = await this.getGuestToken();
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const limit = params.limit ?? 30;
      const res = await fetch(
        `${BASE_URL}/api/v1/stays?destination_id=${encodeURIComponent(params.destination_id)}&limit=${limit}`,
        { headers }
      );
      if (!res.ok) return [];
      const data = await res.json();
      return data.items || [];
    } catch (err) {
      console.warn('[SamoApi] Failed to fetch detailed stays:', err);
      return [];
    }
  }

  /**
   * Search intercity transport options (trains, buses, flights) between destinations
   */
  static async searchTransport(params: {
    origin_id: string;
    destination_id: string;
    date: string;
    limit?: number;
  }): Promise<TransportOptionItem[]> {
    try {
      const token = await this.getGuestToken();
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const query = new URLSearchParams({
        origin_id: params.origin_id,
        destination_id: params.destination_id,
        date: params.date,
        limit: String(params.limit ?? 10),
      });
      const res = await fetch(`${BASE_URL}/api/v1/transport/search?${query.toString()}`, {
        headers,
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.items || [];
    } catch (err) {
      console.warn('[SamoApi] Failed to search transport:', err);
      return [];
    }
  }

  /**
   * Browse places filtered by destination and/or category
   */
  static async getPlaces(params?: {
    destination_id?: string;
    category?: string;
    tag?: string;
    language?: string;
    limit?: number;
    cursor?: string;
  }): Promise<PlaceSummary[]> {
    try {
      const query = new URLSearchParams();
      if (params?.destination_id) query.append('destination_id', params.destination_id);
      if (params?.category) query.append('category', params.category);
      if (params?.tag) query.append('tag', params.tag);
      if (params?.language) query.append('language', resolveBackendLanguage(params.language));
      if (params?.limit) query.append('limit', String(params.limit));
      if (params?.cursor) query.append('cursor', params.cursor);

      const qs = query.toString();
      const url = `${BASE_URL}/api/v1/places${qs ? `?${qs}` : ''}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: PlaceListResponse = await res.json();
      return data.items || [];
    } catch (err) {
      console.warn('[SamoApi] Failed to fetch places:', err);
      return [];
    }
  }

  /**
   * Get detailed info for a single place
   */
  static async getPlaceDetail(placeId: string, language: string = 'en'): Promise<PlaceDetail | null> {
    try {
      const res = await fetch(`${BASE_URL}/api/v1/places/${encodeURIComponent(placeId)}?language=${language}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      console.warn(`[SamoApi] Failed to fetch place ${placeId}:`, err);
      return null;
    }
  }

  /**
   * Get offers for a place
   */
  static async getPlaceOffers(placeId: string): Promise<PlaceOffer[]> {
    try {
      const res = await fetch(`${BASE_URL}/api/v1/places/${encodeURIComponent(placeId)}/offers`);
      if (!res.ok) return [];
      return await res.json();
    } catch (err) {
      return [];
    }
  }

  /**
   * Get photos for a place
   */
  static async getPlacePhotos(placeId: string): Promise<PlacePhoto[]> {
    try {
      const res = await fetch(`${BASE_URL}/api/v1/places/${encodeURIComponent(placeId)}/photos`);
      if (!res.ok) return [];
      const items: PlacePhoto[] = await res.json();
      return items.map((p) => ({
        ...p,
        url: p.url && !p.url.startsWith('http') ? `${BASE_URL}${p.url}` : p.url,
      }));
    } catch (err) {
      return [];
    }
  }

  /**
   * Public helper for other API modules to reuse the active guest bearer token.
   */
  static async getAccessToken(): Promise<string | null> {
    return this.getGuestToken();
  }

  /**
   * Obtain or refresh guest session token
   */
  private static async getGuestToken(): Promise<string | null> {
    const now = Date.now();
    if (this.guestToken && this.tokenExpiresAt > now + 60000) {
      return this.guestToken;
    }

    try {
      const res = await fetch(`${BASE_URL}/api/v1/guest-sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!res.ok) return null;
      const data = await res.json();
      this.guestToken = data.access_token;
      this.tokenExpiresAt = Date.parse(data.access_expires_at) || now + 14 * 60 * 1000;
      return this.guestToken;
    } catch (err) {
      console.warn('[SamoApi] Failed to obtain guest session:', err);
      return null;
    }
  }

  /**
   * Query nearby places based on device coordinate
   */
  static async getNearbyPlaces(params: {
    lat: number;
    lon: number;
    radius_m?: number;
    destination_id?: string;
    category?: string;
  }): Promise<PlaceSummary[]> {
    try {
      const token = await this.getGuestToken();
      const query = new URLSearchParams();
      query.append('lat', String(params.lat));
      query.append('lon', String(params.lon));
      query.append('consent_location', 'true');
      if (params.radius_m) query.append('radius_m', String(params.radius_m));
      if (params.destination_id) query.append('destination_id', params.destination_id);
      if (params.category) query.append('category', params.category);

      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const res = await fetch(`${BASE_URL}/api/v1/places/nearby?${query.toString()}`, { headers });
      if (!res.ok) {
        // Fallback to general browse places
        return this.getPlaces({ destination_id: params.destination_id, category: params.category });
      }
      const data: PlaceListResponse = await res.json();
      return data.items || [];
    } catch (err) {
      console.warn('[SamoApi] Failed to fetch nearby places:', err);
      return this.getPlaces({ destination_id: params.destination_id, category: params.category });
    }
  }
}
