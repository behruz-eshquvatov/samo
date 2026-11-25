import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  ScrollView,
  Platform,
  StatusBar,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { Typography } from '../../theme/typography';
import { MicIcon, SparklesIcon } from '../common/SvgIcons';
import { SafarMascotAvatar } from '../mascot/SafarMascotAvatar';
import { AnimatedPressable } from '../common/AnimatedPressable';
import { LocationDetailsModal } from '../landmarks/LocationDetailsModal';

const { width } = Dimensions.get('window');
const CARD_WIDTH = width - 48;
const CARD_GAP = 12;

interface RouteVariantData {
  id: 'A' | 'B' | 'C';
  badgeTitle: string;
  subBadgeText: string;
  title: string;
  estTotal: string;
  stopsCount: string;
  walkingKm: string;
  pills: string[];
  partnerPerk: string;
  day1_2: { label: string; city: string; dotColor: string };
  day3_5: { label: string; city: string; dotColor: string };
}

const ROUTE_VARIANTS: RouteVariantData[] = [
  {
    id: 'A',
    badgeTitle: 'VARIANT A',
    subBadgeText: 'Best match',
    title: 'Architectural Wonders &\nPlov Trail',
    estTotal: '$540',
    stopsCount: '18',
    walkingKm: '12 km',
    pills: ['Registan', 'Chorsu', 'Khast Imam'],
    partnerPerk: '2 partner chaikhanas',
    day1_2: { label: 'Day 1–2', city: 'Tashkent', dotColor: '#0284C7' },
    day3_5: { label: 'Day 3–5', city: 'Samarkand', dotColor: '#D97706' },
  },
  {
    id: 'B',
    badgeTitle: 'VARIANT B',
    subBadgeText: 'Deep immersion',
    title: 'Hidden Mahallas & Bazaar\nImmersion',
    estTotal: '$410',
    stopsCount: '22',
    walkingKm: '16 km',
    pills: ['Chorsu', 'Old Mahallas', 'Hazrati Imam'],
    partnerPerk: '3 partner chaikhanas',
    day1_2: { label: 'Day 1–3', city: 'Tashkent', dotColor: '#0284C7' },
    day3_5: { label: 'Day 4–5', city: 'Samarkand', dotColor: '#D97706' },
  },
  {
    id: 'C',
    badgeTitle: 'VARIANT C',
    subBadgeText: 'Desert & Guilds',
    title: 'Silk Guilds & Desert\nStargazing',
    estTotal: '$620',
    stopsCount: '15',
    walkingKm: '9 km',
    pills: ['Silk Weavers', 'Aydarkul', 'Registan'],
    partnerPerk: '2 masterclass workshops',
    day1_2: { label: 'Day 1–2', city: 'Tashkent', dotColor: '#0284C7' },
    day3_5: { label: 'Day 3–5', city: 'Samarkand · Desert', dotColor: '#D97706' },
  },
];

interface YourRoutesPlanningViewProps {
  onStartDay1: (variantId: 'A' | 'B' | 'C') => void;
  initialVariant?: 'A' | 'B' | 'C';
}

export const YourRoutesPlanningView: React.FC<YourRoutesPlanningViewProps> = ({
  onStartDay1,
  initialVariant = 'A',
}) => {
  const { isNight, colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [activeVariant, setActiveVariant] = useState<'A' | 'B' | 'C'>(initialVariant);
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null);
  const scrollRef = useRef<any>(null);

  const topInset = Math.max(insets.top, Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 44);

  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offsetX = event.nativeEvent.contentOffset.x;
    const index = Math.round(offsetX / (CARD_WIDTH + CARD_GAP));
    if (index >= 0 && index < ROUTE_VARIANTS.length) {
      setActiveIndex(index);
      setActiveVariant(ROUTE_VARIANTS[index].id);
    }
  };

  const scrollToIndex = (index: number) => {
    scrollRef.current?.scrollTo({
      x: index * (CARD_WIDTH + CARD_GAP),
      animated: true,
    });
    setActiveIndex(index);
    setActiveVariant(ROUTE_VARIANTS[index].id);
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: topInset + 8 }]}>
      <ScrollView
        style={styles.mainScroll}
        contentContainerStyle={styles.mainScrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. SAMO SCHOLAR BRIEFING CARD */}
        <View style={[styles.briefingCard, { backgroundColor: colors.bgSurface, borderColor: colors.border }]}>
          <SafarMascotAvatar
            persona={isNight ? 'oy' : 'kun'}
            size={48}
            outfit="scholar"
            emotion="guiding"
          />
          <View style={styles.briefingTextWrap}>
            <View style={styles.scholarBadgeRow}>
              <SparklesIcon size={13} color={colors.accentGold} />
              <Text style={[styles.scholarTag, { color: colors.brandSecondary, fontFamily: Typography.bodyBold }]}>
                SAMO · SCHOLAR MODE
              </Text>
            </View>
            <Text style={[styles.speechText, { color: colors.textPrimary, fontFamily: Typography.body }]}>
              I checked 212 places and your budget. Here are three ways to spend your five days.
            </Text>
          </View>
        </View>

        {/* 2. SECTION HEADER */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sheetTitle, { color: colors.textPrimary, fontFamily: Typography.display }]}>
            Your routes
          </Text>
          <Text style={[styles.sheetSubtitle, { color: colors.textSecondary, fontFamily: Typography.bodyMedium }]}>
            Swipe · 3 variants
          </Text>
        </View>

        {/* 3. HORIZONTAL SWIPEABLE ROUTE CARDS */}
        <ScrollView
          ref={scrollRef}
          horizontal
          pagingEnabled={false}
          showsHorizontalScrollIndicator={false}
          onScroll={handleScroll}
          scrollEventThrottle={16}
          contentContainerStyle={styles.carouselContainer}
          snapToInterval={CARD_WIDTH + CARD_GAP}
          decelerationRate="fast"
        >
          {ROUTE_VARIANTS.map((item, idx) => {
            const isSelected = activeVariant === item.id;
            return (
              <AnimatedPressable
                key={item.id}
                onPress={() => scrollToIndex(idx)}
                activeScale={0.98}
                style={[
                  styles.variantCard,
                  {
                    width: CARD_WIDTH,
                    backgroundColor: colors.bgSurface,
                    borderColor: isSelected ? colors.primary : colors.border,
                    borderWidth: isSelected ? 1.5 : 1,
                  },
                ]}
              >
                {/* Card Top Row: Badge + Match */}
                <View style={styles.cardTopRow}>
                  <View
                    style={[
                      styles.variantBadge,
                      { backgroundColor: isSelected ? colors.primary : colors.bgSubtle },
                    ]}
                  >
                    <Text
                      style={[
                        styles.variantBadgeText,
                        {
                          color: isSelected ? colors.onPrimary : colors.textSecondary,
                          fontFamily: Typography.bodyBold,
                        },
                      ]}
                    >
                      {item.badgeTitle}
                    </Text>
                  </View>
                  <Text style={[styles.subBadgeText, { color: colors.success, fontFamily: Typography.bodySemiBold }]}>
                    {item.subBadgeText}
                  </Text>
                </View>

                {/* Route Title */}
                <Text
                  style={[styles.routeCardTitle, { color: colors.textPrimary, fontFamily: Typography.displayBold }]}
                  numberOfLines={2}
                >
                  {item.title}
                </Text>

                {/* Metrics Row (Cost, Stops, Walking) */}
                <View style={styles.metricsRow}>
                  <View style={styles.metricCol}>
                    <Text style={[styles.metricVal, { color: colors.textPrimary, fontFamily: Typography.display }]}>
                      {item.estTotal}
                    </Text>
                    <Text style={[styles.metricSub, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                      est. total
                    </Text>
                  </View>
                  <View style={styles.metricCol}>
                    <Text style={[styles.metricVal, { color: colors.textPrimary, fontFamily: Typography.display }]}>
                      {item.stopsCount}
                    </Text>
                    <Text style={[styles.metricSub, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                      stops
                    </Text>
                  </View>
                  <View style={styles.metricCol}>
                    <Text style={[styles.metricVal, { color: colors.textPrimary, fontFamily: Typography.display }]}>
                      {item.walkingKm}
                    </Text>
                    <Text style={[styles.metricSub, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                      walking
                    </Text>
                  </View>
                </View>

                {/* Highlight Tags */}
                <View style={styles.pillsRow}>
                  {item.pills.map((pill) => (
                    <AnimatedPressable
                      key={pill}
                      onPress={() => setSelectedLandmarkId(pill)}
                      activeScale={0.92}
                      style={[styles.grayPill, { backgroundColor: colors.bgSubtle, borderColor: colors.border }]}
                    >
                      <Text style={[styles.grayPillText, { color: colors.textPrimary, fontFamily: Typography.bodySemiBold }]}>
                        {pill}
                      </Text>
                    </AnimatedPressable>
                  ))}
                </View>

                {/* Partner Chaikhanas Perk Pill */}
                <AnimatedPressable
                  onPress={() => setSelectedLandmarkId('chustiy-chaikhana')}
                  activeScale={0.94}
                  style={[
                    styles.partnerPerkPill,
                    {
                      backgroundColor: isNight ? '#1E1912' : '#FFFBEB',
                      borderColor: isNight ? '#451A03' : '#FDE68A',
                    },
                  ]}
                >
                  <Text style={[styles.partnerPerkText, { color: colors.accentGold, fontFamily: Typography.bodySemiBold }]}>
                    {item.partnerPerk} · Tap details
                  </Text>
                </AnimatedPressable>

                {/* Thin Divider */}
                <View style={[styles.cardDivider, { backgroundColor: colors.border }]} />

                {/* Day Breakdown Row */}
                <View style={styles.dayBreakdownRow}>
                  <View style={styles.dayCol}>
                    <View style={styles.dotLabelRow}>
                      <View style={[styles.colorDot, { backgroundColor: item.day1_2.dotColor }]} />
                      <Text style={[styles.daySubLabel, { color: colors.textSecondary, fontFamily: Typography.bodyMedium }]}>
                        {item.day1_2.label}
                      </Text>
                    </View>
                    <Text style={[styles.dayCityText, { color: colors.textPrimary, fontFamily: Typography.bodyBold }]}>
                      {item.day1_2.city}
                    </Text>
                  </View>

                  <View style={styles.dayCol}>
                    <View style={styles.dotLabelRow}>
                      <View style={[styles.colorDot, { backgroundColor: item.day3_5.dotColor }]} />
                      <Text style={[styles.daySubLabel, { color: colors.textSecondary, fontFamily: Typography.bodyMedium }]}>
                        {item.day3_5.label}
                      </Text>
                    </View>
                    <Text style={[styles.dayCityText, { color: colors.textPrimary, fontFamily: Typography.bodyBold }]}>
                      {item.day3_5.city}
                    </Text>
                  </View>
                </View>
              </AnimatedPressable>
            );
          })}
        </ScrollView>

        {/* 4. PAGINATION DOTS */}
        <View style={styles.paginationRow}>
          {ROUTE_VARIANTS.map((item, idx) => (
            <AnimatedPressable
              key={item.id}
              onPress={() => scrollToIndex(idx)}
              activeScale={0.88}
              style={[
                styles.pageDot,
                {
                  width: activeIndex === idx ? 22 : 8,
                  backgroundColor: activeIndex === idx ? colors.primary : colors.border,
                },
              ]}
            >
              <View />
            </AnimatedPressable>
          ))}
        </View>

        {/* 5. VOICE MODIFICATION SUGGESTION */}
        <View style={[styles.voicePromptCard, { backgroundColor: colors.bgSurface, borderColor: colors.border }]}>
          <MicIcon size={18} color={colors.brandSecondary} strokeWidth={2.2} />
          <Text style={[styles.voicePromptText, { color: colors.textSecondary, fontFamily: Typography.body }]}>
            Say it to change it:{' '}
            <Text style={[styles.voicePromptBold, { color: colors.textPrimary, fontFamily: Typography.bodySemiBold }]}>
              “Keep A, but swap the afternoon gallery for a market.”
            </Text>
          </Text>
        </View>

        {/* 6. BOTTOM ACTION AREA */}
        <View style={styles.actionRow}>
          <AnimatedPressable
            activeScale={0.92}
            style={[styles.micCircleBtn, { backgroundColor: colors.bgSurface, borderColor: colors.border }]}
          >
            <MicIcon size={22} color={colors.brandSecondary} strokeWidth={2.2} />
          </AnimatedPressable>

          <AnimatedPressable
            onPress={() => onStartDay1(activeVariant)}
            activeScale={0.96}
            style={[styles.primaryCTA, { backgroundColor: colors.primary }]}
          >
            <Text style={[styles.primaryCTAText, { color: colors.onPrimary, fontFamily: Typography.displayBold }]}>
              Keep Variant {activeVariant} · Start Day 1
            </Text>
          </AnimatedPressable>
        </View>
      </ScrollView>

      {/* Landmark & Building Details Modal */}
      <LocationDetailsModal
        visible={!!selectedLandmarkId}
        landmarkId={selectedLandmarkId}
        onClose={() => setSelectedLandmarkId(null)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  mainScroll: {
    flex: 1,
  },
  mainScrollContent: {
    paddingBottom: 28,
  },
  briefingCard: {
    marginHorizontal: 16,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 18,
  },
  briefingTextWrap: {
    flex: 1,
  },
  scholarBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 3,
  },
  scholarTag: {
    fontSize: 10,
    letterSpacing: 0.6,
  },
  speechText: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    paddingHorizontal: 18,
    marginBottom: 12,
  },
  sheetTitle: {
    fontSize: 22,
    letterSpacing: -0.4,
  },
  sheetSubtitle: {
    fontSize: 12,
  },
  carouselContainer: {
    paddingHorizontal: 18,
    gap: CARD_GAP,
  },
  variantCard: {
    borderRadius: 16,
    padding: 16,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  variantBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
  },
  variantBadgeText: {
    fontSize: 10,
    letterSpacing: 0.6,
  },
  subBadgeText: {
    fontSize: 12,
  },
  routeCardTitle: {
    fontSize: 17,
    lineHeight: 23,
    letterSpacing: -0.2,
    marginBottom: 14,
  },
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  metricCol: {
    flex: 1,
  },
  metricVal: {
    fontSize: 18,
    letterSpacing: -0.3,
  },
  metricSub: {
    fontSize: 11,
    marginTop: 1,
  },
  pillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  grayPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  grayPillText: {
    fontSize: 11,
  },
  partnerPerkPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 12,
  },
  partnerPerkText: {
    fontSize: 11,
  },
  cardDivider: {
    height: 1,
    marginBottom: 12,
  },
  dayBreakdownRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  dayCol: {
    flex: 1,
  },
  dotLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  colorDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  daySubLabel: {
    fontSize: 11,
  },
  dayCityText: {
    fontSize: 13,
  },
  paginationRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 14,
    marginBottom: 14,
  },
  pageDot: {
    height: 6,
    borderRadius: 3,
  },
  voicePromptCard: {
    marginHorizontal: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  voicePromptText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  voicePromptBold: {},
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 10,
  },
  micCircleBtn: {
    width: 48,
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryCTA: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryCTAText: {
    fontSize: 14,
  },
});
