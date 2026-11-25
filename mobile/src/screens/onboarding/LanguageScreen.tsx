import React from 'react';
import { View, Text, SafeAreaView, StatusBar, Platform, StyleSheet } from 'react-native';
import { CylinderLanguagePicker, LanguageItem } from '../../components/common/CylinderLanguagePicker';
import { AnimatedPressable } from '../../components/common/AnimatedPressable';
import { FadeTransition } from '../../components/common/FadeTransition';

export const LANGUAGES: (LanguageItem & { chooseTitle: string; continueText: string })[] = [
  { code: 'UZ', name: 'Oʻzbekcha', enName: 'Uzbek', greeting: 'Assalomu alaykum', chooseTitle: 'Tilni tanlang', continueText: 'Davom etish' },
  { code: 'EN', name: 'English', enName: 'English', greeting: 'Hello', chooseTitle: 'Select Language', continueText: 'Continue' },
  { code: 'DE', name: 'Deutsch', enName: 'German', greeting: 'Hallo', chooseTitle: 'Sprache wählen', continueText: 'Weiter' },
  { code: 'FR', name: 'Français', enName: 'French', greeting: 'Bonjour', chooseTitle: 'Choisir la langue', continueText: 'Continuer' },
  { code: 'ES', name: 'Español', enName: 'Spanish', greeting: 'Hola', chooseTitle: 'Elige tu idioma', continueText: 'Continuar' },
  { code: 'IT', name: 'Italiano', enName: 'Italian', greeting: 'Ciao', chooseTitle: 'Scegli la lingua', continueText: 'Continua' },
  { code: 'JA', name: '日本語', enName: 'Japanese', greeting: 'こんにちは', chooseTitle: '言語を選択', continueText: '続ける' },
];

interface LanguageScreenProps {
  selectedLangCode: string;
  onSelectLanguage: (code: string) => void;
  onContinue: () => void;
}

export const LanguageScreen: React.FC<LanguageScreenProps> = ({
  selectedLangCode,
  onSelectLanguage,
  onContinue,
}) => {
  const activeLang = LANGUAGES.find((l) => l.code === selectedLangCode) || LANGUAGES[1];
  const syneFont = Platform.select({
    web: "'Syne', 'Inter', system-ui, sans-serif",
    default: 'Syne_800ExtraBold',
  });

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <SafeAreaView style={styles.safeArea}>
        <FadeTransition transitionKey="language" style={{ flex: 1 }}>
          <View style={styles.inner}>
            {/* Top: Samo + Light Line + Centered Title + 2 Sentences */}
            <View style={{ alignItems: 'center' }}>
              <Text style={[styles.brandText, { fontFamily: syneFont }]}>Samo</Text>
              <View style={styles.divider} />
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[styles.title, { fontFamily: syneFont }]}
              >
                {activeLang.chooseTitle}
              </Text>
              <Text style={styles.subtitle}>
                Your personal AI guide for Uzbekistan. Your guide will speak and listen in this language.
              </Text>
            </View>

            {/* Center: 3D Cylinder Language Picker */}
            <View style={{ alignItems: 'center', justifyContent: 'center' }}>
              <CylinderLanguagePicker
                languages={LANGUAGES}
                selectedCode={selectedLangCode}
                onSelectLanguage={onSelectLanguage}
                isDark={false}
              />
            </View>

            {/* Bottom: Continue Button + Samo text */}
            <View style={{ alignItems: 'center', width: '100%' }}>
              <AnimatedPressable
                onPress={onContinue}
                activeScale={0.96}
                style={styles.continueBtn}
              >
                <Text style={[styles.continueBtnText, { fontFamily: syneFont }]}>
                  {activeLang.continueText}
                </Text>
              </AnimatedPressable>
              <Text style={styles.footerNote}>
                Samo is free for guests of Uzbekistan. Mehmon bo'ling.
              </Text>
            </View>
          </View>
        </FadeTransition>
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  safeArea: {
    flex: 1,
  },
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
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: '#64748B',
    textAlign: 'center',
    maxWidth: 320,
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
  footerNote: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
  },
});
