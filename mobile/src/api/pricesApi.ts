const BASE_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8000';

export type PriceCategoryCode = 'bread' | 'beverages' | 'food' | 'souvenirs';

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
}

export const PRICE_CATEGORIES: { code: PriceCategoryCode; label: string; subtitle: string }[] = [
  { code: 'bread', label: 'Bread Types', subtitle: 'Non, Patir, Obi-non' },
  { code: 'beverages', label: 'Beverages', subtitle: 'Tea, Ayran, Juices' },
  { code: 'food', label: 'Food', subtitle: 'Plov, Shashlik, Samsa' },
  { code: 'souvenirs', label: 'Souvenirs', subtitle: 'Ceramics, Suzani, Hats' },
];

export class PricesApi {
  static async searchProducts(params: {
    query?: string;
    category?: PriceCategoryCode;
  }): Promise<MarketProduct[]> {
    try {
      const qs = new URLSearchParams();
      if (params.query?.trim()) qs.append('q', params.query.trim());
      if (params.category) qs.append('category', params.category);

      const url = `${BASE_URL}/api/v1/prices${qs.toString() ? `?${qs.toString()}` : ''}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return data.items || data || [];
    } catch (err) {
      console.warn('[PricesApi] searchProducts failed:', err);
      return [];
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
