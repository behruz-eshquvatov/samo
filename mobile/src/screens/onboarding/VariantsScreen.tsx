import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  SafeAreaView,
  StatusBar,
  Platform,
  StyleSheet,
  ScrollView,
  Modal,
  Image,
  Pressable,
  ActivityIndicator,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTripPlan, TripPlanDay } from '../../context/TripPlanContext';
import { useTranslation } from '../../i18n/translations';
import { formatCurrencyAmount } from '../../services/tripPlanner';
import { AnimatedPressable } from '../../components/common/AnimatedPressable';
import { FadeTransition } from '../../components/common/FadeTransition';

const SAMARKAND_IMG = require('../../assets/samarkand.jpg');
const TASHKENT_IMG = require('../../assets/tashkent.jpg');
const HISTORICAL_IMG = require('../../assets/historical.jpg');
const CHOYXONA_IMG = require('../../assets/choyxona.jpg');
const MOSQUE_IMG = require('../../assets/mosque.jpg');
const SILK_ROAD_IMG = require('../../assets/silk_road.jpg');

const COUNTRIES = [
  'United States', 'United Kingdom', 'Germany', 'France', 'Italy', 'Spain',
  'Japan', 'South Korea', 'China', 'India', 'Turkey', 'UAE', 'Russia',
  'Kazakhstan', 'Uzbekistan', 'Canada', 'Australia', 'Netherlands', 'Switzerland',
  'Poland', 'Malaysia', 'Indonesia', 'Singapore', 'Saudi Arabia', 'Brazil',
];

function getCityImage(city: string, dayIndex: number) {
  const c = city.toLowerCase();
  if (c.includes('samarkand')) return SAMARKAND_IMG;
  if (c.includes('tashkent')) return TASHKENT_IMG;
  if (c.includes('khiva')) return HISTORICAL_IMG;
  return dayIndex % 2 === 0 ? MOSQUE_IMG : CHOYXONA_IMG;
}

function getHotelForCity(city: string, variantId: 'A' | 'B' | 'C') {
  const c = city.toLowerCase();
  if (c.includes('samarkand')) {
    return variantId === 'A'
      ? 'Registan Plaza Hotel'
      : variantId === 'B'
      ? 'Bibikhanum Boutique'
      : 'Zarafshon Parkside';
  }
  if (c.includes('bukhara')) {
    return variantId === 'A'
      ? 'Minzifa Boutique Hotel'
      : variantId === 'B'
      ? 'Lyabi House Hotel'
      : 'Omar Khayyam Hotel';
  }
  return variantId === 'A'
    ? 'Lotte City Hotel Tashkent'
    : variantId === 'B'
    ? 'Hyatt Regency Tashkent'
    : 'Ichan Qal’a Premium';
}

interface DraggableHorizontalScrollProps {
  children: React.ReactNode;
  snapToInterval?: number;
  contentContainerStyle?: any;
  style?: any;
}

const DraggableHorizontalScroll: React.FC<DraggableHorizontalScrollProps> = ({
  children,
  snapToInterval,
  contentContainerStyle,
  style,
}) => {
  const scrollRef = useRef<any>(null);
  const isDragging = useRef(false);
  const startX = useRef(0);
  const currentScrollX = useRef(0);
  const startScrollX = useRef(0);

  const snapToNearest = () => {
    if (!snapToInterval) return;
    const snappedX = Math.round(currentScrollX.current / snapToInterval) * snapToInterval;
    currentScrollX.current = snappedX;
    scrollRef.current?.scrollTo({ x: snappedX, animated: true });
  };

  const webProps =
    Platform.OS === 'web'
      ? {
          onMouseDown: (e: any) => {
            isDragging.current = true;
            startX.current = e.pageX;
            startScrollX.current = currentScrollX.current;
          },
          onMouseMove: (e: any) => {
            if (!isDragging.current) return;
            const dx = e.pageX - startX.current;
            const nextX = Math.max(0, startScrollX.current - dx);
            currentScrollX.current = nextX;
            scrollRef.current?.scrollTo({ x: nextX, animated: false });
          },
          onMouseUp: () => {
            if (isDragging.current) {
              isDragging.current = false;
              snapToNearest();
            }
          },
          onMouseLeave: () => {
            if (isDragging.current) {
              isDragging.current = false;
              snapToNearest();
            }
          },
        }
      : {};

  return (
    <View style={style} {...(webProps as any)}>
      <ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={(e) => {
          if (!isDragging.current) {
            currentScrollX.current = e.nativeEvent.contentOffset.x;
          }
        }}
        contentContainerStyle={contentContainerStyle}
      >
        {children}
      </ScrollView>
    </View>
  );
};

interface VariantsScreenProps {
  onSelectVariant: (data: {
    variantId: 'A' | 'B' | 'C';
    name: string;
    originCountry: string;
  }) => void;
  onRegenerate: () => void;
  onEditPreferences?: () => void;
}

export const VariantsScreen: React.FC<VariantsScreenProps> = ({
  onSelectVariant,
  onRegenerate,
  onEditPreferences,
}) => {
  const { variants, variantsLoading, variantsError, preferences } = useTripPlan();
  const { t } = useTranslation();
  const [detailItem, setDetailItem] = useState<{
    type: 'place' | 'hotel' | 'transfer';
    name: string;
    city: string;
    image: any;
    day?: TripPlanDay;
  } | null>(null);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [audioProgress, setAudioProgress] = useState(0);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!isAudioPlaying) return;
    const interval = setInterval(() => {
      setAudioProgress((prev) => {
        if (prev >= 32) {
          setIsAudioPlaying(false);
          return 0;
        }
        return prev + 1;
      });
    }, 250);
    return () => clearInterval(interval);
  }, [isAudioPlaying]);

  const syneFont = Platform.select({
    web: "'Syne', 'Inter', system-ui, sans-serif",
    default: 'Syne_800ExtraBold',
  });

  const interFont = Platform.select({
    web: "'Inter', system-ui, sans-serif",
    default: 'Inter_500Medium',
  });

  const targetDays = Math.max(1, preferences.durationDays || 5);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <SafeAreaView style={styles.safeArea}>
        <FadeTransition transitionKey="variants" style={{ flex: 1 }}>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.header}>
              <Text style={[styles.title, { fontFamily: syneFont }]}>
                {t('variants.title')}
              </Text>
              <Text style={{ fontSize: 13, color: '#64748B', marginTop: 4 }}>
                {preferences.durationDays} {t('variants.days')} · {preferences.selectedCities.join(' & ')} ·{' '}
                {formatCurrencyAmount(preferences.budgetUsd, preferences.budgetCurrency)} {t('variants.budgetLabel')}
              </Text>
            </View>

            {variantsLoading ? (
              <View style={{ gap: 20, marginTop: 8 }}>
                {[0, 1].map((idx) => (
                  <View key={idx} style={styles.card}>
                    <View style={styles.optionHeaderRow}>
                      <View style={{ width: 90, height: 18, borderRadius: 6, backgroundColor: '#E2E8F0' }} />
                      <View style={{ width: 110, height: 22, borderRadius: 999, backgroundColor: '#F1F5F9' }} />
                    </View>
                    <View style={{ width: '68%', height: 20, borderRadius: 6, backgroundColor: '#E2E8F0', marginBottom: 6 }} />
                    <View style={{ width: '88%', height: 14, borderRadius: 6, backgroundColor: '#F1F5F9', marginBottom: 14 }} />
                    <View style={{ flexDirection: 'row', gap: 12, overflow: 'hidden', marginBottom: 14 }}>
                      {[0, 1].map((cardIdx) => (
                        <View
                          key={cardIdx}
                          style={{
                            width: 240,
                            height: 220,
                            borderRadius: 18,
                            backgroundColor: '#F8FAFC',
                            borderWidth: 1,
                            borderColor: '#E2E8F0',
                            overflow: 'hidden',
                          }}
                        >
                          <View style={{ width: '100%', height: 115, backgroundColor: '#E2E8F0' }} />
                          <View style={{ padding: 12, gap: 8 }}>
                            <View style={{ width: '75%', height: 16, borderRadius: 6, backgroundColor: '#E2E8F0' }} />
                            <View style={{ width: '92%', height: 12, borderRadius: 6, backgroundColor: '#F1F5F9' }} />
                            <View style={{ width: '40%', height: 14, borderRadius: 6, backgroundColor: '#E2E8F0', marginTop: 4 }} />
                          </View>
                        </View>
                      ))}
                    </View>
                    <View style={{ width: '100%', height: 48, borderRadius: 999, backgroundColor: '#E2E8F0' }} />
                  </View>
                ))}
              </View>
            ) : (
              <>
                {variantsError && (
                  <View
                    style={{
                      backgroundColor: '#FEF2F2',
                      borderRadius: 14,
                      padding: 12,
                      marginBottom: 14,
                      borderWidth: 1,
                      borderColor: '#FECACA',
                    }}
                  >
                    <Text style={{ fontSize: 13, color: '#B91C1C', fontWeight: '600' }}>
                      {variantsError} Showing curated backup routes.
                    </Text>
                  </View>
                )}

                <View style={styles.list}>
                  {variants.slice(0, 2).map((v) => {
                    const slides: {
                      id: string;
                      badge: string;
                      title: string;
                      desc: string;
                      cost: number;
                      city: string;
                      image: any;
                      type: 'place' | 'hotel' | 'transfer';
                      day?: TripPlanDay;
                    }[] = [];

                    v.days.forEach((day, i) => {
                      if (day.transfer) {
                        slides.push({
                          id: `transfer-${v.id}-${i}`,
                          badge: `Day ${day.dayNumber} · ${day.transfer.mode.toUpperCase()}`,
                          title: `${day.transfer.fromCity} → ${day.transfer.toCity}`,
                          desc: `${day.transfer.serviceName} (${Math.floor(day.transfer.durationMinutes / 60)}h ${day.transfer.durationMinutes % 60}m)${day.transfer.departureTime ? ` departing ${day.transfer.departureTime}` : ''}. Smooth intercity transfer.`,
                          cost: day.transfer.estCostUsd,
                          city: `${day.transfer.fromCity} → ${day.transfer.toCity}`,
                          image: SILK_ROAD_IMG,
                          type: 'transfer',
                          day,
                        });
                      }

                      const stayName = day.stay?.name || getHotelForCity(day.city, v.id);
                      slides.push({
                        id: `day-${v.id}-${day.dayNumber}`,
                        badge: `Day ${day.dayNumber} · ${day.city}`,
                        title: day.title,
                        desc:
                          day.summary ||
                          `Explore ${day.monuments.join(', ')} and stay overnight at ${stayName}.`,
                        cost: day.budgetEst,
                        city: day.city,
                        image: day.imageUrl ? { uri: day.imageUrl } : getCityImage(day.city, i),
                        type: 'place',
                        day,
                      });
                    });

                    return (
                      <View key={v.id} style={styles.card}>
                        {/* Top of container: Option badge + summary */}
                        <View style={styles.optionHeaderRow}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <Text style={[styles.cardBadge, { fontFamily: syneFont }]}>
                              OPTION {v.id}
                            </Text>
                          </View>
                          <View style={styles.metaBadge}>
                            <Text style={styles.metaText}>
                              {v.days.length} days ·{' '}
                              <Text style={{ color: '#EF4444', fontWeight: '700' }}>
                                {formatCurrencyAmount(v.totalBudget, preferences.budgetCurrency)} total
                              </Text>
                            </Text>
                          </View>
                        </View>

                        <Text
                          style={{
                            fontSize: 16,
                            fontWeight: '800',
                            color: '#0F172A',
                            marginBottom: 2,
                          }}
                        >
                          {v.name}
                        </Text>
                        <Text
                          style={{
                            fontSize: 12,
                            color: '#64748B',
                            marginBottom: 12,
                          }}
                          numberOfLines={2}
                        >
                          {v.tagline}
                        </Text>

                        {/* Horizontal Day-by-Day Slider */}
                        <DraggableHorizontalScroll
                          snapToInterval={252}
                          contentContainerStyle={styles.daySliderContent}
                          style={styles.daySlider}
                        >
                          {slides.map((slide) => (
                            <View key={slide.id} style={styles.dayCard}>
                              <View style={styles.dayImageWrap}>
                                <Image
                                  source={
                                    failedImages[slide.id] && slide.day
                                      ? getCityImage(slide.day.city, slide.day.dayNumber - 1)
                                      : slide.image
                                  }
                                  style={styles.dayImage}
                                  resizeMode="cover"
                                  onError={() =>
                                    setFailedImages((prev) =>
                                      prev[slide.id] ? prev : { ...prev, [slide.id]: true }
                                    )
                                  }
                                />
                                <View style={styles.dayBadge}>
                                  <Text style={[styles.dayBadgeText, { fontFamily: interFont }]}>
                                    {slide.badge}
                                  </Text>
                                </View>
                              </View>
                              <View style={styles.dayBody}>
                                <View>
                                  <Text style={[styles.dayTitle, { fontFamily: interFont }]} numberOfLines={2}>
                                    {slide.title}
                                  </Text>
                                  <Text style={[styles.dayDesc, { fontFamily: interFont }]} numberOfLines={3}>
                                    {slide.desc}
                                  </Text>
                                </View>

                                {/* Single Travelling Price + Centered Bigger Explore Button */}
                                <View style={styles.dayFooter}>
                                  <Text style={[styles.costBreakdown, { fontFamily: interFont }]}>
                                    {formatCurrencyAmount(slide.cost, preferences.budgetCurrency)}
                                  </Text>

                                  <AnimatedPressable
                                    onPress={() =>
                                      setDetailItem({
                                        type: slide.type,
                                        name: slide.title,
                                        city: slide.city,
                                        image: slide.image,
                                        day: slide.day,
                                      })
                                    }
                                    activeScale={0.96}
                                    style={styles.exploreBtn}
                                  >
                                    <Text style={[styles.exploreBtnText, { fontFamily: interFont }]}>
                                      Explore
                                    </Text>
                                    <Svg width={14} height={14} viewBox="0 0 24 24" fill="none">
                                      <Path
                                        d="M7 17L17 7M17 7H7M17 7V17"
                                        stroke="#0F172A"
                                        strokeWidth={2.4}
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                      />
                                    </Svg>
                                  </AnimatedPressable>
                                </View>
                              </View>
                            </View>
                          ))}
                        </DraggableHorizontalScroll>

                        {/* Select Button under each slider */}
                        <AnimatedPressable
                          onPress={() =>
                            onSelectVariant({
                              variantId: v.id,
                              name: v.name,
                              originCountry: preferences.originCountry,
                            })
                          }
                          activeScale={0.96}
                          style={styles.selectBtn}
                        >
                          <Text style={[styles.selectBtnText, { fontFamily: syneFont }]}>
                            Select Option {v.id}
                          </Text>
                        </AnimatedPressable>
                      </View>
                    );
                  })}
                </View>

                <AnimatedPressable
                  onPress={onRegenerate}
                  activeScale={0.96}
                  style={styles.regenerateBtn}
                >
                  <Text style={[styles.regenerateBtnText, { fontFamily: syneFont }]}>
                    Don’t like these? Regenerate
                  </Text>
                </AnimatedPressable>

                {onEditPreferences && (
                  <Pressable
                    onPress={onEditPreferences}
                    style={{ alignSelf: 'center', paddingVertical: 10, marginBottom: 12 }}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '600', color: '#64748B' }}>
                      Edit preferences, duration or budget
                    </Text>
                  </Pressable>
                )}
              </>
            )}
          </ScrollView>
        </FadeTransition>
      </SafeAreaView>

      {/* 85% Height Bottom Sheet for Place / Hotel Details */}
      <Modal
        visible={detailItem !== null}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setIsAudioPlaying(false);
          setDetailItem(null);
        }}
      >
        <Pressable
          style={styles.sheetBackdrop}
          onPress={() => {
            setIsAudioPlaying(false);
            setDetailItem(null);
          }}
        >
          <Pressable style={styles.sheetContainer} onPress={(e) => e.stopPropagation()}>
            <View style={styles.sheetHandle} />
            {detailItem && (
              <ScrollView showsVerticalScrollIndicator={false}>
                {/* Horizontal Image Slider */}
                <DraggableHorizontalScroll
                  snapToInterval={348}
                  contentContainerStyle={{ paddingHorizontal: 20 }}
                  style={styles.sheetSlider}
                >
                  {[detailItem.image, SAMARKAND_IMG, TASHKENT_IMG].map((img, i) => (
                    <Image key={i} source={img} style={styles.sheetImage} resizeMode="cover" />
                  ))}
                </DraggableHorizontalScroll>

                <View style={styles.sheetBody}>
                  <Text style={styles.sheetType}>
                    {detailItem.type === 'transfer'
                      ? 'INTERCITY TRANSFER'
                      : detailItem.type === 'hotel'
                      ? 'ACCOMMODATION'
                      : `DAY ${detailItem.day?.dayNumber ?? ''} ITINERARY`}{' '}
                    · {detailItem.city.toUpperCase()}
                  </Text>
                  <Text style={[styles.sheetTitle, { fontFamily: syneFont }]}>
                    {detailItem.name}
                  </Text>
                  <Text style={styles.sheetDesc}>
                    {detailItem.day?.summary ||
                      (detailItem.type === 'hotel'
                        ? `Comfortable stay in the heart of ${detailItem.city}.`
                        : `Curated Silk Road highlights in ${detailItem.city}.`)}
                  </Text>

                  {/* Real Stops & Stay Breakdown */}
                  <View style={styles.infoBox}>
                    {detailItem.day?.stops && detailItem.day.stops.length > 0 && (
                      <View style={{ gap: 6, marginBottom: 4 }}>
                        <Text style={styles.infoLabel}>Planned Stops:</Text>
                        {detailItem.day.stops.map((stop) => (
                          <Text key={stop.placeId} style={styles.infoRow}>
                            • {stop.name} ({stop.category.replace('_', ' ')})
                            {stop.priceUsd > 0 ? ` · ~$${stop.priceUsd}` : ' · Free'}
                          </Text>
                        ))}
                      </View>
                    )}
                    {detailItem.day?.stay && (
                      <Text style={styles.infoRow}>
                        <Text style={styles.infoLabel}>Overnight Stay: </Text>
                        {detailItem.day.stay.name} (~${detailItem.day.stay.nightlyUsd}/night)
                      </Text>
                    )}
                    {detailItem.day?.transfer && (
                      <Text style={styles.infoRow}>
                        <Text style={styles.infoLabel}>Transfer: </Text>
                        {detailItem.day.transfer.mode.toUpperCase()} · {detailItem.day.transfer.serviceName} ({detailItem.day.transfer.durationMinutes} min)
                      </Text>
                    )}
                    {detailItem.day && (
                      <Text style={styles.infoRow}>
                        <Text style={styles.infoLabel}>Pace & Distance: </Text>
                        {detailItem.day.duration} · {detailItem.day.distance}
                      </Text>
                    )}
                  </View>

                  {/* System-themed Full-Width Audio Player */}
                  {detailItem.type === 'place' && (
                    <Pressable
                      onPress={() => setIsAudioPlaying(!isAudioPlaying)}
                      style={styles.audioPlayerCard}
                    >
                      <View style={styles.audioPlayCircle}>
                        <Text style={styles.audioPlayIcon}>{isAudioPlaying ? '❚❚' : '▶'}</Text>
                      </View>
                      <View style={styles.audioWaveWrap}>
                        <View style={styles.waveformRow}>
                          {[
                            10, 18, 12, 24, 16, 22, 10, 20, 26, 14, 18, 24, 12, 16, 22, 14,
                            10, 18, 24, 14, 20, 26, 12, 18, 22, 14, 10, 20, 16, 24, 14, 10,
                          ].map((h, idx) => (
                            <View
                              key={idx}
                              style={[
                                styles.waveBar,
                                {
                                  height: h,
                                  backgroundColor:
                                    idx < audioProgress ? '#D4AF37' : '#CBD5E1',
                                },
                              ]}
                            />
                          ))}
                        </View>
                        <View style={styles.audioMetaRow}>
                          <Text style={styles.audioMeta}>
                            {isAudioPlaying ? 'Playing Audio Story…' : 'Audio Story'}
                          </Text>
                          <Text style={styles.audioMeta}>01:24</Text>
                        </View>
                      </View>
                    </Pressable>
                  )}
                </View>
              </ScrollView>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  safeArea: { flex: 1 },
  scroll: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 56,
    paddingBottom: 36,
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  list: { gap: 0 },
  skeletonCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 20,
    padding: 18,
    gap: 10,
  },
  skeletonLineShort: {
    width: 80,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#E2E8F0',
  },
  skeletonLineTitle: {
    width: '70%',
    height: 20,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
  },
  skeletonLineBody: {
    width: '90%',
    height: 14,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
  },
  card: {
    paddingTop: 24,
    paddingBottom: 24,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  optionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  cardBadge: {
    fontSize: 12,
    fontWeight: '800',
    color: '#D4AF37',
    letterSpacing: 1,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
  },
  cardTagline: {
    fontSize: 13,
    lineHeight: 19,
    color: '#64748B',
    marginBottom: 10,
  },
  cardMeta: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: 14,
  },
  metaBadge: {
    backgroundColor: '#F1F5F9',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  metaText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  daySlider: {
    marginBottom: 14,
  },
  daySliderContent: {
    gap: 12,
  },
  dayCard: {
    width: 240,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
  },
  dayImageWrap: {
    position: 'relative',
    width: '100%',
    height: 168,
  },
  dayImage: {
    width: '100%',
    height: '100%',
  },
  dayBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  dayBadgeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  dayBody: {
    flex: 1,
    padding: 12,
    justifyContent: 'space-between',
    gap: 10,
  },
  dayLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  transferPill: {
    backgroundColor: '#EFF6FF',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  transferText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#1D4ED8',
  },
  dayTitle: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#0F172A',
    marginBottom: 6,
  },
  dayDesc: {
    fontSize: 12,
    lineHeight: 17,
    color: '#64748B',
  },
  dayFooter: {
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 8,
    marginTop: 4,
    gap: 8,
  },
  costBreakdown: {
    fontSize: 16,
    fontWeight: '600',
    color: '#EF4444',
  },
  exploreBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F1F5F9',
    borderRadius: 999,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  exploreBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  selectBtn: {
    width: '100%',
    height: 46,
    borderRadius: 999,
    backgroundColor: '#D4AF37',
    justifyContent: 'center',
    alignItems: 'center',
  },
  selectBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  regenerateBtn: {
    marginTop: 20,
    paddingVertical: 14,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  regenerateBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    gap: 12,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
  },
  modalDesc: {
    fontSize: 14,
    lineHeight: 20,
    color: '#64748B',
    textAlign: 'center',
    marginBottom: 4,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 15,
    color: '#0F172A',
  },
  suggestionsBox: {
    position: 'absolute',
    top: 52,
    left: 0,
    right: 0,
    zIndex: 30,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 6,
  },
  suggestionItem: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  suggestionText: {
    fontSize: 14,
    color: '#0F172A',
    fontWeight: '500',
  },
  continueBtn: {
    width: '100%',
    height: 54,
    borderRadius: 999,
    backgroundColor: '#D4AF37',
    justifyContent: 'center',
    alignItems: 'center',
  },
  continueBtnText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    height: '85%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
  },
  sheetHandle: {
    width: 44,
    height: 5,
    borderRadius: 999,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginVertical: 12,
  },
  sheetSlider: {
    width: '100%',
    height: 220,
  },
  sheetImage: {
    width: 340,
    height: 220,
    marginRight: 8,
    borderRadius: 16,
  },
  sheetBody: {
    padding: 20,
    gap: 10,
  },
  sheetType: {
    fontSize: 11,
    fontWeight: '700',
    color: '#D4AF37',
    letterSpacing: 1,
  },
  sheetTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
  },
  sheetDesc: {
    fontSize: 14,
    lineHeight: 21,
    color: '#475569',
  },
  infoBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 14,
    gap: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  infoRow: {
    fontSize: 13,
    lineHeight: 19,
    color: '#334155',
  },
  infoLabel: {
    fontWeight: '700',
    color: '#0F172A',
  },
  audioPlayerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 18,
    padding: 14,
    marginTop: 6,
  },
  audioPlayCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#D4AF37',
    justifyContent: 'center',
    alignItems: 'center',
  },
  audioPlayIcon: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  audioWaveWrap: {
    flex: 1,
    gap: 6,
  },
  waveformRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    height: 26,
  },
  waveBar: {
    width: 3,
    borderRadius: 2,
  },
  audioMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  audioMeta: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
  },
});
