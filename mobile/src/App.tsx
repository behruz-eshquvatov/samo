import React, { useState, useEffect } from 'react';
import { View, StyleSheet, Pressable, Text, Modal, ActivityIndicator, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { useFonts, Syne_700Bold, Syne_800ExtraBold } from '@expo-google-fonts/syne';
import {
  useFonts as useUnboundedFonts,
  Unbounded_700Bold,
  Unbounded_800ExtraBold,
} from '@expo-google-fonts/unbounded';
import {
  useFonts as useInterFonts,
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  Inter_800ExtraBold,
} from '@expo-google-fonts/inter';
import { Colors } from './theme/colors';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { TripPlanProvider, useTripPlan, BudgetCurrency } from './context/TripPlanContext';
import { convertToUsd, deriveBudgetLevel } from './services/tripPlanner';
import { LanguageScreen, LANGUAGES } from './screens/onboarding/LanguageScreen';
import { PermissionsScreen } from './screens/onboarding/PermissionsScreen';
import { InstructionScreen } from './screens/onboarding/InstructionScreen';
import { PersonalizationScreen } from './screens/onboarding/PersonalizationScreen';
import { DurationScreen } from './screens/onboarding/DurationScreen';
import { BudgetScreen } from './screens/onboarding/BudgetScreen';
import { VariantsScreen } from './screens/onboarding/VariantsScreen';
import { HotelsScreen } from './screens/onboarding/HotelsScreen';
import { ExploreScreen } from './screens/ExploreScreen';
import { RoutesScreen } from './screens/RoutesScreen';
import { PricesScreen } from './screens/PricesScreen';
import { PopularExploreScreen } from './screens/PopularExploreScreen';
import { BazaarScreen } from './screens/BazaarScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { VoiceProfilingScreen } from './screens/VoiceProfilingScreen';
import {
  ExploreMapIcon,
  CompassIcon,
  AveragePriceIcon,
  LandmarkExploreIcon,
  BazaarIcon,
  ProfileIcon,
} from './components/common/SvgIcons';
import { PlaceSummary } from './api/samoApi';
import { SafarMascotAvatar } from './components/mascot/SafarMascotAvatar';
import { AnimatedPressable } from './components/common/AnimatedPressable';
import { FadeTransition } from './components/common/FadeTransition';

type AppRoute = '/language' | '/permissions' | '/personalization' | '/duration' | '/budget' | '/variants' | '/hotels' | '/instruction' | '/chat' | '/app';
type AppTab = 'explore' | 'routes' | 'prices' | 'popular';

const TAB_PATHS: Record<AppTab, string> = {
  explore: '/app/map',
  routes: '/app/plan',
  prices: '/app/prices',
  popular: '/app/explore',
};

function getInitialTab(): AppTab {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const path = window.location.pathname;
    if (path === '/app/plan') return 'routes';
    if (path === '/app/prices') return 'prices';
    if (path === '/app/explore') return 'popular';
  }
  return 'explore';
}

function getInitialRoute(): AppRoute {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const path = window.location.pathname;
    if (path.startsWith('/app')) return '/app';
    if (['/language', '/permissions', '/personalization', '/duration', '/budget', '/variants', '/hotels', '/instruction', '/chat'].includes(path)) {
      return path as AppRoute;
    }
  }
  return '/language';
}

function MainApp() {
  const { isNight, colors } = useTheme();
  const {
    preferences,
    completeOnboarding,
    updatePreferences,
    setActivePlanVariant,
    regenerateVariants,
  } = useTripPlan();
  const insets = useSafeAreaInsets();
  const [route, setRoute] = useState<AppRoute>(getInitialRoute);
  const [selectedLangCode, setSelectedLangCode] = useState('EN');
  const [micAllowed, setMicAllowed] = useState(false);
  const [locationAllowed, setLocationAllowed] = useState(false);
  const [notificationsAllowed, setNotificationsAllowed] = useState(false);
  const [wokenByVoice, setWokenByVoice] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>(getInitialTab);
  const [focusedPlace, setFocusedPlace] = useState<PlaceSummary | null>(null);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isVoiceOverlayOpen, setIsVoiceOverlayOpen] = useState(false);

  const navigate = (nextRoute: AppRoute) => {
    setRoute(nextRoute);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const targetUrl = nextRoute === '/app' ? TAB_PATHS[activeTab] : nextRoute;
      window.history.pushState({}, '', targetUrl);
    }
  };

  const selectTab = (tab: AppTab) => {
    setActiveTab(tab);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.history.pushState({}, '', TAB_PATHS[tab]);
    }
  };

  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const onPopState = () => {
        setRoute(getInitialRoute());
        setActiveTab(getInitialTab());
      };
      window.addEventListener('popstate', onPopState);
      return () => window.removeEventListener('popstate', onPopState);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const mic = await getRecordingPermissionsAsync();
        if (mic.status === 'granted') setMicAllowed(true);
      } catch {}
      try {
        const loc = await Location.getForegroundPermissionsAsync();
        if (loc.status === 'granted') setLocationAllowed(true);
      } catch {}
      try {
        const notif = await Notifications.getPermissionsAsync();
        if (notif.status === 'granted') setNotificationsAllowed(true);
      } catch {}
    })();
  }, []);

  const requestMic = async () => {
    try {
      const { status } = await requestRecordingPermissionsAsync();
      setMicAllowed(status === 'granted');
    } catch {
      setMicAllowed(true);
    }
  };

  const requestLocation = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      setLocationAllowed(status === 'granted');
    } catch {
      setLocationAllowed(true);
    }
  };

  const requestNotifications = async () => {
    try {
      const { status } = await Notifications.requestPermissionsAsync();
      setNotificationsAllowed(status === 'granted');
    } catch {
      setNotificationsAllowed(true);
    }
  };

  const activeLang = LANGUAGES.find((l) => l.code === selectedLangCode) || LANGUAGES[1];

  const renderRouteContent = () => {
    if (route === '/language') {
    return (
      <LanguageScreen
        selectedLangCode={selectedLangCode}
        onSelectLanguage={(code) => {
          setSelectedLangCode(code);
          const lang = LANGUAGES.find((l) => l.code === code);
          if (lang) updatePreferences({ language: lang.enName });
        }}
        onContinue={() => {
          navigate('/personalization');
        }}
      />
    );
  }

  if (route === '/permissions') {
    return (
      <PermissionsScreen
        micAllowed={micAllowed}
        locationAllowed={locationAllowed}
        notificationsAllowed={notificationsAllowed}
        onRequestMic={requestMic}
        onRequestLocation={requestLocation}
        onRequestNotifications={requestNotifications}
        continueText={activeLang.continueText}
        onContinue={() => navigate('/instruction')}
      />
    );
  }

  if (route === '/personalization') {
    return (
      <PersonalizationScreen
        initialSelected={{
          categories: preferences.selectedCategories,
          places: preferences.selectedPlaceTypes,
          cities: preferences.selectedCities,
        }}
        onContinue={({ categories, places, cities }) => {
          const resolvedCities = cities.length > 0 ? cities : ['Tashkent', 'Samarkand'];
          updatePreferences({
            selectedCategories: categories,
            selectedPlaceTypes: places,
            selectedTastes: [...categories, ...places],
            selectedCities: resolvedCities,
            skipMuseums: !places.includes('museums'),
          });
          navigate('/duration');
        }}
      />
    );
  }

  if (route === '/duration') {
    return (
      <DurationScreen
        initialDays={preferences.durationDays}
        onContinue={(durationDays) => {
          const clampedDays = Math.max(1, Math.min(30, durationDays));
          updatePreferences({ durationDays: clampedDays });
          navigate('/budget');
        }}
      />
    );
  }

  if (route === '/budget') {
    return (
      <BudgetScreen
        onComplete={({ totalBudget, currency, name, originCountry }) => {
          const budgetCurrency = (['USD', 'EUR', 'UZS'].includes(currency)
            ? currency
            : 'USD') as BudgetCurrency;
          const budgetUsd = convertToUsd(totalBudget, budgetCurrency);
          const budgetLevel = deriveBudgetLevel(budgetUsd, preferences.durationDays);
          const nextPrefs = {
            totalBudget,
            budgetCurrency,
            budgetUsd,
            budgetLevel,
            ...(name ? { userName: name } : {}),
            ...(originCountry ? { originCountry } : {}),
          };
          updatePreferences(nextPrefs);
          navigate('/variants');
          void regenerateVariants(nextPrefs);
        }}
      />
    );
  }

  if (route === '/variants') {
    return (
      <VariantsScreen
        onSelectVariant={({ variantId }) => {
          setActivePlanVariant(variantId);
          navigate('/hotels');
        }}
        onRegenerate={() => {
          void regenerateVariants();
        }}
        onEditPreferences={() => navigate('/personalization')}
      />
    );
  }

  if (route === '/hotels') {
    return (
      <HotelsScreen
        onComplete={({ originCountry }) => {
          updatePreferences({ originCountry });
          completeOnboarding();
          navigate('/app');
        }}
      />
    );
  }

  if (route === '/instruction') {
    return (
      <InstructionScreen
        onStartTalking={(byVoice = false) => {
          setWokenByVoice(byVoice);
          navigate('/chat');
        }}
        onContinueToApp={() => {
          completeOnboarding();
          navigate('/app');
        }}
      />
    );
  }

  if (route === '/chat') {
    return (
      <View style={[styles.container, { backgroundColor: '#121624' }]}>
        <StatusBar style="light" />
        <VoiceProfilingScreen autoGreetAndListen={wokenByVoice} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar style={isNight ? 'light' : 'dark'} />

      {/* Screen Container with Smooth Cross-Fade Transition */}
      <View style={styles.screenContainer}>
        <FadeTransition transitionKey={activeTab} style={styles.screenFadeWrapper}>
          {activeTab === 'explore' && (
            <ExploreScreen
              onOpenProfile={() => setIsProfileModalOpen(true)}
              focusPlace={focusedPlace}
            />
          )}
          {activeTab === 'routes' && (
            <RoutesScreen onOpenProfile={() => setIsProfileModalOpen(true)} />
          )}
          {activeTab === 'prices' && (
            <PricesScreen />
          )}
          {activeTab === 'popular' && (
            <PopularExploreScreen
              onGoToLocation={(place) => {
                setFocusedPlace(place);
                selectTab('explore');
              }}
            />
          )}
        </FadeTransition>
      </View>

      {/* Persistent shadcn-styled Navigation Bar */}
      <View
        style={[
          styles.bottomNav,
          {
            backgroundColor: isNight ? '#09090B' : '#FFFFFF',
            borderTopColor: colors.border,
            height: 62 + insets.bottom,
            paddingBottom: insets.bottom + 4,
          },
        ]}
      >
        {/* Tab 1: Explore */}
        <AnimatedPressable
          onPress={() => selectTab('explore')}
          activeScale={0.88}
          style={styles.navItem}
        >
          <View
            style={[
              styles.navIconContainer,
              activeTab === 'explore' && [
                styles.navIconContainerActive,
                { backgroundColor: isNight ? '#27272A' : '#F4F4F5' },
              ],
            ]}
          >
            <ExploreMapIcon
              size={20}
              color={activeTab === 'explore' ? (isNight ? '#FAFAFA' : '#09090B') : colors.onSurfaceVariant}
            />
          </View>
          <Text
            style={[
              styles.navLabel,
              {
                color: activeTab === 'explore' ? (isNight ? '#FAFAFA' : '#09090B') : colors.onSurfaceVariant,
                fontWeight: activeTab === 'explore' ? '700' : '500',
              },
            ]}
          >
            Map
          </Text>
        </AnimatedPressable>

        {/* Tab 2: My Plan */}
        <AnimatedPressable
          onPress={() => selectTab('routes')}
          activeScale={0.88}
          style={styles.navItem}
        >
          <View
            style={[
              styles.navIconContainer,
              activeTab === 'routes' && [
                styles.navIconContainerActive,
                { backgroundColor: isNight ? '#27272A' : '#F4F4F5' },
              ],
            ]}
          >
            <CompassIcon
              size={20}
              color={activeTab === 'routes' ? (isNight ? '#FAFAFA' : '#09090B') : colors.onSurfaceVariant}
            />
          </View>
          <Text
            style={[
              styles.navLabel,
              {
                color: activeTab === 'routes' ? (isNight ? '#FAFAFA' : '#09090B') : colors.onSurfaceVariant,
                fontWeight: activeTab === 'routes' ? '700' : '500',
              },
            ]}
          >
            My Plan
          </Text>
        </AnimatedPressable>

        {/* Center Mascot Floating Orb */}
        <View style={styles.centerOrbWrapper}>
          <View
            style={[
              styles.centerOrbRing,
              {
                borderColor: colors.border,
                backgroundColor: isNight ? '#121215' : '#FFFFFF',
              },
            ]}
          >
            <SafarMascotAvatar
              persona={isNight ? 'oy' : 'kun'}
              size={50}
              emotion="happy"
              outfit="doppi"
              showBubble
              onPress={() => {
                setTimeout(() => setIsVoiceOverlayOpen(true), 400);
              }}
            />
          </View>
        </View>

        {/* Tab 3: Prices */}
        <AnimatedPressable
          onPress={() => selectTab('prices')}
          activeScale={0.88}
          style={styles.navItem}
        >
          <View
            style={[
              styles.navIconContainer,
              activeTab === 'prices' && [
                styles.navIconContainerActive,
                { backgroundColor: isNight ? '#27272A' : '#F4F4F5' },
              ],
            ]}
          >
            <AveragePriceIcon
              size={20}
              color={activeTab === 'prices' ? (isNight ? '#FAFAFA' : '#09090B') : colors.onSurfaceVariant}
            />
          </View>
          <Text
            style={[
              styles.navLabel,
              {
                color: activeTab === 'prices' ? (isNight ? '#FAFAFA' : '#09090B') : colors.onSurfaceVariant,
                fontWeight: activeTab === 'prices' ? '700' : '500',
              },
            ]}
          >
            Prices
          </Text>
        </AnimatedPressable>

        {/* Tab 4: Explore */}
        <AnimatedPressable
          onPress={() => selectTab('popular')}
          activeScale={0.88}
          style={styles.navItem}
        >
          <View
            style={[
              styles.navIconContainer,
              activeTab === 'popular' && [
                styles.navIconContainerActive,
                { backgroundColor: isNight ? '#27272A' : '#F4F4F5' },
              ],
            ]}
          >
            <LandmarkExploreIcon
              size={20}
              color={activeTab === 'popular' ? (isNight ? '#FAFAFA' : '#09090B') : colors.onSurfaceVariant}
            />
          </View>
          <Text
            style={[
              styles.navLabel,
              {
                color: activeTab === 'popular' ? (isNight ? '#FAFAFA' : '#09090B') : colors.onSurfaceVariant,
                fontWeight: activeTab === 'popular' ? '700' : '500',
              },
            ]}
          >
            Explore
          </Text>
        </AnimatedPressable>
      </View>

      {/* Profile Modal Overlay */}
      <Modal
        visible={isProfileModalOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setIsProfileModalOpen(false)}
      >
        <View style={{ flex: 1, backgroundColor: colors.background }}>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'flex-end',
              paddingHorizontal: 16,
              paddingTop: Platform.OS === 'ios' ? 16 : 24,
              paddingBottom: 8,
            }}
          >
            <AnimatedPressable
              onPress={() => setIsProfileModalOpen(false)}
              activeScale={0.9}
              style={{
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 8,
                backgroundColor: isNight ? '#27272A' : '#E4E4E7',
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: '600', color: colors.textPrimary }}>Done</Text>
            </AnimatedPressable>
          </View>
          <ProfileScreen />
        </View>
      </Modal>

      {/* Voice Assistant Modal Overlay */}
      <Modal
        visible={isVoiceOverlayOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setIsVoiceOverlayOpen(false)}
      >
        <View style={[styles.modalContainer, { backgroundColor: colors.surfaceContainerLowest }]}>
          <Pressable
            onPress={() => setIsVoiceOverlayOpen(false)}
            style={styles.closeBar}
          >
            <View style={[styles.closeBarHandle, { backgroundColor: colors.outlineVariant }]} />
          </Pressable>
          <VoiceProfilingScreen />
        </View>
      </Modal>
    </View>
  );
};

  return (
    <View style={{ flex: 1 }}>
      {renderRouteContent()}

      {/* Temporary Floating Dev Button for Debugging */}
      <Pressable
        onPress={() => {
          if (route === '/app') {
            navigate('/language');
          } else {
            completeOnboarding();
            navigate('/app');
          }
        }}
        style={[
          styles.devFloatingBtn,
          route === '/app'
            ? { bottom: 72 + insets.bottom, left: 14 }
            : { top: Math.max(insets.top, Platform.OS === 'android' ? 24 : 12) + 8, right: 14 },
        ]}
      >
        <Text style={styles.devFloatingBtnText}>
          {route === '/app' ? '⚡ Dev: Onboarding' : '⚡ Go to /app'}
        </Text>
      </Pressable>
    </View>
  );
}

export default function App() {
  const [fontsTimedOut, setFontsTimedOut] = useState(false);

  // Inject Google Fonts (Syne, Unbounded, Inter) at the root for all web routes
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const id = 'samo-cylinder-fonts';
      if (!document.getElementById(id)) {
        const link = document.createElement('link');
        link.id = id;
        link.rel = 'stylesheet';
        link.href =
          'https://fonts.googleapis.com/css2?family=Unbounded:wght@700;800;900&family=Syne:wght@700;800&family=Inter:wght@400;500;600;700;800&display=swap';
        document.head.appendChild(link);
      }
    }
  }, []);

  const [syneLoaded, syneError] = useFonts({
    Syne_700Bold,
    Syne_800ExtraBold,
  });

  const [unboundedLoaded, unboundedError] = useUnboundedFonts({
    Unbounded_700Bold,
    Unbounded_800ExtraBold,
  });

  const [interLoaded, interError] = useInterFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });

  // Safety fallback: Never freeze on loading screen if network or font fetch delays
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setFontsTimedOut(true);
    }, 2500);
    return () => clearTimeout(timer);
  }, []);

  const ready = (syneLoaded && interLoaded) || fontsTimedOut || syneError || interError;

  if (!ready) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#FFFFFF' }}>
        <ActivityIndicator size="large" color="#09090B" />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <TripPlanProvider>
          <MainApp />
        </TripPlanProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.day.bgPrimary,
  },
  screenContainer: {
    flex: 1,
  },
  screenFadeWrapper: {
    flex: 1,
  },
  bottomNav: {
    borderTopWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 8,
    zIndex: 100,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
  },
  navItem: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 56,
    minHeight: 46,
  },
  navIconContainer: {
    width: 48,
    height: 28,
    borderRadius: 999,
    justifyContent: 'center',
    alignItems: 'center',
  },
  navIconContainerActive: {},
  navLabel: {
    fontSize: 10.5,
    letterSpacing: 0.1,
    marginTop: 3,
  },
  centerOrbWrapper: {
    top: -14,
    alignItems: 'center',
  },
  centerOrbRing: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 4,
  },
  modalContainer: {
    flex: 1,
    backgroundColor: '#121624',
  },
  closeBar: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  closeBarHandle: {
    width: 40,
    height: 5,
    borderRadius: 999,
    backgroundColor: '#475569',
  },
  devFloatingBtn: {
    position: 'absolute',
    backgroundColor: '#09090B',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#3B82F6',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 999,
    zIndex: 99999,
  },
  devFloatingBtnText: {
    color: '#60A5FA',
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
});
