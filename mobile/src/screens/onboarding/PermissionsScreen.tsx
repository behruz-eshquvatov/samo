import React from 'react';
import { View, Text, SafeAreaView, StatusBar, Platform, StyleSheet } from 'react-native';
import { MicIcon, MapPinIcon, BellIcon } from '../../components/common/SvgIcons';
import { AnimatedPressable } from '../../components/common/AnimatedPressable';
import { FadeTransition } from '../../components/common/FadeTransition';

interface PermissionsScreenProps {
  micAllowed: boolean;
  locationAllowed: boolean;
  notificationsAllowed: boolean;
  onRequestMic: () => void;
  onRequestLocation: () => void;
  onRequestNotifications: () => void;
  continueText: string;
  onContinue: () => void;
}

export const PermissionsScreen: React.FC<PermissionsScreenProps> = ({
  micAllowed,
  locationAllowed,
  notificationsAllowed,
  onRequestMic,
  onRequestLocation,
  onRequestNotifications,
  continueText,
  onContinue,
}) => {
  const syneFont = Platform.select({
    web: "'Syne', 'Inter', system-ui, sans-serif",
    default: 'Syne_800ExtraBold',
  });

  const allAllowed = micAllowed && locationAllowed && notificationsAllowed;

  const permItems = [
    {
      key: 'mic',
      title: 'Microphone',
      desc: 'So you can talk to me and so vendors can answer in Uzbek. Audio leaves your phone only after you say “Samo” or tap the mic.',
      allowed: micAllowed,
      onToggle: onRequestMic,
      icon: <MicIcon size={20} color={micAllowed ? '#0F172A' : '#64748B'} />,
    },
    {
      key: 'location',
      title: 'Location · always',
      desc: '“Always” lets me whisper “look to your left, that dome is…” while your phone is in your pocket. I never store where you have been.',
      allowed: locationAllowed,
      onToggle: onRequestLocation,
      icon: <MapPinIcon size={20} color={locationAllowed ? '#0F172A' : '#64748B'} />,
    },
    {
      key: 'notifications',
      title: 'Notifications',
      desc: 'One morning briefing a day with your route, budget and weather, plus a nudge when a story or a partner deal is right next to you.',
      allowed: notificationsAllowed,
      onToggle: onRequestNotifications,
      icon: <BellIcon size={20} color={notificationsAllowed ? '#0F172A' : '#64748B'} />,
    },
  ];

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <SafeAreaView style={styles.safeArea}>
        <FadeTransition transitionKey="permissions" style={{ flex: 1 }}>
          <View style={styles.inner}>
            {/* Top: Samo + Light Line + Centered Title + Subtitle */}
            <View style={{ alignItems: 'center' }}>
              <Text style={[styles.brandText, { fontFamily: syneFont }]}>Samo</Text>
              <View style={styles.divider} />
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[styles.title, { fontFamily: syneFont }]}
              >
                Permissions
              </Text>
              <Text style={styles.subtitle}>
                Enable these so Samo can guide you. You can change each one later in Settings.
              </Text>
            </View>

            {/* Center: Simple Permission Rows */}
            <View style={{ width: '100%' }}>
              {permItems.map((item, idx) => (
                <View
                  key={item.key}
                  style={[
                    styles.permRow,
                    idx < permItems.length - 1 && styles.permRowBorder,
                  ]}
                >
                  <View style={styles.permTop}>
                    <View style={styles.permLeft}>
                      {item.icon}
                      <Text style={[styles.permTitle, { fontFamily: syneFont }]}>
                        {item.title}
                      </Text>
                    </View>

                    <AnimatedPressable
                      onPress={item.onToggle}
                      activeScale={0.92}
                      style={[
                        styles.toggleTrack,
                        {
                          backgroundColor: item.allowed ? '#2DD4BF' : '#E2E8F0',
                          alignItems: item.allowed ? 'flex-end' : 'flex-start',
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.toggleThumb,
                          { backgroundColor: item.allowed ? '#0F172A' : '#FFFFFF' },
                        ]}
                      />
                    </AnimatedPressable>
                  </View>
                  <Text style={styles.permDesc}>{item.desc}</Text>
                </View>
              ))}
            </View>

            {/* Bottom: Continue Button + Maybe later */}
            <View style={{ alignItems: 'center', width: '100%' }}>
              <AnimatedPressable
                onPress={() => {
                  if (allAllowed) onContinue();
                }}
                disabled={!allAllowed}
                activeScale={0.96}
                style={[styles.continueBtn, !allAllowed && { opacity: 0.45 }]}
              >
                <Text style={[styles.continueBtnText, { fontFamily: syneFont }]}>
                  {continueText}
                </Text>
              </AnimatedPressable>
              <AnimatedPressable onPress={onContinue} activeScale={0.96}>
                <Text style={[styles.skipText, { fontFamily: syneFont }]}>Maybe later</Text>
              </AnimatedPressable>
            </View>
          </View>
        </FadeTransition>
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  safeArea: { flex: 1 },
  inner: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingTop: 68,
    paddingBottom: 24,
  },
  brandText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: 2,
    textTransform: 'uppercase',
    marginBottom: 14,
  },
  divider: {
    width: 36,
    height: 1.5,
    backgroundColor: '#E2E8F0',
    marginBottom: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
    letterSpacing: -0.5,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: '#64748B',
    textAlign: 'center',
    maxWidth: 320,
  },
  permRow: {
    paddingVertical: 16,
  },
  permRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  permTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  permLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  permTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  toggleTrack: {
    width: 48,
    height: 28,
    borderRadius: 999,
    padding: 3,
    justifyContent: 'center',
  },
  toggleThumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
  },
  permDesc: {
    fontSize: 13,
    lineHeight: 18,
    color: '#64748B',
  },
  continueBtn: {
    width: '100%',
    height: 56,
    borderRadius: 999,
    backgroundColor: '#D4AF37',
    justifyContent: 'center',
    alignItems: 'center',
  },
  continueBtnText: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  skipText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
    paddingVertical: 10,
  },
});
