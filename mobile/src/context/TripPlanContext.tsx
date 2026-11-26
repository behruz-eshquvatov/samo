import React, { createContext, useContext, useState, useCallback, ReactNode } from 'react';
import { generatePersonalizedVariants } from '../services/tripPlanner';

export type BudgetCurrency = 'USD' | 'EUR' | 'UZS';

export interface TripPlanStop {
  placeId: string;
  name: string;
  category: string;
  tags: string[];
  city: string;
  priceUsd: number;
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
  userName?: string;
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
  originCountry: 'Germany',
  durationDays: 5,
  selectedCities: ['Tashkent', 'Samarkand'],
  budgetLevel: 'balanced',
  totalBudget: 600,
  budgetCurrency: 'USD',
  budgetUsd: 600,
  selectedCategories: ['historical', 'silk_road', 'food', 'bazaars'],
  selectedPlaceTypes: ['madrasahs', 'parks'],
  selectedTastes: ['historical', 'silk_road', 'food', 'bazaars', 'madrasahs', 'parks'],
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

const TripPlanContext = createContext<TripPlanContextType>({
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
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState<boolean>(false);
  const [activePlanVariant, setActivePlanVariant] = useState<'A' | 'B' | 'C'>('A');
  const [variants, setVariants] = useState<TripPlanVariant[]>(FALLBACK_VARIANTS);
  const [variantsLoading, setVariantsLoading] = useState<boolean>(false);
  const [variantsError, setVariantsError] = useState<string | null>(null);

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
        preferences,
        hasCompletedOnboarding,
        activePlanVariant,
        variants,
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
