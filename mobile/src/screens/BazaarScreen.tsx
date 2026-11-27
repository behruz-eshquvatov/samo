import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  Pressable,
  Platform,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../theme/colors';
import { Typography } from '../theme/typography';
import { useTheme } from '../context/ThemeContext';
import { useTranslation } from '../i18n/translations';
import {
  MicIcon,
  SpeakerIcon,
  BazaarIcon,
  CheckCircleIcon,
} from '../components/common/SvgIcons';
import { SamoMascotAvatar } from '../components/mascot/SamoMascotAvatar';
import { AnimatedPressable } from '../components/common/AnimatedPressable';

export const BazaarScreen: React.FC = () => {
  const { isNight, colors } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [activeMic, setActiveMic] = useState<'tourist' | 'vendor' | null>(null);

  const topInset =
    Platform.OS === 'web'
      ? 12
      : Math.max(insets.top, Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 44);

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: topInset + 8 }]}>
      {/* Top Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <SamoMascotAvatar persona={isNight ? 'oy' : 'kun'} size={44} outfit="merchant" emotion="happy" />
          <View>
            <Text style={[styles.headerTitle, { color: colors.onSurface, fontFamily: Typography.display }]}>{t('bazaar.title')}</Text>
            <Text style={[styles.headerSubtitle, { color: colors.onSurfaceVariant, fontFamily: Typography.body }]}>English ⇄ O'zbekcha • Samo speaks</Text>
          </View>
        </View>
        <View style={[styles.locationPill, { backgroundColor: colors.secondaryContainer, borderColor: colors.border, borderWidth: 1 }]}>
          <Text style={[styles.locationText, { color: colors.onSecondaryContainer, fontFamily: Typography.bodySemiBold }]}>Chorsu Bazaar</Text>
        </View>
      </View>

      <ScrollView style={styles.scrollArea} showsVerticalScrollIndicator={false}>
        {/* Card 1: Tourist Speech -> Uzbek Spoken Output */}
        <View
          style={[
            styles.cardTourist,
            {
              backgroundColor: colors.surfaceContainerLowest,
              borderColor: colors.border,
              borderWidth: 1,
            },
          ]}
        >
          <View style={styles.cardHeaderRow}>
            <View style={[styles.langBadge, { backgroundColor: colors.secondary }]}>
              <Text style={[styles.langBadgeText, { color: colors.onSecondary, fontFamily: Typography.bodyBold }]}>EN</Text>
            </View>
            <Text style={[styles.cardRoleText, { color: colors.onSurfaceVariant, fontFamily: Typography.bodyBold }]}>{t('bazaar.youSaid')}</Text>
          </View>

          <Text style={[styles.quoteText, { color: colors.onSurface, fontFamily: Typography.bodyMedium }]}>
            “How much is this ceramic plate, and can you give me a discount?”
          </Text>

          <View style={[styles.cardDivider, { backgroundColor: colors.border }]} />

          <View style={styles.cardHeaderRow}>
            <View style={[styles.langBadge, { backgroundColor: colors.primary }]}>
              <Text style={[styles.langBadgeText, { color: colors.onPrimary, fontFamily: Typography.bodyBold }]}>UZ</Text>
            </View>
            <Text style={[styles.cardRoleText, { color: colors.primary, fontFamily: Typography.bodyBold }]}>{t('bazaar.samoSays')}</Text>
            <Pressable style={styles.speakerBtn}>
              <SpeakerIcon size={18} color={colors.primary} />
            </Pressable>
          </View>

          <Text style={[styles.uzbekBigText, { color: colors.primary, fontFamily: Typography.displayBold }]}>
            Bu sopol lagan qancha turadi, aka? Chegirma qila olasizmi?
          </Text>
        </View>

        {/* Card 2: Vendor Uzbek -> English Summary & Anti-Ripoff Guard */}
        <View
          style={[
            styles.cardVendor,
            {
              backgroundColor: colors.surfaceContainerLow,
              borderColor: colors.border,
              borderWidth: 1,
            },
          ]}
        >
          <View style={styles.cardHeaderRow}>
            <View style={[styles.langBadge, { backgroundColor: colors.surfaceContainerHigh }]}>
              <Text style={[styles.langBadgeText, { color: colors.onSurface, fontFamily: Typography.bodyBold }]}>UZ</Text>
            </View>
            <Text style={[styles.cardRoleText, { color: colors.onSurfaceVariant, fontFamily: Typography.bodyBold }]}>{t('bazaar.sellerSaid')}</Text>
          </View>

          <Text style={[styles.vendorQuoteText, { color: colors.onSurface, fontFamily: Typography.body }]}>
            “Ikki yuz ellik ming so'm. Ikkitasini olsangiz, ikki yuz mingga beraman.”
          </Text>

          <View style={[styles.cardDivider, { backgroundColor: colors.border }]} />

          <View style={styles.cardHeaderRow}>
            <View style={[styles.langBadge, { backgroundColor: colors.secondary }]}>
              <Text style={[styles.langBadgeText, { color: colors.onSecondary, fontFamily: Typography.bodyBold }]}>EN</Text>
            </View>
            <Text style={[styles.cardRoleText, { color: colors.secondary, fontFamily: Typography.bodyBold }]}>{t('bazaar.forYou')}</Text>
          </View>

          <Text style={[styles.englishSummaryText, { color: colors.onSurface, fontFamily: Typography.bodyMedium }]}>
            He says 250,000 soums, but if you buy two he'll give them for 200,000.
          </Text>

          {/* Price Tags & Bargaining Intelligence */}
          <View style={styles.badgeRow}>
            <View style={[styles.pricePill, { backgroundColor: colors.surfaceContainerLowest, borderColor: colors.border, borderWidth: 1 }]}>
              <Text style={[styles.pricePillText, { color: colors.onSurface, fontFamily: Typography.bodySemiBold }]}>250,000 UZS ≈ $19.60</Text>
            </View>
            <View style={[styles.bargainPill, { backgroundColor: colors.tertiary }]}>
              <Text style={[styles.bargainPillText, { color: colors.onTertiary, fontFamily: Typography.bodyBold }]}>Fair price here: 150–180k. Bargain.</Text>
            </View>
          </View>
        </View>

        {/* Quick Suggestion Chips */}
        <View style={styles.quickChipsRow}>
          {['“Too expensive, aka”', '“180,000 for two?”', '“Rahmat!”'].map((text) => (
            <AnimatedPressable
              key={text}
              activeScale={0.94}
              style={[
                styles.quickChip,
                {
                  backgroundColor: colors.surfaceContainerLowest,
                  borderColor: colors.border,
                },
              ]}
            >
              <Text style={[styles.quickChipText, { color: colors.onSurface, fontFamily: Typography.bodySemiBold }]}>{text}</Text>
            </AnimatedPressable>
          ))}
        </View>
      </ScrollView>

      {/* Dual Real-Time Action Microphone Buttons */}
      <View style={[styles.micButtonContainer, { backgroundColor: colors.background }]}>
        {/* Tourist Mic */}
        <AnimatedPressable
          onPress={() => setActiveMic(activeMic === 'tourist' ? null : 'tourist')}
          activeScale={0.93}
          style={[
            styles.micBtn,
            { backgroundColor: colors.secondary },
            activeMic === 'tourist' && styles.micBtnActive,
          ]}
        >
          <MicIcon size={22} color={colors.onSecondary} />
          <View style={styles.micTextContainer}>
            <Text style={[styles.micBtnTitle, { color: colors.onSecondary, fontFamily: Typography.displayBold }]}>I speak</Text>
            <Text style={[styles.micBtnSubtitle, { color: colors.onSecondary, fontFamily: Typography.body }]}>English → Uzbek</Text>
          </View>
        </AnimatedPressable>

        {/* Vendor Mic */}
        <AnimatedPressable
          onPress={() => setActiveMic(activeMic === 'vendor' ? null : 'vendor')}
          activeScale={0.93}
          style={[
            styles.micBtn,
            { backgroundColor: colors.primary },
            activeMic === 'vendor' && styles.micBtnActive,
          ]}
        >
          <MicIcon size={22} color={colors.onPrimary} />
          <View style={styles.micTextContainer}>
            <Text style={[styles.micBtnTitle, { color: colors.onPrimary, fontFamily: Typography.displayBold }]}>Sotuvchi gapiradi</Text>
            <Text style={[styles.micBtnSubtitle, { color: colors.onPrimary, fontFamily: Typography.body }]}>Uzbek → English</Text>
          </View>
        </AnimatedPressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.day.textPrimary,
  },
  headerSubtitle: {
    fontSize: 11.5,
    color: Colors.day.textSecondary,
    marginTop: 2,
  },
  locationPill: {
    backgroundColor: '#EBF7EE',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  locationText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: Colors.status.success,
  },
  scrollArea: {
    flex: 1,
  },
  cardTourist: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 2,
  },
  cardVendor: {
    backgroundColor: '#F4F4F5',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 2,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  langBadge: {
    width: 24,
    height: 24,
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  langBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  cardRoleText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#71717A',
    letterSpacing: 0.5,
  },
  speakerBtn: {
    marginLeft: 'auto',
    padding: 4,
  },
  quoteText: {
    fontSize: 14,
    lineHeight: 20,
    color: '#09090B',
    fontWeight: '500',
  },
  uzbekBigText: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
    color: '#09090B',
  },
  vendorQuoteText: {
    fontSize: 14,
    lineHeight: 20,
    color: '#09090B',
    fontWeight: '500',
    fontStyle: 'italic',
  },
  englishSummaryText: {
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 21,
    color: '#09090B',
  },
  cardDivider: {
    height: 1,
    backgroundColor: '#E4E4E7',
    marginVertical: 10,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  pricePill: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E4E4E7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  pricePillText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#09090B',
  },
  bargainPill: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  bargainPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#92400E',
  },
  quickChipsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  quickChip: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    shadowColor: '#000',
    shadowOpacity: 0.02,
    shadowRadius: 2,
    elevation: 1,
  },
  quickChipText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#09090B',
  },
  micButtonContainer: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 12,
    backgroundColor: 'transparent',
  },
  micBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 48,
    paddingHorizontal: 10,
    borderRadius: 10,
    gap: 8,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  micBtnActive: {
    transform: [{ scale: 0.98 }],
    opacity: 0.9,
  },
  micTextContainer: {
    alignItems: 'flex-start',
  },
  micBtnTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  micBtnSubtitle: {
    fontSize: 10.5,
    color: 'rgba(255,255,255,0.85)',
    marginTop: 1,
  },
});
