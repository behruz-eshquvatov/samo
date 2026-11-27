import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  SafeAreaView,
  StatusBar,
  Platform,
  StyleSheet,
  ScrollView,
  Image,
  ImageBackground,
  Dimensions,
  Linking,
} from 'react-native';
import * as Location from 'expo-location';
import { useTheme } from '../../context/ThemeContext';
import { useTranslation } from '../../i18n/translations';
import { Typography } from '../../theme/typography';
import { AnimatedPressable } from '../../components/common/AnimatedPressable';
import { ProfileIcon } from '../../components/common/SvgIcons';
import { SamoApi } from '../../api/samoApi';
import Svg, { Path } from 'react-native-svg';
import { FadeTransition } from '../../components/common/FadeTransition';
import { LocationDetailsModal } from '../../components/landmarks/LocationDetailsModal';
import { StarIcon } from '../../components/common/SvgIcons';

const SAMARKAND_IMG = require('../../assets/samarkand.jpg');
const TASHKENT_IMG = require('../../assets/tashkent.jpg');
const HISTORICAL_IMG = require('../../assets/historical.jpg');
const MOSQUE_IMG = require('../../assets/mosque.jpg');

const { width } = Dimensions.get('window');
const SLIDER_CARD_WIDTH = Math.min(width - 48, 330);

export interface HotelItem {
  id: string;
  name: string;
  city: 'Tashkent' | 'Samarkand' | 'Bukhara' | 'Khiva';
  pricePerNight: number;
  rating: number;
  reviewsCount: number;
  desc: string;
  image: any;
  coordinates: {
    lat: number;
    lon: number;
  };
}

const ALL_HOTELS: HotelItem[] = [
  // Tashkent
  {
    id: 'lotte-tashkent',
    name: 'Lotte City Hotel Tashkent Palace',
    city: 'Tashkent',
    pricePerNight: 95,
    rating: 4.8,
    reviewsCount: 420,
    desc: 'Classic luxury opposite Navoi Opera Theater, central fountain gardens, open-air courtyard pool.',
    image: TASHKENT_IMG,
    coordinates: { lat: 41.31108, lon: 69.27096 },
  },
  {
    id: 'hyatt-tashkent',
    name: 'Hyatt Regency Tashkent',
    city: 'Tashkent',
    pricePerNight: 140,
    rating: 4.9,
    reviewsCount: 560,
    desc: 'Contemporary 5-star comfort on Navoi Avenue with luxury spa, fine dining and scenic city vistas.',
    image: MOSQUE_IMG,
    coordinates: { lat: 41.3175, lon: 69.2811 },
  },
  {
    id: 'hotel-uzbekistan',
    name: 'Hotel Uzbekistan',
    city: 'Tashkent',
    pricePerNight: 55,
    rating: 4.5,
    reviewsCount: 890,
    desc: 'Iconic Soviet modernist landmark towering over Amir Timur Square and broad chestnut boulevards.',
    image: TASHKENT_IMG,
    coordinates: { lat: 41.3123, lon: 69.2801 },
  },

  // Samarkand
  {
    id: 'registan-plaza',
    name: 'Registan Plaza Hotel',
    city: 'Samarkand',
    pricePerNight: 75,
    rating: 4.7,
    reviewsCount: 310,
    desc: 'Steps from historic boulevards and Registan Square with sunny courtyard breakfast.',
    image: SAMARKAND_IMG,
    coordinates: { lat: 39.6542, lon: 66.9597 },
  },
  {
    id: 'bibikhanum-boutique',
    name: 'Bibikhanum Boutique Hotel',
    city: 'Samarkand',
    pricePerNight: 62,
    rating: 4.9,
    reviewsCount: 240,
    desc: 'Traditional carved-wood Uzbek rooms with rooftop terrace directly overlooking Bibi-Khanym dome.',
    image: HISTORICAL_IMG,
    coordinates: { lat: 39.6583, lon: 66.9792 },
  },
  {
    id: 'silk-road-empire',
    name: 'Silk Road Empire Samarkand',
    city: 'Samarkand',
    pricePerNight: 85,
    rating: 4.8,
    reviewsCount: 195,
    desc: 'Modern national architecture, quiet garden courtyard, authentic Bukhara tile accents.',
    image: SAMARKAND_IMG,
    coordinates: { lat: 39.6601, lon: 66.9654 },
  },
];

const REGIONS: Array<'Tashkent' | 'Samarkand'> = ['Tashkent', 'Samarkand'];

function calculateDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371; // Earth's radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function formatDistance(distKm: number | null): string {
  if (distKm === null) return 'in map';
  if (distKm < 1) {
    const meters = Math.round(distKm * 1000);
    return `in map (${meters}m far)`;
  }
  return `in map (${distKm.toFixed(1)}km far)`;
}

interface HotelsScreenProps {
  onComplete?: (data: { name: string; originCountry: string; selectedHotels: string[] }) => void;
  onOpenProfile?: () => void;
  onShowOnMap?: (hotel: { id: string; name: string; lat: number; lon: number }) => void;
}

export const HotelsScreen: React.FC<HotelsScreenProps> = ({ onOpenProfile, onShowOnMap }) => {
  const { colors, isNight } = useTheme();
  const { t } = useTranslation();
  const [selectedRegion, setSelectedRegion] = useState<'Tashkent' | 'Samarkand'>('Tashkent');
  const [isRegionFilterOpen, setIsRegionFilterOpen] = useState(false);
  const [selectedHotels, setSelectedHotels] = useState<string[]>(['lotte-tashkent', 'registan-plaza']);
  const [userLocation, setUserLocation] = useState<{ lat: number; lon: number } | null>(null);
  const [apiHotels, setApiHotels] = useState<HotelItem[]>([]);
  const [visibleCount, setVisibleCount] = useState(10);

  useEffect(() => {
    setVisibleCount(10);
  }, [selectedRegion]);

  useEffect(() => {
    let mounted = true;
    SamoApi.getStays({ limit: 50 })
      .then((stays) => {
        if (!mounted || !stays || stays.length === 0) return;
        const mapped: HotelItem[] = stays
          .filter((s) => s.coordinates?.lat != null && s.coordinates?.lon != null)
          .map((s) => {
            const lat = s.coordinates!.lat;
            const lon = s.coordinates!.lon;
            const dTashkent = calculateDistanceKm(lat, lon, 41.2995, 69.2401);
            const dSamarkand = calculateDistanceKm(lat, lon, 39.6542, 66.9597);
            const city: 'Tashkent' | 'Samarkand' = dSamarkand < dTashkent ? 'Samarkand' : 'Tashkent';
            return {
              id: s.place_id,
              name: s.name,
              city,
              pricePerNight: s.entry_fee_usd ? Math.round(s.entry_fee_usd) : 75,
              rating: s.rating ?? 4.6,
              reviewsCount: s.reviews_count ?? 85,
              desc: s.address || s.short_summary || `Verified stay in ${city}.`,
              image: s.image_url ? { uri: s.image_url } : city === 'Samarkand' ? SAMARKAND_IMG : TASHKENT_IMG,
              coordinates: { lat, lon },
            };
          });
        if (mapped.length > 0) {
          setApiHotels(mapped);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!userLocation) return;
    const dTashkent = calculateDistanceKm(userLocation.lat, userLocation.lon, 41.2995, 69.2401);
    const dSamarkand = calculateDistanceKm(userLocation.lat, userLocation.lon, 39.6542, 66.9597);
    setSelectedRegion(dSamarkand < dTashkent ? 'Samarkand' : 'Tashkent');
  }, [userLocation]);
  const [modalHotel, setModalHotel] = useState<HotelItem | null>(null);

  const syneFont = Platform.select({
    web: "'Syne', 'Inter', system-ui, sans-serif",
    default: 'Syne_800ExtraBold',
  });

  // Fetch current GPS location to calculate distance and detect nearest region
  useEffect(() => {
    let isMounted = true;
    const requestLocation = async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted') {
          const loc = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          if (isMounted) {
            const coords = { lat: loc.coords.latitude, lon: loc.coords.longitude };
            setUserLocation(coords);

            // Auto-detect nearest city: Tashkent vs Samarkand
            const distToTashkent = calculateDistanceKm(coords.lat, coords.lon, 41.31108, 69.2797);
            const distToSamarkand = calculateDistanceKm(coords.lat, coords.lon, 39.6542, 66.9597);
            if (distToSamarkand < distToTashkent) {
              setSelectedRegion('Samarkand');
            } else {
              setSelectedRegion('Tashkent');
            }
          }
        }
      } catch {
        // Fallback default
      }
    };
    requestLocation();
    return () => {
      isMounted = false;
    };
  }, []);

  const toggleHotel = (id: string) => {
    setSelectedHotels((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleOpenMap = (hotel: HotelItem) => {
    const { lat, lon } = hotel.coordinates;
    if (onShowOnMap) {
      onShowOnMap({ id: hotel.id, name: hotel.name, lat, lon });
    }
  };

  const displayedHotels = ALL_HOTELS.filter((h) => h.city === selectedRegion);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isNight ? 'light-content' : 'dark-content'} />
      <SafeAreaView style={styles.safeArea}>
        <FadeTransition transitionKey="hotels-flow" style={{ flex: 1 }}>
          {/* Header */}
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                paddingHorizontal: 16,
                paddingTop: 16,
                paddingBottom: 12,
                borderBottomWidth: 1,
                borderBottomColor: colors.border,
                marginBottom: 8,
              }}
            >
              <Text
                style={{
                  fontSize: 22,
                  fontWeight: '800',
                  color: colors.textPrimary,
                  fontFamily: syneFont,
                  letterSpacing: -0.3,
                }}
              >
                {t('hotels.title')}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <AnimatedPressable
                  onPress={() => setIsRegionFilterOpen((v) => !v)}
                  activeScale={0.92}
                  style={{
                    width: 36,
                    height: 36,
                    justifyContent: 'center',
                    alignItems: 'center',
                  }}
                >
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                    <Path
                      d="M3 4h18l-7 8v6l-4 2v-8L3 4z"
                      fill={isRegionFilterOpen ? '#D4AF37' : colors.textPrimary}
                    />
                  </Svg>
                </AnimatedPressable>
                {onOpenProfile && (
                  <AnimatedPressable
                    onPress={onOpenProfile}
                    activeScale={0.92}
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 9,
                      backgroundColor: isNight ? '#27272A' : '#F4F4F5',
                      justifyContent: 'center',
                      alignItems: 'center',
                    }}
                  >
                    <ProfileIcon size={18} color={colors.textPrimary} />
                  </AnimatedPressable>
                )}
              </View>
            </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Region Filter Dropdown (City Image Cards, absolute overlay) */}
            {isRegionFilterOpen && (
              <View
                style={{
                  position: 'absolute',
                  top: 52,
                  left: 0,
                  right: 0,
                  zIndex: 30,
                  flexDirection: 'row',
                  gap: 10,
                  paddingHorizontal: 16,
                  paddingVertical: 12,
                  backgroundColor: isNight ? '#121215' : '#FFFFFF',
                  borderBottomWidth: 1,
                  borderBottomColor: colors.border,
                }}
              >
                {REGIONS.map((region) => {
                  const active = selectedRegion === region;
                  return (
                    <AnimatedPressable
                      key={region}
                      onPress={() => {
                        setSelectedRegion(region);
                        setIsRegionFilterOpen(false);
                      }}
                      activeScale={0.96}
                      style={{
                        flex: 1,
                        height: 86,
                        borderRadius: 16,
                        overflow: 'hidden',
                        borderWidth: active ? 2 : 0,
                        borderColor: '#FFFFFF',
                      }}
                    >
                      <ImageBackground
                        source={region === 'Samarkand' ? SAMARKAND_IMG : TASHKENT_IMG}
                        style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}
                        resizeMode="cover"
                      >
                        <View
                          style={{
                            ...StyleSheet.absoluteFillObject,
                            backgroundColor: active ? 'rgba(0,0,0,0.32)' : 'rgba(0,0,0,0.48)',
                          }}
                        />
                        <Text
                          style={{
                            color: '#FFFFFF',
                            fontSize: 17,
                            fontWeight: '800',
                            fontFamily: syneFont,
                            textAlign: 'center',
                            paddingHorizontal: 8,
                          }}
                        >
                          {region}
                        </Text>
                      </ImageBackground>
                    </AnimatedPressable>
                  );
                })}
              </View>
            )}

            {/* Selected Region Hotels (Vertical Card List) */}
            {(() => {
              const region = selectedRegion;
              const sourceHotels = apiHotels.length > 0 ? apiHotels : ALL_HOTELS;
              const hotelsInRegion = sourceHotels.filter((h) => h.city === region).sort((a, b) => {
                if (!userLocation) return 0;
                const da = calculateDistanceKm(userLocation.lat, userLocation.lon, a.coordinates.lat, a.coordinates.lon);
                const db = calculateDistanceKm(userLocation.lat, userLocation.lon, b.coordinates.lat, b.coordinates.lon);
                return da - db;
              });
              const displayedHotels = hotelsInRegion.slice(0, visibleCount);
              const hasMore = hotelsInRegion.length > visibleCount;
              return (
                <View key={region} style={[styles.regionSection, { paddingHorizontal: 12, paddingTop: 12 }]}>
                  <View style={styles.regionHeaderRow}>
                    <Text
                      style={[
                        styles.regionOptionBadge,
                        {
                          fontFamily: syneFont,
                          color: colors.accentGold || '#D4AF37',
                        },
                      ]}
                    >
                      {region.toUpperCase()}
                    </Text>
                    <View style={[styles.regionMetaBadge, { backgroundColor: colors.bgSubtle }]}>
                      <Text style={[styles.regionMetaText, { color: colors.textSecondary }]}>
                        {hotelsInRegion.length} {t('hotels.staysAvailable')}
                      </Text>
                    </View>
                  </View>

                  <View style={{ gap: 12 }}>
                    {displayedHotels.map((hotel) => {
                      const isSelected = selectedHotels.includes(hotel.id);
                      const distanceKm = userLocation
                        ? calculateDistanceKm(
                            userLocation.lat,
                            userLocation.lon,
                            hotel.coordinates.lat,
                            hotel.coordinates.lon
                          )
                        : null;

                      const distanceText = formatDistance(distanceKm);

                      return (
                        <View
                          key={hotel.id}
                          style={[
                            styles.card,
                            {
                              width: '100%',
                              backgroundColor: colors.bgSurface,
                              borderWidth: 1,
                              borderColor: colors.border,
                            },
                          ]}
                        >
                          {/* Card Content */}
                          <View style={styles.cardBody}>
                            {/* 2. Title & Rating */}
                            <View style={styles.titleRow}>
                              <Text
                                style={[
                                  styles.cardTitle,
                                  { color: colors.textPrimary, fontFamily: Typography.bodyBold },
                                ]}
                                numberOfLines={1}
                              >
                                {hotel.name}
                              </Text>
                              <View style={styles.ratingBadge}>
                                <StarIcon size={13} color="#F59E0B" fill="#F59E0B" />
                                <Text style={[styles.ratingText, { color: colors.textPrimary }]}>
                                  {hotel.rating.toFixed(1)}
                                </Text>
                              </View>
                            </View>

                            {/* 3. Description */}
                            <Text
                              style={[styles.cardDesc, { color: colors.textSecondary, fontFamily: Typography.body }]}
                              numberOfLines={2}
                            >
                              {hotel.desc}
                            </Text>

                            {/* 4. Price in Variants Style */}
                            <View style={styles.priceRow}>
                              <Text style={[styles.priceAmount, { color: '#EF4444', fontFamily: Typography.bodyBold }]}>
                                ~${hotel.pricePerNight}
                              </Text>
                              <Text style={[styles.pricePer, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                                / night
                              </Text>
                            </View>

                            {/* Divider */}
                            <View style={[styles.divider, { backgroundColor: colors.border }]} />

                            {/* 5. Map Distance Action Button */}
                            <AnimatedPressable
                              onPress={() => handleOpenMap(hotel)}
                              activeScale={0.97}
                              style={[
                                styles.mapBtn,
                                { backgroundColor: colors.bgSubtle },
                              ]}
                            >
                              <Text style={[styles.mapBtnText, { color: colors.textPrimary, fontFamily: Typography.bodyMedium }]}>
                                {distanceText}
                              </Text>
                            </AnimatedPressable>

                            {/* 6. Explore Button (Opens bottom sheet modal) */}
                            <AnimatedPressable
                              onPress={() => setModalHotel(hotel)}
                              activeScale={0.97}
                              style={[
                                styles.exploreBtn,
                                { backgroundColor: '#D4AF37' },
                              ]}
                            >
                              <Text style={[styles.exploreBtnText, { color: '#0F172A', fontFamily: Typography.bodySemiBold }]}>
                                {t('hotels.explore')}
                              </Text>
                            </AnimatedPressable>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                  {hasMore && (
                    <AnimatedPressable
                      onPress={() => setVisibleCount((c) => c + 10)}
                      activeScale={0.96}
                      style={{
                        marginTop: 14,
                        paddingVertical: 12,
                        borderRadius: 999,
                        borderWidth: 1,
                        borderColor: '#D4AF37',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 13, fontWeight: '800', color: '#D4AF37', fontFamily: syneFont }}>
                        {t('hotels.loadMore')} ({hotelsInRegion.length - visibleCount} {t('hotels.left')})
                      </Text>
                    </AnimatedPressable>
                  )}
                </View>
              );
            })()}

          </ScrollView>
        </FadeTransition>
      </SafeAreaView>

      {/* Location Details Modal from Bottom */}
      <LocationDetailsModal
        visible={!!modalHotel}
        landmarkId={modalHotel?.id ?? null}
        cityName={modalHotel?.city}
        placeSummary={
          modalHotel
            ? {
                place_id: modalHotel.id,
                name: modalHotel.name,
                category: 'hotel',
                city: modalHotel.city,
                rating: modalHotel.rating,
                reviews_count: modalHotel.reviewsCount,
                image_url:
                  modalHotel.city === 'Tashkent'
                    ? 'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=800&q=80'
                    : 'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?w=800&q=80',
                short_description: modalHotel.desc,
                entry_fee_usd: modalHotel.pricePerNight,
                lat: modalHotel.coordinates.lat,
                lon: modalHotel.coordinates.lon,
              }
            : null
        }
        onClose={() => setModalHotel(null)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1 },
  scroll: { flex: 1 },
  scrollContent: {
    paddingTop: 32,
    paddingBottom: 36,
  },
  header: {
    paddingHorizontal: 20,
    marginBottom: 20,
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    textAlign: 'center',
    maxWidth: 300,
  },
  regionSection: {
    marginBottom: 24,
  },
  regionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  regionOptionBadge: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  regionMetaBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  regionMetaText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  sliderContent: {
    paddingHorizontal: 20,
    gap: 14,
    paddingBottom: 8,
  },
  card: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  cardImage: {
    width: '100%',
    height: 140,
  },
  cardBody: {
    padding: 14,
    gap: 8,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: {
    fontSize: 15,
    flex: 1,
    letterSpacing: -0.2,
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  ratingText: {
    fontSize: 12,
    fontWeight: '700',
  },
  cardDesc: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    marginTop: 2,
  },
  priceAmount: {
    fontSize: 17,
    letterSpacing: -0.2,
  },
  pricePer: {
    fontSize: 12,
    flex: 1,
  },
  selectBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  selectBadgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  divider: {
    height: 1,
    marginVertical: 2,
  },
  mapBtn: {
    height: 40,
    borderRadius: 999,
    justifyContent: 'center',
    alignItems: 'center',
  },
  mapBtnText: {
    fontSize: 13,
  },
  exploreBtn: {
    height: 40,
    borderRadius: 999,
    justifyContent: 'center',
    alignItems: 'center',
  },
  exploreBtnText: {
    fontSize: 13,
  },
  bottomActionWrap: {
    paddingHorizontal: 20,
    marginTop: 20,
  },
  continueBtn: {
    height: 48,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  continueBtnText: {
    fontSize: 15,
  },
});
