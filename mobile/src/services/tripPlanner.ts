import {
  SamoApi,
  Destination,
  PlaceSummary,
  StayCatalogItem,
  TransportOptionItem,
} from '../api/samoApi';
import { askGemmaJson } from './openrouter';
import type {
  BudgetCurrency,
  TripPlanDay,
  TripPlanStop,
  TripPlanStay,
  TripPlanTransfer,
  TripPlanVariant,
} from '../context/TripPlanContext';

export interface TripGenerationInput {
  language: string;
  selectedCategories: string[];
  selectedPlaceTypes: string[];
  selectedCities: string[];
  durationDays: number;
  budgetUsd: number;
  budgetCurrency: BudgetCurrency;
  totalBudgetOriginal: number;
  userName?: string;
  originCountry?: string;
}

// 1-to-1 mapping from PersonalizationScreen IDs to seeded backend place tags
const PREF_TO_BACKEND_TAGS: Record<string, string[]> = {
  historical: ['historical'],
  nature: ['nature_mountains'],
  silk_road: ['silk_road_legends'],
  food: ['chaikhanas_plov'],
  bazaars: ['ancient_bazaars'],
  crafts: ['crafts_ceramics'],
  museums: ['museums'],
  madrasahs: ['mosques_madrasahs'],
  galleries: ['art_galleries'],
  parks: ['parks_gardens'],
};

const PREF_TO_CATEGORY: Record<string, string[]> = {
  historical: ['landmark', 'religious_site'],
  nature: ['landmark'],
  silk_road: ['landmark', 'religious_site'],
  food: ['restaurant'],
  bazaars: ['market'],
  crafts: ['market', 'landmark'],
  museums: ['museum'],
  madrasahs: ['religious_site'],
  galleries: ['museum'],
  parks: ['landmark'],
};

const EUR_TO_USD = 1.08;
const UZS_PER_USD = 12850;

export function convertToUsd(amount: number, currency: BudgetCurrency): number {
  if (!Number.isFinite(amount) || amount <= 0) return 500;
  if (currency === 'EUR') return Math.round(amount * EUR_TO_USD);
  if (currency === 'UZS') return Math.max(20, Math.round(amount / UZS_PER_USD));
  return Math.round(amount);
}

export function formatCurrencyAmount(usdAmount: number, currency: BudgetCurrency): string {
  const safe = Math.max(0, Math.round(usdAmount));
  if (currency === 'EUR') return `€${Math.round(safe / EUR_TO_USD)}`;
  if (currency === 'UZS') {
    const uzs = Math.round(safe * UZS_PER_USD);
    if (uzs >= 1_000_000) return `${(uzs / 1_000_000).toFixed(1)}M UZS`;
    return `${uzs.toLocaleString('en-US')} UZS`;
  }
  return `$${safe}`;
}

export function deriveBudgetLevel(
  budgetUsd: number,
  durationDays: number
): 'backpacker' | 'balanced' | 'luxury' {
  const daily = budgetUsd / Math.max(1, durationDays);
  if (daily < 70) return 'backpacker';
  if (daily > 165) return 'luxury';
  return 'balanced';
}

function parsePlacePriceUsd(place: PlaceSummary): number {
  const pr = place.price_range;
  if (!pr) return 0;
  const raw = pr.max_amount ?? pr.min_amount ?? pr.max_price ?? pr.min_price;
  if (raw == null) return 0;
  const num = typeof raw === 'string' ? parseFloat(raw) : raw;
  if (!Number.isFinite(num) || num <= 0) return 0;
  if (pr.currency === 'UZS') return Math.round((num / UZS_PER_USD) * 100) / 100;
  if (pr.currency === 'EUR') return Math.round(num * EUR_TO_USD * 100) / 100;
  return Math.round(num * 100) / 100;
}

function parseStayNightlyUsd(stay: StayCatalogItem): number {
  const est = stay.nightly_estimate?.price;
  if (!est) return 55;
  const num = typeof est.amount === 'string' ? parseFloat(est.amount) : est.amount;
  if (!Number.isFinite(num) || num <= 0) return 55;
  if (est.currency === 'UZS') return Math.max(15, Math.round(num / UZS_PER_USD));
  if (est.currency === 'EUR') return Math.max(15, Math.round(num * EUR_TO_USD));
  return Math.max(15, Math.round(num));
}

function haversineKm(
  a?: { lat: number; lon: number },
  b?: { lat: number; lon: number }
): number {
  if (!a || !b) return 1.8;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLon * sinLon;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function computeRouteDistanceKm(stops: TripPlanStop[]): number {
  if (stops.length <= 1) return 2.4;
  let total = 0;
  for (let i = 1; i < stops.length; i++) {
    total += haversineKm(stops[i - 1].coordinates, stops[i].coordinates);
  }
  // Add ~1.2 km for intra-site exploration
  return Math.max(1.5, Math.round((total + 1.2) * 10) / 10);
}

function scorePlace(
  place: PlaceSummary,
  desiredTags: Set<string>,
  desiredCategories: Set<string>,
  variantBias: 'A' | 'B' | 'C'
): number {
  let score = 10;
  const tags = place.tags || [];

  for (const t of tags) {
    if (desiredTags.has(t)) score += 35;
  }
  if (desiredCategories.has(place.category)) {
    score += 15;
  }
  if (place.is_partner) score += 8;

  // Variant-specific diversification so A, B, C feel genuinely distinct
  if (variantBias === 'A') {
    if (place.category === 'landmark' || place.category === 'religious_site') score += 12;
  } else if (variantBias === 'B') {
    if (
      tags.includes('ancient_bazaars') ||
      tags.includes('chaikhanas_plov') ||
      tags.includes('crafts_ceramics') ||
      place.category === 'market' ||
      place.category === 'restaurant'
    ) {
      score += 22;
    }
  } else if (variantBias === 'C') {
    if (
      tags.includes('parks_gardens') ||
      tags.includes('nature_mountains') ||
      tags.includes('art_galleries') ||
      tags.includes('silk_road_legends')
    ) {
      score += 22;
    }
  }

  return score;
}

function pickStayForCity(
  stays: StayCatalogItem[],
  targetNightlyUsd: number,
  variantIndex: number
): TripPlanStay | undefined {
  if (stays.length === 0) return undefined;
  const sorted = [...stays]
    .map((s) => ({
      stay: s,
      usd: parseStayNightlyUsd(s),
      diff: Math.abs(parseStayNightlyUsd(s) - targetNightlyUsd),
    }))
    .sort((a, b) => a.diff - b.diff);

  const chosen = sorted[Math.min(variantIndex, sorted.length - 1)];
  return {
    stayId: chosen.stay.stay_id,
    name: chosen.stay.name,
    nightlyUsd: chosen.usd,
    address: chosen.stay.address,
    websiteUrl: chosen.stay.website_url,
    coordinates: chosen.stay.coordinates ?? undefined,
  };
}

function resolveCityOrder(
  selectedCities: string[],
  destinations: Destination[]
): { name: string; destinationId: string }[] {
  const normalized = selectedCities.length > 0 ? selectedCities : ['Tashkent', 'Samarkand'];
  const result: { name: string; destinationId: string }[] = [];

  for (const cityName of normalized) {
    const match = destinations.find(
      (d) =>
        d.slug.toLowerCase() === cityName.toLowerCase() ||
        d.names.en?.toLowerCase() === cityName.toLowerCase()
    );
    if (match) {
      result.push({ name: match.names.en || cityName, destinationId: match.id });
    }
  }

  if (result.length === 0 && destinations.length > 0) {
    return destinations.slice(0, 2).map((d) => ({
      name: d.names.en || d.slug,
      destinationId: d.id,
    }));
  }
  return result;
}

function allocateCitiesAcrossDays(
  cities: { name: string; destinationId: string }[],
  totalDays: number,
  reverseOrder: boolean
): { dayNumber: number; city: string; destinationId: string }[] {
  const ordered = reverseOrder && cities.length > 1 ? [...cities].reverse() : cities;
  const days = Math.max(1, Math.min(30, totalDays));
  const perCity = Math.floor(days / ordered.length);
  const extra = days % ordered.length;

  const schedule: { dayNumber: number; city: string; destinationId: string }[] = [];
  let dayCounter = 1;
  ordered.forEach((c, idx) => {
    const count = Math.max(1, perCity + (idx < extra ? 1 : 0));
    for (let k = 0; k < count && dayCounter <= days; k++) {
      schedule.push({
        dayNumber: dayCounter++,
        city: c.name,
        destinationId: c.destinationId,
      });
    }
  });
  return schedule;
}

function buildTransferInfo(
  fromCity: string,
  toCity: string,
  options: TransportOptionItem[],
  variantId: 'A' | 'B' | 'C'
): TripPlanTransfer {
  const preferredMode = variantId === 'B' ? 'bus' : 'train';
  const match =
    options.find((o) => o.mode === preferredMode) ||
    options.find((o) => o.mode === 'train') ||
    options[0];

  if (match) {
    const depIso = match.legs?.[0]?.departure_at;
    const depTime = depIso ? depIso.slice(11, 16) : undefined;
    const estCost = match.mode === 'flight' ? 48 : match.mode === 'bus' ? 12 : 22;
    return {
      fromCity,
      toCity,
      mode: match.mode,
      serviceName: match.service_name,
      durationMinutes: match.duration_minutes,
      departureTime: depTime,
      estCostUsd: estCost,
    };
  }

  return {
    fromCity,
    toCity,
    mode: 'train',
    serviceName: 'Afrosiyob High-Speed',
    durationMinutes: 133,
    estCostUsd: 22,
  };
}

interface LlmVariantDay {
  dayNumber: number;
  title: string;
  summary: string;
  stopIndices: number[];
}

interface LlmVariant {
  id: 'A' | 'B' | 'C';
  name: string;
  tagline: string;
  highlightTheme: string;
  matchScore: number;
  paceLabel: string;
  days: LlmVariantDay[];
}

interface LlmResponse {
  variants: LlmVariant[];
}

export async function generatePersonalizedVariants(
  input: TripGenerationInput
): Promise<TripPlanVariant[]> {
  const days = Math.max(1, Math.min(30, input.durationDays || 5));
  const allPrefs = [...input.selectedCategories, ...input.selectedPlaceTypes];
  const desiredTags = new Set<string>();
  const desiredCategories = new Set<string>();

  for (const p of allPrefs) {
    (PREF_TO_BACKEND_TAGS[p] || []).forEach((t) => desiredTags.add(t));
    (PREF_TO_CATEGORY[p] || []).forEach((c) => desiredCategories.add(c));
  }

  // 1. Fetch destinations, places, stays, and transport in parallel
  const destinations = await SamoApi.getDestinations();
  const cities = resolveCityOrder(input.selectedCities, destinations);

  const tomorrow = new Date(Date.now() + 86400_000 * 2).toISOString().slice(0, 10);

  const [placesPerCity, staysPerCity, transportForward, transportBackward] = await Promise.all([
    Promise.all(
      cities.map((c) =>
        SamoApi.getPlaces({
          destination_id: c.destinationId,
          language: input.language,
          limit: 100,
        })
      )
    ),
    Promise.all(
      cities.map((c) =>
        SamoApi.getDetailedStays({
          destination_id: c.destinationId,
          limit: 40,
        })
      )
    ),
    cities.length > 1
      ? SamoApi.searchTransport({
          origin_id: cities[0].destinationId,
          destination_id: cities[1].destinationId,
          date: tomorrow,
          limit: 8,
        })
      : Promise.resolve([]),
    cities.length > 1
      ? SamoApi.searchTransport({
          origin_id: cities[1].destinationId,
          destination_id: cities[0].destinationId,
          date: tomorrow,
          limit: 8,
        })
      : Promise.resolve([]),
  ]);

  const placesByCityId = new Map<string, PlaceSummary[]>();
  const staysByCityId = new Map<string, StayCatalogItem[]>();
  cities.forEach((c, idx) => {
    placesByCityId.set(c.destinationId, placesPerCity[idx] || []);
    staysByCityId.set(c.destinationId, staysPerCity[idx] || []);
  });

  // Build ranked candidate pool (indexed 0..N-1 for safe LLM referencing)
  const candidatePool: (PlaceSummary & { cityName: string; baseScore: number })[] = [];
  cities.forEach((c) => {
    const cityPlaces = placesByCityId.get(c.destinationId) || [];
    const ranked = [...cityPlaces]
      .map((p) => ({
        ...p,
        cityName: c.name,
        baseScore: scorePlace(p, desiredTags, desiredCategories, 'A'),
      }))
      .sort((a, b) => b.baseScore - a.baseScore);
    candidatePool.push(...ranked.slice(0, 18));
  });

  // 2. Ask LLM (Gemma via OpenRouter) to curate 3 personalized variants from candidatePool
  let llmVariants: LlmVariant[] | null = null;
  if (candidatePool.length > 0) {
    try {
      const compactCatalog = candidatePool.map((p, idx) => ({
        idx,
        name: p.name,
        city: p.cityName,
        cat: p.category,
        tags: p.tags || [],
        usd: parsePlacePriceUsd(p),
      }));

      const systemPrompt =
        'You are Samo, an expert Uzbekistan travel architect. Return ONLY valid JSON (no markdown, no commentary) matching the exact schema.';
      const userPrompt = JSON.stringify({
        task: 'Create 3 distinct personalized trip variants (id: "A", "B", "C") for the traveler.',
        traveler: {
          language: input.language,
          originCountry: input.originCountry || 'International',
          durationDays: days,
          budgetUsd: input.budgetUsd,
          cities: cities.map((c) => c.name),
          likedThemes: allPrefs,
        },
        rules: [
          'Variant A: Best overall personalization match.',
          'Variant B: Local culture, bazaars, food & crafts focus.',
          'Variant C: Scenic, hidden gems & relaxed exploration.',
          `Each variant must have exactly ${Math.min(days, 10)} days (dayNumber 1..N).`,
          'Each day must pick 2 or 3 unique stopIndices from catalog matching that day city.',
          'Never invent places or indices outside catalog.',
          'Write concise, vivid titles and 1-sentence summaries in English.',
        ],
        schema: {
          variants: [
            {
              id: 'A | B | C',
              name: 'string (3-5 words)',
              tagline: 'string (max 90 chars)',
              highlightTheme: 'string (3 bullet phrases separated by • )',
              matchScore: 'number 88-99',
              paceLabel: 'Balanced | Relaxed | Explorer',
              days: [
                {
                  dayNumber: 1,
                  title: 'string (3-6 words)',
                  summary: 'string (max 120 chars)',
                  stopIndices: [0, 1],
                },
              ],
            },
          ],
        },
        catalog: compactCatalog,
      });

      const parsed = await askGemmaJson<LlmResponse>(systemPrompt, userPrompt, 14000);
      if (Array.isArray(parsed?.variants) && parsed.variants.length > 0) {
        llmVariants = parsed.variants;
      }
    } catch (err) {
      console.warn('[tripPlanner] LLM curation fallback to deterministic planner:', err);
    }
  }

  // 3. Assemble final 3 variants with real stops, real stays, real transfers, and real budgets
  const dailyBudgetUsd = Math.max(25, Math.round(input.budgetUsd / days));
  const mealAllowanceUsd = dailyBudgetUsd < 70 ? 12 : dailyBudgetUsd > 165 ? 32 : 20;
  const variantConfigs: {
    id: 'A' | 'B' | 'C';
    reverseCities: boolean;
    stayIdx: number;
    defaultName: string;
    defaultTagline: string;
    defaultTheme: string;
    defaultPace: string;
    defaultMatch: number;
  }[] = [
    {
      id: 'A',
      reverseCities: false,
      stayIdx: 0,
      defaultName: 'Signature Silk Road Match',
      defaultTagline: `Tailored ${days}-day route across ${cities.map((c) => c.name).join(' & ')}`,
      defaultTheme: 'Top Personalization • Iconic Landmarks • Balanced Pace',
      defaultPace: 'Balanced',
      defaultMatch: 98,
    },
    {
      id: 'B',
      reverseCities: cities.length > 1,
      stayIdx: 1,
      defaultName: 'Local Bazaars & Chaikhanas',
      defaultTagline: 'Authentic plov spots, artisan workshops & bustling Silk Road markets',
      defaultTheme: 'Culinary & Bazaars • Artisan Crafts • Local Rhythm',
      defaultPace: 'Relaxed',
      defaultMatch: 93,
    },
    {
      id: 'C',
      reverseCities: false,
      stayIdx: 2,
      defaultName: 'Hidden Gems & Scenic Trails',
      defaultTagline: 'Gardens, architectural marvels & unhurried cultural immersion',
      defaultTheme: 'Scenic Parks • Heritage Domes • Deeper Discovery',
      defaultPace: 'Explorer',
      defaultMatch: 89,
    },
  ];

  const usedPhotosCache = new Map<string, string>();
  const finalVariants: TripPlanVariant[] = [];

  for (const cfg of variantConfigs) {
    const llmV = llmVariants?.find((v) => v.id === cfg.id);
    const schedule = allocateCitiesAcrossDays(cities, days, cfg.reverseCities);
    const usedPlaceIds = new Set<string>();

    const builtDays: TripPlanDay[] = [];
    for (let i = 0; i < schedule.length; i++) {
      const slot = schedule[i];
      const prevSlot = i > 0 ? schedule[i - 1] : null;
      const cityPlaces = placesByCityId.get(slot.destinationId) || [];
      const cityStays = staysByCityId.get(slot.destinationId) || [];

      // Ranked fallback pool for this city & variant
      const rankedCityPlaces = [...cityPlaces].sort(
        (a, b) =>
          scorePlace(b, desiredTags, desiredCategories, cfg.id) -
          scorePlace(a, desiredTags, desiredCategories, cfg.id)
      );

      const llmDay = llmV?.days?.find((d) => d.dayNumber === slot.dayNumber);
      const dayStops: TripPlanStop[] = [];

      if (llmDay?.stopIndices?.length) {
        for (const idx of llmDay.stopIndices) {
          const cand = candidatePool[idx];
          if (
            cand &&
            cand.destination_id === slot.destinationId &&
            !usedPlaceIds.has(cand.place_id) &&
            dayStops.length < 3
          ) {
            usedPlaceIds.add(cand.place_id);
            dayStops.push({
              placeId: cand.place_id,
              name: cand.name,
              category: cand.category,
              tags: cand.tags || [],
              city: slot.city,
              priceUsd: parsePlacePriceUsd(cand),
              coordinates: cand.coordinates,
              isPartner: cand.is_partner,
            });
          }
        }
      }

      // Fill up to 3 stops per day deterministically if LLM missed any
      for (const p of rankedCityPlaces) {
        if (dayStops.length >= 3) break;
        if (usedPlaceIds.has(p.place_id)) continue;
        usedPlaceIds.add(p.place_id);
        dayStops.push({
          placeId: p.place_id,
          name: p.name,
          category: p.category,
          tags: p.tags || [],
          city: slot.city,
          priceUsd: parsePlacePriceUsd(p),
          coordinates: p.coordinates,
          isPartner: p.is_partner,
        });
      }

      // If city has fewer places than days*3, allow revisiting top landmarks without duplicating within same day
      if (dayStops.length === 0 && rankedCityPlaces.length > 0) {
        for (const p of rankedCityPlaces.slice(0, 2)) {
          dayStops.push({
            placeId: p.place_id,
            name: p.name,
            category: p.category,
            tags: p.tags || [],
            city: slot.city,
            priceUsd: parsePlacePriceUsd(p),
            coordinates: p.coordinates,
            isPartner: p.is_partner,
          });
        }
      }

      const targetNightlyUsd = Math.max(25, Math.round(dailyBudgetUsd * 0.45));
      const stay = pickStayForCity(cityStays, targetNightlyUsd, cfg.stayIdx);

      let transfer: TripPlanTransfer | undefined;
      if (prevSlot && prevSlot.destinationId !== slot.destinationId) {
        const isForward = prevSlot.destinationId === cities[0]?.destinationId;
        const tOptions = isForward ? transportForward : transportBackward;
        transfer = buildTransferInfo(prevSlot.city, slot.city, tOptions, cfg.id);
      }

      const stopsCost = dayStops.reduce((sum, s) => sum + s.priceUsd, 0);
      const stayCost = stay?.nightlyUsd ?? 0;
      const transferCost = transfer?.estCostUsd ?? 0;
      const dayBudgetEst = Math.round(stopsCost + stayCost + transferCost + mealAllowanceUsd);

      const distKm = computeRouteDistanceKm(dayStops);
      const estHours = Math.max(2.5, Math.round((dayStops.length * 1.6 + 0.8) * 10) / 10);

      const leadStop = dayStops[0];
      const defaultTitle = leadStop
        ? `${leadStop.name} & ${slot.city} Highlights`
        : `${slot.city} Exploration`;

      builtDays.push({
        dayNumber: slot.dayNumber,
        city: slot.city,
        destinationId: slot.destinationId,
        title: llmDay?.title || defaultTitle,
        summary:
          llmDay?.summary ||
          `Explore ${dayStops.map((s) => s.name).join(', ')}${stay ? ` and stay at ${stay.name}` : ''}.`,
        duration: `${estHours} hrs`,
        distance: `${distKm} km walk`,
        budgetEst: dayBudgetEst,
        monuments: dayStops.map((s) => s.name),
        stops: dayStops,
        stay,
        transfer,
      });
    }

    const totalBudget = builtDays.reduce((sum, d) => sum + d.budgetEst, 0);
    const avgDailyBudget = Math.round(totalBudget / Math.max(1, builtDays.length));

    finalVariants.push({
      id: cfg.id,
      name: llmV?.name || cfg.defaultName,
      tagline: llmV?.tagline || cfg.defaultTagline,
      highlightTheme: llmV?.highlightTheme || cfg.defaultTheme,
      avgDailyBudget,
      totalBudget,
      matchScore: llmV?.matchScore || cfg.defaultMatch,
      paceLabel: llmV?.paceLabel || cfg.defaultPace,
      source: llmV ? 'llm+backend' : candidatePool.length > 0 ? 'backend' : 'fallback',
      days: builtDays,
    });
  }

  // 4. Fetch real cover photos for the lead stop of each day per variant (backend first, Wikipedia fallback)
  const leadStopsById = new Map<string, { name: string; city: string }>();
  for (const v of finalVariants.slice(0, 2)) {
    for (const d of v.days.slice(0, 8)) {
      const lead = d.stops?.[0];
      if (lead?.placeId && !leadStopsById.has(lead.placeId)) {
        leadStopsById.set(lead.placeId, { name: lead.name, city: d.city });
      }
    }
  }

  await Promise.all(
    Array.from(leadStopsById.entries()).map(async ([placeId, info]) => {
      if (usedPhotosCache.has(placeId)) return;
      try {
        const photos = await SamoApi.getPlacePhotos(placeId);
        if (photos?.[0]?.url) {
          usedPhotosCache.set(placeId, photos[0].url);
          return;
        }
        // Fallback: search Wikipedia/Wikimedia Commons by place title
        const q = encodeURIComponent(`${info.name} ${info.city} Uzbekistan`);
        const wikiRes = await fetch(
          `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${q}&gsrlimit=1&prop=pageimages&pithumbsize=600&format=json&origin=*`
        );
        if (wikiRes.ok) {
          const wikiData = await wikiRes.json();
          const pages = wikiData?.query?.pages;
          const firstPage = pages ? (Object.values(pages)[0] as any) : null;
          if (firstPage?.thumbnail?.source) {
            usedPhotosCache.set(placeId, firstPage.thumbnail.source);
          }
        }
      } catch {
        // Ignore individual photo lookup errors
      }
    })
  );

  for (const v of finalVariants) {
    for (const d of v.days) {
      const leadId = d.stops?.[0]?.placeId;
      if (leadId && usedPhotosCache.has(leadId)) {
        d.imageUrl = usedPhotosCache.get(leadId);
      }
    }
  }

  return finalVariants;
}
