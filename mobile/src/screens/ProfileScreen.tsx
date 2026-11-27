import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Switch,
  TextInput,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../theme/colors';
import { Typography } from '../theme/typography';
import { useTheme } from '../context/ThemeContext';
import { useTripPlan } from '../context/TripPlanContext';
import { useTranslation } from '../i18n/translations';
import {
  GlobeIcon,
  DownloadIcon,
  ChevronRightIcon,
  CheckCircleIcon,
  SunIcon,
  MoonIcon,
  SparklesIcon,
} from '../components/common/SvgIcons';
import { AnimatedPressable } from '../components/common/AnimatedPressable';
import { LANGUAGES } from './onboarding/LanguageScreen';

interface ProfileScreenProps {
  onDone: () => void;
  onRetune: () => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({ onDone, onRetune }) => {
  const { isNight, colors, toggleTheme, autoThemeByTime, setAutoThemeByTime } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { preferences, activePlanVariant, deviceId, updatePreferences } = useTripPlan();
  const offlineAudioEnabled = preferences.offlineAudioEnabled ?? false;
  const [showLanguages, setShowLanguages] = useState(false);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const deviceNumber = Number.parseInt(deviceId.split('_')[1] ?? '0', 36) || 0;
  const defaultTouristName = `Tourist${1000 + deviceNumber % 9000}`;
  const displayName = preferences.userName || defaultTouristName;
  const [draftName, setDraftName] = useState(displayName);
  const [draftCountry, setDraftCountry] = useState(preferences.originCountry || 'Uzbekistan');

  const saveProfile = () => {
    updatePreferences({
      userName: draftName.trim() || defaultTouristName,
      originCountry: draftCountry.trim() || 'Uzbekistan',
    });
    setIsEditingProfile(false);
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: 8 }]}>
      <ScrollView style={styles.scrollArea} showsVerticalScrollIndicator={false}>
        {/* Profile Header (no avatar, no container, editable name & country) */}
        <View
          style={{
            paddingVertical: 16,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
          }}
        >
          {isEditingProfile ? (
            <View style={{ gap: 10 }}>
              <TextInput
                value={draftName}
                onChangeText={setDraftName}
                placeholder="Your name"
                placeholderTextColor={colors.textSecondary}
                style={{
                  fontSize: 16,
                  color: colors.textPrimary,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.border,
                  paddingVertical: 6,
                }}
              />
              <TextInput
                value={draftCountry}
                onChangeText={setDraftCountry}
                placeholder="Country"
                placeholderTextColor={colors.textSecondary}
                style={{
                  fontSize: 14,
                  color: colors.textPrimary,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.border,
                  paddingVertical: 6,
                }}
              />
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
                <AnimatedPressable
                  onPress={saveProfile}
                  activeScale={0.95}
                  style={{
                    backgroundColor: '#D4AF37',
                    paddingHorizontal: 14,
                    paddingVertical: 7,
                    borderRadius: 999,
                  }}
                >
                  <Text style={{ fontSize: 13, fontWeight: '700', color: '#09090B' }}>{t('common.save')}</Text>
                </AnimatedPressable>
                <AnimatedPressable
                  onPress={() => {
                    setDraftName(displayName);
                    setDraftCountry(preferences.originCountry || 'Uzbekistan');
                    setIsEditingProfile(false);
                  }}
                  activeScale={0.95}
                  style={{
                    paddingHorizontal: 14,
                    paddingVertical: 7,
                    borderRadius: 999,
                    borderWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  <Text style={{ fontSize: 13, fontWeight: '600', color: colors.textSecondary }}>{t('common.cancel')}</Text>
                </AnimatedPressable>
              </View>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 18, fontWeight: '600', color: colors.textPrimary, fontFamily: Typography.body }}>
                  {displayName}
                </Text>
                <Text style={[styles.userOrigin, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                  {preferences.originCountry || 'Uzbekistan'} • {preferences.durationDays}-Day Trip
                  {preferences.selectedCities.length > 0 ? ` • ${preferences.selectedCities.join(' & ')}` : ''}
                </Text>
              </View>
              <AnimatedPressable
                onPress={() => {
                  setDraftName(displayName);
                  setDraftCountry(preferences.originCountry || 'Uzbekistan');
                  setIsEditingProfile(true);
                }}
                activeScale={0.9}
                style={{ padding: 8 }}
              >
                <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                  <Path
                    d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"
                    stroke={colors.textSecondary}
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </AnimatedPressable>
            </View>
          )}
        </View>

        {/* Budget Overview (no container, no green line) */}
        <View
          style={{
            paddingVertical: 16,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
          }}
        >
          <Text style={[styles.sectionHeader, { color: colors.textSecondary, fontFamily: Typography.bodyBold }]}>
            {t('profile.budgetTracker')}
          </Text>
          <View style={styles.budgetRow}>
            <View>
              <Text style={[styles.budgetBigVal, { color: colors.textPrimary, fontFamily: Typography.bodyBold }]}>
                ${preferences.totalBudget}
              </Text>
              <Text style={[styles.budgetSub, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                {t('profile.total')} {preferences.budgetCurrency} {t('profile.budgetLabel')}
              </Text>
            </View>
            <View style={styles.budgetRightAlign}>
              <Text style={[styles.spentText, { color: colors.textSecondary, fontFamily: Typography.bodyMedium }]}>
                {t('profile.avgPerDay')}${Math.round(preferences.totalBudget / Math.max(1, preferences.durationDays))}{t('profile.daySuffix')}
              </Text>
            </View>
          </View>
        </View>

        {/* Settings Sections (no container, uniform icons & gold switchers) */}
        <View style={{ paddingTop: 12 }}>
          <Text style={[styles.menuGroupTitle, { color: colors.textSecondary, fontFamily: Typography.bodyBold }]}>
            Preferences & Cache
          </Text>

          {/* Retune Preferences & Trip Plan */}
          <AnimatedPressable
            onPress={onRetune}
            activeScale={0.96}
            style={[styles.menuItem, { borderBottomColor: colors.border }]}
          >
            <View style={styles.menuItemLeft}>
              <SparklesIcon size={20} color={colors.textSecondary} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.menuItemLabel, { color: colors.textPrimary, fontFamily: Typography.bodySemiBold }]}>
                  {t('profile.retune')}
                </Text>
                <Text style={[styles.menuItemSub, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                  Variant {activePlanVariant} · {preferences.selectedCities.join(', ')} ({preferences.durationDays} days)
                </Text>
              </View>
            </View>
            <ChevronRightIcon size={18} color={colors.textSecondary} />
          </AnimatedPressable>

          {/* Auto Theme by Device Time */}
          <View style={[styles.menuItem, { borderBottomColor: colors.border }]}>
            <View style={styles.menuItemLeft}>
              <SparklesIcon size={20} color={colors.textSecondary} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.menuItemLabel, { color: colors.textPrimary, fontFamily: Typography.bodySemiBold }]}>Auto Theme by Time</Text>
                <Text style={[styles.menuItemSub, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                  {autoThemeByTime
                    ? 'On · Kun (06:00) & Oy (19:00) by device clock'
                    : 'Off · Using manual theme selection'}
                </Text>
              </View>
            </View>
            <Switch
              accessibilityLabel="Auto Theme by Time"
              value={autoThemeByTime}
              onValueChange={setAutoThemeByTime}
              trackColor={{ false: isNight ? '#3F3F46' : '#E4E4E7', true: '#D4AF37' }}
              thumbColor="#FFFFFF"
            />
          </View>

          {/* Theme Selector (Kun / Oy) */}
          <View style={[styles.menuItem, { borderBottomColor: colors.border }]}>
            <View style={styles.menuItemLeft}>
              {isNight ? (
                <MoonIcon size={20} color={colors.textSecondary} />
              ) : (
                <SunIcon size={20} color={colors.textSecondary} />
              )}
              <View style={{ flex: 1 }}>
                <Text style={[styles.menuItemLabel, { color: colors.textPrimary, fontFamily: Typography.bodySemiBold }]}>{t('profile.appearance')}</Text>
                <Text style={[styles.menuItemSub, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                  {isNight ? 'Oy (Moon / Night Silk)' : 'Kun (Sun / Warm Ivory)'}
                </Text>
              </View>
            </View>
            <Switch
              accessibilityLabel="Appearance Theme"
              value={isNight}
              onValueChange={toggleTheme}
              trackColor={{ false: isNight ? '#3F3F46' : '#E4E4E7', true: '#D4AF37' }}
              thumbColor="#FFFFFF"
            />
          </View>

          {/* Language Item */}
          <AnimatedPressable
            onPress={() => setShowLanguages((visible) => !visible)}
            activeScale={0.97}
            style={[styles.menuItem, { borderBottomColor: colors.border }]}
          >
            <View style={styles.menuItemLeft}>
              <GlobeIcon size={20} color={colors.textSecondary} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.menuItemLabel, { color: colors.textPrimary, fontFamily: Typography.bodySemiBold }]}>{t('profile.appLanguage')}</Text>
                <Text style={[styles.menuItemSub, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                  {preferences.language || 'English (US)'}
                </Text>
              </View>
            </View>
            <ChevronRightIcon size={18} color={colors.textSecondary} />
          </AnimatedPressable>
          {showLanguages && LANGUAGES.map(({ code, name, enName }) => (
            <AnimatedPressable
              key={code}
              onPress={() => {
                updatePreferences({ language: enName });
                setShowLanguages(false);
              }}
              style={[styles.menuItem, { borderBottomColor: colors.border, paddingLeft: 32 }]}
            >
              <Text style={[styles.menuItemLabel, { color: colors.textPrimary, fontFamily: Typography.body }]}>
                {name}
              </Text>
              {preferences.language === enName && <CheckCircleIcon size={18} color="#D4AF37" />}
            </AnimatedPressable>
          ))}

          {/* Offline Guide Cache */}
          <AnimatedPressable
            onPress={() => updatePreferences({ offlineAudioEnabled: !offlineAudioEnabled })}
            activeScale={0.97}
            style={[styles.menuItem, { borderBottomWidth: 0 }]}
          >
            <View style={styles.menuItemLeft}>
              <DownloadIcon size={20} color={colors.textSecondary} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.menuItemLabel, { color: colors.textPrimary, fontFamily: Typography.bodySemiBold }]}>{t('profile.offlineStories')}</Text>
                <Text style={[styles.menuItemSub, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                  {offlineAudioEnabled ? t('profile.offlineOn') : t('profile.offlineOff')}
                </Text>
              </View>
            </View>
            {offlineAudioEnabled ? (
              <CheckCircleIcon size={20} color="#D4AF37" />
            ) : (
              <ChevronRightIcon size={18} color={colors.textSecondary} />
            )}
          </AnimatedPressable>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
      <View style={[styles.footer, { borderTopColor: colors.border, paddingBottom: Math.max(insets.bottom, 16) }]}>
        <AnimatedPressable
          onPress={() => {
            if (isEditingProfile) saveProfile();
            onDone();
          }}
          activeScale={0.96}
          style={styles.doneButton}
        >
          <Text style={styles.doneLabel}>{t('common.done')}</Text>
        </AnimatedPressable>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  footer: {
    marginHorizontal: -16,
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  doneButton: {
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#D4AF37',
  },
  doneLabel: {
    fontSize: 15,
    fontFamily: Typography.display,
    color: '#09090B',
  },
  container: {
    flex: 1,
    paddingHorizontal: 16,
  },
  scrollArea: {
    flex: 1,
  },
  profileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 3,
    elevation: 2,
  },
  profileInfo: {
    flex: 1,
  },
  userName: {
    fontSize: 16.5,
    fontWeight: '700',
    color: '#09090B',
    letterSpacing: -0.2,
  },
  userOrigin: {
    fontSize: 12,
    color: '#71717A',
    marginTop: 2,
  },
  tripBadge: {
    backgroundColor: '#F4F4F5',
    borderWidth: 1,
    borderColor: '#E4E4E7',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
    marginTop: 6,
    alignSelf: 'flex-start',
  },
  tripBadgeText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#09090B',
  },
  budgetCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 3,
    elevation: 2,
  },
  sectionHeader: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#71717A',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  budgetRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: 10,
  },
  budgetBigVal: {
    fontSize: 22,
    fontWeight: '700',
    color: '#10B981',
    letterSpacing: -0.3,
  },
  budgetSub: {
    fontSize: 11,
    color: '#71717A',
    marginTop: 1,
  },
  budgetRightAlign: {
    alignItems: 'flex-end',
  },
  spentText: {
    fontSize: 11,
    color: '#71717A',
    fontWeight: '500',
  },
  progressBar: {
    height: 5,
    backgroundColor: '#F4F4F5',
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#10B981',
    borderRadius: 3,
  },
  menuGroup: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    shadowColor: '#000',
    shadowOpacity: 0.02,
    shadowRadius: 2,
    elevation: 1,
  },
  menuGroupTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#71717A',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
    paddingHorizontal: 4,
  },
  menuItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#F4F4F5',
  },
  menuItemLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingRight: 12,
  },
  menuItemLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#09090B',
  },
  menuItemSub: {
    fontSize: 11,
    color: '#71717A',
    marginTop: 1,
  },
  themeToggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    justifyContent: 'center',
    alignItems: 'center',
  },
  themeToggleBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  tipJarCard: {
    backgroundColor: '#FEF3C7',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#FDE68A',
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 3,
    elevation: 2,
  },
  tipJarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  teaIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#FDE68A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  tipTitleGroup: {
    flex: 1,
  },
  tipJarTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#78350F',
  },
  tipJarSub: {
    fontSize: 10.5,
    color: '#92400E',
    marginTop: 1,
  },
  tipMessage: {
    fontSize: 12,
    lineHeight: 17,
    color: '#78350F',
    marginBottom: 12,
  },
  tipTiersRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  tipTierBtn: {
    flex: 1,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FDE68A',
    justifyContent: 'center',
    alignItems: 'center',
  },
  tipTierBtnActive: {
    backgroundColor: '#09090B',
    borderColor: '#09090B',
  },
  tipTierText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#78350F',
  },
  tipTierTextActive: {
    color: '#FAFAFA',
  },
  tipSubmitBtn: {
    width: '100%',
    height: 44,
    backgroundColor: '#09090B',
    borderRadius: 8,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#09090B',
  },
  tipSubmitText: {
    color: '#FAFAFA',
    fontSize: 13,
    fontWeight: '600',
  },
});
