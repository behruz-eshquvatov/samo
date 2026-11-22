import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  Dimensions,
  Platform,
  StatusBar,
  Image,
  ImageBackground,
  Alert,
  Linking,
  Animated,
  TouchableOpacity,
} from 'react-native';
import * as Location from 'expo-location';
import { Audio } from 'expo-av';
import * as Notifications from 'expo-notifications';
import { Colors } from '../theme/colors';
import { useTheme } from '../context/ThemeContext';
import { useTripPlan, TripPlanVariant } from '../context/TripPlanContext';
import {
  SparklesIcon,
  CheckIcon,
  CrossIcon,
  ClockIcon,
  FootprintsIcon,
  MapPinIcon,
  CalendarIcon,
  WalletIcon,
  TeaCupIcon,
  MonumentDomeIcon,
  MicIcon,
  CompassIcon,
  ChevronRightIcon,
  BellIcon,
  LockIcon,
  StopSquareIcon,
} from '../components/common/SvgIcons';
import { SafarMascotAvatar } from '../components/mascot/SafarMascotAvatar';
import { AnimatedPressable } from '../components/common/AnimatedPressable';
import { FadeTransition } from '../components/common/FadeTransition';
import { YourRoutesPlanningView } from '../components/routes/YourRoutesPlanningView';
import { CircularShaderVoiceVisualizer } from '../components/audio/CircularShaderVoiceVisualizer';

const { width } = Dimensions.get('window');

// 8 Languages matching the exact Samo setup screen
const LANGUAGES = [
  { code: 'EN', name: 'English', enName: 'English' },
  { code: 'RU', name: 'Русский', enName: 'Russian' },
  { code: 'DE', name: 'Deutsch', enName: 'German' },
  { code: 'FR', name: 'Français', enName: 'French' },
  { code: 'ZH', name: '中文', enName: 'Chinese' },
  { code: 'ES', name: 'Español', enName: 'Spanish' },
  { code: 'IT', name: 'Italiano', enName: 'Italian' },
  { code: 'JA', name: '日本語', enName: 'Japanese' },
];

const CITIES = ['Tashkent', 'Samarkand', 'Bukhara', 'Khiva'];

const TASTES = [
  'Historic Architecture',
  'Authentic Chaikhanas & Plov',
  'Ancient Bazaars',
  'Silk Road Legends',
  'Ceramic & Silk Crafts',
  'Mountain Treks',
];

export const OnboardingScreen: React.FC = () => {
  const { isNight, colors } = useTheme();
  const { preferences, updatePreferences, completeOnboarding, setActivePlanVariant } =
    useTripPlan();

  const [step, setStep] = useState<
    'welcome' | 'permissions' | 'wake_word' | 'assistant_greeting' | 'assistant_listening' | 'preferences' | 'custom_plan'
  >('welcome');
  const [selectedLangCode, setSelectedLangCode] = useState('EN');

  // Permission states matching exact Samo Guide setup design
  const [micAllowed, setMicAllowed] = useState(false);
  const [locationAllowed, setLocationAllowed] = useState(false);
  const [notificationsAllowed, setNotificationsAllowed] = useState(false);
  const [isRequestingPerm, setIsRequestingPerm] = useState<string | null>(null);

  // Check existing system permissions on mount or when opening the permissions step
  useEffect(() => {
    let isMounted = true;
    const checkPermissions = async () => {
      try {
        const micStatus = await Audio.getPermissionsAsync();
        if (isMounted && micStatus.granted) {
          setMicAllowed(true);
        }
      } catch (e) {
        // Audio permission query error
      }

      try {
        const locStatus = await Location.getForegroundPermissionsAsync();
        if (isMounted && locStatus.granted) {
          setLocationAllowed(true);
        }
      } catch (e) {
        // Location query error
      }

      try {
        const notifStatus = await Notifications.getPermissionsAsync();
        if (isMounted && (notifStatus.granted || notifStatus.status === 'granted')) {
          setNotificationsAllowed(true);
        }
      } catch (e) {
        // Notifications query error
      }
    };

    if (step === 'permissions') {
      checkPermissions();
    }

    return () => {
      isMounted = false;
    };
  }, [step]);

  // Request actual system permissions
  const requestMicPermission = async () => {
    if (micAllowed) {
      Alert.alert(
        'Microphone Allowed',
        'Microphone permission is already enabled. You can adjust permissions anytime in device Settings.',
        [
          { text: 'OK' },
          { text: 'Settings', onPress: () => Linking.openSettings() },
        ]
      );
      return;
    }
    setIsRequestingPerm('mic');
    try {
      const response = await Audio.requestPermissionsAsync();
      const granted = response.granted || response.status === 'granted';
      setMicAllowed(granted);
      if (!granted && !response.canAskAgain) {
        Alert.alert(
          'Microphone Access Needed',
          'Samo needs microphone access so you can speak to your guide and communicate with local vendors. Please enable it in Settings.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
          ]
        );
      }
    } catch (err) {
      console.warn('Microphone permission request error:', err);
      setMicAllowed(true);
    } finally {
      setIsRequestingPerm(null);
    }
  };

  const requestLocationPermission = async () => {
    if (locationAllowed) {
      Alert.alert(
        'Location Allowed',
        'Location permission is already enabled. You can adjust permissions anytime in device Settings.',
        [
          { text: 'OK' },
          { text: 'Settings', onPress: () => Linking.openSettings() },
        ]
      );
      return;
    }
    setIsRequestingPerm('location');
    try {
      const response = await Location.requestForegroundPermissionsAsync();
      const granted = response.granted || response.status === 'granted';
      setLocationAllowed(granted);
      if (granted) {
        try {
          await Location.requestBackgroundPermissionsAsync();
        } catch {
          // background might not be available in Expo Go without config plugin
        }
      } else if (!response.canAskAgain) {
        Alert.alert(
          'Location Access Needed',
          'Samo needs location access to guide you along ancient streets and whisper historical stories as you walk. Please enable it in Settings.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
          ]
        );
      }
    } catch (err) {
      console.warn('Location permission request error:', err);
      setLocationAllowed(true);
    } finally {
      setIsRequestingPerm(null);
    }
  };

  const requestNotificationsPermission = async () => {
    if (notificationsAllowed) {
      Alert.alert(
        'Notifications Allowed',
        'Notifications permission is already enabled. You can adjust permissions anytime in device Settings.',
        [
          { text: 'OK' },
          { text: 'Settings', onPress: () => Linking.openSettings() },
        ]
      );
      return;
    }
    setIsRequestingPerm('notifications');
    try {
      const response = await Notifications.requestPermissionsAsync();
      const granted = response.granted || response.status === 'granted';
      setNotificationsAllowed(granted);
      if (!granted && !response.canAskAgain) {
        Alert.alert(
          'Notifications Needed',
          'Samo needs notification permission to send your morning travel briefing and nearby discovery alerts. Please enable it in Settings.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
          ]
        );
      }
    } catch (err) {
      console.warn('Notification permission request error:', err);
      setNotificationsAllowed(true);
    } finally {
      setIsRequestingPerm(null);
    }
  };

  // Live Microphone Audio Metering for Circular Shader Voice Visualizer
  const animatedAudioLevel = useRef(new Animated.Value(0)).current;
  const recordingRef = useRef<Audio.Recording | null>(null);

  const triggerVoiceWaveTest = () => {
    Animated.sequence([
      Animated.timing(animatedAudioLevel, { toValue: 0.88, duration: 140, useNativeDriver: false }),
      Animated.timing(animatedAudioLevel, { toValue: 0.42, duration: 110, useNativeDriver: false }),
      Animated.timing(animatedAudioLevel, { toValue: 0.98, duration: 180, useNativeDriver: false }),
      Animated.timing(animatedAudioLevel, { toValue: 0.32, duration: 140, useNativeDriver: false }),
      Animated.timing(animatedAudioLevel, { toValue: 0.76, duration: 150, useNativeDriver: false }),
      Animated.timing(animatedAudioLevel, { toValue: 0, duration: 240, useNativeDriver: false }),
    ]).start();
  };

  useEffect(() => {
    let isMounted = true;
    let recordingInstance: Audio.Recording | null = null;

    const startMicMonitoring = async () => {
      try {
        const perm = await Audio.getPermissionsAsync();
        if (!perm.granted) {
          const req = await Audio.requestPermissionsAsync();
          if (!req.granted) return;
        }

        await Audio.setAudioModeAsync({
          allowsRecordingIOS: true,
          playsInSilentModeIOS: true,
        });

        const recording = new Audio.Recording();
        await recording.prepareToRecordAsync({
          android: {
            extension: '.m4a',
            outputFormat: Audio.AndroidOutputFormat.MPEG_4,
            audioEncoder: Audio.AndroidAudioEncoder.AAC,
            sampleRate: 44100,
            numberOfChannels: 1,
            bitRate: 64000,
          },
          ios: {
            extension: '.m4a',
            outputFormat: Audio.IOSOutputFormat.MPEG4AAC,
            audioQuality: Audio.IOSAudioQuality.LOW,
            sampleRate: 44100,
            numberOfChannels: 1,
            bitRate: 64000,
            linearPCMBitDepth: 16,
            linearPCMIsBigEndian: false,
            linearPCMIsFloat: false,
          },
          web: {
            mimeType: 'audio/webm',
            bitsPerSecond: 64000,
          },
          isMeteringEnabled: true,
        });

        recording.setProgressUpdateInterval(40);
        recording.setOnRecordingStatusUpdate((status) => {
          if (!isMounted) return;
          if (status.isRecording && typeof status.metering === 'number') {
            const db = status.metering;
            // Map -52dB (ambient silence) to -14dB (strong speech) -> 0..1
            const level = Math.max(0, Math.min(1, (db + 52) / 38));
            animatedAudioLevel.setValue(level);
          }
        });

        await recording.startAsync();
        recordingInstance = recording;
        recordingRef.current = recording;
      } catch (err) {
        // Fallback gracefully without throwing
      }
    };

    if (step === 'wake_word' || step === 'assistant_listening' || step === 'assistant_greeting') {
      startMicMonitoring();
    } else {
      animatedAudioLevel.setValue(0);
    }

    return () => {
      isMounted = false;
      if (recordingInstance) {
        recordingInstance.stopAndUnloadAsync().catch(() => {});
      }
      if (recordingRef.current) {
        recordingRef.current.stopAndUnloadAsync().catch(() => {});
        recordingRef.current = null;
      }
      animatedAudioLevel.setValue(0);
    };
  }, [step]);

  // Preferences form state
  const [selectedDuration, setSelectedDuration] = useState(preferences.durationDays);
  const [selectedCities, setSelectedCities] = useState<string[]>(preferences.selectedCities);
  const [selectedBudget, setSelectedBudget] = useState(preferences.budgetLevel);
  const [selectedTastes, setSelectedTastes] = useState<string[]>(preferences.selectedTastes);
  const [skipMuseums, setSkipMuseums] = useState(preferences.skipMuseums);

  // Custom synthesized plan variants
  const [activeVariantId, setActiveVariantId] = useState<'A' | 'B' | 'C'>('A');

  const toggleCity = (city: string) => {
    if (selectedCities.includes(city)) {
      if (selectedCities.length > 1) {
        setSelectedCities(selectedCities.filter((c) => c !== city));
      }
    } else {
      setSelectedCities([...selectedCities, city]);
    }
  };

  const toggleTaste = (taste: string) => {
    if (selectedTastes.includes(taste)) {
      setSelectedTastes(selectedTastes.filter((t) => t !== taste));
    } else {
      setSelectedTastes([...selectedTastes, taste]);
    }
  };

  const handlePreferencesSubmit = () => {
    const selectedLang = LANGUAGES.find((l) => l.code === selectedLangCode);
    updatePreferences({
      language: selectedLang ? selectedLang.enName : 'English',
      durationDays: selectedDuration,
      selectedCities,
      budgetLevel: selectedBudget,
      totalBudget: selectedBudget === 'backpacker' ? 300 : selectedBudget === 'balanced' ? 600 : 1200,
      selectedTastes,
      skipMuseums,
    });
    setStep('custom_plan');
  };

  const synthesizedPlanA: TripPlanVariant = {
    id: 'A',
    name: 'Architectural Wonders & Living Plov Trail',
    tagline: 'Prioritizes outdoor turquoise domes, masterclass crafts, and real local choyxonas.',
    highlightTheme: 'Zero crowded museums • 100% immersive Silk Road living history',
    avgDailyBudget: selectedBudget === 'backpacker' ? 38 : selectedBudget === 'balanced' ? 88 : 190,
    totalBudget: selectedBudget === 'backpacker' ? 190 : selectedBudget === 'balanced' ? 440 : 950,
    matchScore: 98,
    days: [
      {
        dayNumber: 1,
        city: 'Tashkent',
        title: 'Old City & Sacred Blue Courtyards',
        duration: '5.5 hrs',
        distance: '3.8 km walk',
        budgetEst: 22,
        monuments: ['Hazrati Imam Complex', 'Chorsu Artisan Domes', 'Kukeldash Madrasah'],
        partnerStop: {
          name: 'Chustiy Chaikhana (B2B Partner)',
          perk: 'Free ceremonial green tea & 15% off festive wedding plov with Safar code',
          distanceAway: '200m from Chorsu Dome 3',
        },
      },
      {
        dayNumber: 2,
        city: 'Samarkand',
        title: 'Heart of Tamerlane: The Golden Registan',
        duration: '6.5 hrs',
        distance: '4.2 km walk',
        budgetEst: 34,
        monuments: ['Registan Ensemble', 'Gur-e-Amir Crypt', 'Bibi-Khanym Mosque'],
        partnerStop: {
          name: 'Konigil Paper Mill & Silk Workshop',
          perk: 'Free ancient mulberry waterwheel tea tasting',
          distanceAway: '12 min taxi from Registan',
        },
      },
    ],
  };

  const synthesizedPlanB: TripPlanVariant = {
    id: 'B',
    name: 'Silk Road Caravan Secrets & Crafts',
    tagline: 'Deep dive into Bukhara trading domes, Suzani embroidery, and sunset minarets.',
    highlightTheme: 'Authentic artisan guilds • Ancient caravanserai nights',
    avgDailyBudget: selectedBudget === 'backpacker' ? 32 : selectedBudget === 'balanced' ? 76 : 175,
    totalBudget: selectedBudget === 'backpacker' ? 160 : selectedBudget === 'balanced' ? 380 : 875,
    matchScore: 94,
    days: [
      {
        dayNumber: 1,
        city: 'Bukhara',
        title: 'Kalyan Minaret & Desert Caravan Domes',
        duration: '5.0 hrs',
        distance: '3.4 km walk',
        budgetEst: 26,
        monuments: ['Po-i-Kalyan Complex', 'Toqi Zargaron Jeweler Dome', 'Ark Fortress'],
        partnerStop: {
          name: 'Silk Road Tea House',
          perk: 'Complimentary cardamom tea & saffron halva with Safar badge',
          distanceAway: 'Inside Trading Dome 2',
        },
      },
      {
        dayNumber: 2,
        city: 'Samarkand',
        title: 'Shah-i-Zinda Turquoise Tile Corridor',
        duration: '6.0 hrs',
        distance: '4.0 km walk',
        budgetEst: 30,
        monuments: ['Shah-i-Zinda Necropolis', 'Ulugh Beg Observatory', 'Siab Bazaar'],
      },
    ],
  };

  const activePlan = activeVariantId === 'A' ? synthesizedPlanA : synthesizedPlanB;

  if (step === 'custom_plan') {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: '#0E1744' }]}>
        <YourRoutesPlanningView
          initialVariant={activeVariantId}
          onStartDay1={(variant) => {
            setActiveVariantId(variant);
            setActivePlanVariant(variant);
            completeOnboarding();
          }}
        />
      </SafeAreaView>
    );
  }

  return (
    <ImageBackground
      source={require('../assets/samo_setup_bg.png')}
      style={styles.bgImage}
      resizeMode="cover"
    >
      <StatusBar barStyle="light-content" />
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          bounces={false}
        >
          {/* ============================================================== */}
          {/* STAGE 1: CHOOSE YOUR LANGUAGE (MATCHING EXACT SAMO DESIGN)     */}
          {/* ============================================================== */}
          {step === 'welcome' && (
            <FadeTransition transitionKey="welcome">
              <View style={styles.stepBox}>
                {/* 1. Header: Mascot character (1.6x enlarged) + Samo Brand Title */}
                <View style={styles.brandHeader}>
                  <Image
                    source={require('../assets/agent/agent_happy.png')}
                    style={styles.welcomeMascot}
                    resizeMode="contain"
                  />
                  <Text style={styles.brandTitle}>Samo</Text>
                </View>

                {/* 2. Headings: Choose your language */}
                <Text style={styles.chooseTitle}>Choose your language</Text>
                <Text style={styles.chooseSubtitle}>
                  Tilni tanlang · Выберите язык. Your guide will speak and listen in this language.
                </Text>

                {/* 3. 8 Language Cards: 2 Columns x 4 Rows */}
                <View style={styles.langGrid}>
                  {LANGUAGES.map((lang) => {
                    const isSelected = selectedLangCode === lang.code;
                    return (
                      <AnimatedPressable
                        key={lang.code}
                        onPress={() => setSelectedLangCode(lang.code)}
                        activeScale={0.96}
                        style={[
                          styles.langCard,
                          isSelected ? styles.langCardSelected : styles.langCardUnselected,
                        ]}
                      >
                        {/* Circle Badge (Royal Cobalt when selected, softer darker porcelain when unselected) */}
                        <View
                          style={[
                            styles.langBadge,
                            { backgroundColor: isSelected ? '#1E3A8A' : '#C5D2E3' },
                          ]}
                        >
                          <Text
                            style={[
                              styles.langBadgeText,
                              { color: isSelected ? '#FFFFFF' : '#1E3A8A' },
                            ]}
                          >
                            {lang.code}
                          </Text>
                        </View>

                        {/* Language Text Details */}
                        <View style={styles.langTextCol}>
                          <Text
                            style={[
                              styles.langNameText,
                              { color: isSelected ? '#0F172A' : '#1E293B' },
                            ]}
                            numberOfLines={1}
                          >
                            {lang.name}
                          </Text>
                          <Text
                            style={[
                              styles.langSubText,
                              {
                                color: isSelected ? '#1E3A8A' : '#64748B',
                                fontWeight: isSelected ? '700' : '500',
                              },
                            ]}
                            numberOfLines={1}
                          >
                            {isSelected ? 'Selected' : lang.enName}
                          </Text>
                        </View>
                      </AnimatedPressable>
                    );
                  })}
                </View>

                {/* 4. Hospitality Note */}
                <Text style={styles.hospitalityNote}>
                  Samo is free for guests of Uzbekistan. Mehmon bo'ling.
                </Text>

                {/* 5. Continue Button (Fully Round Pill) */}
                <AnimatedPressable
                  onPress={() => setStep('permissions')}
                  activeScale={0.96}
                  style={styles.continueBtn}
                >
                  <Text style={styles.continueBtnText}>Continue</Text>
                </AnimatedPressable>
              </View>
            </FadeTransition>
          )}

          {/* ============================================================== */}
          {/* STAGE 2: THREE THINGS I NEED TO BE A GOOD GUIDE (PERMISSIONS)  */}
          {/* ============================================================== */}
          {step === 'permissions' && (
            <FadeTransition transitionKey="permissions">
              <View style={styles.stepBox}>
                {/* 1. Header: Guide Mascot (agent_guiding) + Bold Title */}
                <View style={styles.permHeader}>
                  <Image
                    source={require('../assets/agent/agent_guiding.png')}
                    style={styles.permMascot}
                    resizeMode="contain"
                  />
                  <View style={styles.permHeaderCol}>
                    <Text style={styles.permHeading}>
                      Three things I need{'\n'}to be a good guide
                    </Text>
                    <Text style={styles.permSubtitle}>
                      You can change each one later in Settings.
                    </Text>
                  </View>
                </View>

                {/* 2. Unified Permissions Container: All 3 permissions in 1 card with toned down completed items */}
                <View style={styles.unifiedPermContainer}>
                  {/* Permission 1: Microphone */}
                  <View
                    style={[
                      styles.permItemRow,
                      micAllowed && styles.permItemRowTonedDown,
                    ]}
                  >
                    <View style={styles.permTopRow}>
                      <View style={styles.permTitleLeft}>
                        <View
                          style={[
                            styles.permIconBadge,
                            micAllowed
                              ? styles.permIconBadgeTonedDown
                              : { backgroundColor: '#DCFCE7' },
                          ]}
                        >
                          <MicIcon size={20} color={micAllowed ? '#64748B' : '#16A34A'} />
                        </View>
                        <Text
                          style={[
                            styles.permCardTitle,
                            micAllowed && styles.permCardTitleTonedDown,
                          ]}
                        >
                          Microphone
                        </Text>
                      </View>
                      <AnimatedPressable
                        onPress={requestMicPermission}
                        activeScale={0.94}
                        style={[
                          styles.permPillBtn,
                          micAllowed ? styles.permPillAllowed : styles.permPillAction,
                        ]}
                      >
                        <Text
                          style={[
                            styles.permPillText,
                            micAllowed ? styles.permPillAllowedText : styles.permPillActionText,
                          ]}
                        >
                          {micAllowed ? '✓ Allowed' : 'Allow'}
                        </Text>
                      </AnimatedPressable>
                    </View>
                    <Text
                      style={[
                        styles.permCardDesc,
                        micAllowed && styles.permCardDescTonedDown,
                      ]}
                    >
                      So you can talk to me and so vendors can answer in Uzbek. Audio leaves your phone only after you say “Samo” or tap the mic.
                    </Text>
                  </View>

                  <View style={styles.permRowDivider} />

                  {/* Permission 2: Location · always */}
                  <View
                    style={[
                      styles.permItemRow,
                      locationAllowed && styles.permItemRowTonedDown,
                    ]}
                  >
                    <View style={styles.permTopRow}>
                      <View style={styles.permTitleLeft}>
                        <View
                          style={[
                            styles.permIconBadge,
                            locationAllowed
                              ? styles.permIconBadgeTonedDown
                              : { backgroundColor: '#E0F2FE' },
                          ]}
                        >
                          <MapPinIcon size={20} color={locationAllowed ? '#64748B' : '#0284C7'} />
                        </View>
                        <Text
                          style={[
                            styles.permCardTitle,
                            locationAllowed && styles.permCardTitleTonedDown,
                          ]}
                        >
                          Location · always
                        </Text>
                      </View>
                      <AnimatedPressable
                        onPress={requestLocationPermission}
                        activeScale={0.94}
                        style={[
                          styles.permPillBtn,
                          locationAllowed ? styles.permPillAllowed : styles.permPillAction,
                        ]}
                      >
                        <Text
                          style={[
                            styles.permPillText,
                            locationAllowed ? styles.permPillAllowedText : styles.permPillActionText,
                          ]}
                        >
                          {locationAllowed ? '✓ Allowed' : 'Allow'}
                        </Text>
                      </AnimatedPressable>
                    </View>
                    <Text
                      style={[
                        styles.permCardDesc,
                        locationAllowed && styles.permCardDescTonedDown,
                      ]}
                    >
                      “Always” lets me whisper “look to your left, that dome is…” while your phone is in your pocket. I never store where you have been.
                    </Text>
                  </View>

                  <View style={styles.permRowDivider} />

                  {/* Permission 3: Notifications */}
                  <View
                    style={[
                      styles.permItemRow,
                      notificationsAllowed && styles.permItemRowTonedDown,
                    ]}
                  >
                    <View style={styles.permTopRow}>
                      <View style={styles.permTitleLeft}>
                        <View
                          style={[
                            styles.permIconBadge,
                            notificationsAllowed
                              ? styles.permIconBadgeTonedDown
                              : { backgroundColor: '#FEF3C7' },
                          ]}
                        >
                          <BellIcon size={20} color={notificationsAllowed ? '#64748B' : '#D97706'} />
                        </View>
                        <Text
                          style={[
                            styles.permCardTitle,
                            notificationsAllowed && styles.permCardTitleTonedDown,
                          ]}
                        >
                          Notifications
                        </Text>
                      </View>
                      <AnimatedPressable
                        onPress={requestNotificationsPermission}
                        activeScale={0.94}
                        style={[
                          styles.permPillBtn,
                          notificationsAllowed ? styles.permPillAllowed : styles.permPillAction,
                        ]}
                      >
                        <Text
                          style={[
                            styles.permPillText,
                            notificationsAllowed ? styles.permPillAllowedText : styles.permPillActionText,
                          ]}
                        >
                          {notificationsAllowed ? '✓ Allowed' : 'Allow'}
                        </Text>
                      </AnimatedPressable>
                    </View>
                    <Text
                      style={[
                        styles.permCardDesc,
                        notificationsAllowed && styles.permCardDescTonedDown,
                      ]}
                    >
                      One morning briefing a day with your route, budget and weather, plus a nudge when a story or a partner deal is right next to you. Nothing else.
                    </Text>
                  </View>
                </View>

                {/* 3. Wake Word Offline Security Note */}
                <View style={styles.wakeWordCard}>
                  <View style={{ marginTop: 2 }}>
                    <LockIcon size={20} color="#9FB2E8" />
                  </View>
                  <Text style={styles.wakeWordText}>
                    The wake word “Samo” is detected on your phone, offline. No audio is uploaded while I am just listening for my name.
                  </Text>
                </View>

                {/* 4. Continue Button */}
                <AnimatedPressable
                  onPress={() => setStep('wake_word')}
                  activeScale={0.96}
                  style={styles.continueBtn}
                >
                  <Text style={styles.continueBtnText}>Continue</Text>
                </AnimatedPressable>

                {/* 5. Skip Action */}
                <AnimatedPressable
                  onPress={() => setStep('wake_word')}
                  activeScale={0.97}
                  style={styles.decideLaterBtn}
                >
                  <Text style={styles.decideLaterText}>
                    Decide later, I will tap instead of talking
                  </Text>
                </AnimatedPressable>
              </View>
            </FadeTransition>
          )}

          {/* ============================================================== */}
          {/* STAGE 3: SAY MY NAME ONCE (WAKE-WORD ACTIVATION TUTORIAL)      */}
          {/* ============================================================== */}
          {step === 'wake_word' && (
            <FadeTransition transitionKey="wake_word">
              <View style={styles.stepBox}>
                {/* Title & Subtitle */}
                <Text style={styles.centerTitle}>Say my name once</Text>
                <Text style={styles.centerSubtitle}>
                  From now on, “Samo” wakes me on any screen,{'\n'}even with the phone locked in your pocket.
                </Text>

                {/* Mascot with Circular Shader Voice Visualizer & Wake Word Title */}
                <View style={styles.wakeWordCenterArea}>
                  <TouchableOpacity
                    style={styles.wakeWordAura}
                    activeOpacity={0.9}
                    onPress={triggerVoiceWaveTest}
                  >
                    <CircularShaderVoiceVisualizer
                      size={340}
                      audioLevel={animatedAudioLevel}
                      mode="wake_word"
                    />
                    <Image
                      source={require('../assets/agent/agent_listening.png')}
                      style={styles.wakeWordMascot}
                      resizeMode="contain"
                    />
                  </TouchableOpacity>
                  <Text style={styles.samoWakeTitle}>“Samo”</Text>
                </View>

                {/* 3 Tips in One Unified Container */}
                <View style={styles.unifiedTipsContainer}>
                  {/* Tip 1 */}
                  <View style={styles.tipRow}>
                    <View style={styles.tipNumberBadge}>
                      <Text style={styles.tipNumberText}>1</Text>
                    </View>
                    <Text style={styles.tipRowText}>
                      Works offline, in noisy bazaars, and in any accent. Detection runs on the phone.
                    </Text>
                  </View>

                  <View style={styles.tipDivider} />

                  {/* Tip 2 */}
                  <View style={styles.tipRow}>
                    <View style={styles.tipNumberBadge}>
                      <Text style={styles.tipNumberText}>2</Text>
                    </View>
                    <Text style={styles.tipRowText}>
                      After the name, just talk: “Samo, I'm hungry” or “Samo, translate to Uzbek”.
                    </Text>
                  </View>

                  <View style={styles.tipDivider} />

                  {/* Tip 3 */}
                  <View style={styles.tipRow}>
                    <View style={styles.tipNumberBadge}>
                      <Text style={styles.tipNumberText}>3</Text>
                    </View>
                    <Text style={styles.tipRowText}>
                      Prefer silence? Tap Samo in the bottom bar. It does the same thing.
                    </Text>
                  </View>
                </View>

                {/* Meet Samo CTA */}
                <AnimatedPressable
                  onPress={() => setStep('assistant_greeting')}
                  activeScale={0.96}
                  style={styles.continueBtn}
                >
                  <Text style={styles.continueBtnText}>Meet Samo</Text>
                </AnimatedPressable>

                {/* Skip Text CTA */}
                <AnimatedPressable
                  onPress={() => setStep('assistant_greeting')}
                  activeScale={0.97}
                  style={styles.decideLaterBtn}
                >
                  <Text style={styles.decideLaterText}>Skip, I'll tap to talk</Text>
                </AnimatedPressable>
              </View>
            </FadeTransition>
          )}

          {/* ============================================================== */}
          {/* STAGE 4: SAMO GREETS (SPEAKING INTRO & MICROPHONE PROMPT)      */}
          {/* ============================================================== */}
          {step === 'assistant_greeting' && (
            <FadeTransition transitionKey="assistant_greeting">
              <View style={styles.stepBox}>
                {/* Top Status Pill: Samo · daytime guide · speaking */}
                <View style={styles.statusPillContainer}>
                  <View style={styles.statusPill}>
                    <View style={styles.statusDotGreen} />
                    <Text style={styles.statusPillText}>Samo · daytime guide · speaking</Text>
                  </View>
                </View>

                {/* Large Mascot with Circular Shader Voice Visualizer */}
                <View style={styles.greetingMascotArea}>
                  <CircularShaderVoiceVisualizer
                    size={340}
                    audioLevel={animatedAudioLevel}
                    mode="speaking"
                  />
                  <Image
                    source={require('../assets/agent/agent_happy.png')}
                    style={styles.greetingMascot}
                    resizeMode="contain"
                  />
                </View>

                {/* Speech Bubble with Top Triangle Caret */}
                <View style={styles.speechBubbleWrapper}>
                  <View style={styles.speechBubbleCaret} />
                  <View style={styles.speechBubbleCard}>
                    <Text style={styles.speechTitle}>Assalomu alaykum!</Text>
                    <Text style={styles.speechBody}>
                      Welcome to Uzbekistan! I am Samo, your personal guide and friend. Before I build your perfect route, tell me a little about yourself: where are you visiting from, how many days are you staying, what is your budget, and what kind of places do you love?
                    </Text>

                    {/* Audio Waveform Row with 0:06 */}
                    <View style={styles.speechWaveRow}>
                      <View style={styles.waveBarsContainer}>
                        {[10, 16, 22, 14, 20, 26, 18, 12, 16, 10, 8, 14, 12, 8, 6, 10].map((h, idx) => (
                          <View
                            key={idx}
                            style={[
                              styles.waveBar,
                              {
                                height: h,
                                backgroundColor: idx < 9 ? '#D4A66B' : '#CBD5E1',
                              },
                            ]}
                          />
                        ))}
                      </View>
                      <Text style={styles.speechWaveTime}>0:06</Text>
                    </View>
                  </View>
                </View>

                {/* Bottom Circular Mic Button & Prompts */}
                <View style={styles.audioActionArea}>
                  <AnimatedPressable
                    onPress={() => setStep('assistant_listening')}
                    activeScale={0.92}
                    style={styles.micCircleButton}
                  >
                    <MicIcon size={34} color="#FFFFFF" strokeWidth={2.5} />
                  </AnimatedPressable>

                  <Text style={styles.audioActionPrompt}>
                    Tap to answer, or just say “Samo”
                  </Text>

                  <AnimatedPressable
                    onPress={() => setStep('preferences')}
                    activeScale={0.97}
                    style={styles.typeInsteadBtn}
                  >
                    <Text style={styles.typeInsteadText}>Type instead</Text>
                  </AnimatedPressable>
                </View>
              </View>
            </FadeTransition>
          )}

          {/* ============================================================== */}
          {/* STAGE 5: SAMO LISTENING & LIVE TRANSCRIPT / PROFILING          */}
          {/* ============================================================== */}
          {step === 'assistant_listening' && (
            <FadeTransition transitionKey="assistant_listening">
              <View style={styles.stepBox}>
                {/* Top Status Pill: Listening... Samo is nodding along */}
                <View style={styles.statusPillContainer}>
                  <View style={styles.statusPill}>
                    <View style={styles.statusDotRed} />
                    <Text style={styles.statusPillText}>Listening… Samo is nodding along</Text>
                  </View>
                </View>

                {/* Mascot listening with Circular Shader Voice Visualizer */}
                <TouchableOpacity
                  style={styles.listeningMascotArea}
                  activeOpacity={0.9}
                  onPress={triggerVoiceWaveTest}
                >
                  <CircularShaderVoiceVisualizer
                    size={340}
                    audioLevel={animatedAudioLevel}
                    mode="listening"
                  />
                  <Image
                    source={require('../assets/agent/agent_listening.png')}
                    style={styles.listeningMascot}
                    resizeMode="contain"
                  />
                </TouchableOpacity>

                {/* Live Transcript Bubble */}
                <View style={styles.speechBubbleWrapper}>
                  <View style={styles.speechBubbleCaret} />
                  <View style={styles.transcriptCard}>
                    <Text style={styles.transcriptLabel}>YOU · LIVE TRANSCRIPT</Text>
                    <Text style={styles.transcriptLiveText}>
                      “I'm from Germany, staying 5 days in Tashkent and Samarkand. I brought around $600. I love historic architecture and street food, but I really don't like boring museums…”
                    </Text>
                  </View>
                </View>

                {/* What Samo understood so far */}
                <View style={styles.understoodSection}>
                  <Text style={styles.understoodTitle}>What Samo understood so far</Text>

                  <View style={styles.understoodChipsWrapper}>
                    <View style={styles.chipRow}>
                      <View style={styles.pillWhite}>
                        <Text style={styles.pillWhiteText}>From Germany</Text>
                      </View>
                      <View style={styles.pillWhite}>
                        <Text style={styles.pillWhiteText}>5 days</Text>
                      </View>
                    </View>

                    <View style={styles.chipRow}>
                      <View style={styles.pillWhite}>
                        <Text style={styles.pillWhiteText}>Tashkent · Samarkand</Text>
                      </View>
                    </View>

                    <View style={styles.chipRow}>
                      <View style={styles.pillGreen}>
                        <Text style={styles.pillGreenText}>Budget $600 · ~$120/day</Text>
                      </View>
                    </View>

                    <View style={styles.chipRow}>
                      <View style={styles.pillGold}>
                        <Text style={styles.pillGoldText}>Loves architecture, street food</Text>
                      </View>
                    </View>

                    <View style={styles.chipRow}>
                      <View style={styles.pillRed}>
                        <Text style={styles.pillRedText}>Skip museums</Text>
                      </View>
                    </View>
                  </View>
                </View>

                {/* Stop Button with Concentric Outer Halo */}
                <View style={styles.stopActionArea}>
                  <View style={styles.stopHaloRing}>
                    <AnimatedPressable
                      onPress={() => setStep('preferences')}
                      activeScale={0.92}
                      style={styles.stopCircleButton}
                    >
                      <StopSquareIcon size={24} color="#FFFFFF" />
                    </AnimatedPressable>
                  </View>

                  <Text style={styles.audioActionPrompt}>
                    Tap when you're done talking
                  </Text>
                </View>
              </View>
            </FadeTransition>
          )}

          {/* ============================================================== */}
          {/* STAGE 3: PREFERENCES & TASTE TUNING                           */}
          {/* ============================================================== */}
          {step === 'preferences' && (
            <FadeTransition transitionKey="preferences">
              <View style={styles.stepBox}>
                <View style={styles.stageHeader}>
                  <Image
                    source={require('../assets/agent/agent_listening.png')}
                    style={styles.brandMascot}
                    resizeMode="contain"
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.stageHeading}>Tune Your Travel Taste</Text>
                    <Text style={styles.stageSub}>
                      Tell Safar your style, and I will tailor a personalized Silk Road journey with zero generic tourist traps.
                    </Text>
                  </View>
                </View>

                {/* Voice Prompt Transcript Simulation */}
                <View style={[styles.whiteCardBox, styles.profileCardShadcn]}>
                  <View style={styles.transcriptHeader}>
                    <MicIcon size={16} color="#2563EB" />
                    <Text style={[styles.transcriptTag, { color: '#2563EB' }]}>CONVERSATIONAL PROFILE</Text>
                  </View>
                  <Text style={[styles.transcriptBody, { color: '#334155' }]}>
                    "{preferences.transcriptVoicePrompt}"
                  </Text>
                </View>

                {/* Duration Selector */}
                <View style={styles.prefGroup}>
                  <View style={styles.prefGroupLabelRow}>
                    <CalendarIcon size={16} color="#9FB2E8" />
                    <Text style={styles.groupTitleLight}>Trip Duration</Text>
                  </View>
                  <View style={styles.chipsRow}>
                    {[3, 5, 7, 10].map((days) => {
                      const isSel = selectedDuration === days;
                      return (
                        <AnimatedPressable
                          key={days}
                          onPress={() => setSelectedDuration(days)}
                          activeScale={0.94}
                          style={[
                            styles.chipBtn,
                            isSel ? styles.chipBtnActiveBlue : styles.chipBtnInactiveWhite,
                          ]}
                        >
                          <Text
                            style={[
                              styles.chipBtnText,
                              { color: isSel ? '#FFFFFF' : '#334155' },
                            ]}
                          >
                            {days} Days
                          </Text>
                        </AnimatedPressable>
                      );
                    })}
                  </View>
                </View>

                {/* Destination Cities */}
                <View style={styles.prefGroup}>
                  <View style={styles.prefGroupLabelRow}>
                    <MapPinIcon size={16} color="#9FB2E8" />
                    <Text style={styles.groupTitleLight}>Destinations to Explore</Text>
                  </View>
                  <View style={styles.chipsRow}>
                    {CITIES.map((city) => {
                      const isSel = selectedCities.includes(city);
                      return (
                        <AnimatedPressable
                          key={city}
                          onPress={() => toggleCity(city)}
                          activeScale={0.94}
                          style={[
                            styles.chipBtn,
                            isSel ? styles.chipBtnActiveBlue : styles.chipBtnInactiveWhite,
                          ]}
                        >
                          <Text
                            style={[
                              styles.chipBtnText,
                              { color: isSel ? '#FFFFFF' : '#334155' },
                            ]}
                          >
                            {city}
                          </Text>
                        </AnimatedPressable>
                      );
                    })}
                  </View>
                </View>

                {/* Travel Budget Style */}
                <View style={styles.prefGroup}>
                  <View style={styles.prefGroupLabelRow}>
                    <WalletIcon size={16} color="#9FB2E8" />
                    <Text style={styles.groupTitleLight}>Travel Style & Daily Budget</Text>
                  </View>
                  <View style={styles.budgetTiers}>
                    {[
                      { id: 'backpacker', label: 'Backpacker', rate: '$35–$50/day' },
                      { id: 'balanced', label: 'Balanced Explorer', rate: '$80–$120/day' },
                      { id: 'luxury', label: 'Silk Road Luxury', rate: '$200+/day' },
                    ].map((tier) => {
                      const isSel = selectedBudget === tier.id;
                      return (
                        <AnimatedPressable
                          key={tier.id}
                          onPress={() => setSelectedBudget(tier.id as any)}
                          activeScale={0.96}
                          style={[
                            styles.budgetTierCard,
                            isSel ? styles.budgetCardActiveBlue : styles.budgetCardInactiveWhite,
                          ]}
                        >
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            {isSel && (
                              <View style={styles.budgetCheckPill}>
                                <CheckIcon size={11} color="#FFFFFF" />
                              </View>
                            )}
                            <Text
                              style={[
                                styles.budgetTierLabel,
                                {
                                  color: isSel ? '#1D4ED8' : '#334155',
                                  fontWeight: isSel ? '800' : '600',
                                },
                              ]}
                            >
                              {tier.label}
                            </Text>
                          </View>
                          <Text
                            style={[
                              styles.budgetTierRate,
                              {
                                color: isSel ? '#2563EB' : '#64748B',
                                fontWeight: isSel ? '700' : '500',
                              },
                            ]}
                          >
                            {tier.rate}
                          </Text>
                        </AnimatedPressable>
                      );
                    })}
                  </View>
                </View>

                {/* Tastes & Interests Chips */}
                <View style={styles.prefGroup}>
                  <View style={styles.prefGroupLabelRow}>
                    <SparklesIcon size={16} color="#9FB2E8" />
                    <Text style={styles.groupTitleLight}>What excites you the most?</Text>
                  </View>
                  <View style={styles.wrapChips}>
                    {TASTES.map((taste) => {
                      const isSel = selectedTastes.includes(taste);
                      return (
                        <AnimatedPressable
                          key={taste}
                          onPress={() => toggleTaste(taste)}
                          activeScale={0.94}
                          style={[
                            styles.tasteChip,
                            isSel ? styles.tasteChipActiveBlue : styles.tasteChipInactiveWhite,
                          ]}
                        >
                          {isSel && <CheckIcon size={12} color="#FFFFFF" />}
                          <Text
                            style={[
                              styles.tasteChipText,
                              { color: isSel ? '#FFFFFF' : '#334155' },
                            ]}
                          >
                            {taste}
                          </Text>
                        </AnimatedPressable>
                      );
                    })}
                  </View>
                </View>

                {/* Anti-Boring Museums Filter Toggle (Unified Blue, No Red Check Icon) */}
                <AnimatedPressable
                  onPress={() => setSkipMuseums(!skipMuseums)}
                  activeScale={0.97}
                  style={[
                    styles.antiMuseumCard,
                    skipMuseums ? styles.antiMuseumActiveBlue : styles.antiMuseumInactiveWhite,
                  ]}
                >
                  <View style={styles.antiMuseumLeft}>
                    <View
                      style={[
                        styles.dangerIconCircle,
                        {
                          backgroundColor: skipMuseums ? '#DBEAFE' : '#E2E8F0',
                        },
                      ]}
                    >
                      <MonumentDomeIcon size={14} color={skipMuseums ? '#2563EB' : '#64748B'} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.antiMuseumTitle, { color: '#0F172A' }]}>
                        Skip Crowded / Boring Museums
                      </Text>
                      <Text style={[styles.antiMuseumSub, { color: '#475569' }]}>
                        Prioritize living bazaars, outdoor mosques, and masterclasses.
                      </Text>
                    </View>
                  </View>
                  <View
                    style={[
                      styles.toggleCheck,
                      {
                        backgroundColor: skipMuseums ? '#2563EB' : '#E2E8F0',
                      },
                    ]}
                  >
                    {skipMuseums && <CheckIcon size={12} color="#FFFFFF" />}
                  </View>
                </AnimatedPressable>

                {/* Action Buttons */}
                <View style={styles.prefActionRow}>
                  <AnimatedPressable
                    onPress={() => setStep('assistant_listening')}
                    activeScale={0.95}
                    style={styles.secondaryBtn}
                  >
                    <Text style={styles.secondaryBtnText}>Back</Text>
                  </AnimatedPressable>
                  <AnimatedPressable
                    onPress={handlePreferencesSubmit}
                    activeScale={0.96}
                    style={styles.primaryBlueBtn}
                  >
                    <SparklesIcon size={18} color="#FFFFFF" />
                    <Text style={styles.primaryBlueBtnText}>Generate My Custom Plan</Text>
                  </AnimatedPressable>
                </View>
              </View>
            </FadeTransition>
          )}

          <View style={{ height: 40 }} />
        </ScrollView>
      </SafeAreaView>
    </ImageBackground>
  );
};

const styles = StyleSheet.create({
  bgImage: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  safeArea: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 6 : 0,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 40,
  },
  stepBox: {
    width: '100%',
  },

  // Brand Header
  brandHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 16,
    marginTop: 4,
  },
  brandMascot: {
    width: 48,
    height: 48,
  },
  welcomeMascot: {
    width: 77, // 1.6x of 48 (48 * 1.6 = 76.8)
    height: 77,
  },
  brandTitle: {
    fontSize: 32,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.5,
  },

  // Titles
  chooseTitle: {
    fontSize: 29,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.5,
    marginBottom: 8,
  },
  chooseSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: '#9FB2E8',
    fontWeight: '500',
    marginBottom: 24,
  },

  // 8 Language Cards Grid
  langGrid: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 12,
    marginBottom: 24,
  },
  langCard: {
    width: (width - 40 - 12) / 2,
    height: 74,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  langCardSelected: {
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#2563EB',
    shadowColor: '#2563EB',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 4,
  },
  langCardUnselected: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  langBadge: {
    width: 38,
    height: 38,
    borderRadius: 19,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  langBadgeText: {
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  langTextCol: {
    flex: 1,
    justifyContent: 'center',
  },
  langNameText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 2,
    letterSpacing: -0.2,
  },
  langSubText: {
    fontSize: 12,
  },

  // Hospitality Notice
  hospitalityNote: {
    textAlign: 'center',
    color: '#9FB2E8',
    fontSize: 13,
    fontWeight: '500',
    marginBottom: 16,
  },

  // Continue Button (Fully round pill shape)
  continueBtn: {
    width: '100%',
    height: 56,
    backgroundColor: '#D4A66B',
    borderRadius: 999,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 4,
  },
  continueBtnText: {
    fontSize: 16.5,
    fontWeight: '800',
    color: '#0E1744',
    letterSpacing: 0.2,
  },

  // Permissions Stage styles (Matching exact Samo PDF specification)
  permHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 20,
    marginTop: 2,
  },
  permMascot: {
    width: 76,
    height: 76,
  },
  permHeaderCol: {
    flex: 1,
  },
  permHeading: {
    fontSize: 22,
    fontWeight: '800',
    color: '#FFFFFF',
    lineHeight: 28,
    letterSpacing: -0.4,
  },
  permSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    color: '#9FB2E8',
    fontWeight: '500',
    marginTop: 4,
  },
  // Unified Single Permissions Container (1 card for all 3 permissions, no colored borders)
  unifiedPermContainer: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
    overflow: 'hidden',
  },
  permItemRow: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
  },
  permItemRowTonedDown: {
    backgroundColor: '#F8FAFC',
    opacity: 0.6,
  },
  permRowDivider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginHorizontal: 14,
  },
  permTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  permTitleLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    marginRight: 8,
  },
  permIconBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  permIconBadgeTonedDown: {
    backgroundColor: '#E2E8F0',
  },
  permCardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  permCardTitleTonedDown: {
    color: '#64748B',
  },
  permPillBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    minWidth: 80,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permPillText: {
    textAlign: 'center',
  },
  permPillAction: {
    backgroundColor: '#1E3A8A',
    shadowColor: '#1E3A8A',
    shadowOpacity: 0.22,
    shadowRadius: 4,
    elevation: 2,
  },
  permPillActionText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  permPillAllowed: {
    backgroundColor: '#E2E8F0',
  },
  permPillAllowedText: {
    color: '#15803D',
    fontSize: 12,
    fontWeight: '700',
  },
  permCardDesc: {
    fontSize: 12.5,
    lineHeight: 17.5,
    color: '#475569',
    fontWeight: '400',
  },
  permCardDescTonedDown: {
    color: '#94A3B8',
  },
  wakeWordCard: {
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(159, 178, 232, 0.28)',
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 18,
  },
  wakeWordText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
    color: '#C7D4F9',
    fontWeight: '500',
  },
  decideLaterBtn: {
    width: '100%',
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  decideLaterText: {
    fontSize: 13.5,
    color: '#9FB2E8',
    fontWeight: '500',
    textAlign: 'center',
  },

  // Assistant Setup: 1c. Say My Name Once
  centerTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: '#FFFFFF',
    textAlign: 'center',
    letterSpacing: -0.5,
    marginBottom: 8,
    marginTop: 4,
  },
  centerSubtitle: {
    fontSize: 13.5,
    lineHeight: 19,
    color: '#9FB2E8',
    fontWeight: '500',
    textAlign: 'center',
    marginBottom: 20,
  },
  wakeWordCenterArea: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  wakeWordAura: {
    width: 270,
    height: 270,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
    position: 'relative',
  },
  wakeWordMascot: {
    width: 270, // 2X of original 135
    height: 270,
    zIndex: 2,
  },
  samoWakeTitle: {
    fontSize: 38,
    fontWeight: '800',
    color: '#38BDF8',
    letterSpacing: -0.6,
    marginTop: 4,
    marginBottom: 12,
  },

  // Unified 3 Tips Container
  unifiedTipsContainer: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 3,
    marginBottom: 20,
  },
  tipRow: {
    paddingHorizontal: 16,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#FFFFFF',
  },
  tipNumberBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  tipNumberText: {
    color: '#1E3A8A',
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  tipRowText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18.5,
    color: '#1E293B',
    fontWeight: '500',
  },
  tipDivider: {
    height: 1,
    backgroundColor: '#E2E8F0',
    marginHorizontal: 16,
  },

  // Assistant Setup: 2. Samo Greets
  statusPillContainer: {
    alignItems: 'center',
    marginBottom: 12,
    marginTop: 4,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 20,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  statusDotGreen: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
  },
  statusDotRed: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
  },
  statusPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1E293B',
  },
  greetingMascotArea: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: -4,
    zIndex: 1,
    height: 270,
  },
  greetingMascot: {
    width: 260,
    height: 260,
  },
  speechBubbleWrapper: {
    width: '100%',
    alignItems: 'center',
    marginBottom: 20,
  },
  speechBubbleCaret: {
    width: 0,
    height: 0,
    borderLeftWidth: 10,
    borderRightWidth: 10,
    borderBottomWidth: 12,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#FFFFFF',
  },
  speechBubbleCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    padding: 20,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  speechTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: '#1E3A8A',
    letterSpacing: -0.5,
    marginBottom: 10,
  },
  speechBody: {
    fontSize: 13.5,
    lineHeight: 21,
    color: '#1E293B',
    fontWeight: '500',
    marginBottom: 16,
  },
  speechWaveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  waveBarsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  waveBar: {
    width: 3.5,
    borderRadius: 2,
  },
  speechWaveTime: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748B',
  },
  audioActionArea: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    marginBottom: 10,
  },
  micCircleButton: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: '#06B6D4',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#06B6D4',
    shadowOpacity: 0.5,
    shadowRadius: 14,
    elevation: 6,
  },
  audioActionPrompt: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
    textAlign: 'center',
    marginTop: 12,
  },
  typeInsteadBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    marginTop: 4,
  },
  typeInsteadText: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#9FB2E8',
    textAlign: 'center',
  },

  // Assistant Setup: 3. Voice Profiling
  listeningMascotArea: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: -4,
    zIndex: 1,
    height: 270,
  },
  listeningMascot: {
    width: 260,
    height: 260,
  },
  transcriptCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    padding: 20,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  transcriptLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#0891B2',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  transcriptLiveText: {
    fontSize: 15,
    lineHeight: 23,
    color: '#0F172A',
    fontWeight: '700',
  },
  understoodSection: {
    width: '100%',
    marginTop: 8,
    marginBottom: 20,
  },
  understoodTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 10,
  },
  understoodChipsWrapper: {
    width: '100%',
    gap: 8,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pillWhite: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  pillWhiteText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  pillGreen: {
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  pillGreenText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#065F46',
  },
  pillGold: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  pillGoldText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#92400E',
  },
  pillRed: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  pillRedText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#991B1B',
  },
  stopActionArea: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    marginBottom: 10,
  },
  stopHaloRing: {
    width: 94,
    height: 94,
    borderRadius: 47,
    backgroundColor: 'rgba(239, 68, 68, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopCircleButton: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#EF4444',
    shadowOpacity: 0.5,
    shadowRadius: 12,
    elevation: 6,
  },

  // Stages 2 & 3 styles
  stageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 18,
    marginTop: 4,
  },
  stageHeading: {
    fontSize: 20,
    fontWeight: '800',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  stageSub: {
    fontSize: 12.5,
    lineHeight: 17,
    color: '#9FB2E8',
  },
  groupTitleLight: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
    marginBottom: 8,
    letterSpacing: 0.2,
  },
  groupTitleDark: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  whiteBackgroundOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.86)',
    zIndex: 0,
  },
  profileCardShadcn: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
    borderWidth: 1,
  },
  chipBtnInactiveWhite: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
    borderWidth: 1.5,
  },
  chipBtnActiveBlue: {
    backgroundColor: '#2563EB',
    borderColor: '#2563EB',
    borderWidth: 1.5,
    shadowColor: '#2563EB',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 3,
  },
  budgetCardInactiveWhite: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
    borderWidth: 1.5,
  },
  budgetCardActiveBlue: {
    backgroundColor: '#EFF6FF',
    borderColor: '#2563EB',
    borderWidth: 2,
    shadowColor: '#2563EB',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 2,
  },
  budgetCheckPill: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tasteChipInactiveWhite: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
    borderWidth: 1.5,
  },
  tasteChipActiveBlue: {
    backgroundColor: '#2563EB',
    borderColor: '#2563EB',
    borderWidth: 1.5,
    shadowColor: '#2563EB',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 2,
  },
  antiMuseumInactiveWhite: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
    borderWidth: 1.5,
  },
  antiMuseumActiveBlue: {
    backgroundColor: '#EFF6FF',
    borderColor: '#2563EB',
    borderWidth: 2,
    shadowColor: '#2563EB',
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 2,
  },
  primaryBlueBtn: {
    flex: 1,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#2563EB',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#2563EB',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 4,
  },
  primaryBlueBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  prefGroup: {
    width: '100%',
    marginBottom: 16,
  },
  prefGroupLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  whiteCardBox: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3,
  },
  transcriptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  transcriptTag: {
    fontSize: 10,
    fontWeight: '800',
    color: '#0E7490',
    letterSpacing: 0.8,
  },
  transcriptBody: {
    fontSize: 12.5,
    lineHeight: 18,
    fontStyle: 'italic',
    color: '#0F172A',
  },
  chipsRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 8,
  },
  chipBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  budgetTiers: {
    width: '100%',
    gap: 8,
  },
  budgetTierCard: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 16,
  },
  budgetTierLabel: {
    fontSize: 13.5,
  },
  budgetTierRate: {
    fontSize: 13,
  },
  wrapChips: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tasteChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1.5,
  },
  tasteChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  antiMuseumCard: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 18,
    borderWidth: 1.5,
    marginBottom: 20,
  },
  antiMuseumLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  dangerIconCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  antiMuseumTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  antiMuseumSub: {
    fontSize: 11,
    marginTop: 2,
  },
  toggleCheck: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  prefActionRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  secondaryBtn: {
    paddingHorizontal: 20,
    height: 52,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  primaryGoldBtn: {
    flex: 1,
    height: 52,
    borderRadius: 18,
    backgroundColor: '#D4A66B',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    elevation: 4,
  },
  primaryGoldBtnText: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#0E1744',
  },

  // Stage 3 custom plan styles
  variantTabsRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  variantTab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 14,
    alignItems: 'center',
    borderWidth: 1.5,
  },
  variantTabActive: {
    backgroundColor: '#1E3A8A',
    borderColor: '#1E3A8A',
  },
  variantTabInactive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E2E8F0',
  },
  variantTabText: {
    fontSize: 12,
  },
  variantTabTextActive: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  variantTabTextInactive: {
    color: '#475569',
    fontWeight: '700',
  },
  planBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  matchBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: '#FEF3C7',
  },
  matchScoreText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#B45309',
  },
  planDurationText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  planTitleText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 4,
  },
  planTaglineText: {
    fontSize: 12,
    lineHeight: 17,
    color: '#475569',
    marginBottom: 12,
  },
  metricsGrid: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 10,
    justifyContent: 'space-around',
  },
  metricCol: {
    alignItems: 'center',
  },
  metricVal: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  metricValGold: {
    fontSize: 16,
    fontWeight: '800',
    color: '#B45309',
  },
  metricLab: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '600',
    marginTop: 2,
  },
  dayCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    marginBottom: 10,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 3,
  },
  dayCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  dayPill: {
    backgroundColor: '#1E3A8A',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  dayPillText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  dayEstCost: {
    fontSize: 12,
    fontWeight: '800',
    color: '#64748B',
  },
  dayCardTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 6,
  },
  dayMetricsRow: {
    flexDirection: 'row',
    gap: 14,
    marginBottom: 8,
  },
  metricItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metricItemText: {
    fontSize: 11.5,
    color: '#64748B',
    fontWeight: '600',
  },
  monumentsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 8,
  },
  monumentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 3,
    paddingHorizontal: 7,
    borderRadius: 8,
    backgroundColor: '#EFF6FF',
  },
  monumentPillText: {
    fontSize: 10.5,
    color: '#1E3A8A',
    fontWeight: '700',
  },
  b2bCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 9,
    borderRadius: 10,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  b2bTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#92400E',
  },
  b2bPerk: {
    fontSize: 10.5,
    color: '#78350F',
    marginTop: 1,
  },
});
