import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  ScrollView,
  Image,
  ImageBackground,
  NativeSyntheticEvent,
  NativeScrollEvent,
} from 'react-native';
import Svg, { Path, Rect, Circle, Line } from 'react-native-svg';
import { MicIcon } from '../common/SvgIcons';
import { AnimatedPressable } from '../common/AnimatedPressable';
import { LocationDetailsModal } from '../landmarks/LocationDetailsModal';

const { width } = Dimensions.get('window');
const CARD_WIDTH = width * 0.82;
const CARD_GAP = 12;

interface RouteVariantData {
  id: 'A' | 'B' | 'C';
  badgeTitle: string;
  badgeType: 'cobalt' | 'gray';
  subBadgeText: string;
  subBadgeColor: string;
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
    badgeType: 'cobalt',
    subBadgeText: 'Best match',
    subBadgeColor: '#15803D',
    title: 'Architectural Wonders &\nPlov Trail',
    estTotal: '$540',
    stopsCount: '18',
    walkingKm: '12 km',
    pills: ['Registan', 'Chorsu', 'Khast Imam'],
    partnerPerk: '2 partner chaikhanas',
    day1_2: { label: 'Day 1–2', city: 'Tashkent', dotColor: '#1E3A8A' },
    day3_5: { label: 'Day 3–5', city: 'Samarkand', dotColor: '#06B6D4' },
  },
  {
    id: 'B',
    badgeTitle: 'VARIANT B',
    badgeType: 'gray',
    subBadgeText: 'Deep immersion',
    subBadgeColor: '#15803D',
    title: 'Hidden Mahallas & Bazaar\nImmersion',
    estTotal: '$410',
    stopsCount: '22',
    walkingKm: '16 km',
    pills: ['Chorsu', 'Old Mahallas', 'Hazrati Imam'],
    partnerPerk: '3 partner chaikhanas',
    day1_2: { label: 'Day 1–3', city: 'Tashkent', dotColor: '#1E3A8A' },
    day3_5: { label: 'Day 4–5', city: 'Samarkand', dotColor: '#06B6D4' },
  },
  {
    id: 'C',
    badgeTitle: 'VARIANT C',
    badgeType: 'gray',
    subBadgeText: 'Desert & Guilds',
    subBadgeColor: '#B45309',
    title: 'Silk Guilds & Desert\nStargazing',
    estTotal: '$620',
    stopsCount: '15',
    walkingKm: '9 km',
    pills: ['Silk Weavers', 'Aydarkul', 'Registan'],
    partnerPerk: '2 masterclass workshops',
    day1_2: { label: 'Day 1–2', city: 'Tashkent', dotColor: '#1E3A8A' },
    day3_5: { label: 'Day 3–5', city: 'Samarkand · Desert', dotColor: '#D4A66B' },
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
  const [activeVariant, setActiveVariant] = useState<'A' | 'B' | 'C'>(initialVariant);
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);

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
    <View style={styles.container}>
      {/* ============================================================== */}
      {/* 1. TOP STYLIZED MAP WITH LANDMARKS & SCHOLAR SAMO               */}
      {/* ============================================================== */}
      <View style={styles.mapArea}>
        {/* SVG Map Base (River, Roads, Canvas) */}
        <Svg width="100%" height="100%" viewBox="0 0 400 320" style={StyleSheet.absoluteFill}>
          {/* Subtle Map Ground */}
          <Rect x="0" y="0" width="400" height="320" fill="#E8ECEF" />

          {/* Road Network */}
          <Path d="M-20 60 L180 90 L260 210 L420 230" fill="none" stroke="#F8FAFC" strokeWidth="24" strokeLinecap="round" />
          <Path d="M-20 60 L180 90 L260 210 L420 230" fill="none" stroke="#CBD5E1" strokeWidth="2" strokeDasharray="6,6" />
          
          <Path d="M120 -20 L160 140 L190 340" fill="none" stroke="#F8FAFC" strokeWidth="18" strokeLinecap="round" />
          <Path d="M280 -20 L270 120 L380 180" fill="none" stroke="#F8FAFC" strokeWidth="16" strokeLinecap="round" />

          {/* Water Canal / Ankhor River Ribbon */}
          <Path
            d="M-30 180 C80 160 90 280 200 240 C280 200 350 290 430 270"
            stroke="#BAE6FD"
            strokeWidth="32"
            fill="none"
            strokeLinecap="round"
          />
          <Path
            d="M-30 180 C80 160 90 280 200 240 C280 200 350 290 430 270"
            stroke="#7DD3FC"
            strokeWidth="20"
            fill="none"
            strokeLinecap="round"
          />
        </Svg>

        {/* Chorsu Bazaar Landmark (Left Side) */}
        <AnimatedPressable
          onPress={() => setSelectedLandmarkId('chorsu-bazaar')}
          activeScale={0.92}
          style={styles.chorsuLandmark}
        >
          <Svg width="80" height="68" viewBox="0 0 80 68">
            {/* Cylindrical Base Drum */}
            <Rect x="15" y="44" width="50" height="18" rx="3" fill="#D4A66B" />
            <Rect x="18" y="46" width="44" height="14" rx="2" fill="#C29358" />
            {/* Ribbed Turquoise Dome */}
            <Path
              d="M40 8 C56 20 68 40 65 46 L15 46 C12 40 24 20 40 8 Z"
              fill="#06B6D4"
            />
            {/* Ribs */}
            <Path d="M40 8 C46 22 48 36 47 46" stroke="#0891B2" strokeWidth="1.8" />
            <Path d="M40 8 C34 22 32 36 33 46" stroke="#0891B2" strokeWidth="1.8" />
            <Path d="M40 8 L40 46" stroke="#0891B2" strokeWidth="1.8" />
          </Svg>
          <View style={styles.landmarkPill}>
            <Text style={styles.landmarkPillText}>Chorsu Bazaar</Text>
          </View>
        </AnimatedPressable>

        {/* Khast Imam Landmark with Samo on Top (Right Side) */}
        <AnimatedPressable
          onPress={() => setSelectedLandmarkId('khast-imam')}
          activeScale={0.92}
          style={styles.khastImamContainer}
        >
          {/* Mascot Owl Perched On Top Holding Scroll */}
          <View style={styles.mascotHolder}>
            <Image
              source={require('../../assets/agent/agent_happy.png')}
              style={styles.perchedMascot}
              resizeMode="contain"
            />
            {/* Little Scholar Note/Scroll in Wing */}
            <View style={styles.scrollNote}>
              <View style={styles.scrollInner} />
            </View>
          </View>

          {/* Mosque Portal Façade */}
          <Svg width="90" height="72" viewBox="0 0 90 72">
            {/* Main mudbrick building */}
            <Rect x="14" y="16" width="62" height="56" rx="4" fill="#C29358" />
            {/* Minarets */}
            <Rect x="8" y="4" width="8" height="66" rx="2" fill="#D4A66B" />
            <Circle cx="12" cy="4" r="4.5" fill="#06B6D4" />
            <Rect x="74" y="4" width="8" height="66" rx="2" fill="#D4A66B" />
            <Circle cx="78" cy="4" r="4.5" fill="#06B6D4" />
            {/* Arched Vault Entrance */}
            <Path d="M30 72 V36 C30 26 60 26 60 36 V72 Z" fill="#1E3A8A" />
            <Path d="M36 72 V42 C36 34 54 34 54 42 V72 Z" fill="#0F172A" />
            {/* Majolica Tile Highlights */}
            <Rect x="18" y="22" width="8" height="38" fill="#06B6D4" opacity={0.7} rx="1" />
            <Rect x="64" y="22" width="8" height="38" fill="#06B6D4" opacity={0.7} rx="1" />
          </Svg>

          <View style={styles.landmarkPill}>
            <Text style={styles.landmarkPillText}>Khast Imam</Text>
          </View>
        </AnimatedPressable>

        {/* Floating Speech Bubble (Top Left) */}
        <View style={styles.speechBubble}>
          <Text style={styles.scholarTag}>SAMO · SCHOLAR MODE</Text>
          <Text style={styles.speechText}>
            I checked 212 places and your budget. Here are three ways to spend your five days. No museums, I promise.
          </Text>
        </View>
      </View>

      {/* ============================================================== */}
      {/* 2. BOTTOM SHEET: YOUR ROUTES CAROUSEL                           */}
      {/* ============================================================== */}
      <ImageBackground
        source={require('../../assets/samo_setup_bg.png')}
        style={styles.sheetBackground}
        imageStyle={{ borderTopLeftRadius: 32, borderTopRightRadius: 32 }}
      >
        {/* Drag Handle Bar */}
        <View style={styles.handleBar} />

        {/* Header Row */}
        <View style={styles.sheetHeaderRow}>
          <Text style={styles.sheetTitle}>Your routes</Text>
          <Text style={styles.sheetSubtitle}>Swipe · 3 variants</Text>
        </View>

        {/* Horizontal Swipeable Cards Carousel */}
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
                  { width: CARD_WIDTH },
                  isSelected && styles.variantCardSelected,
                ]}
              >
                {/* Card Top Row: Badge + Match */}
                <View style={styles.cardTopRow}>
                  <View
                    style={[
                      styles.variantBadge,
                      item.badgeType === 'cobalt'
                        ? styles.variantBadgeCobalt
                        : styles.variantBadgeGray,
                    ]}
                  >
                    <Text
                      style={[
                        styles.variantBadgeText,
                        item.badgeType === 'cobalt'
                          ? styles.variantBadgeTextWhite
                          : styles.variantBadgeTextDark,
                      ]}
                    >
                      {item.badgeTitle}
                    </Text>
                  </View>
                  <Text style={[styles.subBadgeText, { color: item.subBadgeColor }]}>
                    {item.subBadgeText}
                  </Text>
                </View>

                {/* Route Title */}
                <Text style={styles.routeCardTitle} numberOfLines={2}>
                  {item.title}
                </Text>

                {/* Metrics Row (Cost, Stops, Walking) */}
                <View style={styles.metricsRow}>
                  <View style={styles.metricCol}>
                    <Text style={styles.metricVal}>{item.estTotal}</Text>
                    <Text style={styles.metricSub}>est. total</Text>
                  </View>
                  <View style={styles.metricCol}>
                    <Text style={styles.metricVal}>{item.stopsCount}</Text>
                    <Text style={styles.metricSub}>stops</Text>
                  </View>
                  <View style={styles.metricCol}>
                    <Text style={styles.metricVal}>{item.walkingKm}</Text>
                    <Text style={styles.metricSub}>walking</Text>
                  </View>
                </View>

                {/* Highlight Tags (Registan, Chorsu, Khast Imam) */}
                <View style={styles.pillsRow}>
                  {item.pills.map((pill) => (
                    <AnimatedPressable
                      key={pill}
                      onPress={() => setSelectedLandmarkId(pill)}
                      activeScale={0.92}
                      style={styles.grayPill}
                    >
                      <Text style={styles.grayPillText}>{pill}</Text>
                    </AnimatedPressable>
                  ))}
                </View>

                {/* Partner Chaikhanas Perk Pill */}
                <AnimatedPressable
                  onPress={() => setSelectedLandmarkId('chustiy-chaikhana')}
                  activeScale={0.94}
                  style={styles.partnerPerkPill}
                >
                  <Text style={styles.partnerPerkText}>{item.partnerPerk} · Tap details</Text>
                </AnimatedPressable>

                {/* Thin Divider */}
                <View style={styles.cardDivider} />

                {/* Day Breakdown Row */}
                <View style={styles.dayBreakdownRow}>
                  <View style={styles.dayCol}>
                    <View style={styles.dotLabelRow}>
                      <View style={[styles.colorDot, { backgroundColor: item.day1_2.dotColor }]} />
                      <Text style={styles.daySubLabel}>{item.day1_2.label}</Text>
                    </View>
                    <Text style={styles.dayCityText}>{item.day1_2.city}</Text>
                  </View>

                  <View style={styles.dayCol}>
                    <View style={styles.dotLabelRow}>
                      <View style={[styles.colorDot, { backgroundColor: item.day3_5.dotColor }]} />
                      <Text style={styles.daySubLabel}>{item.day3_5.label}</Text>
                    </View>
                    <Text style={styles.dayCityText}>{item.day3_5.city}</Text>
                  </View>
                </View>
              </AnimatedPressable>
            );
          })}
        </ScrollView>

        {/* Pagination Dots */}
        <View style={styles.paginationRow}>
          {ROUTE_VARIANTS.map((item, idx) => (
            <AnimatedPressable
              key={item.id}
              onPress={() => scrollToIndex(idx)}
              activeScale={0.88}
              style={[
                styles.pageDot,
                activeIndex === idx ? styles.pageDotActive : styles.pageDotInactive,
              ]}
            >
              <View />
            </AnimatedPressable>
          ))}
        </View>

        {/* Voice Modification Suggestion Pill */}
        <View style={styles.voicePromptCard}>
          <MicIcon size={18} color="#0891B2" strokeWidth={2.5} />
          <Text style={styles.voicePromptText}>
            Say it to change it:{' '}
            <Text style={styles.voicePromptBold}>
              “Keep A, but swap the afternoon gallery for a market.”
            </Text>
          </Text>
        </View>

        {/* Bottom Action Area (Mic Button + Primary CTA) */}
        <View style={styles.actionRow}>
          <AnimatedPressable
            activeScale={0.92}
            style={styles.micCircleBtn}
          >
            <MicIcon size={24} color="#0891B2" strokeWidth={2.5} />
          </AnimatedPressable>

          <AnimatedPressable
            onPress={() => onStartDay1(activeVariant)}
            activeScale={0.96}
            style={styles.primaryGoldCTA}
          >
            <Text style={styles.primaryGoldCTAText}>
              Keep Variant {activeVariant} · start Day 1
            </Text>
          </AnimatedPressable>
        </View>
      </ImageBackground>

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
    width: '100%',
    backgroundColor: '#0E1744',
  },

  // Map Area
  mapArea: {
    height: 310,
    width: '100%',
    position: 'relative',
    backgroundColor: '#E8ECEF',
    overflow: 'hidden',
  },
  chorsuLandmark: {
    position: 'absolute',
    top: 155,
    left: 28,
    alignItems: 'center',
  },
  khastImamContainer: {
    position: 'absolute',
    top: 130,
    right: 28,
    alignItems: 'center',
  },
  mascotHolder: {
    position: 'relative',
    marginBottom: -16,
    zIndex: 2,
    alignItems: 'center',
  },
  perchedMascot: {
    width: 78,
    height: 78,
  },
  scrollNote: {
    position: 'absolute',
    bottom: 22,
    left: 12,
    width: 18,
    height: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 2,
    borderWidth: 1,
    borderColor: '#94A3B8',
    padding: 2,
    justifyContent: 'center',
  },
  scrollInner: {
    width: '100%',
    height: 2,
    backgroundColor: '#64748B',
    borderRadius: 1,
  },
  landmarkPill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginTop: 4,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 1,
  },
  landmarkPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#09090B',
  },

  // Floating Speech Bubble (shadcn Card style)
  speechBubble: {
    position: 'absolute',
    top: 48,
    left: 20,
    width: width * 0.64,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 3,
    zIndex: 10,
  },
  scholarTag: {
    fontSize: 10,
    fontWeight: '700',
    color: '#71717A',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  speechText: {
    fontSize: 13,
    lineHeight: 18,
    color: '#09090B',
    fontWeight: '500',
  },

  // Bottom Sheet
  sheetBackground: {
    flex: 1,
    width: '100%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 8,
  },
  handleBar: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    alignSelf: 'center',
    marginBottom: 10,
  },
  sheetHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  sheetTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#FAFAFA',
    letterSpacing: -0.3,
  },
  sheetSubtitle: {
    fontSize: 12.5,
    fontWeight: '500',
    color: '#A1A1AA',
  },

  // Carousel
  carouselContainer: {
    paddingHorizontal: 20,
    paddingBottom: 6,
  },
  variantCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    marginRight: CARD_GAP,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  variantCardSelected: {
    borderColor: '#09090B',
    borderWidth: 1.5,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  variantBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  variantBadgeCobalt: {
    backgroundColor: '#09090B',
  },
  variantBadgeGray: {
    backgroundColor: '#F4F4F5',
    borderWidth: 1,
    borderColor: '#E4E4E7',
  },
  variantBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  variantBadgeTextWhite: {
    color: '#FAFAFA',
  },
  variantBadgeTextDark: {
    color: '#18181B',
  },
  subBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  routeCardTitle: {
    fontSize: 16.5,
    fontWeight: '700',
    color: '#09090B',
    lineHeight: 22,
    letterSpacing: -0.2,
    marginBottom: 10,
  },
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  metricCol: {
    alignItems: 'flex-start',
  },
  metricVal: {
    fontSize: 19,
    fontWeight: '700',
    color: '#09090B',
    letterSpacing: -0.3,
  },
  metricSub: {
    fontSize: 11,
    color: '#71717A',
    fontWeight: '500',
    marginTop: 1,
  },
  pillsRow: {
    flexDirection: 'row',
    gap: 6,
    flexWrap: 'wrap',
    marginBottom: 8,
  },
  grayPill: {
    backgroundColor: '#F4F4F5',
    borderWidth: 1,
    borderColor: '#E4E4E7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  grayPillText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#18181B',
  },
  partnerPerkPill: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    alignSelf: 'flex-start',
    marginBottom: 10,
  },
  partnerPerkText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#92400E',
  },
  cardDivider: {
    height: 1,
    backgroundColor: '#F4F4F5',
    marginBottom: 8,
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
    borderRadius: 3.5,
  },
  daySubLabel: {
    fontSize: 10.5,
    fontWeight: '500',
    color: '#71717A',
  },
  dayCityText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#09090B',
    marginLeft: 13,
  },

  // Pagination
  paginationRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    marginBottom: 8,
  },
  pageDot: {
    height: 4,
    borderRadius: 2,
  },
  pageDotActive: {
    width: 20,
    backgroundColor: '#FAFAFA',
  },
  pageDotInactive: {
    width: 4,
    backgroundColor: '#3F3F46',
  },

  // Voice Prompt Pill (shadcn input style)
  voicePromptCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    paddingVertical: 9,
    paddingHorizontal: 12,
    marginHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
    marginBottom: 10,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 2,
  },
  voicePromptText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    color: '#71717A',
  },
  voicePromptBold: {
    fontWeight: '600',
    color: '#09090B',
  },

  // Action Row (shadcn button styles)
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  micCircleBtn: {
    width: 48,
    height: 48,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E4E4E7',
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  primaryGoldCTA: {
    flex: 1,
    height: 48,
    borderRadius: 10,
    backgroundColor: '#FAFAFA',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 3,
  },
  primaryGoldCTAText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#09090B',
    letterSpacing: 0.1,
  },
});
