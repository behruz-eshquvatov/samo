import React, { useState, useEffect, useMemo } from 'react';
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
import { Colors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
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
import { SamoApi, Destination, PlaceSummary, PlaceDetail, PlaceCategory } from '../api/samoApi';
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

  // API State
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [selectedDestination, setSelectedDestination] = useState<Destination | null>(null);
  const [places, setPlaces] = useState<PlaceSummary[]>([]);
  const [categories, setCategories] = useState<PlaceCategory[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const topOffset = Math.max(insets.top, Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 44) + 8;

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
  }, [selectedDestination, activeCategory]);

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

  // Trigger voice narration for a place using real backend API data
  const startVoiceNarration = async (place: PlaceSummary) => {
    setActiveStoryPlace(place);
    setIsSpeaking(true);
    setIsPaused(false);
    setStoryElapsedSec(0);

    // Initial estimation: travel duration or 105s default
    let totalSec = place.travel_duration_s ? Math.max(45, Math.min(300, place.travel_duration_s)) : 105;
    setStoryTotalSec(totalSec);

    try {
      const detail = await SamoApi.getPlaceDetail(place.place_id);
      if (detail) {
        setActiveStoryDetail(detail);
        if (detail.description) {
          const words = detail.description.split(/\s+/).filter(Boolean).length;
          const calculatedSec = Math.max(40, Math.min(240, Math.round(words * 2.2 + 25)));
          setStoryTotalSec(calculatedSec);
        }
      }
    } catch (e) {
      // Fallback gracefully
    }
  };

  const stopVoiceNarration = () => {
    setIsSpeaking(false);
    setIsPaused(false);
    setStoryElapsedSec(0);
    setActiveStoryPlace(null);
    setActiveStoryDetail(null);
  };

  // Live second-by-second countdown for talking duration
  useEffect(() => {
    let timer: any = null;
    if (isSpeaking && !isPaused) {
      timer = setInterval(() => {
        setStoryElapsedSec((prev) => {
          if (prev + 1 >= storyTotalSec) {
            setIsSpeaking(false);
            setIsPaused(false);
            return 0;
          }
          return prev + 1;
        });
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
          1. TOP FLOATING STATUS, THEME & CITY TOGGLE
      ========================================= */}
      <View
        style={[
          styles.topCard,
          {
            top: topOffset,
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
              <Text style={[styles.cityTitle, { color: colors.onSurface }]}>
                {selectedDestination?.names?.en || 'Tashkent'}
              </Text>
              <View style={[styles.themeTag, { backgroundColor: isNight ? '#27272A' : '#F4F4F5', borderColor: colors.border }]}>
                <Text style={[styles.themeTagText, { color: colors.textSecondary }]}>
                  {destinations.length > 1 ? 'Switch City' : isNight ? 'Oy · Night' : 'Kun · Day'}
                </Text>
              </View>
            </View>
            <Text style={[styles.weatherSubtitle, { color: colors.onSurfaceVariant }]}>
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

      {/* =========================================
          2. CATEGORY FILTER CHIPS ROW
      ========================================= */}
      <View style={[styles.categoryRow, { top: topOffset + 68 }]}>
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

      {/* =========================================
          3. FULL INTERACTIVE & NAVIGABLE MAP CANVAS
      ========================================= */}
      <View style={styles.mapArea}>
        <NavigableMapView
          places={places}
          selectedPlaceId={selectedLandmarkId}
          centerCoordinates={mapCenter}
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

        {/* Floating Route Guidance: Look Ahead */}
        {activeFocusPlace && (
          <View style={[styles.lookAheadCard, { backgroundColor: colors.bgSurface }]}>
            <AnimatedPressable
              onPress={() => setSelectedLandmarkId(activeFocusPlace.place_id)}
              activeScale={0.97}
              style={styles.lookAheadMain}
            >
              <View style={[styles.directionArrowCircle, { backgroundColor: isNight ? '#253252' : '#E8F5F7' }]}>
                <DirectionArrowIcon size={20} color={colors.brandSecondary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.lookAheadTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                  {activeFocusPlace.name}
                </Text>
                <Text style={[styles.lookAheadSubtitle, { color: colors.textSecondary }]} numberOfLines={1}>
                  {activeFocusPlace.category.toUpperCase()} · Tap to inspect details
                </Text>
              </View>
            </AnimatedPressable>

            {/* Quick Listen Button */}
            <AnimatedPressable
              onPress={() => {
                if (isSpeaking && activeStoryPlace?.place_id === activeFocusPlace.place_id) {
                  setIsPaused(!isPaused);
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
                      : colors.brandPrimary,
                },
              ]}
            >
              <Text style={styles.listenPillText}>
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
              <Text style={[styles.audioTag, { color: colors.brandSecondary }]}>
                SAMO IS TELLING A STORY · TAP DETAILS
              </Text>
              <Text style={[styles.audioStoryTitle, { color: colors.textPrimary }]} numberOfLines={1}>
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
                <Text style={[styles.audioTime, { color: colors.textSecondary }]}>
                  {formatTime(storyElapsedSec)} / {formatTime(storyTotalSec)}
                </Text>
              </View>
            </View>
          </AnimatedPressable>

          <View style={styles.audioRightControls}>
            <AnimatedPressable
              onPress={() => setIsPaused(!isPaused)}
              activeScale={0.9}
              style={[styles.pauseCircleBtn, { backgroundColor: colors.brandPrimary }]}
            >
              {!isPaused ? (
                <PauseIcon size={16} color="#FFFFFF" />
              ) : (
                <PlayIcon size={16} color="#FFFFFF" />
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
        onClose={() => setSelectedLandmarkId(null)}
        onStartDirections={(landmark) => {
          const matchedPlace = places.find((p) => p.place_id === landmark.id || p.name === landmark.name);
          if (matchedPlace) {
            handleOpenNavigation(matchedPlace.coordinates.lat, matchedPlace.coordinates.lon, matchedPlace.name);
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
  topCard: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 20,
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
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 20,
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
    position: 'absolute',
    top: 130,
    left: 16,
    right: 16,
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
    zIndex: 10,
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

