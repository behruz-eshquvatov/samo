import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  Platform,
  StatusBar,
  Switch,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../theme/colors';
import { Typography } from '../theme/typography';
import { useTheme } from '../context/ThemeContext';
import { useTripPlan } from '../context/TripPlanContext';
import {
  GlobeIcon,
  DownloadIcon,
  HeartIcon,
  TeaCupIcon,
  ChevronRightIcon,
  CheckCircleIcon,
  CompassIcon,
  SunIcon,
  MoonIcon,
  SparklesIcon,
} from '../components/common/SvgIcons';
import { SafarMascotAvatar } from '../components/mascot/SafarMascotAvatar';
import { AnimatedPressable } from '../components/common/AnimatedPressable';

export const ProfileScreen: React.FC = () => {
  const { isNight, colors, toggleTheme, autoThemeByTime, setAutoThemeByTime } = useTheme();
  const insets = useSafeAreaInsets();
  const { preferences, activePlanVariant, resetOnboarding } = useTripPlan();
  const [selectedTip, setSelectedTip] = useState<number | null>(5);
  const [offlineDownloaded, setOfflineDownloaded] = useState(true);

  const topInset = Math.max(insets.top, Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 44);

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: topInset + 8 }]}>
      <ScrollView style={styles.scrollArea} showsVerticalScrollIndicator={false}>
        {/* Profile Header */}
        <View style={[styles.profileCard, { backgroundColor: colors.bgSurface, borderColor: colors.border }]}>
          <SafarMascotAvatar
            persona={isNight ? 'oy' : 'kun'}
            size={60}
            outfit="doppi"
            emotion="happy"
            showBubble
          />
          <View style={styles.profileInfo}>
            <Text style={[styles.userName, { color: colors.textPrimary, fontFamily: Typography.display }]}>Alex Miller</Text>
            <Text style={[styles.userOrigin, { color: colors.textSecondary, fontFamily: Typography.body }]}>
              {preferences.originCountry} • {preferences.durationDays}-Day Trip
            </Text>
            <View style={[styles.tripBadge, { backgroundColor: isNight ? '#1E293B' : '#F4F4F5', borderColor: colors.border }]}>
              <Text style={[styles.tripBadgeText, { color: colors.brandSecondary, fontFamily: Typography.bodySemiBold }]}>
                Active: {preferences.selectedCities.join(' & ')}
              </Text>
            </View>
          </View>
        </View>

        {/* Budget Overview */}
        <View style={[styles.budgetCard, { backgroundColor: colors.bgSurface, borderColor: colors.border }]}>
          <Text style={[styles.sectionHeader, { color: colors.textSecondary, fontFamily: Typography.bodyBold }]}>Trip Budget Tracker</Text>
          <View style={styles.budgetRow}>
            <View>
              <Text style={[styles.budgetBigVal, { color: colors.success, fontFamily: Typography.display }]}>$486</Text>
              <Text style={[styles.budgetSub, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                Remaining of ${preferences.totalBudget}
              </Text>
            </View>
            <View style={styles.budgetRightAlign}>
              <Text style={[styles.spentText, { color: colors.textSecondary, fontFamily: Typography.bodyMedium }]}>Spent: $114</Text>
              <Text style={[styles.spentText, { color: colors.textSecondary, fontFamily: Typography.bodyMedium }]}>
                Avg ~${Math.round(preferences.totalBudget / preferences.durationDays)}/day
              </Text>
            </View>
          </View>
          <View style={[styles.progressBar, { backgroundColor: colors.bgSubtle }]}>
            <View style={[styles.progressFill, { width: '81%', backgroundColor: colors.success }]} />
          </View>
        </View>

        {/* Settings Sections */}
        <View style={[styles.menuGroup, { backgroundColor: colors.bgSurface, borderColor: colors.border }]}>
          <Text style={[styles.menuGroupTitle, { color: colors.brandSecondary, fontFamily: Typography.bodyBold }]}>Preferences & Cache</Text>

          {/* Retune Preferences & Trip Plan */}
          <AnimatedPressable
            onPress={resetOnboarding}
            activeScale={0.96}
            style={[styles.menuItem, { borderBottomColor: colors.border }]}
          >
            <View style={styles.menuItemLeft}>
              <SparklesIcon size={22} color={colors.accentGold} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.menuItemLabel, { color: colors.textPrimary, fontFamily: Typography.bodySemiBold }]}>
                  Retune Preferences & Plan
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
              <SparklesIcon size={20} color={colors.brandSecondary} />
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
              value={autoThemeByTime}
              onValueChange={setAutoThemeByTime}
              trackColor={{ false: isNight ? '#3F3F46' : '#E4E4E7', true: colors.brandSecondary }}
              thumbColor="#FFFFFF"
            />
          </View>

          {/* Theme Selector (Kun / Oy) */}
          <View style={[styles.menuItem, { borderBottomColor: colors.border }]}>
            <View style={styles.menuItemLeft}>
              {isNight ? (
                <MoonIcon size={22} color={colors.accentGold} />
              ) : (
                <SunIcon size={22} color={colors.accentGold} />
              )}
              <View style={{ flex: 1 }}>
                <Text style={[styles.menuItemLabel, { color: colors.textPrimary, fontFamily: Typography.bodySemiBold }]}>Appearance Theme</Text>
                <Text style={[styles.menuItemSub, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                  {isNight ? 'Oy (Moon / Night Silk)' : 'Kun (Sun / Warm Ivory)'}
                </Text>
              </View>
            </View>
            <AnimatedPressable
              onPress={toggleTheme}
              activeScale={0.92}
              style={[styles.themeToggleBtn, { backgroundColor: colors.primary }]}
            >
              <Text style={[styles.themeToggleBtnText, { color: colors.onPrimary, fontFamily: Typography.bodySemiBold }]}>
                {isNight ? 'Switch to Kun' : 'Switch to Oy'}
              </Text>
            </AnimatedPressable>
          </View>

          {/* Language Item */}
          <AnimatedPressable
            activeScale={0.97}
            style={[styles.menuItem, { borderBottomColor: colors.border }]}
          >
            <View style={styles.menuItemLeft}>
              <GlobeIcon size={20} color={colors.brandSecondary} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.menuItemLabel, { color: colors.textPrimary, fontFamily: Typography.bodySemiBold }]}>App Language</Text>
                <Text style={[styles.menuItemSub, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                  {preferences.language || 'English (US)'}
                </Text>
              </View>
            </View>
            <ChevronRightIcon size={18} color={colors.textSecondary} />
          </AnimatedPressable>

          {/* Offline Guide Cache */}
          <AnimatedPressable
            onPress={() => setOfflineDownloaded(!offlineDownloaded)}
            activeScale={0.97}
            style={[styles.menuItem, { borderBottomWidth: 0 }]}
          >
            <View style={styles.menuItemLeft}>
              <DownloadIcon size={20} color={colors.brandSecondary} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.menuItemLabel, { color: colors.textPrimary, fontFamily: Typography.bodySemiBold }]}>Offline GPS Audio Stories</Text>
                <Text style={[styles.menuItemSub, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                  {offlineDownloaded ? 'Tashkent & Samarkand (300 MB cached)' : 'Download for offline use'}
                </Text>
              </View>
            </View>
            {offlineDownloaded ? (
              <CheckCircleIcon size={20} color={colors.success} />
            ) : (
              <ChevronRightIcon size={18} color={colors.textSecondary} />
            )}
          </AnimatedPressable>
        </View>

        {/* HOSPITALITY TIP JAR ("Buy Safar a Cup of Tea") */}
        <View
          style={[
            styles.tipJarCard,
            {
              backgroundColor: isNight ? '#171412' : '#FFFBEB',
              borderColor: isNight ? '#451A03' : '#FDE68A',
            },
          ]}
        >
          <View style={styles.tipJarHeader}>
            <View style={[styles.teaIconCircle, { backgroundColor: isNight ? '#2D1B02' : '#FEF3C7' }]}>
              <TeaCupIcon size={24} color={colors.accentGold} />
            </View>
            <View style={styles.tipTitleGroup}>
              <Text style={[styles.tipJarTitle, { color: colors.textPrimary, fontFamily: Typography.displayBold }]}>
                Buy Safar a Cup of Green Tea
              </Text>
              <Text style={[styles.tipJarSub, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                True Uzbek Hospitality — 100% Free for Tourists
              </Text>
            </View>
          </View>

          <Text style={[styles.tipMessage, { color: colors.textSecondary, fontFamily: Typography.body }]}>
            “I hope I helped you fall in love with Uzbekistan! If you enjoyed your guided tour and bazaar bargaining, you can leave a small voluntary tip for the team.”
          </Text>

          <View style={styles.tipTiersRow}>
            {[
              { amount: 2, label: 'Piyola ($2)' },
              { amount: 5, label: 'Choynak ($5)' },
              { amount: 10, label: 'Dasturxon ($10)' },
            ].map((t) => {
              const isSelected = selectedTip === t.amount;
              return (
                <AnimatedPressable
                  key={t.amount}
                  onPress={() => setSelectedTip(t.amount)}
                  activeScale={0.92}
                  style={[
                    styles.tipTierBtn,
                    {
                      backgroundColor: isSelected ? colors.accentGold : colors.bgSurface,
                      borderColor: isSelected ? colors.accentGold : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.tipTierText,
                      {
                        color: isSelected ? '#FFFFFF' : colors.textPrimary,
                        fontFamily: Typography.bodySemiBold,
                      },
                    ]}
                  >
                    {t.label}
                  </Text>
                </AnimatedPressable>
              );
            })}
          </View>

          <AnimatedPressable
            activeScale={0.96}
            style={[styles.tipSubmitBtn, { backgroundColor: colors.primary }]}
          >
            <HeartIcon size={18} color={colors.onPrimary} />
            <Text style={[styles.tipSubmitText, { color: colors.onPrimary, fontFamily: Typography.displayBold }]}>
              Treat Safar to {selectedTip ? `$${selectedTip}` : 'Tea'}
            </Text>
          </AnimatedPressable>
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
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
