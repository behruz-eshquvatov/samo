import React, { createContext, useContext, useState, ReactNode } from 'react';

export interface TripPlanDay {
  dayNumber: number;
  city: string;
  title: string;
  duration: string;
  distance: string;
  budgetEst: number;
  monuments: string[];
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
  days: TripPlanDay[];
}

export interface UserPreferences {
  language: string;
  originCountry: string;
  durationDays: number;
  selectedCities: string[];
  budgetLevel: 'backpacker' | 'balanced' | 'luxury';
  totalBudget: number;
  selectedTastes: string[];
  skipMuseums: boolean;
  transcriptVoicePrompt: string;
}

interface TripPlanContextType {
  preferences: UserPreferences;
  hasCompletedOnboarding: boolean;
  activePlanVariant: 'A' | 'B' | 'C';
  variants: TripPlanVariant[];
  updatePreferences: (partial: Partial<UserPreferences>) => void;
  setActivePlanVariant: (variantId: 'A' | 'B' | 'C') => void;
  completeOnboarding: () => void;
  resetOnboarding: () => void;
}

const DEFAULT_PREFERENCES: UserPreferences = {
  language: 'English (US)',
  originCountry: 'Germany',
  durationDays: 5,
  selectedCities: ['Tashkent', 'Samarkand'],
  budgetLevel: 'balanced',
  totalBudget: 600,
  selectedTastes: ['Historic Architecture', 'Authentic Chaikhanas & Plov', 'Ancient Bazaars', 'Silk Road Legends'],
  skipMuseums: true,
  transcriptVoicePrompt: "I'm from Germany, staying 5 days in Tashkent and Samarkand. I brought around $600. I love historic architecture and street food, but I really don't like boring museums…",
};

const SAMPLE_VARIANTS: TripPlanVariant[] = [
  {
    id: 'A',
    name: 'Architectural Wonders & Plov Trail',
    tagline: 'Registan illuminations, Gur-e-Amir, hot tandir somsa & Chustiy Chaikhana',
    highlightTheme: 'Historic Domes • Authentic Street Food • No Boring Museums',
    avgDailyBudget: 114,
    totalBudget: 570,
    matchScore: 98,
    days: [
      {
        dayNumber: 1,
        city: 'Tashkent',
        title: 'Khast Imam & Ancient Kaffal Shashi',
        duration: '5.2 hrs',
        distance: '4.8 km walk',
        budgetEst: 32,
        monuments: ['Khast Imam Complex', '7th-Century Uthman Quran', 'Barak-Khan Madrassah'],
        partnerStop: {
          name: 'Chustiy Chaikhana (Ankhor Canal)',
          perk: 'Free ceremonial piyola tea + 10% discount on Tashkent wedding plov',
          distanceAway: '8 min walk',
        },
      },
      {
        dayNumber: 2,
        city: 'Samarkand',
        title: 'Amir Timur & Gur-e-Amir Mausoleum',
        duration: '6.5 hrs',
        distance: '6.1 km walk',
        budgetEst: 38,
        monuments: ['Gur-e-Amir Azure Crypt', 'Amir Timur Equestrian Bronze', 'Ruhabad Mausoleum'],
        partnerStop: {
          name: 'Samarkand Somsa Tandir Guild',
          perk: 'Fresh puff-pastry somsa with hot mountain cumin',
          distanceAway: '5 min walk',
        },
      },
      {
        dayNumber: 3,
        city: 'Samarkand',
        title: 'Registan Ensemble & Siab Spice Market',
        duration: '7.0 hrs',
        distance: '5.4 km walk',
        budgetEst: 45,
        monuments: ['Ulugh Beg Madrassah', 'Sher-Dor Majolica Lions', 'Tilya-Kori Gilded Mosque'],
      },
      {
        dayNumber: 4,
        city: 'Samarkand',
        title: 'Shah-i-Zinda Turquoise Avenue & Sunset Stroll',
        duration: '5.8 hrs',
        distance: '4.2 km walk',
        budgetEst: 35,
        monuments: ['Shah-i-Zinda Living King Staircase', 'Bibi-Khanym Colosseum Portal'],
      },
      {
        dayNumber: 5,
        city: 'Tashkent',
        title: 'Chorsu Bazaar Silk & Spices Wrap-Up',
        duration: '4.5 hrs',
        distance: '3.8 km walk',
        budgetEst: 28,
        monuments: ['Chorsu Turquoise Dome', 'Artisan Bread Bakers Row', 'Kukeldash Madrassah'],
      },
    ],
  },
  {
    id: 'B',
    name: 'Hidden Mahallas & Artisan Crafts',
    tagline: 'Deep dive into local courtyards, ceramic workshops, Suzani guilds & tea culture',
    highlightTheme: 'Artisan Tile Guilds • Ceramic Masterclasses • Bazaar Immersion',
    avgDailyBudget: 92,
    totalBudget: 460,
    matchScore: 92,
    days: [
      {
        dayNumber: 1,
        city: 'Tashkent',
        title: 'Old Town Mahalla Courtyards & Suzani Guild',
        duration: '4.8 hrs',
        distance: '4.1 km walk',
        budgetEst: 28,
        monuments: ['Old Mahalla Labyrinths', 'Traditional Woodcarver Guild'],
      },
      {
        dayNumber: 2,
        city: 'Samarkand',
        title: 'Konigil UNESCO Silk Paper Watermill',
        duration: '5.5 hrs',
        distance: '5.0 km walk',
        budgetEst: 34,
        monuments: ['Meros Mulberry Paper Mill', 'Ancient Siab Pottery Kiln'],
      },
      {
        dayNumber: 3,
        city: 'Samarkand',
        title: 'Bibi-Khanym Arcades & Handcrafted Carpets',
        duration: '6.0 hrs',
        distance: '4.9 km walk',
        budgetEst: 40,
        monuments: ['Bibi-Khanym Mosque', 'Hujum Silk Carpet Workshop'],
      },
      {
        dayNumber: 4,
        city: 'Samarkand',
        title: 'Ulugh Beg Astronomical Observatory & Stars',
        duration: '4.5 hrs',
        distance: '3.5 km walk',
        budgetEst: 30,
        monuments: ['Ulugh Beg Sextant Trench', 'Afrosiyob Murals Viewpoint'],
      },
      {
        dayNumber: 5,
        city: 'Tashkent',
        title: 'Chorsu Spice Masters & Souvenir Guilds',
        duration: '4.0 hrs',
        distance: '3.2 km walk',
        budgetEst: 25,
        monuments: ['Chorsu Dome Inner Gallery', 'Gulbazar Copper Engravers'],
      },
    ],
  },
  {
    id: 'C',
    name: 'Silk Guilds & Desert Stargazing',
    tagline: 'Ancient oasis yurt camping, master weavers, astronomy & night minarets',
    highlightTheme: 'Oasis Desert Lodging • UNESCO Silk Weavers • Night Registan',
    avgDailyBudget: 124,
    totalBudget: 620,
    matchScore: 90,
    days: [
      {
        dayNumber: 1,
        city: 'Tashkent',
        title: 'Silk Weavers Guild & Khast Imam',
        duration: '4.5 hrs',
        distance: '3.5 km walk',
        budgetEst: 35,
        monuments: ['Hazrati Imam Square', 'Silk Weavers Workshop'],
      },
      {
        dayNumber: 2,
        city: 'Samarkand',
        title: 'Registan Evening Illumination & Masterclasses',
        duration: '6.0 hrs',
        distance: '4.8 km walk',
        budgetEst: 42,
        monuments: ['Registan Night Lights', 'Ceramic Workshop Guild'],
      },
      {
        dayNumber: 3,
        city: 'Samarkand',
        title: 'Ulugh Beg Ancient Observatory & Sextant',
        duration: '5.0 hrs',
        distance: '3.8 km walk',
        budgetEst: 30,
        monuments: ['Ulugh Beg Observatory', 'Silk Road Astronomy Museum'],
      },
      {
        dayNumber: 4,
        city: 'Aydarkul',
        title: 'Desert Oasis Yurt Camp & Stargazing',
        duration: '7.5 hrs',
        distance: '2.5 km walk',
        budgetEst: 55,
        monuments: ['Kyzylkum Desert Dunes', 'Nomadic Yurt Settlement'],
      },
      {
        dayNumber: 5,
        city: 'Tashkent',
        title: 'Chorsu Bazaar Ceramic Vault & Farewell Plov',
        duration: '4.0 hrs',
        distance: '3.0 km walk',
        budgetEst: 28,
        monuments: ['Chorsu Spice Vaults', 'Old City Tea House'],
      },
    ],
  },
];

const TripPlanContext = createContext<TripPlanContextType>({
  preferences: DEFAULT_PREFERENCES,
  hasCompletedOnboarding: false,
  activePlanVariant: 'A',
  variants: SAMPLE_VARIANTS,
  updatePreferences: () => {},
  setActivePlanVariant: () => {},
  completeOnboarding: () => {},
  resetOnboarding: () => {},
});

export const TripPlanProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState<boolean>(false);
  const [activePlanVariant, setActivePlanVariant] = useState<'A' | 'B' | 'C'>('A');

  const updatePreferences = (partial: Partial<UserPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...partial }));
  };

  const completeOnboarding = () => {
    setHasCompletedOnboarding(true);
  };

  const resetOnboarding = () => {
    setHasCompletedOnboarding(false);
  };

  return (
    <TripPlanContext.Provider
      value={{
        preferences,
        hasCompletedOnboarding,
        activePlanVariant,
        variants: SAMPLE_VARIANTS,
        updatePreferences,
        setActivePlanVariant,
        completeOnboarding,
        resetOnboarding,
      }}
    >
      {children}
    </TripPlanContext.Provider>
  );
};

export const useTripPlan = () => useContext(TripPlanContext);
