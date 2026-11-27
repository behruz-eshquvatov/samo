import React, { createContext, useContext, useState, useCallback, useEffect, useMemo, ReactNode } from 'react';
import { AppLangCode, getLangCode, translate, TranslationKey } from '../i18n/translations';
import { generatePersonalizedVariants } from '../services/tripPlanner';
import { readLocalValue, writeLocalValue } from '../services/localStorage';

const DEVICE_ID_KEY = 'samo_device_id';
const TRIP_STATE_KEY = 'samo_trip_state_v1';

function getOrCreateDeviceId(): string {
  const existing = readLocalValue(DEVICE_ID_KEY);
  if (existing) return existing;
  const created = `dev_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`;
  writeLocalValue(DEVICE_ID_KEY, created);
  return created;
}

interface PersistedTripState {
  preferences?: UserPreferences;
  hasCompletedOnboarding?: boolean;
  activePlanVariant?: 'A' | 'B' | 'C';
  variants?: TripPlanVariant[];
}

function loadSavedState(): PersistedTripState {
  try {
    const raw = readLocalValue(TRIP_STATE_KEY);
    return raw ? JSON.parse(raw) ?? {} : {};
  } catch {
    return {};
  }
}

export type BudgetCurrency = 'USD' | 'EUR' | 'UZS';

export interface TripPlanStop {
  placeId: string;
  name: string;
  category: string;
  tags: string[];
  city: string;
  priceUsd: number;
  timeSlot?: string;
  estCostUsd?: number;
  coordinates?: { lat: number; lon: number };
  imageUrl?: string;
  isPartner?: boolean;
}

export interface TripPlanStay {
  stayId: string;
  name: string;
  nightlyUsd: number;
  address?: string;
  websiteUrl?: string | null;
  coordinates?: { lat: number; lon: number };
}

export interface TripPlanTransfer {
  fromCity: string;
  toCity: string;
  mode: string;
  serviceName: string;
  durationMinutes: number;
  departureTime?: string;
  estCostUsd: number;
}

export interface TripPlanDay {
  dayNumber: number;
  city: string;
  destinationId?: string;
  title: string;
  summary?: string;
  duration: string;
  distance: string;
  budgetEst: number;
  monuments: string[];
  stops?: TripPlanStop[];
  stay?: TripPlanStay;
  transfer?: TripPlanTransfer;
  imageUrl?: string;
  partnerStop?: {
    name: string;
    perk: string;
    distanceAway: string;
  };
}

export interface TripPlanVariant {
  id: 'A' | 'B' | 'C';
  name: string;
  tagline: string;
  highlightTheme: string;
  avgDailyBudget: number;
  totalBudget: number;
  matchScore: number;
  paceLabel?: string;
  source?: 'llm+backend' | 'backend' | 'fallback';
  days: TripPlanDay[];
}

export interface UserPreferences {
  language: string;
  languageSelected?: boolean;
  userName?: string;
  offlineAudioEnabled?: boolean;
  originCountry: string;
  durationDays: number;
  selectedCities: string[];
  budgetLevel: 'backpacker' | 'balanced' | 'luxury';
  totalBudget: number;
  budgetCurrency: BudgetCurrency;
  budgetUsd: number;
  selectedCategories: string[];
  selectedPlaceTypes: string[];
  selectedTastes: string[];
  skipMuseums: boolean;
  transcriptVoicePrompt: string;
}

interface TripPlanContextType {
  deviceId: string;
  preferences: UserPreferences;
  hasCompletedOnboarding: boolean;
  activePlanVariant: 'A' | 'B' | 'C';
  variants: TripPlanVariant[];
  variantsLoading: boolean;
  variantsError: string | null;
  updatePreferences: (partial: Partial<UserPreferences>) => void;
  setActivePlanVariant: (variantId: 'A' | 'B' | 'C') => void;
  setVariants: (variants: TripPlanVariant[]) => void;
  regenerateVariants: (overridePrefs?: Partial<UserPreferences>) => Promise<void>;
  completeOnboarding: () => void;
  resetOnboarding: () => void;
}

const DEFAULT_PREFERENCES: UserPreferences = {
  language: 'English',
  languageSelected: false,
  userName: `Tourist${Math.floor(1000 + Math.random() * 9000)}`,
  originCountry: 'Germany',
  durationDays: 5,
  selectedCities: [],
  budgetLevel: 'balanced',
  totalBudget: 600,
  budgetCurrency: 'USD',
  budgetUsd: 600,
  selectedCategories: [],
  selectedPlaceTypes: [],
  selectedTastes: [],
  skipMuseums: true,
  transcriptVoicePrompt:
    "I'm from Germany, staying 5 days in Tashkent and Samarkand. I brought around $600. I love historic architecture and street food, but I really don't like boring museums…",
};

export const FALLBACK_VARIANTS: TripPlanVariant[] = [
  {
    id: 'A',
    name: 'Architectural Wonders & Plov Trail',
    tagline: 'Registan illuminations, Gur-e-Amir, hot tandir somsa & Chustiy Chaikhana',
    highlightTheme: 'Historic Domes • Authentic Street Food • Curated Route',
    avgDailyBudget: 114,
    totalBudget: 570,
    matchScore: 98,
    paceLabel: 'Balanced',
    source: 'fallback',
    days: [
      {
        dayNumber: 1,
        city: 'Tashkent',
        title: 'Khast Imam & Ancient Kaffal Shashi',
        duration: '5.2 hrs',
        distance: '4.8 km walk',
        budgetEst: 85,
        monuments: ['Khast Imam Complex', 'Barak-Khan Madrassah', 'Chorsu Bazaar'],
      },
      {
        dayNumber: 2,
        city: 'Samarkand',
        title: 'Amir Timur & Gur-e-Amir Mausoleum',
        duration: '6.5 hrs',
        distance: '6.1 km walk',
        budgetEst: 115,
        monuments: ['Gur-e-Amir Mausoleum', 'Registan Square', 'Siab Bazaar'],
      },
    ],
  },
  {
    id: 'B',
    name: 'Hidden Mahallas & Artisan Crafts',
    tagline: 'Deep dive into local courtyards, ceramic workshops, Suzani guilds & tea culture',
    highlightTheme: 'Artisan Guilds • Ceramic Workshops • Bazaar Immersion',
    avgDailyBudget: 92,
    totalBudget: 460,
    matchScore: 93,
    paceLabel: 'Relaxed',
    source: 'fallback',
    days: [
      {
        dayNumber: 1,
        city: 'Tashkent',
        title: 'Old Town Mahalla Courtyards & Chorsu',
        duration: '4.8 hrs',
        distance: '4.1 km walk',
        budgetEst: 75,
        monuments: ['Chorsu Bazaar', 'Kukeldash Madrasah'],
      },
      {
        dayNumber: 2,
        city: 'Samarkand',
        title: 'Konigil Paper Mill & Bibi-Khanym',
        duration: '5.5 hrs',
        distance: '5.0 km walk',
        budgetEst: 95,
        monuments: ['Konigil Silk Paper Mill', 'Bibi-Khanym Mosque'],
      },
    ],
  },
  {
    id: 'C',
    name: 'Silk Road Legends & Stargazing',
    tagline: 'Observatories, turquoise avenues, heritage tea houses & evening illuminations',
    highlightTheme: 'Astronomy • Heritage Mosques • Evening Lights',
    avgDailyBudget: 124,
    totalBudget: 620,
    matchScore: 90,
    paceLabel: 'Explorer',
    source: 'fallback',
    days: [
      {
        dayNumber: 1,
        city: 'Tashkent',
        title: 'Hazrati Imam & Navoi Theater District',
        duration: '4.5 hrs',
        distance: '3.5 km walk',
        budgetEst: 90,
        monuments: ['Hazrati Imam Complex', 'Navoi Opera Square'],
      },
      {
        dayNumber: 2,
        city: 'Samarkand',
        title: 'Ulugh Beg Observatory & Shah-i-Zinda',
        duration: '6.0 hrs',
        distance: '4.8 km walk',
        budgetEst: 120,
        monuments: ['Ulugh Beg Observatory', 'Shah-i-Zinda'],
      },
    ],
  },
];

const FALLBACK_NAME_KEYS = {
  A: 'routes.sampleTitleA',
  B: 'routes.fallbackNameB',
  C: 'routes.fallbackNameC',
} as const;

const FALLBACK_DAY_KEYS: Record<TripPlanVariant['id'], readonly TranslationKey[]> = {
  A: ['routes.fallbackA1', 'routes.fallbackA2'],
  B: ['routes.fallbackB1', 'routes.fallbackB2'],
  C: ['routes.fallbackC1', 'routes.fallbackC2'],
};

function localizeFallbackVariants(variants: TripPlanVariant[], lang: AppLangCode): TripPlanVariant[] {
  if (lang === 'en') return variants;
  return variants.map((variant) => {
    const sample = FALLBACK_VARIANTS.find((item) => item.id === variant.id);
    if (variant.source !== 'fallback' || variant.name !== sample?.name) return variant;
    const number = new Intl.NumberFormat(lang);
    return {
      ...variant,
      name: translate(lang, FALLBACK_NAME_KEYS[variant.id]),
      tagline: translate(lang, `routes.fallbackTagline${variant.id}`),
      highlightTheme: translate(lang, `routes.fallbackTheme${variant.id}`),
      paceLabel: translate(lang, `routes.pace${variant.id}`),
      days: variant.days.map((day, index) => {
        const titleKey = FALLBACK_DAY_KEYS[variant.id][index];
        if (!titleKey || day.title !== sample.days[index]?.title) return day;
        return {
          ...day,
          title: translate(lang, titleKey),
          duration: translate(lang, 'routes.hours', { count: number.format(parseFloat(day.duration)) }),
          distance: translate(lang, 'routes.walkKm', { count: number.format(parseFloat(day.distance)) }),
        };
      }),
    };
  });
}

const TripPlanContext = createContext<TripPlanContextType>({
  deviceId: '',
  preferences: DEFAULT_PREFERENCES,
  hasCompletedOnboarding: false,
  activePlanVariant: 'A',
  variants: FALLBACK_VARIANTS,
  variantsLoading: false,
  variantsError: null,
  updatePreferences: () => {},
  setActivePlanVariant: () => {},
  setVariants: () => {},
  regenerateVariants: async () => {},
  completeOnboarding: () => {},
  resetOnboarding: () => {},
});

export const TripPlanProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());
  const [savedInitial] = useState<PersistedTripState>(() => loadSavedState());
  const [preferences, setPreferences] = useState<UserPreferences>(
    () => ({ ...DEFAULT_PREFERENCES, ...savedInitial.preferences })
  );
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState<boolean>(
    () => savedInitial.hasCompletedOnboarding ?? false
  );
  const [activePlanVariant, setActivePlanVariant] = useState<'A' | 'B' | 'C'>(
    () => savedInitial.activePlanVariant ?? 'A'
  );
  const [variants, setVariants] = useState<TripPlanVariant[]>(
    () => (savedInitial.variants && savedInitial.variants.length > 0 ? savedInitial.variants : FALLBACK_VARIANTS)
  );
  const lang = getLangCode(preferences.language);
  const localizedVariants = useMemo(() => localizeFallbackVariants(variants, lang), [variants, lang]);
  const [variantsLoading, setVariantsLoading] = useState<boolean>(false);
  const [variantsError, setVariantsError] = useState<string | null>(null);

  useEffect(() => {
    writeLocalValue(TRIP_STATE_KEY, JSON.stringify({
      preferences,
      hasCompletedOnboarding,
      activePlanVariant,
      variants,
    }));
  }, [preferences, hasCompletedOnboarding, activePlanVariant, variants]);

  const updatePreferences = useCallback((partial: Partial<UserPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...partial }));
  }, []);

  const regenerateVariants = useCallback(
    async (overridePrefs?: Partial<UserPreferences>) => {
      const merged = { ...preferences, ...overridePrefs };
      if (overridePrefs) {
        setPreferences(merged);
      }
      setVariantsLoading(true);
      setVariantsError(null);
      try {
        const generated = await generatePersonalizedVariants({
          language: merged.language,
          selectedCategories: merged.selectedCategories,
          selectedPlaceTypes: merged.selectedPlaceTypes,
          selectedCities: merged.selectedCities,
          durationDays: merged.durationDays,
          budgetUsd: merged.budgetUsd,
          budgetCurrency: merged.budgetCurrency,
          totalBudgetOriginal: merged.totalBudget,
          userName: merged.userName,
          originCountry: merged.originCountry,
        });
        if (generated.length > 0) {
          setVariants(generated);
          setActivePlanVariant('A');
        }
      } catch (err: any) {
        console.warn('[TripPlanContext] Failed to generate variants:', err);
        setVariantsError(err?.message || 'Could not generate personalized routes.');
      } finally {
        setVariantsLoading(false);
      }
    },
    [preferences]
  );

  const completeOnboarding = useCallback(() => {
    setHasCompletedOnboarding(true);
  }, []);

  const resetOnboarding = useCallback(() => {
    setHasCompletedOnboarding(false);
  }, []);

  return (
    <TripPlanContext.Provider
      value={{
        deviceId,
        preferences,
        hasCompletedOnboarding,
        activePlanVariant,
        variants: localizedVariants,
        variantsLoading,
        variantsError,
        updatePreferences,
        setActivePlanVariant,
        setVariants,
        regenerateVariants,
        completeOnboarding,
        resetOnboarding,
      }}
    >
      {children}
    </TripPlanContext.Provider>
  );
};

export const useTripPlan = () => useContext(TripPlanContext);
