import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  Dimensions,
  Platform,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Speech from 'expo-speech';
import { setAudioModeAsync } from 'expo-audio';
import Svg, { Path, Rect, Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { Colors } from '../../theme/colors';
import { useTheme } from '../../context/ThemeContext';
import { LandmarkDetail, getLandmarkById } from '../../data/landmarksData';
import {
  CloseIcon,
  BookmarkIcon,
  ShareIcon,
  StarIcon,
  ClockIcon,
  FootprintsIcon,
  WalletIcon,
  DirectionArrowIcon,
  MicIcon,
  PlayIcon,
  PauseIcon,
  CameraIcon,
  InfoIcon,
  Badge3DIcon,
  TeaCupIcon,
  CheckCircleIcon,
  TagIcon,
  SparklesIcon,
} from '../common/SvgIcons';
import { AnimatedPressable } from '../common/AnimatedPressable';
import { SafarMascotAvatar } from '../mascot/SafarMascotAvatar';
import { LiveAudioVisualizerBars } from '../audio/LiveAudioVisualizerBars';

const { width, height } = Dimensions.get('window');

interface LocationDetailsModalProps {
  visible: boolean;
  landmarkId: string | null;
  onClose: () => void;
  onStartDirections?: (landmark: LandmarkDetail) => void;
  onAskSamo?: (landmark: LandmarkDetail) => void;
}

export const LocationDetailsModal: React.FC<LocationDetailsModalProps> = ({
  visible,
  landmarkId,
  onClose,
  onStartDirections,
  onAskSamo,
}) => {
  const { isNight, colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [activeTab, setActiveTab] = useState<'highlights' | 'tips' | 'perk'>('highlights');
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [isAudioStoryExpanded, setIsAudioStoryExpanded] = useState(false);

  useEffect(() => {
    if (!visible) {
      setIsPlayingAudio(false);
      Speech.stop().catch(() => {});
    }
    return () => {
      Speech.stop().catch(() => {});
    };
  }, [visible]);

  if (!visible || !landmarkId) return null;

  const landmark = getLandmarkById(landmarkId);
  if (!landmark) return null;

  const handleToggleStoryAudio = async () => {
    if (isPlayingAudio) {
      setIsPlayingAudio(false);
      await Speech.stop().catch(() => {});
    } else {
      setIsPlayingAudio(true);
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      }).catch(() => {});
      await Speech.stop().catch(() => {});
      const storyText = `${landmark.samoStory.title}. ${landmark.samoStory.audioExcerpt} ${landmark.samoStory.keyTakeaway}`;
      Speech.speak(storyText, {
        language: 'en-US',
        rate: 0.96,
        onDone: () => setIsPlayingAudio(false),
        onError: () => setIsPlayingAudio(false),
      });
    }
  };

  const topInset = Math.max(insets.top, Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 44);

  // Render hero SVG based on heroType
  const renderHeroGraphic = () => {
    switch (landmark.heroType) {
      case 'khast_imam':
        return (
          <Svg width="100%" height="160" viewBox="0 0 360 160">
            <Defs>
              <LinearGradient id="khastSky" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={isNight ? '#0F172A' : '#E0F2FE'} />
                <Stop offset="1" stopColor={isNight ? '#1E293B' : '#BAE6FD'} />
              </LinearGradient>
            </Defs>
            <Rect width="360" height="160" fill="url(#khastSky)" />
            {/* Ground */}
            <Rect x="0" y="130" width="360" height="30" fill={isNight ? '#0B0F19' : '#F1E9DB'} />
            {/* Twin Minarets */}
            <Rect x="54" y="24" width="14" height="106" rx="3" fill="#D4A66B" />
            <Circle cx="61" cy="22" r="8" fill="#06B6D4" />
            <Rect x="292" y="24" width="14" height="106" rx="3" fill="#D4A66B" />
            <Circle cx="299" cy="22" r="8" fill="#06B6D4" />
            {/* Main Portal (Pishtaq) */}
            <Rect x="90" y="44" width="180" height="86" rx="6" fill="#C29358" />
            {/* Central Vault */}
            <Path d="M135 130 V74 C135 52 225 52 225 74 V130 Z" fill="#1E3A8A" />
            <Path d="M145 130 V82 C145 64 215 64 215 82 V130 Z" fill="#0F172A" />
            {/* Mosaic Faience Insets */}
            <Rect x="100" y="56" width="22" height="64" rx="2" fill="#06B6D4" opacity={0.85} />
            <Rect x="238" y="56" width="22" height="64" rx="2" fill="#06B6D4" opacity={0.85} />
            {/* Top Inscription Ribbon */}
            <Rect x="100" y="48" width="160" height="6" fill="#D4A66B" />
            {/* Turquoise Central Dome behind Pishtaq */}
            <Path d="M180 20 C160 38 152 48 152 52 L208 52 C208 48 200 38 180 20 Z" fill="#0891B2" />
            <Circle cx="180" cy="18" r="3" fill="#FBBF24" />
          </Svg>
        );

      case 'chorsu':
        return (
          <Svg width="100%" height="160" viewBox="0 0 360 160">
            <Defs>
              <LinearGradient id="chorsuSky" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={isNight ? '#0B1329' : '#E0F2FE'} />
                <Stop offset="1" stopColor={isNight ? '#1E293B' : '#E2E8F0'} />
              </LinearGradient>
            </Defs>
            <Rect width="360" height="160" fill="url(#chorsuSky)" />
            {/* Ground plaza */}
            <Rect x="0" y="130" width="360" height="30" fill={isNight ? '#0F172A' : '#E5DFD3'} />
            {/* Base Drum */}
            <Rect x="60" y="90" width="240" height="40" rx="6" fill="#D4A66B" />
            <Rect x="70" y="96" width="220" height="28" rx="4" fill="#C29358" />
            {/* Giant Ribbed Turquoise Dome */}
            <Path
              d="M180 18 C250 40 290 80 280 94 L80 94 C70 80 110 40 180 18 Z"
              fill="#06B6D4"
            />
            {/* Rib Lines */}
            <Path d="M180 18 C205 45 220 72 225 94" stroke="#0891B2" strokeWidth="2.5" />
            <Path d="M180 18 C155 45 140 72 135 94" stroke="#0891B2" strokeWidth="2.5" />
            <Path d="M180 18 C230 50 255 75 260 94" stroke="#0891B2" strokeWidth="2.5" />
            <Path d="M180 18 C130 50 105 75 100 94" stroke="#0891B2" strokeWidth="2.5" />
            <Path d="M180 18 L180 94" stroke="#0891B2" strokeWidth="2.5" />
            {/* Golden Spire */}
            <Circle cx="180" cy="15" r="4" fill="#FBBF24" />
            {/* Modernist Lattice Panels */}
            <Rect x="90" y="102" width="25" height="16" rx="2" fill="#1E293B" opacity={0.6} />
            <Rect x="130" y="102" width="25" height="16" rx="2" fill="#1E293B" opacity={0.6} />
            <Rect x="170" y="102" width="20" height="16" rx="2" fill="#1E293B" opacity={0.6} />
            <Rect x="205" y="102" width="25" height="16" rx="2" fill="#1E293B" opacity={0.6} />
            <Rect x="245" y="102" width="25" height="16" rx="2" fill="#1E293B" opacity={0.6} />
          </Svg>
        );

      case 'amir_timur':
        return (
          <Svg width="100%" height="160" viewBox="0 0 360 160">
            <Defs>
              <LinearGradient id="timurSky" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={isNight ? '#0F172A' : '#FEF3C7'} />
                <Stop offset="1" stopColor={isNight ? '#1E293B' : '#FDE68A'} />
              </LinearGradient>
            </Defs>
            <Rect width="360" height="160" fill="url(#timurSky)" />
            {/* Hotel Uzbekistan Brutalist Silhouette in Background */}
            <Rect x="220" y="30" width="110" height="100" fill={isNight ? '#1E293B' : '#E2E8F0'} opacity={0.6} />
            <Path d="M220 30 L275 18 L330 30 Z" fill={isNight ? '#334155' : '#CBD5E1'} opacity={0.6} />
            {/* Marble Pedestal */}
            <Rect x="0" y="130" width="360" height="30" fill={isNight ? '#0F172A' : '#E2E8F0'} />
            <Rect x="130" y="85" width="100" height="45" rx="3" fill="#334155" />
            <Rect x="120" y="125" width="120" height="7" rx="2" fill="#1E293B" />
            {/* Bronze Horse & Rider Silhouette */}
            {/* Horse Body */}
            <Path d="M150 78 C150 65 170 60 190 62 C205 64 215 75 210 85 L160 85 Z" fill="#D4A66B" />
            {/* Horse Head & Neck */}
            <Path d="M195 65 L215 48 L220 52 L205 70 Z" fill="#D4A66B" />
            {/* Rider (Timur) with Raised Arm */}
            <Circle cx="178" cy="44" r="8" fill="#B45309" />
            <Path d="M172 52 L185 52 L182 66 L168 66 Z" fill="#B45309" />
            {/* Raised Hand */}
            <Path d="M182 50 L195 38" stroke="#B45309" strokeWidth="3.5" strokeLinecap="round" />
            {/* Steed Front Leg in Air */}
            <Path d="M208 78 L225 65 L228 72" stroke="#D4A66B" strokeWidth="4" strokeLinecap="round" />
            {/* Fountains */}
            <Circle cx="60" cy="115" r="14" fill="#38BDF8" opacity={0.5} />
            <Circle cx="300" cy="115" r="14" fill="#38BDF8" opacity={0.5} />
          </Svg>
        );

      case 'chaikhana':
        return (
          <Svg width="100%" height="160" viewBox="0 0 360 160">
            <Defs>
              <LinearGradient id="chaikhanaSky" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={isNight ? '#0F172A' : '#ECFCCB'} />
                <Stop offset="1" stopColor={isNight ? '#1E293B' : '#FEF08A'} />
              </LinearGradient>
            </Defs>
            <Rect width="360" height="160" fill="url(#chaikhanaSky)" />
            {/* Ankhor Canal Water */}
            <Path d="M0 115 C100 100 240 135 360 115 L360 160 L0 160 Z" fill="#38BDF8" opacity={0.8} />
            {/* Walnut Tapchan over water */}
            <Rect x="80" y="80" width="180" height="18" rx="3" fill="#78350F" />
            {/* Tapchan Legs */}
            <Rect x="90" y="98" width="8" height="34" fill="#451A03" />
            <Rect x="242" y="98" width="8" height="34" fill="#451A03" />
            {/* Silk Kurpacha Mattresses & Bolsters */}
            <Rect x="88" y="72" width="164" height="8" rx="3" fill="#DC2626" />
            <Circle cx="98" cy="68" r="7" fill="#F59E0B" />
            <Circle cx="242" cy="68" r="7" fill="#F59E0B" />
            {/* Low Table (Khontaxta) */}
            <Rect x="140" y="60" width="60" height="12" rx="2" fill="#92400E" />
            {/* Cobalt Teapot (Choynak) & Piala */}
            <Path d="M165 52 C160 52 155 58 158 60 H172 C175 58 170 52 165 52 Z" fill="#1E3A8A" />
            <Circle cx="178" cy="58" r="3" fill="#1E3A8A" />
          </Svg>
        );

      case 'registan':
      case 'gure_amir':
      default:
        return (
          <Svg width="100%" height="160" viewBox="0 0 360 160">
            <Defs>
              <LinearGradient id="registanSky" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={isNight ? '#0F172A' : '#E0E7FF'} />
                <Stop offset="1" stopColor={isNight ? '#1E1B4B' : '#C7D2FE'} />
              </LinearGradient>
            </Defs>
            <Rect width="360" height="160" fill="url(#registanSky)" />
            {/* Grand Pishtaq Ensemble */}
            <Rect x="0" y="132" width="360" height="28" fill={isNight ? '#0B0F19' : '#EDE8DC'} />
            {/* Minarets with leaning geometry */}
            <Rect x="30" y="18" width="16" height="114" rx="3" fill="#D4A66B" />
            <Circle cx="38" cy="16" r="9" fill="#06B6D4" />
            <Rect x="314" y="18" width="16" height="114" rx="3" fill="#D4A66B" />
            <Circle cx="322" cy="16" r="9" fill="#06B6D4" />
            {/* Central Portal */}
            <Rect x="70" y="32" width="220" height="100" rx="6" fill="#C29358" />
            <Path d="M125 132 V62 C125 40 235 40 235 62 V132 Z" fill="#1E3A8A" />
            <Path d="M135 132 V70 C135 50 225 50 225 70 V132 Z" fill="#0F172A" />
            {/* Sun Lions Motif (Sher-Dor) */}
            <Circle cx="150" cy="50" r="10" fill="#FBBF24" />
            <Circle cx="210" cy="50" r="10" fill="#FBBF24" />
            <Rect x="82" y="44" width="28" height="74" rx="2" fill="#06B6D4" opacity={0.9} />
            <Rect x="250" y="44" width="28" height="74" rx="2" fill="#06B6D4" opacity={0.9} />
          </Svg>
        );
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={onClose}
    >
      <View style={[styles.root, { backgroundColor: colors.background, paddingTop: topInset }]}>
        <StatusBar
          barStyle={isNight ? 'light-content' : 'dark-content'}
        />

        {/* ============================================================== */}
        {/* 1. TOP NAV BAR: CLOSE, TITLE, BOOKMARK, SHARE                  */}
        {/* ============================================================== */}
        <View style={[styles.topNavBar, { backgroundColor: colors.surfaceContainerLowest, borderBottomColor: colors.outlineVariant }]}>
          <AnimatedPressable
            onPress={onClose}
            activeScale={0.92}
            style={[styles.navCircleBtn, { backgroundColor: isNight ? '#24324E' : '#F1F5F9' }]}
          >
            <CloseIcon size={20} color={colors.textPrimary} />
          </AnimatedPressable>

          <View style={styles.navTitleCenter}>
            <Text style={[styles.navSubtitle, { color: colors.brandSecondary }]}>{landmark.city}</Text>
            <Text style={[styles.navMainTitle, { color: colors.textPrimary }]} numberOfLines={1}>
              {landmark.name}
            </Text>
          </View>

          <View style={styles.navActionsRight}>
            <AnimatedPressable
              onPress={() => setIsBookmarked(!isBookmarked)}
              activeScale={0.9}
              style={[styles.navCircleBtn, { backgroundColor: isNight ? '#24324E' : '#F1F5F9' }]}
            >
              <BookmarkIcon
                size={20}
                color={isBookmarked ? colors.accentGold : colors.textSecondary}
              />
            </AnimatedPressable>

            <AnimatedPressable
              onPress={() => {}}
              activeScale={0.9}
              style={[styles.navCircleBtn, { backgroundColor: isNight ? '#24324E' : '#F1F5F9' }]}
            >
              <ShareIcon size={18} color={colors.textSecondary} />
            </AnimatedPressable>
          </View>
        </View>

        {/* ============================================================== */}
        {/* 2. SCROLLABLE CONTENT BODY                                     */}
        {/* ============================================================== */}
        <ScrollView
          style={styles.scrollArea}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* HERO GRAPHIC STAGE */}
          <View style={styles.heroWrapper}>
            {renderHeroGraphic()}

            {/* Badges on top of Hero */}
            <View style={styles.heroTopBadges}>
              <View style={[styles.categoryBadge, { backgroundColor: isNight ? '#1E293B' : '#FFFFFF' }]}>
                <Text style={[styles.categoryBadgeText, { color: colors.brandPrimary }]}>
                  {landmark.category}
                </Text>
              </View>

              {landmark.badge3D && (
                <View style={[styles.badge3DPill, { backgroundColor: colors.accentGold }]}>
                  <Badge3DIcon size={14} color="#FFFFFF" />
                  <Text style={styles.badge3DLabel}>3D View</Text>
                </View>
              )}
            </View>
          </View>

          {/* LANDMARK TITLE & CULTURE HEADER */}
          <View style={[styles.titleCard, { backgroundColor: colors.bgSurface, borderColor: colors.bgSubtle }]}>
            <View style={styles.titleRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.monumentName, { color: colors.textPrimary }]}>{landmark.name}</Text>
                <Text style={[styles.uzbekNativeName, { color: colors.brandSecondary }]}>
                  {landmark.uzbekName}
                </Text>
              </View>
              <View style={styles.ratingBox}>
                <StarIcon size={18} color="#F59E0B" />
                <Text style={[styles.ratingScore, { color: colors.textPrimary }]}>{landmark.rating}</Text>
                <Text style={[styles.reviewsCount, { color: colors.textSecondary }]}>({landmark.reviewsCount})</Text>
              </View>
            </View>

            <View style={styles.eraRow}>
              <Text style={[styles.eraText, { color: colors.textSecondary }]}>
                {landmark.era} · Built {landmark.yearBuilt}
              </Text>
            </View>
          </View>

          {/* QUICK TRAVELER METRICS STRIP */}
          <View style={styles.metricsGrid}>
            <View style={[styles.metricCard, { backgroundColor: colors.bgSurface, borderColor: colors.bgSubtle }]}>
              <WalletIcon size={18} color={colors.accentGold} />
              <Text style={[styles.metricValue, { color: colors.textPrimary }]}>{landmark.ticketUzs}</Text>
              <Text style={[styles.metricSub, { color: colors.textSecondary }]}>{landmark.ticketUsd}</Text>
            </View>

            <View style={[styles.metricCard, { backgroundColor: colors.bgSurface, borderColor: colors.bgSubtle }]}>
              <FootprintsIcon size={18} color={colors.brandSecondary} />
              <Text style={[styles.metricValue, { color: colors.brandSecondary }]}>{landmark.walkMinutes} min walk</Text>
              <Text style={[styles.metricSub, { color: colors.textSecondary }]}>{landmark.walkDistance}</Text>
            </View>

            <View style={[styles.metricCard, { backgroundColor: colors.bgSurface, borderColor: colors.bgSubtle }]}>
              <ClockIcon size={18} color={colors.brandPrimary} />
              <Text style={[styles.metricValue, { color: colors.textPrimary }]} numberOfLines={1}>
                {landmark.openHours.split('(')[0].trim()}
              </Text>
              <Text style={[styles.metricSub, { color: colors.textSecondary }]}>Best: {landmark.bestTime.split('(')[0].trim()}</Text>
            </View>
          </View>

          {/* ============================================================ */}
          {/* SAMO'S VOICE AUDIO STORY (Signature Feature)                 */}
          {/* ============================================================ */}
          <View style={[styles.audioStoryCard, { backgroundColor: isNight ? '#1E293B' : '#F0F9FF', borderColor: colors.brandSecondary }]}>
            <View style={styles.audioStoryHeader}>
              <View style={styles.samoAvatarHolder}>
                <SafarMascotAvatar
                  persona={isNight ? 'oy' : 'kun'}
                  emotion={isPlayingAudio ? 'listening' : 'guiding'}
                  size={42}
                  outfit="doppi"
                />
              </View>

              <View style={styles.audioStoryInfo}>
                <View style={styles.samoBadgeRow}>
                  <SparklesIcon size={14} color={colors.accentGold} />
                  <Text style={[styles.samoBadgeText, { color: colors.brandSecondary }]}>
                    SAMO'S VOICE STORY · {landmark.samoStory.duration}
                  </Text>
                </View>
                <Text style={[styles.audioStoryTitle, { color: colors.textPrimary }]}>
                  {landmark.samoStory.title}
                </Text>
              </View>

              <AnimatedPressable
                onPress={handleToggleStoryAudio}
                activeScale={0.92}
                style={[styles.audioPlayBtn, { backgroundColor: colors.brandPrimary }]}
              >
                {isPlayingAudio ? (
                  <PauseIcon size={16} color="#FFFFFF" />
                ) : (
                  <PlayIcon size={16} color="#FFFFFF" />
                )}
              </AnimatedPressable>
            </View>

            {/* Live Audio Visualizer Bars & Timeline */}
            <View style={styles.waveformRow}>
              <LiveAudioVisualizerBars
                isPlaying={isPlayingAudio}
                barCount={18}
                color={colors.brandSecondary}
                maxHeight={20}
              />
              <Text style={[styles.waveformTime, { color: colors.textSecondary }]}>
                {isPlayingAudio ? '1:14 / ' + landmark.samoStory.duration : '0:00 / ' + landmark.samoStory.duration}
              </Text>
            </View>

            {/* Takeaway / Secret Hook */}
            <View style={[styles.takeawayBox, { backgroundColor: isNight ? '#283548' : '#FFFFFF' }]}>
              <Text style={[styles.takeawayLabel, { color: colors.accentGold }]}>KEY SECRET</Text>
              <Text style={[styles.takeawayText, { color: colors.textPrimary }]}>
                {landmark.samoStory.keyTakeaway}
              </Text>
            </View>

            {/* Audio Transcript Toggle */}
            <AnimatedPressable
              onPress={() => setIsAudioStoryExpanded(!isAudioStoryExpanded)}
              activeScale={0.96}
              style={styles.transcriptToggleBtn}
            >
              <Text style={[styles.transcriptToggleText, { color: colors.brandSecondary }]}>
                {isAudioStoryExpanded ? 'Hide Voice Transcript ▲' : 'Read Full Voice Story Transcript ▼'}
              </Text>
            </AnimatedPressable>

            {isAudioStoryExpanded && (
              <View style={[styles.transcriptContent, { borderTopColor: colors.bgSubtle }]}>
                <Text style={[styles.transcriptParagraph, { color: colors.textPrimary }]}>
                  "{landmark.samoStory.audioExcerpt}"
                </Text>
              </View>
            )}
          </View>

          {/* ============================================================ */}
          {/* TABS: HIGHLIGHTS, VISITOR TIPS, ORGANIC PARTNER PERK          */}
          {/* ============================================================ */}
          <View style={styles.tabBar}>
            <AnimatedPressable
              onPress={() => setActiveTab('highlights')}
              activeScale={0.95}
              style={[
                styles.tabItem,
                activeTab === 'highlights'
                  ? [styles.tabItemActive, { borderBottomColor: colors.brandPrimary }]
                  : null,
              ]}
            >
              <Text
                style={[
                  styles.tabItemText,
                  { color: activeTab === 'highlights' ? colors.brandPrimary : colors.textSecondary },
                  activeTab === 'highlights' && styles.tabItemTextBold,
                ]}
              >
                Secrets & Lore ({landmark.architecturalHighlights.length})
              </Text>
            </AnimatedPressable>

            <AnimatedPressable
              onPress={() => setActiveTab('tips')}
              activeScale={0.95}
              style={[
                styles.tabItem,
                activeTab === 'tips'
                  ? [styles.tabItemActive, { borderBottomColor: colors.brandPrimary }]
                  : null,
              ]}
            >
              <Text
                style={[
                  styles.tabItemText,
                  { color: activeTab === 'tips' ? colors.brandPrimary : colors.textSecondary },
                  activeTab === 'tips' && styles.tabItemTextBold,
                ]}
              >
                Visitor Guide ({landmark.practicalTips.length})
              </Text>
            </AnimatedPressable>

            {landmark.partnerPerk && (
              <AnimatedPressable
                onPress={() => setActiveTab('perk')}
                activeScale={0.95}
                style={[
                  styles.tabItem,
                  activeTab === 'perk'
                    ? [styles.tabItemActive, { borderBottomColor: colors.accentGold }]
                    : null,
                ]}
              >
                <View style={styles.perkTabRow}>
                  <Text
                    style={[
                      styles.tabItemText,
                      { color: activeTab === 'perk' ? colors.accentGold : colors.textSecondary },
                      activeTab === 'perk' && styles.tabItemTextBold,
                    ]}
                  >
                    Partner Perk
                  </Text>
                  <View style={[styles.perkDot, { backgroundColor: colors.accentGold }]} />
                </View>
              </AnimatedPressable>
            )}
          </View>

          {/* TAB 1: ARCHITECTURAL HIGHLIGHTS & SECRETS */}
          {activeTab === 'highlights' && (
            <View style={styles.tabContentList}>
              {landmark.architecturalHighlights.map((item, idx) => (
                <View
                  key={idx}
                  style={[styles.highlightCard, { backgroundColor: colors.bgSurface, borderColor: colors.bgSubtle }]}
                >
                  <View style={styles.highlightHeader}>
                    <View style={[styles.highlightNumber, { backgroundColor: isNight ? '#2A364F' : '#EEF2FF' }]}>
                      <Text style={[styles.highlightNumberText, { color: colors.brandPrimary }]}>0{idx + 1}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.highlightTitle, { color: colors.textPrimary }]}>{item.title}</Text>
                      {item.tag && (
                        <View style={[styles.highlightTagPill, { backgroundColor: isNight ? '#262215' : '#FEF3C7' }]}>
                          <Text style={[styles.highlightTagText, { color: colors.accentGold }]}>{item.tag}</Text>
                        </View>
                      )}
                    </View>
                  </View>
                  <Text style={[styles.highlightDesc, { color: colors.textSecondary }]}>{item.desc}</Text>
                </View>
              ))}
            </View>
          )}

          {/* TAB 2: PRACTICAL TIPS & VISITOR ETIQUETTE */}
          {activeTab === 'tips' && (
            <View style={styles.tabContentList}>
              {landmark.practicalTips.map((tip, idx) => (
                <View
                  key={idx}
                  style={[styles.tipCard, { backgroundColor: colors.bgSurface, borderColor: colors.bgSubtle }]}
                >
                  <View style={[styles.tipIconCircle, { backgroundColor: isNight ? '#283548' : '#F1F5F9' }]}>
                    {tip.icon === 'camera' && <CameraIcon size={20} color={colors.brandSecondary} />}
                    {tip.icon === 'dress' && <InfoIcon size={20} color={colors.accentGold} />}
                    {tip.icon === 'shoes' && <FootprintsIcon size={20} color={colors.brandPrimary} />}
                    {tip.icon === 'ticket' && <WalletIcon size={20} color={colors.brandSecondary} />}
                    {tip.icon === 'clock' && <ClockIcon size={20} color={colors.accentGold} />}
                    {tip.icon === 'tea' && <TeaCupIcon size={20} color={colors.accentGold} />}
                    {tip.icon === 'cash' && <TagIcon size={20} color={colors.brandPrimary} />}
                  </View>
                  <View style={styles.tipTextGroup}>
                    <Text style={[styles.tipTitle, { color: colors.textPrimary }]}>{tip.title}</Text>
                    <Text style={[styles.tipDesc, { color: colors.textSecondary }]}>{tip.desc}</Text>
                  </View>
                </View>
              ))}
            </View>
          )}

          {/* TAB 3: ORGANIC B2B PARTNER PERK */}
          {activeTab === 'perk' && landmark.partnerPerk && (
            <View style={[styles.perkContainer, { backgroundColor: isNight ? '#2A2312' : '#FFFDF5', borderColor: colors.accentGold }]}>
              <View style={styles.perkHeaderRow}>
                <View style={[styles.perkIconCircle, { backgroundColor: colors.accentGold }]}>
                  <TeaCupIcon size={22} color="#FFFFFF" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.perkBadge, { color: colors.accentGold }]}>
                    {landmark.partnerPerk.badge}
                  </Text>
                  <Text style={[styles.perkPartnerName, { color: colors.textPrimary }]}>
                    {landmark.partnerPerk.partnerName}
                  </Text>
                  <Text style={[styles.perkDistance, { color: colors.textSecondary }]}>
                    {landmark.partnerPerk.distance}
                  </Text>
                </View>
              </View>

              <View style={[styles.perkOfferBox, { backgroundColor: isNight ? '#3A3018' : '#FEF3C7' }]}>
                <SparklesIcon size={18} color={colors.accentGold} />
                <Text style={[styles.perkOfferText, { color: colors.textPrimary }]}>
                  {landmark.partnerPerk.offer}
                </Text>
              </View>

              <View style={styles.voucherInstructions}>
                <CheckCircleIcon size={18} color={Colors.status.success} />
                <Text style={[styles.voucherText, { color: colors.textSecondary }]}>
                  Simply open this screen and show it to the chaikhana host or artisan master.
                </Text>
              </View>
            </View>
          )}

          {/* Spacer so bottom bar doesn't obscure content */}
          <View style={{ height: 110 }} />
        </ScrollView>

        {/* ============================================================== */}
        {/* 3. STICKY BOTTOM ACTION BAR (WALK & ASK SAMO)                  */}
        {/* ============================================================== */}
        <View
          style={[
            styles.stickyBottomBar,
            {
              backgroundColor: colors.surfaceContainerLowest,
              borderTopColor: colors.outlineVariant,
              paddingBottom: Math.max(insets.bottom, 12),
            },
          ]}
        >
          <AnimatedPressable
            onPress={() => onAskSamo?.(landmark)}
            activeScale={0.94}
            style={[styles.bottomAskBtn, { backgroundColor: isNight ? '#222F48' : '#EEF2FF', borderColor: colors.primary }]}
          >
            <MicIcon size={20} color={colors.primary} />
            <Text style={[styles.bottomAskText, { color: colors.primary }]}>Ask Samo</Text>
          </AnimatedPressable>

          <AnimatedPressable
            onPress={() => onStartDirections?.(landmark)}
            activeScale={0.96}
            style={[styles.bottomDirectionsBtn, { backgroundColor: colors.primary }]}
          >
            <DirectionArrowIcon size={20} color="#FFFFFF" />
            <Text style={styles.bottomDirectionsText}>Start Walking ({landmark.walkMinutes} min)</Text>
          </AnimatedPressable>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },

  // Top Nav Bar
  topNavBar: {
    height: 58,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
  },
  navCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },
  navTitleCenter: {
    flex: 1,
    alignItems: 'center',
    marginHorizontal: 10,
  },
  navSubtitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  navMainTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 1,
  },
  navActionsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },

  // Scroll Content
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 24,
  },

  // Hero Section
  heroWrapper: {
    position: 'relative',
    height: 160,
    backgroundColor: '#E2E8F0',
  },
  heroTopBadges: {
    position: 'absolute',
    top: 12,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  categoryBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  categoryBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  badge3DPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  badge3DLabel: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },

  // Title Card
  titleCard: {
    marginHorizontal: 16,
    marginTop: -18,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  monumentName: {
    fontSize: 20,
    fontWeight: '800',
    lineHeight: 26,
  },
  uzbekNativeName: {
    fontSize: 13,
    fontWeight: '600',
    marginTop: 3,
  },
  ratingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFFBEB',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  ratingScore: {
    fontSize: 14,
    fontWeight: '800',
  },
  reviewsCount: {
    fontSize: 11,
  },
  eraRow: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  eraText: {
    fontSize: 12,
    fontWeight: '500',
  },

  // Metrics Grid
  metricsGrid: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 12,
    gap: 8,
  },
  metricCard: {
    flex: 1,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
  },
  metricValue: {
    fontSize: 13,
    fontWeight: '700',
    marginTop: 6,
    textAlign: 'center',
  },
  metricSub: {
    fontSize: 10.5,
    marginTop: 2,
    textAlign: 'center',
  },

  // Samo Audio Story Card
  audioStoryCard: {
    marginHorizontal: 16,
    marginTop: 14,
    borderRadius: 20,
    borderWidth: 1.5,
    padding: 16,
  },
  audioStoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  samoAvatarHolder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  audioStoryInfo: {
    flex: 1,
  },
  samoBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  samoBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  audioStoryTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 3,
  },
  audioPlayBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    justifyContent: 'center',
    alignItems: 'center',
  },
  waveformRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    gap: 12,
  },
  waveformTime: {
    fontSize: 11,
    fontWeight: '600',
  },
  takeawayBox: {
    marginTop: 12,
    padding: 10,
    borderRadius: 12,
  },
  takeawayLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  takeawayText: {
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 2,
  },
  transcriptToggleBtn: {
    marginTop: 10,
    alignItems: 'center',
    paddingVertical: 4,
  },
  transcriptToggleText: {
    fontSize: 12,
    fontWeight: '700',
  },
  transcriptContent: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  transcriptParagraph: {
    fontSize: 13,
    lineHeight: 20,
    fontStyle: 'italic',
  },

  // Tabs Bar
  tabBar: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginTop: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  tabItem: {
    paddingVertical: 10,
    marginRight: 18,
    borderBottomWidth: 2.5,
    borderBottomColor: 'transparent',
  },
  tabItemActive: {},
  tabItemText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  tabItemTextBold: {
    fontWeight: '800',
  },
  perkTabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  perkDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },

  // Tab Content
  tabContentList: {
    marginHorizontal: 16,
    marginTop: 14,
    gap: 10,
  },
  highlightCard: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  highlightHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  highlightNumber: {
    width: 28,
    height: 28,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  highlightNumberText: {
    fontSize: 12,
    fontWeight: '800',
  },
  highlightTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  highlightTagPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginTop: 4,
  },
  highlightTagText: {
    fontSize: 10,
    fontWeight: '700',
  },
  highlightDesc: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: 8,
  },

  // Tip Card
  tipCard: {
    flexDirection: 'row',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    gap: 12,
    alignItems: 'flex-start',
  },
  tipIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tipTextGroup: {
    flex: 1,
  },
  tipTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  tipDesc: {
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 2,
  },

  // Perk Card
  perkContainer: {
    marginHorizontal: 16,
    marginTop: 14,
    padding: 16,
    borderRadius: 18,
    borderWidth: 1.5,
  },
  perkHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  perkIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  perkBadge: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  perkPartnerName: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 2,
  },
  perkDistance: {
    fontSize: 12,
    marginTop: 1,
  },
  perkOfferBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
  },
  perkOfferText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  voucherInstructions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingHorizontal: 4,
  },
  voucherText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
  },

  // Sticky Bottom Bar (shadcn button styles)
  stickyBottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
    gap: 10,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
  },
  bottomAskBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 44,
    borderRadius: 8,
    borderWidth: 1,
    justifyContent: 'center',
  },
  bottomAskText: {
    fontSize: 13,
    fontWeight: '600',
  },
  bottomDirectionsBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 44,
    borderRadius: 8,
  },
  bottomDirectionsText: {
    fontSize: 13.5,
    fontWeight: '600',
  },
});
