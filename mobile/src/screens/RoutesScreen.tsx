import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  Platform,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../theme/colors';
import { Typography } from '../theme/typography';
import { useTheme } from '../context/ThemeContext';
import { useTripPlan } from '../context/TripPlanContext';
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

export const RoutesScreen: React.FC = () => {
  const { isNight, colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { activePlanVariant, setActivePlanVariant } = useTripPlan();
  const [showVariants, setShowVariants] = useState(true);
  const [selectedDay, setSelectedDay] = useState(1);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null);

  const topInset = Math.max(insets.top, Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 44);

  const stops: RouteStop[] = [
    {
      id: '1',
      time: '09:30',
      title: 'Khast Imam Complex',
      category: 'monument',
      costUzs: 'Free',
      costUsd: '$0',
      walkMinutes: 15,
      status: 'visited',
    },
    {
      id: '2',
      time: '11:45',
      title: 'Amir Timur Square & Museum',
      category: 'monument',
      costUzs: '30,000 UZS',
      costUsd: '~$2.40',
      walkMinutes: 20,
      status: 'active',
    },
    {
      id: '3',
      time: '13:15',
      title: 'Chustiy Chaikhana (B2B Partner)',
      category: 'restaurant',
      costUzs: '45,000 UZS',
      costUsd: '~$3.50',
      walkMinutes: 9,
      status: 'upcoming',
      isB2BPartner: true,
      b2bPitch: 'Traditional terrace overlooking canal • 30% cheaper festive plov',
    },
    {
      id: '4',
      time: '15:00',
      title: 'Chorsu Bazaar & Artisan Market',
      category: 'bazaar',
      costUzs: 'Budget $25',
      costUsd: '~$25.00',
      walkMinutes: 14,
      status: 'upcoming',
    },
  ];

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
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={[styles.screenTitle, { color: colors.onSurface }]}>My Route</Text>
            <Text style={[styles.screenSubtitle, { color: colors.onSurfaceVariant }]}>Day-by-Day Dynamic Budget Itinerary</Text>
          </View>
          <AnimatedPressable
            onPress={() => setShowVariants(true)}
            activeScale={0.94}
            style={[styles.recalculateBtn, { backgroundColor: isNight ? '#FAFAFA' : '#09090B', borderColor: isNight ? '#FAFAFA' : '#09090B' }]}
          >
            <SparklesIcon size={14} color={isNight ? '#09090B' : '#FAFAFA'} />
            <Text style={[styles.recalculateText, { color: isNight ? '#09090B' : '#FAFAFA', fontWeight: '600' }]}>3 Variants</Text>
          </AnimatedPressable>
        </View>

        {/* Route Variant Bar (shadcn alert banner) */}
        <View style={[styles.variantBanner, { backgroundColor: isNight ? '#121215' : '#F4F4F5', borderColor: colors.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.variantBannerTitle, { color: colors.textPrimary }]}>
              Selected: Variant {activePlanVariant}
            </Text>
            <Text style={[styles.variantBannerSub, { color: colors.textSecondary }]}>
              {activePlanVariant === 'A'
                ? 'Architectural Wonders & Plov Trail'
                : activePlanVariant === 'B'
                ? 'Hidden Mahallas & Bazaar Immersion'
                : 'Silk Guilds & Desert Stargazing'}
            </Text>
          </View>
          <AnimatedPressable
            onPress={() => setShowVariants(true)}
            activeScale={0.94}
            style={[styles.switchVariantBtn, { backgroundColor: isNight ? '#27272A' : '#FFFFFF', borderColor: colors.border }]}
          >
            <Text style={[styles.switchVariantBtnText, { color: colors.textPrimary }]}>Change</Text>
          </AnimatedPressable>
        </View>

        {/* Days Horizontal Picker (shadcn tab list) */}
        <View style={styles.daysContainer}>
          {[1, 2, 3, 4, 5].map((d) => {
            const isSel = selectedDay === d;
            return (
              <AnimatedPressable
                key={d}
                onPress={() => setSelectedDay(d)}
                activeScale={0.92}
                style={[
                  styles.dayTab,
                  isSel
                    ? [styles.dayTabActive, { backgroundColor: isNight ? '#FAFAFA' : '#09090B', borderColor: isNight ? '#FAFAFA' : '#09090B' }]
                    : [styles.dayTabInactive, { backgroundColor: isNight ? '#121215' : '#FFFFFF', borderColor: colors.border }],
                ]}
              >
                <Text style={[styles.dayLabel, { color: isSel ? (isNight ? '#09090B' : '#FAFAFA') : colors.textPrimary }]}>Day {d}</Text>
                <Text style={[styles.dayCity, { color: isSel ? (isNight ? '#27272A' : '#E4E4E7') : colors.textSecondary }]}>
                  {d <= 2 ? 'Tashkent' : d <= 4 ? 'Samarkand' : 'Bukhara'}
                </Text>
              </AnimatedPressable>
            );
          })}
        </View>

        {/* Smooth Cross-Fade when switching days */}
        <FadeTransition transitionKey={selectedDay} style={{ flex: 1 }}>
          {/* Daily Summary Card */}
          <View style={[styles.summaryCard, { backgroundColor: colors.bgSurface, borderColor: colors.bgSubtle }]}>
            <View style={styles.summaryItem}>
              <ClockIcon size={18} color={colors.textSecondary} />
              <Text style={[styles.summaryVal, { color: colors.textPrimary }]}>6.5 hrs</Text>
              <Text style={[styles.summarySub, { color: colors.textSecondary }]}>Estimated</Text>
            </View>
            <View style={[styles.summaryDivider, { backgroundColor: colors.bgSubtle }]} />
            <View style={styles.summaryItem}>
              <FootprintsIcon size={18} color={colors.brandSecondary} />
              <Text style={[styles.summaryVal, { color: colors.brandSecondary }]}>4.2 km</Text>
              <Text style={[styles.summarySub, { color: colors.textSecondary }]}>Walking</Text>
            </View>
            <View style={[styles.summaryDivider, { backgroundColor: colors.bgSubtle }]} />
            <View style={styles.summaryItem}>
              <Text style={[styles.summaryValGreen, { color: Colors.status.success }]}>$38 / $50</Text>
              <Text style={[styles.summarySub, { color: colors.textSecondary }]}>Daily Budget</Text>
            </View>
          </View>

          {/* Stops Timeline */}
          <ScrollView style={styles.timelineScroll} showsVerticalScrollIndicator={false}>
          {stops.map((stop, index) => {
            const isLast = index === stops.length - 1;
            return (
              <View key={stop.id} style={styles.timelineRow}>
                {/* Left Line & Time Column */}
                <View style={styles.timeColumn}>
                  <Text style={[styles.stopTime, { color: colors.textSecondary }]}>{stop.time}</Text>
                  <View
                    style={[
                      styles.dot,
                      stop.status === 'visited' && styles.dotVisited,
                      stop.status === 'active' && [styles.dotActive, { backgroundColor: colors.brandSecondary }],
                      stop.status === 'upcoming' && [styles.dotPending, { backgroundColor: colors.bgSubtle }],
                    ]}
                  />
                  {!isLast && <View style={[styles.verticalTrack, { backgroundColor: colors.bgSubtle }]} />}
                </View>

                {/* Right Stop Card */}
                <AnimatedPressable
                  onPress={() => setSelectedLandmarkId(stop.title)}
                  activeScale={0.97}
                  style={[
                    styles.stopCard,
                    { backgroundColor: colors.bgSurface, borderColor: colors.border },
                    stop.isB2BPartner && {
                      borderColor: colors.accentGold,
                      backgroundColor: isNight ? '#1E1912' : '#FFFCF7',
                    },
                  ]}
                >
                  <View style={styles.stopCardHeader}>
                    <View style={[styles.stopIconCircle, { backgroundColor: isNight ? '#252F48' : '#F1F5F9' }]}>
                      {stop.category === 'monument' && <MonumentDomeIcon size={20} color={colors.brandSecondary} />}
                      {stop.category === 'restaurant' && <TeaCupIcon size={20} color={colors.accentGold} />}
                      {stop.category === 'bazaar' && <BazaarIcon size={20} color={colors.brandPrimary} />}
                    </View>
                    <View style={styles.stopTitleGroup}>
                      <Text style={[styles.stopTitle, { color: colors.textPrimary, fontFamily: Typography.displayBold }]}>{stop.title}</Text>
                      <View style={styles.metaRow}>
                        <Text style={[styles.metaText, { color: colors.textSecondary, fontFamily: Typography.body }]}>{stop.costUzs} ({stop.costUsd})</Text>
                        <Text style={[styles.metaBullet, { color: colors.textSecondary }]}>•</Text>
                        <Text style={[styles.metaText, { color: colors.textSecondary, fontFamily: Typography.body }]}>{stop.walkMinutes} min walk</Text>
                      </View>
                    </View>
                    {stop.status === 'visited' && (
                      <CheckCircleIcon size={20} color={Colors.status.success} />
                    )}
                  </View>

                  <View style={[styles.tapDetailsHintRow, { borderTopColor: isNight ? '#252F48' : '#F1F5F9' }]}>
                    <Text style={[styles.tapDetailsHintText, { color: colors.brandSecondary }]}>
                      Tap for secrets & audio story ›
                    </Text>
                  </View>

                  {/* B2B Partner Organic Recommendation Callout */}
                  {stop.isB2BPartner && (
                    <View style={[styles.b2bNoticeBox, { backgroundColor: isNight ? '#3D3118' : '#FEF3C7', borderColor: isNight ? '#52431E' : '#FDE68A' }]}>
                      <Text style={[styles.b2bTag, { color: colors.accentGold }]}>RECOMMENDED PARTNER</Text>
                      <Text style={[styles.b2bPitch, { color: colors.textPrimary }]}>{stop.b2bPitch}</Text>
                    </View>
                  )}
                </AnimatedPressable>
              </View>
            );
          })}

          {/* Voice Prompt Floating Quick Button */}
          <AnimatedPressable
            activeScale={0.96}
            style={styles.voiceChangeBtn}
          >
            <MicIcon size={20} color="#FFFFFF" />
            <Text style={styles.voiceChangeText}>"Safar, change my plan for today"</Text>
          </AnimatedPressable>
        </ScrollView>
        </FadeTransition>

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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 14,
  },
  variantBannerTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  variantBannerSub: {
    fontSize: 11.5,
    marginTop: 2,
    fontWeight: '500',
  },
  switchVariantBtn: {
    backgroundColor: '#D4A66B',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchVariantBtnText: {
    color: '#0E1744',
    fontSize: 12,
    fontWeight: '800',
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
