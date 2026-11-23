import React, { useState } from 'react';
import { View, StyleSheet, Pressable, Text, Modal } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from './theme/colors';
import { ThemeProvider, useTheme } from './context/ThemeContext';
import { TripPlanProvider, useTripPlan } from './context/TripPlanContext';
import { OnboardingScreen } from './screens/OnboardingScreen';
import { ExploreScreen } from './screens/ExploreScreen';
import { RoutesScreen } from './screens/RoutesScreen';
import { BazaarScreen } from './screens/BazaarScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { VoiceProfilingScreen } from './screens/VoiceProfilingScreen';
import {
  ExploreMapIcon,
  CompassIcon,
  BazaarIcon,
  ProfileIcon,
} from './components/common/SvgIcons';
import { SafarMascotAvatar } from './components/mascot/SafarMascotAvatar';
import { AgentOrbVisualizer } from './components/audio/AgentOrbVisualizer';
import { AnimatedPressable } from './components/common/AnimatedPressable';
import { FadeTransition } from './components/common/FadeTransition';

function MainApp() {
  const { isNight, colors } = useTheme();
  const { hasCompletedOnboarding } = useTripPlan();
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState<'explore' | 'routes' | 'bazaar' | 'profile'>('explore');
  const [isVoiceOverlayOpen, setIsVoiceOverlayOpen] = useState(false);

  // If user has not completed onboarding, display the Startup Flow
  if (!hasCompletedOnboarding) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <StatusBar style={isNight ? 'light' : 'dark'} />
        <OnboardingScreen />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar style={isNight ? 'light' : 'dark'} />

      {/* Screen Container with Smooth Cross-Fade Transition */}
      <View style={[styles.screenContainer, { marginBottom: 64 + insets.bottom }]}>
        <FadeTransition transitionKey={activeTab} style={styles.screenFadeWrapper}>
          {activeTab === 'explore' && <ExploreScreen />}
          {activeTab === 'routes' && <RoutesScreen />}
          {activeTab === 'bazaar' && <BazaarScreen />}
          {activeTab === 'profile' && <ProfileScreen />}
        </FadeTransition>
      </View>

      {/* Persistent shadcn-styled Navigation Bar */}
      <View
        style={[
          styles.bottomNav,
          {
            backgroundColor: isNight ? '#09090B' : '#FFFFFF',
            borderTopColor: colors.border,
            height: 62 + insets.bottom,
            paddingBottom: insets.bottom + 4,
          },
        ]}
      >
        {/* Tab 1: Explore */}
        <AnimatedPressable
          onPress={() => setActiveTab('explore')}
          activeScale={0.88}
          style={styles.navItem}
        >
          <View
            style={[
              styles.navIconContainer,
              activeTab === 'explore' && [
                styles.navIconContainerActive,
                { backgroundColor: isNight ? '#27272A' : '#F4F4F5' },
              ],
            ]}
          >
            <ExploreMapIcon
              size={20}
              color={activeTab === 'explore' ? (isNight ? '#FAFAFA' : '#09090B') : colors.onSurfaceVariant}
            />
          </View>
          <Text
            style={[
              styles.navLabel,
              {
                color: activeTab === 'explore' ? (isNight ? '#FAFAFA' : '#09090B') : colors.onSurfaceVariant,
                fontWeight: activeTab === 'explore' ? '700' : '500',
              },
            ]}
          >
            Explore
          </Text>
        </AnimatedPressable>

        {/* Tab 2: My Route */}
        <AnimatedPressable
          onPress={() => setActiveTab('routes')}
          activeScale={0.88}
          style={styles.navItem}
        >
          <View
            style={[
              styles.navIconContainer,
              activeTab === 'routes' && [
                styles.navIconContainerActive,
                { backgroundColor: isNight ? '#27272A' : '#F4F4F5' },
              ],
            ]}
          >
            <CompassIcon
              size={20}
              color={activeTab === 'routes' ? (isNight ? '#FAFAFA' : '#09090B') : colors.onSurfaceVariant}
            />
          </View>
          <Text
            style={[
              styles.navLabel,
              {
                color: activeTab === 'routes' ? (isNight ? '#FAFAFA' : '#09090B') : colors.onSurfaceVariant,
                fontWeight: activeTab === 'routes' ? '700' : '500',
              },
            ]}
          >
            My Route
          </Text>
        </AnimatedPressable>

        {/* Center Mascot Floating Orb (Interactive Agent with Micro-Animations & Voice Visualizer) */}
        <View style={styles.centerOrbWrapper}>
          <AgentOrbVisualizer isNight={isNight} size={56} />
          <View
            style={[
              styles.centerOrbRing,
              {
                borderColor: colors.border,
                backgroundColor: isNight ? '#121215' : '#FFFFFF',
              },
            ]}
          >
            <SafarMascotAvatar
              persona={isNight ? 'oy' : 'kun'}
              size={50}
              emotion="happy"
              outfit="doppi"
              showBubble
              onPress={() => {
                setTimeout(() => setIsVoiceOverlayOpen(true), 400);
              }}
            />
          </View>
        </View>

        {/* Tab 4: Bazaar Translator */}
        <AnimatedPressable
          onPress={() => setActiveTab('bazaar')}
          activeScale={0.88}
          style={styles.navItem}
        >
          <View
            style={[
              styles.navIconContainer,
              activeTab === 'bazaar' && [
                styles.navIconContainerActive,
                { backgroundColor: isNight ? '#27272A' : '#F4F4F5' },
              ],
            ]}
          >
            <BazaarIcon
              size={20}
              color={activeTab === 'bazaar' ? (isNight ? '#FAFAFA' : '#09090B') : colors.onSurfaceVariant}
            />
          </View>
          <Text
            style={[
              styles.navLabel,
              {
                color: activeTab === 'bazaar' ? (isNight ? '#FAFAFA' : '#09090B') : colors.onSurfaceVariant,
                fontWeight: activeTab === 'bazaar' ? '700' : '500',
              },
            ]}
          >
            Bazaar
          </Text>
        </AnimatedPressable>

        {/* Tab 5: Profile */}
        <AnimatedPressable
          onPress={() => setActiveTab('profile')}
          activeScale={0.88}
          style={styles.navItem}
        >
          <View
            style={[
              styles.navIconContainer,
              activeTab === 'profile' && [
                styles.navIconContainerActive,
                { backgroundColor: isNight ? '#27272A' : '#F4F4F5' },
              ],
            ]}
          >
            <ProfileIcon
              size={20}
              color={activeTab === 'profile' ? (isNight ? '#FAFAFA' : '#09090B') : colors.onSurfaceVariant}
            />
          </View>
          <Text
            style={[
              styles.navLabel,
              {
                color: activeTab === 'profile' ? (isNight ? '#FAFAFA' : '#09090B') : colors.onSurfaceVariant,
                fontWeight: activeTab === 'profile' ? '700' : '500',
              },
            ]}
          >
            Profile
          </Text>
        </AnimatedPressable>
      </View>

      {/* Voice Assistant Modal Overlay */}
      <Modal
        visible={isVoiceOverlayOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setIsVoiceOverlayOpen(false)}
      >
        <View style={[styles.modalContainer, { backgroundColor: colors.surfaceContainerLowest }]}>
          <Pressable
            onPress={() => setIsVoiceOverlayOpen(false)}
            style={styles.closeBar}
          >
            <View style={[styles.closeBarHandle, { backgroundColor: colors.outlineVariant }]} />
          </Pressable>
          <VoiceProfilingScreen />
        </View>
      </Modal>
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <TripPlanProvider>
          <MainApp />
        </TripPlanProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.day.bgPrimary,
  },
  screenContainer: {
    flex: 1,
    marginBottom: 72,
  },
  screenFadeWrapper: {
    flex: 1,
  },
  bottomNav: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    borderTopWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: 8,
    zIndex: 100,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
  },
  navItem: {
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 56,
    minHeight: 46,
  },
  navIconContainer: {
    width: 44,
    height: 26,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  navIconContainerActive: {},
  navLabel: {
    fontSize: 10.5,
    letterSpacing: 0.1,
    marginTop: 3,
  },
  centerOrbWrapper: {
    top: -14,
    alignItems: 'center',
  },
  centerOrbRing: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 4,
  },
  modalContainer: {
    flex: 1,
    backgroundColor: '#121624',
  },
  closeBar: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  closeBarHandle: {
    width: 40,
    height: 5,
    borderRadius: 999,
    backgroundColor: '#475569',
  },
});
