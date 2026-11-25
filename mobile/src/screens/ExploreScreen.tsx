import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  Platform,
  StatusBar,
  ActivityIndicator,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import * as Speech from 'expo-speech';
import { setAudioModeAsync } from 'expo-audio';
import { Colors } from '../theme/colors';
import { Typography } from '../theme/typography';
import { useTheme } from '../context/ThemeContext';
import { useTripPlan } from '../context/TripPlanContext';
import {
  SunIcon,
  MoonIcon,
  DirectionArrowIcon,
  PauseIcon,
  PlayIcon,
} from '../components/common/SvgIcons';
import { SafarMascotAvatar } from '../components/mascot/SafarMascotAvatar';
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
type FilterCategory = 'All' | 'See' | 'Eat' | 'Shop';

const CATEGORY_MAP: Record<FilterCategory, string | undefined> = {
  All: undefined,
  See: 'landmark',
  Eat: 'restaurant',
  Shop: 'market',
};

// Default coordinates for cities in Uzbekistan
const CITY_COORDINATES: Record<string, { lat: number; lon: number }> = {
  tashkent: { lat: 41.32677, lon: 69.23506 },
  samarkand: { lat: 39.655, lon: 66.97557 },
};

export const ExploreScreen: React.FC = () => {
  const { isNight, colors, toggleTheme } = useTheme();
  const { preferences } = useTripPlan();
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

  const topOffset = Math.max(insets.top, Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 44) + 8;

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
        const res = await SamoApi.getPlaces({
          destination_id: selectedDestination ? selectedDestination.id : undefined,
          category: backendCat,
          language: apiLang,
        });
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
          recenterNonce={recenterNonce}
          controlsBottomOffset={isSpeaking ? 92 : 0}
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
                bottom: isSpeaking ? 214 : 122,
                backgroundColor: isNight ? '#121215' : '#FFFFFF',
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.locateMeIcon, { color: '#2563EB' }]}>⌖</Text>
          </AnimatedPressable>
        )}
      </View>

      {/* =========================================
          2. UNIFIED TOP OVERLAY (NO OVERLAP)
      ========================================= */}
      <View pointerEvents="box-none" style={[styles.topOverlay, { top: topOffset }]}>
        {/* Top Floating Status, Theme & City Toggle */}
        <View
          style={[
            styles.topCard,
            {
              backgroundColor: isNight ? '#121215' : '#FFFFFF',
              borderColor: colors.border,
              borderWidth: 1,
            },
          ]}
        >
          <AnimatedPressable
            onPress={toggleDestination}
            activeScale={0.97}
            style={styles.weatherLeft}
          >
            <AnimatedPressable
              onPress={toggleTheme}
              style={[styles.sunIconWrapper, { backgroundColor: isNight ? '#27272A' : '#F4F4F5' }]}
            >
              {isNight ? (
                <MoonIcon size={20} color={colors.secondary} />
              ) : (
                <SunIcon size={20} color={colors.tertiary} />
              )}
            </AnimatedPressable>
            <View>
              <View style={styles.cityRow}>
                <Text style={[styles.cityTitle, { color: colors.onSurface, fontFamily: Typography.display }]}>
                  {selectedDestination?.names?.[apiLang] || selectedDestination?.names?.en || 'Tashkent'}
                </Text>
                <View style={[styles.themeTag, { backgroundColor: isNight ? '#27272A' : '#F4F4F5', borderColor: colors.border }]}>
                  <Text style={[styles.themeTagText, { color: colors.textSecondary, fontFamily: Typography.bodySemiBold }]}>
                    {destinations.length > 1 ? 'Switch City' : isNight ? 'Oy · Night' : 'Kun · Day'}
                  </Text>
                </View>
              </View>
              <Text style={[styles.weatherSubtitle, { color: colors.onSurfaceVariant, fontFamily: Typography.body }]}>
                {selectedDestination?.slug === 'samarkand' ? '24°C clear · Silk Road Oasis' : '31°C sunny · Capital City'}
              </Text>
            </View>
          </AnimatedPressable>

          <View style={styles.budgetRight}>
            <Text style={[styles.budgetAmount, { color: colors.success }]}>
              {places.length} Places Live
            </Text>
            <View style={[styles.progressBarBg, { backgroundColor: isNight ? '#27272A' : '#F4F4F5' }]}>
              <View style={[styles.progressBarFill, { width: 52, backgroundColor: colors.success }]} />
            </View>
          </View>
        </View>

        {/* Category Filter Chips Row */}
        <View style={styles.categoryRow}>
          {(['All', 'See', 'Eat', 'Shop'] as const).map((cat) => {
            const isActive = activeCategory === cat;
            return (
              <AnimatedPressable
                key={cat}
                onPress={() => setActiveCategory(cat)}
                activeScale={0.92}
                style={[
                  styles.categoryPill,
                  isActive
                    ? [styles.categoryPillActive, { backgroundColor: isNight ? '#FAFAFA' : '#09090B', borderColor: isNight ? '#FAFAFA' : '#09090B' }]
                    : [
                        styles.categoryPillInactive,
                        {
                          backgroundColor: isNight ? '#121215' : '#FFFFFF',
                          borderColor: colors.border,
                        },
                      ],
                ]}
              >
                <Text
                  style={[
                    styles.categoryText,
                    isActive
                      ? [styles.categoryTextActive, { color: isNight ? '#09090B' : '#FAFAFA' }]
                      : [styles.categoryTextInactive, { color: colors.onSurfaceVariant }],
                  ]}
                >
                  {cat}
                </Text>
              </AnimatedPressable>
            );
          })}
        </View>

        {/* Floating Route Guidance: Look Ahead */}
        {activeFocusPlace && (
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
              <SafarMascotAvatar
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
    top: 130,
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
    left: 16,
    right: 16,
    zIndex: 20,
    gap: 8,
  },
  topCard: {
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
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
    fontSize: 15,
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
  },
  categoryPill: {
    flex: 1,
    height: 34,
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
    fontSize: 12,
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

