import React, { useEffect, useRef } from 'react';
import { View, Text, SafeAreaView, StatusBar, Platform, StyleSheet, Image } from 'react-native';
import { AnimatedPressable } from '../../components/common/AnimatedPressable';
import { FadeTransition } from '../../components/common/FadeTransition';
import { useTranslation } from '../../i18n/translations';

interface InstructionScreenProps {
  onStartTalking: (wokenByVoice?: boolean) => void;
  onContinueToApp: () => void;
}

export const InstructionScreen: React.FC<InstructionScreenProps> = ({
  onStartTalking,
  onContinueToApp,
}) => {
  const { t } = useTranslation();
  const syneFont = Platform.select({
    web: "'Syne', 'Inter', system-ui, sans-serif",
    default: 'Syne_800ExtraBold',
  });

  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    let active = true;
    let mediaStream: MediaStream | null = null;

    if (navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices
        .getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        })
        .then((stream) => {
          if (!active) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          mediaStream = stream;
        })
        .catch(() => {});
    }

    recognition.onresult = (event: any) => {
      for (let i = 0; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript.toLowerCase();
        console.log('[Samo WakeWord] heard:', transcript);
        if (/samo|sammo|soma|samu|samoa|summer|osama|\bsam\b|\bsome\b|say more|само/i.test(transcript)) {
          active = false;
          try {
            recognition.stop();
          } catch {}
          onStartTalking(true);
          return;
        }
      }
    };

    recognition.onend = () => {
      if (active) {
        try {
          recognition.start();
        } catch {}
      }
    };

    try {
      recognition.start();
      recognitionRef.current = recognition;
    } catch {}

    return () => {
      active = false;
      if (mediaStream) {
        mediaStream.getTracks().forEach((t) => t.stop());
        mediaStream = null;
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
        recognitionRef.current = null;
      }
    };
  }, [onStartTalking]);

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <SafeAreaView style={styles.safeArea}>
        <FadeTransition transitionKey="instruction" style={{ flex: 1 }}>
          <View style={styles.inner}>
            {/* Top: Samo + Light Line + Quick Instructions */}
            <View style={{ alignItems: 'center' }}>
              <Text style={[styles.brandText, { fontFamily: syneFont }]}>Samo</Text>
              <View style={styles.divider} />
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[styles.title, { fontFamily: syneFont }]}
              >
                {t('inst.title')}
              </Text>
            </View>

            {/* Center: Static Mascot Image (no bg, no animation) */}
            <View style={{ alignItems: 'center', justifyContent: 'center', marginTop: 18 }}>
              <Image
                source={require('../../assets/agent/agent_happy.png')}
                style={{ width: 280, height: 280 }}
                resizeMode="contain"
              />
            </View>

            {/* Bottom: Text + OR divider + Start Talking Button */}
            <View style={{ alignItems: 'center', width: '100%' }}>
              <Text style={[styles.subtitle, { marginBottom: 24 }]}>
                {t('inst.subtitle')}
              </Text>

              <View style={styles.orRow}>
                <View style={styles.orLine} />
                <Text style={styles.orText}>{t('inst.or')}</Text>
                <View style={styles.orLine} />
              </View>

              <AnimatedPressable
                onPress={() => onStartTalking(false)}
                activeScale={0.96}
                style={styles.continueBtn}
              >
                <Text style={[styles.continueBtnText, { fontFamily: syneFont }]}>
                  {t('inst.startTalking')}
                </Text>
              </AnimatedPressable>
              <AnimatedPressable onPress={onContinueToApp} activeScale={0.96}>
                <Text style={[styles.skipText, { fontFamily: syneFont }]}>{t('common.maybeLater')}</Text>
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
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 68,
    paddingBottom: 36,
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
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '500',
    color: '#334155',
    textAlign: 'center',
    maxWidth: 320,
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    marginBottom: 24,
    gap: 12,
  },
  orLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#E2E8F0',
  },
  orText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#94A3B8',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  continueBtn: {
    width: '100%',
    height: 56,
    borderRadius: 999,
    backgroundColor: '#D4AF37',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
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
    paddingVertical: 6,
  },
});
