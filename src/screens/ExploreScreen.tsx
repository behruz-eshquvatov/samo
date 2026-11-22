import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  Platform,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import {
  SunIcon,
  MoonIcon,
  DirectionArrowIcon,
  TeaCupIcon,
  MonumentDomeIcon,
  PauseIcon,
  PlayIcon,
} from '../components/common/SvgIcons';
import { SafarMascotAvatar } from '../components/mascot/SafarMascotAvatar';
import { AnimatedPressable } from '../components/common/AnimatedPressable';
import { AgentOrbVisualizer } from '../components/audio/AgentOrbVisualizer';
import { LiveAudioVisualizerBars } from '../components/audio/LiveAudioVisualizerBars';
import { LocationDetailsModal } from '../components/landmarks/LocationDetailsModal';

const { width } = Dimensions.get('window');

export const ExploreScreen: React.FC = () => {
  const { isNight, colors, toggleTheme } = useTheme();
  const insets = useSafeAreaInsets();
  const [isPlayingAudio, setIsPlayingAudio] = useState(true);
  const [activeCategory, setActiveCategory] = useState<'See' | 'Eat' | 'Stay' | 'Shop'>('See');
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null);

  const topOffset = Math.max(insets.top, Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 44) + 8;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* =========================================
          1. TOP FLOATING STATUS, THEME & BUDGET CARD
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
          onPress={toggleTheme}
          activeScale={0.97}
          style={styles.weatherLeft}
        >
          <View style={[styles.sunIconWrapper, { backgroundColor: isNight ? '#27272A' : '#F4F4F5' }]}>
            {isNight ? (
              <MoonIcon size={20} color={colors.secondary} />
            ) : (
              <SunIcon size={20} color={colors.tertiary} />
            )}
          </View>
          <View>
            <View style={styles.cityRow}>
              <Text style={[styles.cityTitle, { color: colors.onSurface }]}>Tashkent</Text>
              <View style={[styles.themeTag, { backgroundColor: isNight ? '#27272A' : '#F4F4F5', borderColor: colors.border }]}>
                <Text style={[styles.themeTagText, { color: colors.textSecondary }]}>
                  {isNight ? 'Oy · Night' : 'Kun · Day'}
                </Text>
              </View>
            </View>
            <Text style={[styles.weatherSubtitle, { color: colors.onSurfaceVariant }]}>
              {isNight ? '22°C starry · Tap toggle' : '31°C sunny · Tap toggle'}
            </Text>
          </View>
        </AnimatedPressable>

        <View style={styles.budgetRight}>
          <Text style={[styles.budgetAmount, { color: colors.success }]}>$38 left today</Text>
          <View style={[styles.progressBarBg, { backgroundColor: isNight ? '#27272A' : '#F4F4F5' }]}>
            <View style={[styles.progressBarFill, { width: 52, backgroundColor: colors.success }]} />
          </View>
        </View>
      </View>

      {/* =========================================
          2. CATEGORY FILTER CHIPS ROW (shadcn tabs style)
      ========================================= */}
      <View style={[styles.categoryRow, { top: topOffset + 68 }]}>
        {(['Eat', 'Stay', 'See', 'Shop'] as const).map((cat) => {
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
          3. MAP CANVAS & 3D MONUMENT STAGE
      ========================================= */}
        <View style={[styles.mapArea, { backgroundColor: isNight ? '#0E1322' : '#E8DCC8' }]}>
          {/* Stylized River (Ankhor Canal) */}
          <View style={[styles.canalRiver, { backgroundColor: isNight ? '#162C4E' : '#A8D8E8' }]} />

          {/* Road Grid Lattice */}
          <View style={[styles.roadLine, { backgroundColor: isNight ? '#1B243B' : '#DFD7C2', top: 90, left: -20, width: 440, transform: [{ rotate: '12deg' }] }]} />
          <View style={[styles.roadLine, { backgroundColor: isNight ? '#1B243B' : '#DFD7C2', top: 220, left: -20, width: 440, transform: [{ rotate: '12deg' }] }]} />
          <View style={[styles.roadLine, { backgroundColor: isNight ? '#1B243B' : '#DFD7C2', top: -20, left: 110, width: 10, height: 500, transform: [{ rotate: '-18deg' }] }]} />
          <View style={[styles.roadLine, { backgroundColor: isNight ? '#1B243B' : '#DFD7C2', top: -20, left: 260, width: 10, height: 500, transform: [{ rotate: '-18deg' }] }]} />

          {/* Active Navigation Polyline */}
          <View style={[styles.activeRouteLine, { backgroundColor: colors.brandPrimary }]} />

          {/* 3D Landmark 1: Khast Imam Complex */}
          <AnimatedPressable
            onPress={() => setSelectedLandmarkId('khast-imam')}
            activeScale={0.92}
            style={styles.khastImamBox}
          >
            <View style={[styles.monumentIconCircle, { backgroundColor: colors.bgSurface }]}>
              <MonumentDomeIcon size={32} color={colors.brandSecondary} />
            </View>
            <View style={[styles.badge3DWrapper, { backgroundColor: colors.accentGold }]}>
              <Text style={styles.badge3DText}>3D</Text>
            </View>
            <View style={[styles.landmarkLabelPill, { backgroundColor: colors.bgSurface }]}>
              <Text style={[styles.landmarkLabelText, { color: colors.textPrimary }]}>Khast Imam</Text>
            </View>
          </AnimatedPressable>

          {/* 3D Landmark 2: Amir Timur Square (Active Focus) */}
          <AnimatedPressable
            onPress={() => setSelectedLandmarkId('amir-timur')}
            activeScale={0.92}
            style={styles.amirTimurFocus}
          >
            <View style={styles.greenFocusHalo} />
            <View style={styles.monumentPedestal}>
              <Text style={styles.monumentInitials}>AMIR TIMUR</Text>
            </View>
            <View style={[styles.amirSquarePill, { backgroundColor: colors.brandPrimary }]}>
              <Text style={styles.amirSquareText}>Amir Timur Square</Text>
            </View>
          </AnimatedPressable>

          {/* Floating Route Guidance: "Look Ahead · 120 m" */}
          <AnimatedPressable
            onPress={() => setSelectedLandmarkId('amir-timur')}
            activeScale={0.95}
            style={[styles.lookAheadCard, { backgroundColor: colors.bgSurface }]}
          >
            <View style={[styles.directionArrowCircle, { backgroundColor: isNight ? '#253252' : '#E8F5F7' }]}>
              <DirectionArrowIcon size={20} color={colors.brandSecondary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.lookAheadTitle, { color: colors.textPrimary }]}>Look ahead · 120 m</Text>
              <Text style={[styles.lookAheadSubtitle, { color: colors.textSecondary }]}>Amir Timur on horseback, bronze, 1994 · Tap for details</Text>
            </View>
          </AnimatedPressable>

          {/* B2B Partner Pin: Chustiy Chaikhana */}
          <AnimatedPressable
            onPress={() => setSelectedLandmarkId('chustiy-chaikhana')}
            activeScale={0.9}
            style={[styles.b2bChaikhanaPin, { backgroundColor: colors.accentGold }]}
          >
            <TeaCupIcon size={16} color={Colors.day.bgSurface} />
            <Text style={styles.b2bPinText}>Chustiy Chaikhana · 9 min</Text>
          </AnimatedPressable>

          {/* GPS User Position Puck */}
          <View style={styles.userLocationBeacon}>
            <View style={[styles.userLocationPulse, { borderColor: colors.brandSecondary }]} />
            <View style={[styles.userLocationDot, { backgroundColor: colors.brandSecondary }]} />
          </View>
        </View>

        {/* =========================================
            4. GPS AUDIO GUIDE BOTTOM SHEET (Tappable Mascot Micro-animation)
        ========================================= */}
        <View style={[styles.audioSheet, { backgroundColor: isNight ? '#121215' : '#FFFFFF', borderColor: colors.border, borderWidth: 1 }]}>
          <AnimatedPressable
            onPress={() => setSelectedLandmarkId('amir-timur')}
            activeScale={0.97}
            style={styles.audioLeft}
          >
            {/* Clickable Mascot: Reacts with micro-animations & Voice Visualizer */}
            <View style={{ alignItems: 'center', justifyContent: 'center' }}>
              <AgentOrbVisualizer isNight={isNight} size={48} isActive={isPlayingAudio} />
              <SafarMascotAvatar
                persona={isNight ? 'oy' : 'kun'}
                emotion="listening"
                size={46}
                outfit="doppi"
                showBubble
              />
            </View>
            <View style={styles.audioTextGroup}>
              <Text style={[styles.audioTag, { color: colors.brandSecondary }]}>SAFAR IS TELLING A STORY · TAP DETAILS</Text>
              <Text style={[styles.audioStoryTitle, { color: colors.textPrimary }]}>Amir Timur Square</Text>
              {/* Live Animated Audio Waveform Visualizer */}
              <View style={styles.waveformContainer}>
                <LiveAudioVisualizerBars
                  isPlaying={isPlayingAudio}
                  barCount={10}
                  color={colors.brandSecondary}
                  maxHeight={16}
                />
                <Text style={[styles.audioTime, { color: colors.textSecondary }]}>1:12 / 3:40</Text>
              </View>
            </View>
          </AnimatedPressable>

          <AnimatedPressable
            onPress={() => setIsPlayingAudio(!isPlayingAudio)}
            activeScale={0.9}
            style={[styles.pauseCircleBtn, { backgroundColor: colors.brandPrimary }]}
          >
            {isPlayingAudio ? (
              <PauseIcon size={16} color="#FFFFFF" />
            ) : (
              <PlayIcon size={16} color="#FFFFFF" />
            )}
          </AnimatedPressable>
        </View>

        {/* =========================================
            5. LOCATION & BUILDING DETAILS MODAL / PAGE
        ========================================= */}
        <LocationDetailsModal
          visible={!!selectedLandmarkId}
          landmarkId={selectedLandmarkId}
          onClose={() => setSelectedLandmarkId(null)}
          onStartDirections={(landmark) => {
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
  safeArea: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 6 : 0,
  },
  container: {
    flex: 1,
    backgroundColor: Colors.day.bgPrimary,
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

  // Category Filter Row (shadcn segmented control style)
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
    backgroundColor: Colors.map.tileBase,
    overflow: 'hidden',
    position: 'relative',
  },
  canalRiver: {
    position: 'absolute',
    left: -40,
    top: 60,
    width: 60,
    height: 700,
    backgroundColor: Colors.map.water,
    transform: [{ rotate: '-25deg' }],
    borderRadius: 30,
  },
  roadLine: {
    position: 'absolute',
    backgroundColor: '#FDFCF9',
    height: 10,
    opacity: 0.85,
  },
  activeRouteLine: {
    position: 'absolute',
    top: 310,
    left: 180,
    width: 6,
    height: 220,
    backgroundColor: Colors.day.brandPrimary,
    transform: [{ rotate: '-20deg' }],
    borderRadius: 3,
  },

  // Khast Imam Box
  khastImamBox: {
    position: 'absolute',
    top: 165,
    right: 28,
    alignItems: 'center',
  },
  monumentIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 12,
    backgroundColor: '#F7EFE1',
    borderWidth: 2,
    borderColor: '#DFC69E',
    justifyContent: 'center',
    alignItems: 'center',
  },
  badge3DWrapper: {
    position: 'absolute',
    top: -6,
    right: -8,
    backgroundColor: Colors.day.brandPrimary,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
  },
  badge3DText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  landmarkLabelPill: {
    backgroundColor: Colors.day.bgSurface,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginTop: 6,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  landmarkLabelText: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.day.textPrimary,
  },

  // Amir Timur Focus
  amirTimurFocus: {
    position: 'absolute',
    top: 290,
    left: 110,
    alignItems: 'center',
  },
  greenFocusHalo: {
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(46, 155, 104, 0.18)',
    borderWidth: 2,
    borderColor: 'rgba(46, 155, 104, 0.4)',
    position: 'absolute',
    top: -20,
  },
  monumentPedestal: {
    width: 76,
    height: 60,
    borderRadius: 8,
    backgroundColor: '#C8B08A',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#A89066',
  },
  monumentInitials: {
    fontSize: 9,
    fontWeight: '800',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  amirSquarePill: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    marginTop: 6,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 1,
  },
  amirSquareText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#09090B',
  },

  // Look Ahead Guidance Card (shadcn alert card style)
  lookAheadCard: {
    position: 'absolute',
    top: 210,
    left: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 2,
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
    fontWeight: '600',
    color: '#09090B',
  },
  lookAheadSubtitle: {
    fontSize: 11,
    color: '#71717A',
    marginTop: 1,
  },

  // B2B Partner Pin
  b2bChaikhanaPin: {
    position: 'absolute',
    top: 450,
    left: 20,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 2,
  },
  b2bPinText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#92400E',
  },

  // GPS User Puck
  userLocationBeacon: {
    position: 'absolute',
    bottom: 120,
    left: 155,
    justifyContent: 'center',
    alignItems: 'center',
  },
  userLocationPulse: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(2, 132, 199, 0.15)',
  },
  userLocationDot: {
    position: 'absolute',
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#0284C7',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },

  // Audio Sheet (shadcn modern player card)
  audioSheet: {
    position: 'absolute',
    bottom: 16,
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
    color: '#71717A',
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
  waveBar: {
    width: 3,
    borderRadius: 2,
  },
  audioTime: {
    fontSize: 11,
    marginLeft: 6,
  },
  pauseCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 12,
  },
});
