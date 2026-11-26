import { Platform } from 'react-native';
import { SamoApi } from './samoApi';

const REMOTE_BASE_URL = 'https://samo-backend-production.up.railway.app';

const BASE_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  (Platform.OS === 'web' &&
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ? '/samo-proxy'
    : REMOTE_BASE_URL);

export type PriceCategoryCode = 'bread' | 'beverages' | 'food' | 'souvenirs';
export type PriceCurrency = 'UZS' | 'USD';
export type VenueType = 'bazaar' | 'supermarket' | 'cafe' | 'workshop' | 'other';

export interface CommunityPriceStats {
  report_count: number;
  median_paid_usd?: number | null;
  approx_median_paid_uzs?: number | null;
  min_paid_usd?: number | null;
  max_paid_usd?: number | null;
  median_quoted_usd?: number | null;
  approx_median_quoted_uzs?: number | null;
}

export interface MarketProduct {
  id: string;
  name: string;
  category: PriceCategoryCode;
  avg_price_uzs: number;
  avg_price_usd?: number;
  unit?: string;
  region?: string;
  description?: string;
  image_url?: string;
  community?: CommunityPriceStats | null;
}

export interface PriceInquiry {
  inquiry_id: string;
  product_id?: string | null;
  query_text: string;
  product_name: string;
  city?: string | null;
  status: 'pending' | 'answered' | 'dismissed';
  created_at: string;
  answered_at?: string | null;
}

export interface PriceReportInput {
  product_id?: string | null;
  inquiry_id?: string | null;
  product_name: string;
  quoted_price?: number | null;
  paid_price?: number | null;
  currency: PriceCurrency;
  city?: string | null;
  venue_type: VenueType;
  bought: boolean;
}

const CATEGORY_QUERY_MAP: Record<PriceCategoryCode, string> = {
  bread: 'bread',
  beverages: 'tea',
  food: 'salad',
  souvenirs: 'adras',
};

export const PRICE_CATEGORIES: { code: PriceCategoryCode; label: string; subtitle: string }[] = [
  { code: 'bread', label: 'Bread Types', subtitle: 'Non, Patir, Toast' },
  { code: 'beverages', label: 'Beverages', subtitle: 'Tea, Coffee, Juice' },
  { code: 'food', label: 'Food', subtitle: 'Salads, Chicken, Cakes' },
  { code: 'souvenirs', label: 'Crafts & Goods', subtitle: 'Adras fabric & local items' },
];

async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const token = await SamoApi.getAccessToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  return headers;
}

export class PricesApi {
  static async searchProducts(params: {
    query?: string;
    category?: PriceCategoryCode;
    limit?: number;
  }): Promise<MarketProduct[]> {
    try {
      const q =
        params.query?.trim() ||
        (params.category ? CATEGORY_QUERY_MAP[params.category] : '');
      if (!q) return [];

      const qs = new URLSearchParams({ q, limit: String(params.limit ?? 15) });
      const url = `${BASE_URL}/api/v1/prices/search?${qs.toString()}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const items = Array.isArray(data.items) ? data.items : [];
      return items.map((item: any) => ({
        id: String(item.product_id),
        name: String(item.product),
        category: params.category || 'food',
        avg_price_uzs: Number(item.approx_price_uzs) || 0,
        avg_price_usd: item.price_usd != null ? Number(item.price_usd) : undefined,
        community: item.community || null,
      }));
    } catch (err) {
      console.warn('[PricesApi] searchProducts failed:', err);
      return [];
    }
  }

  static async logInquiry(params: {
    query_text: string;
    product_id?: string;
    product_name?: string;
    city?: string;
  }): Promise<PriceInquiry | null> {
    try {
      const headers = await authHeaders();
      const res = await fetch(`${BASE_URL}/api/v1/prices/inquiries`, {
        method: 'POST',
        headers,
        body: JSON.stringify(params),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch (err) {
      console.warn('[PricesApi] logInquiry failed:', err);
      return null;
    }
  }

  static async getPendingInquiries(limit = 5): Promise<PriceInquiry[]> {
    try {
      const headers = await authHeaders();
      const res = await fetch(`${BASE_URL}/api/v1/prices/inquiries/pending?limit=${limit}`, {
        headers,
      });
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data.items) ? data.items : [];
    } catch (err) {
      console.warn('[PricesApi] getPendingInquiries failed:', err);
      return [];
    }
  }

  static async dismissInquiry(inquiryId: string): Promise<boolean> {
    try {
      const headers = await authHeaders();
      const res = await fetch(
        `${BASE_URL}/api/v1/prices/inquiries/${encodeURIComponent(inquiryId)}/dismiss`,
        { method: 'POST', headers }
      );
      return res.ok;
    } catch (err) {
      console.warn('[PricesApi] dismissInquiry failed:', err);
      return false;
    }
  }

  static async submitReport(input: PriceReportInput): Promise<boolean> {
    try {
      const headers = await authHeaders();
      const res = await fetch(`${BASE_URL}/api/v1/prices/reports`, {
        method: 'POST',
        headers,
        body: JSON.stringify(input),
      });
      return res.ok;
    } catch (err) {
      console.warn('[PricesApi] submitReport failed:', err);
      return false;
    }
  }

  static async scanProduct(imageUri: string): Promise<MarketProduct | null> {
    try {
      const formData = new FormData();
      formData.append('file', {
        uri: imageUri,
        name: 'scan.jpg',
        type: 'image/jpeg',
      } as any);

      const res = await fetch(`${BASE_URL}/api/v1/prices/scan`, {
        method: 'POST',
        body: formData,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      console.warn('[PricesApi] scanProduct failed:', err);
      return null;
    }
  }
}
