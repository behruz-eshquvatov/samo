import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Image,
  Pressable,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  Platform,
  StatusBar,
  Modal,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { Colors } from '../theme/colors';
import { Typography } from '../theme/typography';
import { useTheme } from '../context/ThemeContext';
import { useTripPlan } from '../context/TripPlanContext';
import { useTranslation } from '../i18n/translations';
import { formatCurrencyAmount } from '../services/tripPlanner';
import { YourRoutesPlanningView } from '../components/routes/YourRoutesPlanningView';
import {
  ClockIcon,
  FootprintsIcon,
  MicIcon,
  RefreshIcon,
  CheckCircleIcon,
  MonumentDomeIcon,
  TeaCupIcon,
  BazaarIcon,
  DirectionArrowIcon,
  SparklesIcon,
  ProfileIcon,
} from '../components/common/SvgIcons';
import { AnimatedPressable } from '../components/common/AnimatedPressable';
import { FadeTransition } from '../components/common/FadeTransition';
import { LocationDetailsModal } from '../components/landmarks/LocationDetailsModal';

interface RouteStop {
  id: string;
  time: string;
  title: string;
  category: 'monument' | 'restaurant' | 'bazaar' | 'hotel';
  costUzs: string;
  costUsd: string;
  walkMinutes: number;
  status: 'visited' | 'active' | 'upcoming';
  isB2BPartner?: boolean;
  b2bPitch?: string;
}

interface RoutesScreenProps {
  onOpenProfile?: () => void;
  onUpdateTrip?: () => void;
  onStartRouteOnMap?: (stops: { placeId?: string; name: string; lat?: number; lon?: number }[]) => void;
}

export const RoutesScreen: React.FC<RoutesScreenProps> = ({ onOpenProfile, onUpdateTrip, onStartRouteOnMap }) => {
  const { isNight, colors } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const mascotSize = Math.min(168, Math.round((width - 32) * 0.44));
  const mascotClearance = Math.round(mascotSize * 0.78);
  const { variants, activePlanVariant, setActivePlanVariant, preferences } = useTripPlan();
  const [showVariants, setShowVariants] = useState(false);
  const [selectedDay, setSelectedDay] = useState(1);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null);
  const [skippedStopIds, setSkippedStopIds] = useState<Record<string, boolean>>({});
  const [visitedStopIds, setVisitedStopIds] = useState<Record<string, boolean>>({});
  const [pendingSkipStop, setPendingSkipStop] = useState<{ id: string; title: string } | null>(null);
  const [userCoords, setUserCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [gpsPromptDay, setGpsPromptDay] = useState<number | null>(null);

  const requestGps = (onSuccess?: (coords: { lat: number; lon: number }) => void) => {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords = { lat: pos.coords.latitude, lon: pos.coords.longitude };
          setUserCoords(coords);
          setGpsPromptDay(null);
          onSuccess?.(coords);
        },
        () => {
          // Permission denied or unavailable
        },
        { enableHighAccuracy: true, timeout: 6000 }
      );
    }
  };

  useEffect(() => {
    requestGps();
  }, []);

  const haversineKm = (lat1: number, lon1: number, lat2: number, lon2: number) => {
    const toRad = (v: number) => (v * Math.PI) / 180;
    const R = 6371;
    const dLat = toRad(lat2 - lat1);
    const dLon = toRad(lon2 - lon1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };

  const formatMinutes = (totalMins: number) => {
    const clamped = Math.min(23 * 60 + 45, Math.max(0, Math.round(totalMins)));
    const h = Math.floor(clamped / 60);
    const m = clamped % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  };

  const topInset =
    Platform.OS === 'web'
      ? 12
      : Math.max(insets.top, Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 44);

  const activeVariant = variants.find((v) => v.id === activePlanVariant) || variants[0];
  const days = activeVariant?.days || [];
  const currentDay = days.find((d) => d.dayNumber === selectedDay) || days[0];

  const mapCategory = (cat?: string): RouteStop['category'] => {
    const c = (cat || '').toLowerCase();
    if (c.includes('restaurant') || c.includes('food') || c.includes('cafe')) return 'restaurant';
    if (c.includes('market') || c.includes('bazaar')) return 'bazaar';
    if (c.includes('hotel') || c.includes('stay')) return 'hotel';
    return 'monument';
  };

  const defaultTimes = ['09:30', '11:30', '13:30', '15:30', '17:30', '19:30'];
  const stops: RouteStop[] = (currentDay?.stops || []).map((s, idx) => ({
    id: s.placeId || `${currentDay?.dayNumber}-${idx}`,
    time: s.timeSlot || defaultTimes[idx % defaultTimes.length],
    title: s.name,
    category: mapCategory(s.category),
    costUzs: s.estCostUsd > 0 ? formatCurrencyAmount(s.estCostUsd, preferences.budgetCurrency) : 'Free',
    costUsd: s.estCostUsd > 0 ? `$${Math.round(s.estCostUsd)}` : '$0',
    walkMinutes: 10 + (idx % 3) * 5,
    status: idx === 0 ? 'active' : 'upcoming',
  }));

  const dailyBudgetText = formatCurrencyAmount(
    currentDay?.budgetEst || activeVariant?.avgDailyBudget || 0,
    preferences.budgetCurrency
  );
  const estHours = Math.max(2, Math.round((stops.length || 3) * 1.5 * 10) / 10);
  const estKm = Math.max(1.2, Math.round((stops.length || 3) * 1.1 * 10) / 10);

  if (showVariants) {
    return (
      <View style={[styles.container, { backgroundColor: '#0E1744' }]}>
        <YourRoutesPlanningView
          initialVariant={activePlanVariant}
          onStartDay1={(variant) => {
            setActivePlanVariant(variant);
            setSelectedDay(1);
            setShowVariants(false);
          }}
        />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: topInset }]}>
      <View style={styles.contentWrap}>
        {/* Fixed Header */}
        <View
          style={[
            styles.header,
            {
              paddingBottom: 12,
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
              marginBottom: 8,
            },
          ]}
        >
          <View>
            <Text
              style={[
                styles.screenTitle,
                {
                  color: colors.onSurface,
                  fontFamily: Platform.select({
                    web: "'Syne', 'Inter', system-ui, sans-serif",
                    default: 'Syne_800ExtraBold',
                  }),
                },
              ]}
            >
              {t('routes.title')}
            </Text>
          </View>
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
              <ProfileIcon size={18} color={colors.onSurface} />
            </AnimatedPressable>
          )}
        </View>

        <ScrollView style={styles.timelineScroll} showsVerticalScrollIndicator={false}>
        <View style={styles.variantBanner}>
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <Svg width="100%" height="100%">
              <Defs>
                <LinearGradient id="routeBannerGold" x1="0%" y1="0%" x2="0%" y2="100%">
                  <Stop offset="0%" stopColor="#785A0E" />
                  <Stop offset="100%" stopColor="#B8860B" />
                </LinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill="url(#routeBannerGold)" />
            </Svg>
          </View>
          <View pointerEvents="none" style={[styles.variantBannerTrail, { right: mascotSize * 0.55 }]}>
            <Svg width="100%" height="100%" viewBox="0 0 260 42" preserveAspectRatio="none">
              <Path
                d="M 3 31 C 28 13 51 13 75 26 S 117 42 145 28 S 180 13 202 19 S 232 22 257 5"
                fill="none"
                stroke="#FFF4CD"
                strokeOpacity={0.48}
                strokeWidth={1.8}
                strokeDasharray="5 6"
                strokeLinecap="round"
              />
            </Svg>
          </View>
          <Image
            accessible={false}
            source={require('../assets/agent/agent_route_map.png')}
            resizeMode="contain"
            style={[styles.variantBannerMascot, { width: mascotSize, height: mascotSize }]}
          />
          <Text accessibilityRole="header" selectable style={styles.variantBannerTitle}>
            {t('routes.bannerTitle')}
          </Text>
          <Text selectable style={[styles.variantBannerSub, { marginRight: mascotClearance }]}>
            {t('routes.bannerSub')}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => (onUpdateTrip ? onUpdateTrip() : setShowVariants(true))}
            style={({ pressed }) => [styles.switchVariantBtn, { marginRight: mascotClearance }, pressed && styles.switchVariantBtnPressed]}
          >
            <Text style={[styles.switchVariantBtnText, { color: '#FFFFFF' }]}>{t('routes.updateTrip')}</Text>
          </Pressable>
        </View>

        {/* Days Accordion List grouped by City (Day 1 / Today opened by default) */}
          {days
            .reduce<{ city: string; days: typeof days }[]>((groups, d) => {
              const last = groups[groups.length - 1];
              if (last && last.city === d.city) {
                last.days.push(d);
              } else {
                groups.push({ city: d.city, days: [d] });
              }
              return groups;
            }, [])
            .map((group, gIdx) => (
              <View key={`${group.city}-${gIdx}`} style={{ marginBottom: 16 }}>
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: '800',
                    fontFamily: Platform.select({
                      web: "'Syne', 'Inter', system-ui, sans-serif",
                      default: 'Syne_800ExtraBold',
                    }),
                    textTransform: 'uppercase',
                    letterSpacing: 1.2,
                    color: colors.textSecondary,
                    paddingTop: 12,
                    marginBottom: 6,
                    paddingHorizontal: 4,
                  }}
                >
                  {group.city}
                </Text>
                {group.days.map((d) => {
                  const isOpen = selectedDay === d.dayNumber;
                  const rawStops = [...(d.stops || [])].filter(
                    (s, idx) => !skippedStopIds[s.placeId || `${d.dayNumber}-${idx}`]
                  );

                  const getCoords = (s: any): { lat: number; lon: number } | null => {
                    const lat = s?.lat ?? s?.coordinates?.lat;
                    const lon = s?.lon ?? s?.coordinates?.lon;
                    return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
                  };

                  // For Today (Day 1), if GPS is available, order starting from the closest stop
                  if (d.dayNumber === 1 && userCoords && rawStops.some((s) => getCoords(s) !== null)) {
                    rawStops.sort((a, b) => {
                      const ca = getCoords(a);
                      const cb = getCoords(b);
                      const da = ca ? haversineKm(userCoords.lat, userCoords.lon, ca.lat, ca.lon) : 9999;
                      const db = cb ? haversineKm(userCoords.lat, userCoords.lon, cb.lat, cb.lon) : 9999;
                      return da - db;
                    });
                  }

                  const now = new Date();
                  const nowMins = now.getHours() * 60 + now.getMinutes();
                  let cursorMins = d.dayNumber === 1 ? Math.max(nowMins, 9 * 60 + 30) : 9 * 60 + 30;

                  const formatTravel = (km: number): { mins: number; label: string } => {
                    if (km <= 3) {
                      const mins = Math.max(4, Math.round(km * 12));
                      return { mins, label: `${mins} min walk` };
                    }
                    if (km <= 40) {
                      const mins = Math.max(8, Math.round(km * 1.8));
                      return { mins, label: `${mins} min drive` };
                    }
                    const mins = Math.max(30, Math.round(km * 0.85));
                    const hrs = Math.floor(mins / 60);
                    const rem = mins % 60;
                    const dur = hrs > 0 ? `${hrs}h ${rem}m` : `${mins} min`;
                    return { mins, label: `${dur} travel` };
                  };

                  const dayStops: (RouteStop & { distanceKm?: number; travelLabel?: string; categoryLabel: string })[] = rawStops.map((s, idx) => {
                    let distKm: number | undefined;
                    const currC = getCoords(s);
                    if (idx === 0 && d.dayNumber === 1 && userCoords && currC) {
                      distKm = haversineKm(userCoords.lat, userCoords.lon, currC.lat, currC.lon);
                    } else if (idx > 0) {
                      const prevC = getCoords(rawStops[idx - 1]);
                      if (prevC && currC) {
                        distKm = haversineKm(prevC.lat, prevC.lon, currC.lat, currC.lon);
                      }
                    }
                    const travel = distKm != null ? formatTravel(distKm) : null;
                    const walkMins = travel ? travel.mins : 10 + (idx % 3) * 5;
                    cursorMins += idx === 0 ? (d.dayNumber === 1 ? walkMins : 0) : 90 + walkMins;
                    const cat = mapCategory(s.category);
                    const categoryLabel =
                      cat === 'restaurant' ? 'Dining' : cat === 'bazaar' ? 'Market & Crafts' : 'Landmark';

                    return {
                      id: s.placeId || `${d.dayNumber}-${idx}`,
                      time: formatMinutes(cursorMins),
                      title: s.name,
                      category: cat,
                      categoryLabel,
                      distanceKm: distKm,
                      travelLabel: travel?.label,
                      costUzs: s.estCostUsd > 0 ? formatCurrencyAmount(s.estCostUsd, preferences.budgetCurrency) : 'Free',
                      costUsd: s.estCostUsd > 0 ? `$${Math.round(s.estCostUsd)}` : '$0',
                      walkMinutes: walkMins,
                      status: idx === 0 ? 'active' : 'upcoming',
                    };
                  });

                  return (
                    <View
                      key={d.dayNumber}
                      style={{
                        marginBottom: 8,
                        borderBottomWidth: 1,
                        borderBottomColor: isOpen ? '#D4AF37' : colors.border,
                        paddingBottom: isOpen ? 12 : 0,
                      }}
                    >
                      <AnimatedPressable
                        onPress={() => setSelectedDay(isOpen ? 0 : d.dayNumber)}
                        activeScale={0.98}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingHorizontal: 4,
                          paddingVertical: 14,
                          backgroundColor: 'transparent',
                        }}
                      >
                        <View style={{ flex: 1, paddingRight: 10 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <Text
                              style={{
                                fontSize: 15,
                                fontWeight: '800',
                                fontFamily: Platform.select({
                                  web: "'Syne', 'Inter', system-ui, sans-serif",
                                  default: 'Syne_800ExtraBold',
                                }),
                                color: isOpen ? '#D4AF37' : colors.textPrimary,
                              }}
                            >
                              {t('routes.day')} {d.dayNumber}
                            </Text>
                            {d.dayNumber === 1 && (
                              <View
                                style={{
                                  backgroundColor: '#D4AF37',
                                  paddingHorizontal: 7,
                                  paddingVertical: 2,
                                  borderRadius: 999,
                                }}
                              >
                                <Text style={{ fontSize: 10, fontWeight: '800', color: '#09090B' }}>
                                  TODAY
                                </Text>
                              </View>
                            )}
                          </View>
                        </View>
                        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                          <Path
                            d={isOpen ? 'M6 9l6 6 6-6' : 'M9 6l6 6-6 6'}
                            stroke={isOpen ? '#D4AF37' : colors.textSecondary}
                            strokeWidth={2}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </Svg>
                      </AnimatedPressable>

                      {isOpen && (
                        <View style={{ marginTop: 12, gap: 10 }}>
                          {dayStops.map((stop) => (
                            <AnimatedPressable
                              key={stop.id}
                              onPress={() => setSelectedLandmarkId(stop.id)}
                              activeScale={0.97}
                              style={[
                                styles.stopCard,
                                { backgroundColor: colors.bgSurface, borderColor: colors.border },
                              ]}
                            >
                              {/* Time & Category at the top of the card */}
                              <View
                                style={{
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  marginBottom: 8,
                                }}
                              >
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                  <Text style={{ fontSize: 12, fontWeight: '800', color: '#D4AF37' }}>
                                    {stop.time}
                                  </Text>
                                  {stop.distanceKm != null && stop.travelLabel && (
                                    <Text style={{ fontSize: 12, color: colors.textSecondary }}>
                                      · {stop.travelLabel} ({stop.distanceKm.toFixed(1)} km)
                                    </Text>
                                  )}
                                </View>
                                <Text
                                  style={{
                                    fontSize: 11,
                                    fontWeight: '600',
                                    color: colors.textSecondary,
                                    textTransform: 'uppercase',
                                    letterSpacing: 0.6,
                                  }}
                                >
                                  {stop.categoryLabel}
                                </Text>
                              </View>

                              <View style={styles.stopCardHeader}>
                                <View style={[styles.stopIconCircle, { backgroundColor: colors.bgSubtle }]}>
                                  {stop.category === 'monument' && <MonumentDomeIcon size={20} color={colors.textPrimary} />}
                                  {stop.category === 'restaurant' && <TeaCupIcon size={20} color={colors.textPrimary} />}
                                  {stop.category === 'bazaar' && <BazaarIcon size={20} color={colors.textPrimary} />}
                                </View>
                                <View style={styles.stopTitleGroup}>
                                  <Text style={[styles.stopTitle, { color: colors.textPrimary, fontFamily: Typography.bodyBold }]}>
                                    {stop.title}
                                  </Text>
                                  <View style={styles.metaRow}>
                                    <Text style={[styles.metaText, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                                      {t('routes.est')} {stop.costUzs} ({stop.costUsd})
                                    </Text>
                                  </View>
                                </View>
                              </View>

                              <View
                                style={[
                                  styles.tapDetailsHintRow,
                                  {
                                    borderTopColor: colors.border,
                                    flexDirection: 'row',
                                    justifyContent: 'flex-end',
                                    alignItems: 'center',
                                    gap: 12,
                                  },
                                ]}
                              >
                                <AnimatedPressable
                                  onPress={() =>
                                    setVisitedStopIds((prev) => ({
                                      ...prev,
                                      [stop.id]: !prev[stop.id],
                                    }))
                                  }
                                  activeScale={0.94}
                                  style={{
                                    paddingHorizontal: 10,
                                    paddingVertical: 4,
                                    borderRadius: 6,
                                    borderWidth: 1,
                                    borderColor: visitedStopIds[stop.id] ? '#22C55E' : colors.border,
                                    backgroundColor: visitedStopIds[stop.id]
                                      ? 'rgba(34, 197, 94, 0.14)'
                                      : 'transparent',
                                  }}
                                >
                                  <Text
                                    style={{
                                      fontSize: 12,
                                      fontWeight: '600',
                                      color: visitedStopIds[stop.id] ? '#22C55E' : colors.textSecondary,
                                    }}
                                  >
                                    {visitedStopIds[stop.id] ? `✓ ${t('routes.visited')}` : t('routes.visited')}
                                  </Text>
                                </AnimatedPressable>
                                <AnimatedPressable
                                  onPress={() => setPendingSkipStop({ id: stop.id, title: stop.title })}
                                  activeScale={0.94}
                                  style={{
                                    paddingHorizontal: 10,
                                    paddingVertical: 4,
                                    borderRadius: 6,
                                    borderWidth: 1,
                                    borderColor: colors.border,
                                  }}
                                >
                                  <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary }}>
                                    {t('routes.skip')}
                                  </Text>
                                </AnimatedPressable>
                                <Text style={[styles.tapDetailsHintText, { color: colors.textSecondary }]}>
                                  View details ›
                                </Text>
                              </View>
                            </AnimatedPressable>
                          ))}
                          {dayStops.length === 0 && (
                            <View
                              style={{
                                paddingVertical: 16,
                                paddingHorizontal: 14,
                                borderRadius: 12,
                                borderWidth: 1,
                                borderColor: colors.border,
                                alignItems: 'center',
                                gap: 10,
                              }}
                            >
                              <Text style={{ fontSize: 13, color: colors.textSecondary }}>
                                {t('routes.allSkipped')} {d.dayNumber}.
                              </Text>
                              <AnimatedPressable
                                onPress={() => {
                                  const next = { ...skippedStopIds };
                                  (d.stops || []).forEach((s, idx) => {
                                    delete next[s.placeId || `${d.dayNumber}-${idx}`];
                                  });
                                  setSkippedStopIds(next);
                                }}
                                activeScale={0.95}
                                style={{
                                  paddingHorizontal: 14,
                                  paddingVertical: 7,
                                  borderRadius: 999,
                                  borderWidth: 1,
                                  borderColor: '#D4AF37',
                                }}
                              >
                                <Text style={{ fontSize: 12, fontWeight: '700', color: '#D4AF37' }}>
                                  {t('routes.restoreStops')}
                                </Text>
                              </AnimatedPressable>
                            </View>
                          )}
                          {dayStops.length > 0 && onStartRouteOnMap && (
                            <>
                              {gpsPromptDay === d.dayNumber && !userCoords && (
                                <View
                                  style={{
                                    marginTop: 6,
                                    padding: 12,
                                    borderRadius: 12,
                                    borderWidth: 1,
                                    borderColor: '#D4AF37',
                                    backgroundColor: isNight ? 'rgba(212, 175, 55, 0.10)' : '#FEF9C3',
                                    gap: 8,
                                  }}
                                >
                                  <Text style={{ fontSize: 13, fontWeight: '700', color: colors.textPrimary }}>
                                    GPS is off — enable location access to route from your current position.
                                  </Text>
                                  <View style={{ flexDirection: 'row', gap: 10 }}>
                                    <AnimatedPressable
                                      onPress={() =>
                                        requestGps(() =>
                                          onStartRouteOnMap(
                                            rawStops.map((s: any) => ({
                                              placeId: s.placeId,
                                              name: s.name,
                                              lat: s.lat ?? s.coordinates?.lat,
                                              lon: s.lon ?? s.coordinates?.lon,
                                            }))
                                          )
                                        )
                                      }
                                      activeScale={0.95}
                                      style={{
                                        backgroundColor: '#D4AF37',
                                        paddingHorizontal: 12,
                                        paddingVertical: 7,
                                        borderRadius: 999,
                                      }}
                                    >
                                      <Text style={{ fontSize: 12, fontWeight: '800', color: '#09090B' }}>
                                        Enable GPS
                                      </Text>
                                    </AnimatedPressable>
                                    <AnimatedPressable
                                      onPress={() => {
                                        setGpsPromptDay(null);
                                        onStartRouteOnMap(
                                          rawStops.map((s: any) => ({
                                            placeId: s.placeId,
                                            name: s.name,
                                            lat: s.lat ?? s.coordinates?.lat,
                                            lon: s.lon ?? s.coordinates?.lon,
                                          }))
                                        );
                                      }}
                                      activeScale={0.95}
                                      style={{
                                        paddingHorizontal: 12,
                                        paddingVertical: 7,
                                        borderRadius: 999,
                                        borderWidth: 1,
                                        borderColor: colors.border,
                                      }}
                                    >
                                      <Text style={{ fontSize: 12, fontWeight: '600', color: colors.textSecondary }}>
                                        Route without GPS
                                      </Text>
                                    </AnimatedPressable>
                                  </View>
                                </View>
                              )}
                              <AnimatedPressable
                                onPress={() => {
                                  const payload = rawStops.map((s: any) => ({
                                    placeId: s.placeId,
                                    name: s.name,
                                    lat: s.lat ?? s.coordinates?.lat,
                                    lon: s.lon ?? s.coordinates?.lon,
                                  }));
                                  if (!userCoords) {
                                    setGpsPromptDay(d.dayNumber);
                                    requestGps(() => onStartRouteOnMap(payload));
                                    return;
                                  }
                                  onStartRouteOnMap(payload);
                                }}
                                activeScale={0.97}
                                style={{
                                  marginTop: 4,
                                  backgroundColor: '#D4AF37',
                                  paddingVertical: 12,
                                  borderRadius: 999,
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                <Text
                                  style={{
                                    fontSize: 14,
                                    fontWeight: '800',
                                    fontFamily: Platform.select({
                                      web: "'Syne', 'Inter', system-ui, sans-serif",
                                      default: 'Syne_800ExtraBold',
                                    }),
                                    color: '#09090B',
                                  }}
                                >
                                  Route on Map
                                </Text>
                              </AnimatedPressable>
                            </>
                          )}
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            ))}
        </ScrollView>

        {/* Custom Skip Confirmation Popup */}
        <Modal
          visible={!!pendingSkipStop}
          transparent
          animationType="fade"
          onRequestClose={() => setPendingSkipStop(null)}
        >
          <View
            style={{
              flex: 1,
              backgroundColor: 'rgba(0,0,0,0.6)',
              justifyContent: 'center',
              alignItems: 'center',
              paddingHorizontal: 24,
            }}
          >
            <View
              style={{
                width: '100%',
                maxWidth: 360,
                borderRadius: 18,
                padding: 20,
                backgroundColor: isNight ? '#121215' : '#FFFFFF',
                borderWidth: 1,
                borderColor: colors.border,
                gap: 12,
              }}
            >
              <Text
                style={{
                  fontSize: 18,
                  fontWeight: '800',
                  fontFamily: Platform.select({
                    web: "'Syne', 'Inter', system-ui, sans-serif",
                    default: 'Syne_800ExtraBold',
                  }),
                  color: colors.textPrimary,
                }}
              >
                Skip this stop?
              </Text>
              <Text style={{ fontSize: 13, color: colors.textSecondary, lineHeight: 19 }}>
                Are you sure you want to remove "{pendingSkipStop?.title}" from this day's route?
              </Text>
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 4 }}>
                <AnimatedPressable
                  onPress={() => setPendingSkipStop(null)}
                  activeScale={0.95}
                  style={{
                    paddingHorizontal: 16,
                    paddingVertical: 10,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: '700',
                      fontFamily: Platform.select({
                        web: "'Syne', 'Inter', system-ui, sans-serif",
                        default: 'Syne_800ExtraBold',
                      }),
                      color: colors.textPrimary,
                    }}
                  >
                    {t('common.cancel')}
                  </Text>
                </AnimatedPressable>
                <AnimatedPressable
                  onPress={() => {
                    if (pendingSkipStop) {
                      setSkippedStopIds((prev) => ({ ...prev, [pendingSkipStop.id]: true }));
                    }
                    setPendingSkipStop(null);
                  }}
                  activeScale={0.95}
                  style={{
                    paddingHorizontal: 18,
                    paddingVertical: 10,
                    borderRadius: 999,
                    backgroundColor: '#D4AF37',
                  }}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: '800',
                      fontFamily: Platform.select({
                        web: "'Syne', 'Inter', system-ui, sans-serif",
                        default: 'Syne_800ExtraBold',
                      }),
                      color: '#09090B',
                    }}
                  >
                    Skip
                  </Text>
                </AnimatedPressable>
              </View>
            </View>
          </View>
        </Modal>

        {/* Location & Building Details Modal */}
        <LocationDetailsModal
          visible={!!selectedLandmarkId}
          landmarkId={selectedLandmarkId}
          onClose={() => setSelectedLandmarkId(null)}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  contentWrap: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  screenTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.day.textPrimary,
  },
  screenSubtitle: {
    fontSize: 12,
    color: Colors.day.textSecondary,
    marginTop: 2,
  },
  variantBanner: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: '#9E7B16',
    ...(Platform.OS === 'web'
      ? ({ backgroundImage: 'linear-gradient(180deg, #854D0E 0%, #B8860B 100%)' } as any)
      : {}),
    paddingTop: 14,
    paddingBottom: 64,
    paddingLeft: 16,
    paddingRight: 12,
    borderRadius: 16,
    marginBottom: 8,
  },
  variantBannerTitle: {
    color: '#FFFFFF',
    fontFamily: Typography.display,
    fontSize: 18,
    lineHeight: 22,
    marginRight: 22,
  },
  variantBannerSub: {
    color: 'rgba(255, 255, 255, 0.88)',
    fontSize: 12,
    lineHeight: 16,
    marginTop: 3,
  },
  variantBannerMascot: {
    position: 'absolute',
    right: -3,
    bottom: -10,
  },
  variantBannerTrail: {
    position: 'absolute',
    bottom: 11,
    left: 16,
    height: 42,
  },
  currentRoute: {
    fontSize: 12,
    marginBottom: 14,
    marginHorizontal: 4,
  },
  switchVariantBtn: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.4)',
    marginTop: 10,
    minHeight: 34,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    justifyContent: 'center',
  },
  switchVariantBtnPressed: {
    opacity: 0.82,
  },
  switchVariantBtnText: {
    color: '#FFF4CD',
    fontFamily: Typography.display,
    fontSize: 13,
  },
  recalculateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.day.bgSurface,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: Colors.day.bgSubtle,
  },
  recalculateText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.day.brandPrimary,
  },
  daysContainer: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 14,
  },
  dayTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 12,
    alignItems: 'center',
  },
  dayTabActive: {
    backgroundColor: Colors.day.brandPrimary,
  },
  dayTabInactive: {
    backgroundColor: Colors.day.bgSurface,
    borderWidth: 1,
    borderColor: Colors.day.bgSubtle,
  },
  dayLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.day.textPrimary,
  },
  dayLabelActive: {
    color: '#FFFFFF',
  },
  dayCity: {
    fontSize: 10,
    color: Colors.day.textSecondary,
    marginTop: 2,
  },
  dayCityActive: {
    color: '#D5DFFA',
  },
  summaryCard: {
    backgroundColor: Colors.day.bgSurface,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Colors.day.bgSubtle,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  summaryItem: {
    alignItems: 'center',
  },
  summaryVal: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.day.textPrimary,
    marginTop: 4,
  },
  summaryValGreen: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.status.success,
  },
  summarySub: {
    fontSize: 10.5,
    color: Colors.day.textSecondary,
    marginTop: 1,
  },
  summaryDivider: {
    width: 1,
    height: 32,
    backgroundColor: Colors.day.bgSubtle,
  },
  timelineScroll: {
    flex: 1,
  },
  timelineRow: {
    flexDirection: 'row',
    marginBottom: 14,
  },
  timeColumn: {
    width: 58,
    alignItems: 'center',
    marginRight: 10,
  },
  stopTime: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.day.textSecondary,
    marginBottom: 6,
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  dotVisited: {
    backgroundColor: Colors.status.success,
  },
  dotActive: {
    backgroundColor: Colors.day.brandSecondary,
    borderWidth: 3,
    borderColor: '#E0F7FA',
  },
  dotPending: {
    backgroundColor: Colors.day.bgSubtle,
  },
  verticalTrack: {
    width: 2,
    flex: 1,
    backgroundColor: Colors.day.bgSubtle,
    marginTop: 4,
  },
  stopCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 3,
    elevation: 1,
  },
  b2bStopCard: {
    borderColor: '#FDE68A',
    backgroundColor: '#FEF3C7',
  },
  stopCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  stopIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 6,
    backgroundColor: '#F4F4F5',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  stopTitleGroup: {
    flex: 1,
  },
  stopTitle: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#09090B',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  metaText: {
    fontSize: 11,
    color: '#71717A',
  },
  metaBullet: {
    color: '#A1A1AA',
  },
  tapDetailsHintRow: {
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#F4F4F5',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  tapDetailsHintText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#71717A',
  },
  b2bNoticeBox: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#FDE68A',
  },
  b2bTag: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#92400E',
    letterSpacing: 0.5,
  },
  b2bPitch: {
    fontSize: 11,
    color: '#78350F',
    marginTop: 2,
  },
  voiceChangeBtn: {
    backgroundColor: '#09090B',
    borderRadius: 10,
    height: 48,
    paddingHorizontal: 16,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    marginBottom: 40,
    borderWidth: 1,
    borderColor: '#09090B',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  voiceChangeText: {
    color: '#FAFAFA',
    fontSize: 13,
    fontWeight: '600',
  },
});
