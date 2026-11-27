import React, { useState, useEffect, useMemo, useRef } from 'react';
import { ChevronRightIcon, ProfileIcon } from '../components/common/SvgIcons';
import Svg, { Path, Circle } from 'react-native-svg';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  Platform,
  StatusBar,
  Animated,
  ActivityIndicator,
  Linking,
  ImageBackground,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import * as Speech from 'expo-speech';
import { setAudioModeAsync } from 'expo-audio';
import { Colors } from '../theme/colors';
import { Typography } from '../theme/typography';
import { useTheme } from '../context/ThemeContext';
import { useTripPlan } from '../context/TripPlanContext';
import { useTranslation } from '../i18n/translations';
import {
  SunIcon,
  MoonIcon,
  DirectionArrowIcon,
  PauseIcon,
  PlayIcon,
} from '../components/common/SvgIcons';
import { SamoMascotAvatar } from '../components/mascot/SamoMascotAvatar';
import { AnimatedPressable } from '../components/common/AnimatedPressable';
import { LiveAudioVisualizerBars } from '../components/audio/LiveAudioVisualizerBars';
import { LocationDetailsModal } from '../components/landmarks/LocationDetailsModal';
import {
  SamoApi,
  Destination,
  PlaceSummary,
  PlaceDetail,
  PlaceCategory,
  resolveBackendLanguage,
  resolveMapLanguage,
} from '../api/samoApi';
import { NavigableMapView } from '../components/map/NavigableMapView';

const { width } = Dimensions.get('window');

// Frontend category mapping to Samo Backend place categories
type FilterCategory = 'All' | 'See' | 'Eat' | 'Shop' | 'Accommodation';

const CATEGORY_MAP: Record<FilterCategory, string | undefined> = {
  All: undefined,
  See: 'landmark',
  Eat: 'restaurant',
  Shop: 'market',
  Accommodation: 'accommodation',
};

// Default coordinates for cities in Uzbekistan
const CITY_COORDINATES: Record<string, { lat: number; lon: number }> = {
  tashkent: { lat: 41.32677, lon: 69.23506 },
  samarkand: { lat: 39.655, lon: 66.97557 },
};

interface ExploreScreenProps {
  onOpenProfile?: () => void;
  focusPlace?: PlaceSummary | null;
  routeStops?: { lat: number; lon: number; name?: string }[];
}

export const ExploreScreen: React.FC<ExploreScreenProps> = ({ onOpenProfile, focusPlace, routeStops }) => {
  const { t } = useTranslation();
  const { isNight, colors, toggleTheme } = useTheme();
  const { preferences } = useTripPlan();
  const [isLookAheadDismissed, setIsLookAheadDismissed] = useState(false);
  useEffect(() => {
    if (focusPlace) {
      setSelectedLandmarkId(focusPlace.place_id);
      setIsLookAheadDismissed(false);
    }
  }, [focusPlace]);
  const apiLang = resolveBackendLanguage(preferences.language);
  const mapLang = resolveMapLanguage(preferences.language);
  const insets = useSafeAreaInsets();
  const [activeCategory, setActiveCategory] = useState<FilterCategory>('All');
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null);

  // Active Voice Narration State (Only visible when actually talking)
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [activeStoryPlace, setActiveStoryPlace] = useState<PlaceSummary | null>(null);
  const [activeStoryDetail, setActiveStoryDetail] = useState<PlaceDetail | null>(null);
  const [storyElapsedSec, setStoryElapsedSec] = useState(0);
  const [storyTotalSec, setStoryTotalSec] = useState(0);
  const activeNarrationTextRef = useRef<string>('');
  const speechSessionRef = useRef<number>(0);

  // User Live GPS Location State
  const [userLocation, setUserLocation] = useState<{ lat: number; lon: number } | null>(null);
  const [recenterNonce, setRecenterNonce] = useState(0);

  // API State
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [selectedDestination, setSelectedDestination] = useState<Destination | null>(null);
  const [places, setPlaces] = useState<PlaceSummary[]>([]);
  const [categories, setCategories] = useState<PlaceCategory[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const topOffset =
    Platform.OS === 'web'
      ? 12
      : Math.max(insets.top, Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 44) + 8;

  // Watch user's current GPS location on the map
  useEffect(() => {
    let isMounted = true;
    let subscription: Location.LocationSubscription | null = null;

    async function initLocation() {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') return;

        const current = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        if (isMounted) {
          setUserLocation({
            lat: current.coords.latitude,
            lon: current.coords.longitude,
          });
        }

        subscription = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.Balanced,
            distanceInterval: 10,
            timeInterval: 5000,
          },
          (loc) => {
            if (isMounted) {
              setUserLocation({
                lat: loc.coords.latitude,
                lon: loc.coords.longitude,
              });
            }
          }
        );
      } catch (err) {
        console.warn('Location tracking unavailable:', err);
      }
    }

    initLocation();

    return () => {
      isMounted = false;
      if (subscription) {
        subscription.remove();
      }
      Speech.stop().catch(() => {});
    };
  }, []);

  // Load destinations and initial places
  useEffect(() => {
    let isMounted = true;
    async function loadInitialData() {
      try {
        setIsLoading(true);
        const [dests, cats] = await Promise.all([
          SamoApi.getDestinations(),
          SamoApi.getCategories(),
        ]);
        if (!isMounted) return;
        setDestinations(dests);
        setCategories(cats);

        // Default to Tashkent or first destination
        const initialDest = dests.find((d: Destination) => d.slug === 'tashkent') || dests[0] || null;
        setSelectedDestination(initialDest);

        const initialPlaces = await SamoApi.getPlaces({
          destination_id: initialDest ? initialDest.id : undefined,
          language: apiLang,
        });
        if (isMounted) {
          setPlaces(initialPlaces);
        }
      } catch (err) {
        console.warn('Failed to load initial places:', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }
    loadInitialData();
    return () => {
      isMounted = false;
    };
  }, []);

  // Fetch places when destination or category changes
  useEffect(() => {
    let isMounted = true;
    async function fetchFilteredPlaces() {
      try {
        setIsLoading(true);
        const backendCat = CATEGORY_MAP[activeCategory];
        let res: PlaceSummary[] = [];
        if (activeCategory === 'Accommodation') {
          res = await SamoApi.getStays({
            destination_id: selectedDestination ? selectedDestination.id : undefined,
            limit: 100,
          });
        } else {
          res = await SamoApi.getPlaces({
            destination_id: selectedDestination ? selectedDestination.id : undefined,
            category: backendCat,
            language: apiLang,
          });
          if (activeCategory === 'All') {
            const stays = await SamoApi.getStays({
              destination_id: selectedDestination ? selectedDestination.id : undefined,
              limit: 100,
            });
            res = [...res, ...stays.filter((s) => s.lat != null && s.lon != null)];
          }
        }
        if (isMounted) {
          setPlaces(res);
        }
      } catch (err) {
        console.warn('Failed to filter places:', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    if (selectedDestination) {
      fetchFilteredPlaces();
    }
    return () => {
      isMounted = false;
    };
  }, [selectedDestination, activeCategory, apiLang]);

  // Center coordinate for the map
  const mapCenter = useMemo(() => {
    if (selectedLandmarkId) {
      const p = places.find((item) => item.place_id === selectedLandmarkId);
      if (p) return p.coordinates;
    }
    const slug = selectedDestination?.slug || 'tashkent';
    return CITY_COORDINATES[slug] || { lat: 41.32677, lon: 69.23506 };
  }, [selectedDestination, selectedLandmarkId, places]);

  // Find featured landmark for the live guidance card and audio sheet
  const activeFocusPlace = useMemo(() => {
    if (selectedLandmarkId) {
      const found = places.find((p) => p.place_id === selectedLandmarkId);
      if (found) return found;
    }
    if (places.length === 0) return null;
    return places.find((p) => p.category === 'landmark' || p.category === 'religious_site') || places[0];
  }, [places, selectedLandmarkId]);

  const toggleDestination = () => {
    if (!destinations.length) return;
    const currentIndex = destinations.findIndex((d) => d.id === selectedDestination?.id);
    const nextIndex = (currentIndex + 1) % destinations.length;
    setSelectedDestination(destinations[nextIndex]);
    setSelectedLandmarkId(null);
  };

  const speakText = async (text: string, sessionId: number) => {
    try {
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      }).catch(() => {});

      await Speech.stop().catch(() => {});
      if (speechSessionRef.current !== sessionId) return;

      Speech.speak(text, {
        language: 'en-US',
        rate: 0.96,
        pitch: 1.0,
        onDone: () => {
          if (speechSessionRef.current === sessionId) {
            setIsSpeaking(false);
            setIsPaused(false);
            setStoryElapsedSec(0);
          }
        },
        onError: () => {
          if (speechSessionRef.current === sessionId) {
            setIsSpeaking(false);
            setIsPaused(false);
          }
        },
      });
    } catch (e) {
      console.warn('Speech playback failed:', e);
    }
  };

  // Trigger voice narration for a place using real backend API data
  const startVoiceNarration = async (place: PlaceSummary) => {
    const sessionId = ++speechSessionRef.current;
    setActiveStoryPlace(place);
    setActiveStoryDetail(null);
    setIsSpeaking(true);
    setIsPaused(false);
    setStoryElapsedSec(0);

    const cityName = selectedDestination?.names?.en || 'Uzbekistan';
    const categoryLabel = place.category.replace('_', ' ');
    let narrationText = `Welcome to ${place.name}, a ${categoryLabel} in ${cityName}.`;
    activeNarrationTextRef.current = narrationText;

    // Initial estimation
    const initialWords = narrationText.split(/\s+/).filter(Boolean).length;
    setStoryTotalSec(Math.max(8, Math.round(initialWords / 2.3)));

    try {
      const detail = await SamoApi.getPlaceDetail(place.place_id, apiLang);
      if (speechSessionRef.current !== sessionId) return;

      if (detail) {
        setActiveStoryDetail(detail);
        if (detail.description) {
          narrationText = `${detail.name}. ${detail.description}`;
          if (detail.opening_hours?.opens_at && detail.opening_hours?.closes_at) {
            narrationText += ` Open from ${detail.opening_hours.opens_at.slice(0, 5)} to ${detail.opening_hours.closes_at.slice(0, 5)}.`;
          }
          activeNarrationTextRef.current = narrationText;
        }
      }
    } catch (e) {
      // Fallback gracefully to summary narrationText
    }

    if (speechSessionRef.current !== sessionId) return;
    const words = activeNarrationTextRef.current.split(/\s+/).filter(Boolean).length;
    setStoryTotalSec(Math.max(8, Math.round(words / 2.3)));
    speakText(activeNarrationTextRef.current, sessionId);
  };

  const togglePauseNarration = async () => {
    if (!isSpeaking) return;
    if (!isPaused) {
      setIsPaused(true);
      if (Platform.OS === 'android') {
        await Speech.stop().catch(() => {});
      } else {
        await Speech.pause().catch(() => {});
      }
    } else {
      setIsPaused(false);
      if (Platform.OS === 'android') {
        const sessionId = ++speechSessionRef.current;
        speakText(activeNarrationTextRef.current, sessionId);
      } else {
        await Speech.resume().catch(() => {});
      }
    }
  };

  const stopVoiceNarration = () => {
    speechSessionRef.current += 1;
    Speech.stop().catch(() => {});
    setIsSpeaking(false);
    setIsPaused(false);
    setStoryElapsedSec(0);
    setActiveStoryPlace(null);
    setActiveStoryDetail(null);
    activeNarrationTextRef.current = '';
  };

  // Live second-by-second countdown for talking duration
  useEffect(() => {
    let timer: any = null;
    if (isSpeaking && !isPaused) {
      timer = setInterval(() => {
        setStoryElapsedSec((prev) => (prev + 1 < storyTotalSec ? prev + 1 : prev));
      }, 1000);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [isSpeaking, isPaused, storyTotalSec]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const handleOpenNavigation = (lat: number, lon: number, name: string) => {
    // Open in Yandex Maps or Google Maps
    const yandexUrl = `yandexmaps://maps.yandex.ru/?pt=${lon},${lat}&z=16&l=map`;
    const googleUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`;

    Linking.canOpenURL(yandexUrl)
      .then((supported) => {
        if (supported) {
          return Linking.openURL(yandexUrl);
        } else {
          return Linking.openURL(googleUrl);
        }
      })
      .catch(() => Linking.openURL(googleUrl));
  };

  const [isCityMenuOpen, setIsCityMenuOpen] = useState(false);
  const [isPlacesMenuOpen, setIsPlacesMenuOpen] = useState(false);
  const placesFilterAnim = useState(() => new Animated.Value(0))[0];

  useEffect(() => {
    if (isPlacesMenuOpen) {
      placesFilterAnim.setValue(0);
      Animated.spring(placesFilterAnim, {
        toValue: 1,
        useNativeDriver: false,
        tension: 65,
        friction: 9,
      }).start();
    }
  }, [isPlacesMenuOpen, placesFilterAnim]);

  const CITY_IMAGES: Record<string, string> = {
    tashkent: 'https://images.unsplash.com/photo-1622547748225-3fc4abd2cca0?w=600&q=80',
    samarkand: 'https://images.unsplash.com/photo-1596484552834-6a58f850e0a1?w=600&q=80',
    bukhara: 'https://images.unsplash.com/photo-1580674285054-bed31e145f59?w=600&q=80',
    khiva: 'https://images.unsplash.com/photo-1600100397608-f010e423b971?w=600&q=80',
  };

  const cityName =
    selectedDestination?.names?.[apiLang] || selectedDestination?.names?.en || 'Tashkent';

  const selectCityByName = (slug: string) => {
    setIsCityMenuOpen(false);
    const found = destinations.find((d) => d.slug === slug);
    if (found) {
      setSelectedDestination(found);
    } else {
      toggleDestination();
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* =========================================
          1. FULL INTERACTIVE & NAVIGABLE MAP CANVAS
      ========================================= */}
      <View style={styles.mapArea}>
        <NavigableMapView
          places={places}
          selectedPlaceId={selectedLandmarkId}
          centerCoordinates={mapCenter}
          userLocation={userLocation}
          routeStops={routeStops}
          recenterNonce={recenterNonce}
          controlsBottomOffset={isSpeaking ? 120 : 24}
          mapLanguage={mapLang}
          isNight={isNight}
          onSelectPlace={(placeId: string) => {
            setSelectedLandmarkId(placeId);
            const found = places.find((p) => p.place_id === placeId);
            if (found) {
              startVoiceNarration(found);
            }
          }}
        />

        {/* Loading overlay badge */}
        {isLoading && (
          <View style={styles.loadingOverlay}>
            <ActivityIndicator size="small" color="#FFFFFF" />
            <Text style={styles.loadingText}>Updating places...</Text>
          </View>
        )}

        {/* Recenter to User's Current GPS Location Button (stacked cleanly above MapLibre controls) */}
        {userLocation && (
          <AnimatedPressable
            onPress={() => setRecenterNonce((n) => n + 1)}
            activeScale={0.9}
            style={[
              styles.locateMeBtn,
              {
                bottom: isSpeaking ? 242 : 146,
                backgroundColor: isNight ? '#121215' : '#FFFFFF',
                borderColor: colors.border,
              },
            ]}
          >
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
              <Path
                d="M12 2v3m0 14v3M2 12h3m14 0h3"
                stroke="#2563EB"
                strokeWidth={2}
                strokeLinecap="round"
              />
              <Circle cx="12" cy="12" r="6" stroke="#2563EB" strokeWidth={2} />
              <Circle cx="12" cy="12" r="2.2" fill="#2563EB" />
            </Svg>
          </AnimatedPressable>
        )}
      </View>

      {/* =========================================
          2. UNIFIED TOP OVERLAY (NO OVERLAP)
      ========================================= */}
      <View pointerEvents="box-none" style={[styles.topOverlay, { top: 0 }]}>
        {/* Top Floating Status & City Selector */}
        <View style={{ position: 'relative', zIndex: 30 }}>
          <View
            style={[
              styles.topCard,
              { paddingTop: topOffset },
              {
                backgroundColor: isNight ? '#121215' : '#FFFFFF',
                borderColor: colors.border,
                borderWidth: 1,
              },
            ]}
          >
          <AnimatedPressable
            onPress={() => {
              setIsPlacesMenuOpen(false);
              setIsCityMenuOpen((prev) => !prev);
            }}
            activeScale={0.97}
            style={styles.weatherLeft}
          >
            <View style={styles.cityRow}>
              <Text style={[styles.cityTitle, { color: colors.onSurface, fontFamily: Typography.display }]}>
                {cityName}
              </Text>
              <View style={{ marginLeft: 4, transform: [{ rotate: isCityMenuOpen ? '-90deg' : '90deg' }] }}>
                <ChevronRightIcon size={18} color={colors.onSurface} />
              </View>
            </View>
          </AnimatedPressable>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <AnimatedPressable
              onPress={() => {
                setIsCityMenuOpen(false);
                setIsPlacesMenuOpen((prev) => !prev);
              }}
              activeScale={0.95}
              style={{
                padding: 6,
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M3 4h18l-7 8.5V19l-4 2v-8.5L3 4z"
                  fill={colors.onSurface}
                />
              </Svg>
            </AnimatedPressable>

            {onOpenProfile && (
              <AnimatedPressable
                onPress={onOpenProfile}
                activeScale={0.92}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  backgroundColor: isNight ? '#27272A' : '#F4F4F5',
                  justifyContent: 'center',
                  alignItems: 'center',
                  marginLeft: 2,
                }}
              >
                <ProfileIcon size={18} color={colors.onSurface} />
              </AnimatedPressable>
            )}
          </View>
        </View>

        {/* City Dropdown Menu */}
        {isCityMenuOpen && (
          <View
            style={{
              position: 'absolute',
              top: '100%',
              left: 0,
              right: 0,
              zIndex: 30,
              backgroundColor: isNight ? '#121215' : '#FFFFFF',
              borderColor: colors.border,
              borderWidth: 1,
              paddingVertical: 12,
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                justifyContent: 'center',
                paddingHorizontal: 14,
                gap: 10,
              }}
            >
              {(destinations.length > 0
                ? destinations
                    .filter((d) => d.slug !== 'khiva' && d.slug !== 'bukhara')
                    .map((d) => ({
                      slug: d.slug,
                      label: d.names?.[apiLang] || d.names?.en || d.slug,
                    }))
                : [
                    { slug: 'tashkent', label: 'Tashkent' },
                    { slug: 'samarkand', label: 'Samarkand' },
                  ]
              ).map((city) => {
                const isSelected = (selectedDestination?.slug || 'tashkent') === city.slug;
                return (
                  <AnimatedPressable
                    key={city.slug}
                    onPress={() => selectCityByName(city.slug)}
                    activeScale={0.96}
                    style={{
                      width: '48%',
                      height: 92,
                      borderRadius: 16,
                      overflow: 'hidden',
                      borderWidth: isSelected ? 2 : 0,
                      borderColor: '#FFFFFF',
                    }}
                  >
                    <ImageBackground
                      source={{ uri: CITY_IMAGES[city.slug] || CITY_IMAGES.tashkent }}
                      style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}
                      resizeMode="cover"
                    >
                      <View
                        style={{
                          ...StyleSheet.absoluteFillObject,
                          backgroundColor: isSelected ? 'rgba(0,0,0,0.32)' : 'rgba(0,0,0,0.48)',
                        }}
                      />
                      <Text
                        style={{
                          color: '#FFFFFF',
                          fontSize: 17,
                          fontWeight: '800',
                          fontFamily: Typography.display,
                          textAlign: 'center',
                          paddingHorizontal: 8,
                        }}
                      >
                        {city.label}
                      </Text>
                    </ImageBackground>
                  </AnimatedPressable>
                );
              })}
            </View>
          </View>
        )}

        {/* Filter Category Dropdown Menu */}
        {isPlacesMenuOpen && (
          <Animated.View
            style={{
              position: 'absolute',
              top: '100%',
              left: 0,
              right: 0,
              zIndex: 30,
              backgroundColor: isNight ? '#121215' : '#FFFFFF',
              borderColor: colors.border,
              borderWidth: 1,
              paddingVertical: 12,
              opacity: placesFilterAnim,
              transform: [
                {
                  translateY: placesFilterAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-12, 0],
                  }),
                },
                {
                  scale: placesFilterAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.96, 1],
                  }),
                },
              ],
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                justifyContent: 'center',
                paddingHorizontal: 14,
                gap: 10,
              }}
            >
              {(
                [
                  {
                    key: 'All',
                    label: t('explore.all'),
                    image: 'https://images.unsplash.com/photo-1596484552834-6a58f850e0a1?w=600&q=80',
                  },
                  {
                    key: 'See',
                    label: t('explore.see'),
                    image: 'https://images.unsplash.com/photo-1580674285054-bed31e145f59?w=600&q=80',
                  },
                  {
                    key: 'Eat',
                    label: t('explore.eat'),
                    image: 'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=600&q=80',
                  },
                  {
                    key: 'Shop',
                    label: t('explore.shop'),
                    image: 'https://images.unsplash.com/photo-1555529669-e69e7aa0ba9a?w=600&q=80',
                  },
                  {
                    key: 'Accommodation',
                    label: t('explore.accommodation'),
                    image: 'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=600&q=80',
                  },
                ] as const
              ).map((cat) => {
                const isSelected = activeCategory === cat.key;
                return (
                  <AnimatedPressable
                    key={cat.key}
                    onPress={() => {
                      setActiveCategory(cat.key);
                      setIsPlacesMenuOpen(false);
                    }}
                    activeScale={0.96}
                    style={{
                      width: '48%',
                      height: 92,
                      borderRadius: 16,
                      overflow: 'hidden',
                      borderWidth: isSelected ? 2 : 0,
                      borderColor: '#FFFFFF',
                    }}
                  >
                    <ImageBackground
                      source={{ uri: cat.image }}
                      style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}
                      resizeMode="cover"
                    >
                      <View
                        style={{
                          position: 'absolute',
                          top: 0,
                          left: 0,
                          right: 0,
                          bottom: 0,
                          backgroundColor: isSelected ? 'rgba(0,0,0,0.45)' : 'rgba(0,0,0,0.60)',
                        }}
                      />
                      <Text
                        numberOfLines={2}
                        style={{
                          color: '#FFFFFF',
                          fontSize: 15,
                          fontWeight: '800',
                          fontFamily: Typography.display,
                          textAlign: 'center',
                          paddingHorizontal: 10,
                        }}
                      >
                        {cat.label}
                      </Text>
                    </ImageBackground>
                  </AnimatedPressable>
                );
              })}
            </View>
          </Animated.View>
        )}
        </View>

        {/* Floating Route Guidance: Look Ahead */}
        {activeFocusPlace && !isLookAheadDismissed && (
          <View style={[styles.lookAheadCard, { backgroundColor: colors.bgSurface, borderColor: colors.border }]}>
            <AnimatedPressable
              onPress={() => setSelectedLandmarkId(activeFocusPlace.place_id)}
              activeScale={0.97}
              style={styles.lookAheadMain}
            >
              <View style={[styles.directionArrowCircle, { backgroundColor: isNight ? '#253252' : '#E8F5F7' }]}>
                <DirectionArrowIcon size={20} color={colors.brandSecondary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.lookAheadTitle, { color: colors.textPrimary, fontFamily: Typography.bodyBold }]} numberOfLines={1}>
                  {activeFocusPlace.name}
                </Text>
                <Text style={[styles.lookAheadSubtitle, { color: colors.textSecondary, fontFamily: Typography.body }]} numberOfLines={1}>
                  {activeFocusPlace.category.replace('_', ' ').toUpperCase()} · Tap to inspect
                </Text>
              </View>
            </AnimatedPressable>

            {/* Quick Listen Button */}
            <AnimatedPressable
              onPress={() => {
                if (isSpeaking && activeStoryPlace?.place_id === activeFocusPlace.place_id) {
                  togglePauseNarration();
                } else {
                  startVoiceNarration(activeFocusPlace);
                }
              }}
              activeScale={0.92}
              style={[
                styles.listenPillBtn,
                {
                  backgroundColor:
                    isSpeaking && activeStoryPlace?.place_id === activeFocusPlace.place_id
                      ? colors.brandSecondary
                      : colors.primary,
                },
              ]}
            >
              <Text
                style={[
                  styles.listenPillText,
                  {
                    color:
                      isSpeaking && activeStoryPlace?.place_id === activeFocusPlace.place_id
                        ? '#FFFFFF'
                        : colors.onPrimary,
                    fontFamily: Typography.bodyBold,
                  },
                ]}
              >
                {isSpeaking && activeStoryPlace?.place_id === activeFocusPlace.place_id
                  ? isPaused
                    ? '▶ Resume'
                    : '❚❚ Talking'
                  : '▶ Listen'}
              </Text>
            </AnimatedPressable>

            {/* Close / Dismiss Button */}
            <AnimatedPressable
              onPress={() => setIsLookAheadDismissed(true)}
              activeScale={0.9}
              style={{
                width: 28,
                height: 28,
                borderRadius: 14,
                alignItems: 'center',
                justifyContent: 'center',
                marginLeft: 6,
                backgroundColor: isNight ? '#27272A' : '#F4F4F5',
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textSecondary }}>✕</Text>
            </AnimatedPressable>
          </View>
        )}
      </View>

      {/* =========================================
          4. GPS AUDIO GUIDE BOTTOM SHEET (ONLY VISIBLE WHEN ACTUALLY TALKING)
      ========================================= */}
      {isSpeaking && activeStoryPlace && (
        <View
          style={[
            styles.audioSheet,
            {
              backgroundColor: isNight ? '#121215' : '#FFFFFF',
              borderColor: colors.border,
              borderWidth: 1,
            },
          ]}
        >
          <AnimatedPressable
            onPress={() => {
              setSelectedLandmarkId(activeStoryPlace.place_id);
            }}
            activeScale={0.97}
            style={styles.audioLeft}
          >
            {/* Clickable Mascot without ring looped animation */}
            <View style={{ alignItems: 'center', justifyContent: 'center' }}>
              <SamoMascotAvatar
                persona={isNight ? 'oy' : 'kun'}
                emotion={isPaused ? 'idle' : 'listening'}
                size={46}
                outfit="doppi"
              />
            </View>
            <View style={styles.audioTextGroup}>
              <Text style={[styles.audioTag, { color: colors.brandSecondary, fontFamily: Typography.bodyBold }]}>
                SAMO IS TELLING A STORY · TAP DETAILS
              </Text>
              <Text style={[styles.audioStoryTitle, { color: colors.textPrimary, fontFamily: Typography.displayBold }]} numberOfLines={1}>
                {activeStoryDetail?.name || activeStoryPlace.name}
              </Text>
              {/* Live Animated Audio Waveform Visualizer */}
              <View style={styles.waveformContainer}>
                <LiveAudioVisualizerBars
                  isPlaying={!isPaused}
                  barCount={10}
                  color={colors.brandSecondary}
                  maxHeight={16}
                />
                <Text style={[styles.audioTime, { color: colors.textSecondary, fontFamily: Typography.bodyMedium }]}>
                  {formatTime(storyElapsedSec)} / {formatTime(storyTotalSec)}
                </Text>
              </View>
            </View>
          </AnimatedPressable>

          <View style={styles.audioRightControls}>
            <AnimatedPressable
              onPress={togglePauseNarration}
              activeScale={0.9}
              style={[styles.pauseCircleBtn, { backgroundColor: colors.primary }]}
            >
              {!isPaused ? (
                <PauseIcon size={16} color={colors.onPrimary} />
              ) : (
                <PlayIcon size={16} color={colors.onPrimary} />
              )}
            </AnimatedPressable>

            <AnimatedPressable
              onPress={stopVoiceNarration}
              activeScale={0.9}
              style={[styles.closeVoiceBtn, { backgroundColor: isNight ? '#27272A' : '#F4F4F5' }]}
            >
              <Text style={[styles.closeVoiceText, { color: colors.textSecondary }]}>✕</Text>
            </AnimatedPressable>
          </View>
        </View>
      )}

      {/* =========================================
          5. LOCATION & BUILDING DETAILS MODAL / PAGE
      ========================================= */}
      <LocationDetailsModal
        visible={!!selectedLandmarkId}
        landmarkId={selectedLandmarkId}
        placeSummary={places.find((p) => p.place_id === selectedLandmarkId) || null}
        cityName={selectedDestination?.names?.[apiLang] || selectedDestination?.names?.en || 'Uzbekistan'}
        language={preferences.language}
        onClose={() => setSelectedLandmarkId(null)}
        onStartDirections={(landmark) => {
          const matchedPlace = places.find((p) => p.place_id === landmark.id || p.name === landmark.name);
          if (matchedPlace) {
            handleOpenNavigation(matchedPlace.coordinates.lat, matchedPlace.coordinates.lon, matchedPlace.name);
          } else if (landmark.coordinates) {
            handleOpenNavigation(landmark.coordinates.lat, landmark.coordinates.lon, landmark.name);
          } else {
            handleOpenNavigation(41.32677, 69.23506, landmark.name);
          }
          setSelectedLandmarkId(null);
        }}
        onAskSamo={(landmark) => {
          setSelectedLandmarkId(null);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.day.bgPrimary,
  },

  // Loading overlay
  loadingOverlay: {
    position: 'absolute',
    bottom: 24,
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.7)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    zIndex: 30,
  },
  loadingText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },

  // Top Status Card (shadcn style)
  topOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 20,
    gap: 8,
  },
  topCard: {
    borderRadius: 0,
    paddingHorizontal: 18,
    paddingVertical: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  weatherLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  cityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  themeTag: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
    borderWidth: 1,
  },
  themeTagText: {
    fontSize: 9.5,
    fontWeight: '600',
  },
  sunIconWrapper: {
    width: 36,
    height: 36,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cityTitle: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  weatherSubtitle: {
    fontSize: 11,
    marginTop: 1,
  },
  budgetRight: {
    alignItems: 'flex-end',
  },
  budgetAmount: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  progressBarBg: {
    width: 64,
    height: 4,
    borderRadius: 2,
    marginTop: 5,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 2,
  },

  // Category Filter Row
  categoryRow: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
  },
  categoryPill: {
    flex: 1,
    height: 44,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
  },
  categoryPillActive: {},
  categoryPillInactive: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1,
  },
  categoryText: {
    fontSize: 14,
  },
  categoryTextActive: {
    fontWeight: '600',
  },
  categoryTextInactive: {
    fontWeight: '500',
  },

  // Map Canvas Area
  mapArea: {
    flex: 1,
    position: 'relative',
  },

  // Look Ahead Guidance Card
  lookAheadCard: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 3,
  },
  locateMeBtn: {
    position: 'absolute',
    right: 10,
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 5,
    zIndex: 25,
  },
  locateMeIcon: {
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 22,
  },
  directionArrowCircle: {
    width: 28,
    height: 28,
    borderRadius: 6,
    backgroundColor: '#F4F4F5',
    justifyContent: 'center',
    alignItems: 'center',
  },
  lookAheadTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  lookAheadSubtitle: {
    fontSize: 11,
    marginTop: 1,
  },
  lookAheadMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  listenPillBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listenPillText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },

  // Audio Sheet
  audioSheet: {
    position: 'absolute',
    bottom: 20,
    left: 16,
    right: 16,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 4,
    zIndex: 30,
  },
  audioLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  audioTextGroup: {
    flex: 1,
  },
  audioTag: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  audioStoryTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginTop: 1,
  },
  waveformContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 4,
  },
  audioTime: {
    fontSize: 11,
    marginLeft: 6,
  },
  audioRightControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 10,
  },
  pauseCircleBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeVoiceBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeVoiceText: {
    fontSize: 12,
    fontWeight: '700',
  },
});

