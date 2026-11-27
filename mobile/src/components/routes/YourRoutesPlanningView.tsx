import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Platform,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { useTranslation } from '../../i18n/translations';
import { Typography } from '../../theme/typography';
import { AnimatedPressable } from '../common/AnimatedPressable';
import { LocationDetailsModal } from '../landmarks/LocationDetailsModal';

interface RouteVariantData {
  id: 'A' | 'B' | 'C';
  label: string;
  title: string;
  estTotal: string;
  stopsCount: string;
  walkingKm: string;
  scheduleSummary: string;
  pills: string[];
}

const ROUTE_VARIANTS: RouteVariantData[] = [
  {
    id: 'A',
    label: 'Route A',
    title: 'Architectural Wonders & Plov Trail',
    estTotal: '$540',
    stopsCount: '18 stops',
    walkingKm: '12 km',
    scheduleSummary: 'Day 1–2 Tashkent → Day 3–5 Samarkand',
    pills: ['Registan', 'Chorsu', 'Khast Imam'],
  },
  {
    id: 'B',
    label: 'Route B',
    title: 'Hidden Mahallas & Bazaar Immersion',
    estTotal: '$410',
    stopsCount: '22 stops',
    walkingKm: '16 km',
    scheduleSummary: 'Day 1–3 Tashkent → Day 4–5 Samarkand',
    pills: ['Chorsu', 'Old Mahallas', 'Hazrati Imam'],
  },
  {
    id: 'C',
    label: 'Route C',
    title: 'Silk Guilds & Desert Stargazing',
    estTotal: '$620',
    stopsCount: '15 stops',
    walkingKm: '9 km',
    scheduleSummary: 'Day 1–2 Tashkent → Day 3–5 Samarkand · Desert',
    pills: ['Silk Weavers', 'Aydarkul', 'Registan'],
  },
];

interface YourRoutesPlanningViewProps {
  onStartDay1: (variantId: 'A' | 'B' | 'C') => void;
  initialVariant?: 'A' | 'B' | 'C';
}

export const YourRoutesPlanningView: React.FC<YourRoutesPlanningViewProps> = ({
  onStartDay1,
  initialVariant = 'A',
}) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [activeVariant, setActiveVariant] = useState<'A' | 'B' | 'C'>(initialVariant);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null);

  const topInset = Math.max(
    insets.top,
    Platform.OS === 'android' ? StatusBar.currentHeight || 24 : 44
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background, paddingTop: topInset + 12 }]}>
      <ScrollView
        style={styles.mainScroll}
        contentContainerStyle={styles.mainScrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.headerBlock}>
          <Text style={[styles.pageTitle, { color: colors.textPrimary, fontFamily: Typography.bodyBold }]}>
            {t('routes.yourRoutes')}
          </Text>
          <Text style={[styles.pageSubtitle, { color: colors.textSecondary, fontFamily: Typography.body }]}>
            {t('routes.selectPlan')}
          </Text>
        </View>

        {/* Route Cards */}
        <View style={styles.cardsList}>
          {ROUTE_VARIANTS.map((item) => {
            const isSelected = activeVariant === item.id;
            return (
              <AnimatedPressable
                key={item.id}
                onPress={() => setActiveVariant(item.id)}
                activeScale={0.985}
                style={[
                  styles.variantCard,
                  {
                    backgroundColor: colors.bgSurface,
                    borderColor: isSelected ? colors.primary : colors.border,
                    borderWidth: isSelected ? 1.5 : 1,
                  },
                ]}
              >
                {/* Top Row: Label + Cost */}
                <View style={styles.cardTopRow}>
                  <View
                    style={[
                      styles.variantBadge,
                      { backgroundColor: isSelected ? colors.primary : colors.bgSubtle },
                    ]}
                  >
                    <Text
                      style={[
                        styles.variantBadgeText,
                        {
                          color: isSelected ? colors.onPrimary : colors.textSecondary,
                          fontFamily: Typography.bodySemiBold,
                        },
                      ]}
                    >
                      {item.label}
                    </Text>
                  </View>
                  <Text style={[styles.costText, { color: colors.textSecondary, fontFamily: Typography.bodyMedium }]}>
                    {item.estTotal} · {item.stopsCount} · {item.walkingKm}
                  </Text>
                </View>

                {/* Title */}
                <Text
                  style={[styles.routeCardTitle, { color: colors.textPrimary, fontFamily: Typography.bodyBold }]}
                >
                  {item.title}
                </Text>

                {/* Schedule Summary */}
                <Text style={[styles.scheduleText, { color: colors.textSecondary, fontFamily: Typography.body }]}>
                  {item.scheduleSummary}
                </Text>

                {/* Highlight Tags */}
                <View style={styles.pillsRow}>
                  {item.pills.map((pill) => (
                    <AnimatedPressable
                      key={pill}
                      onPress={() => setSelectedLandmarkId(pill)}
                      activeScale={0.94}
                      style={[styles.tagPill, { backgroundColor: colors.bgSubtle, borderColor: colors.border }]}
                    >
                      <Text style={[styles.tagPillText, { color: colors.textPrimary, fontFamily: Typography.bodyMedium }]}>
                        {pill}
                      </Text>
                    </AnimatedPressable>
                  ))}
                </View>
              </AnimatedPressable>
            );
          })}
        </View>

        {/* Primary Action */}
        <View style={styles.actionWrap}>
          <AnimatedPressable
            onPress={() => onStartDay1(activeVariant)}
            activeScale={0.97}
            style={[styles.primaryCTA, { backgroundColor: colors.primary }]}
          >
            <Text style={[styles.primaryCTAText, { color: colors.onPrimary, fontFamily: Typography.bodySemiBold }]}>
              Start Route {activeVariant}
            </Text>
          </AnimatedPressable>
        </View>
      </ScrollView>

      <LocationDetailsModal
        visible={!!selectedLandmarkId}
        landmarkId={selectedLandmarkId}
        onClose={() => setSelectedLandmarkId(null)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  mainScroll: {
    flex: 1,
  },
  mainScrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 28,
  },
  headerBlock: {
    marginBottom: 16,
    gap: 4,
  },
  pageTitle: {
    fontSize: 22,
    letterSpacing: -0.3,
  },
  pageSubtitle: {
    fontSize: 14,
  },
  cardsList: {
    gap: 12,
    marginBottom: 18,
  },
  variantCard: {
    borderRadius: 12,
    padding: 16,
    gap: 8,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  variantBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  variantBadgeText: {
    fontSize: 12,
  },
  costText: {
    fontSize: 12.5,
  },
  routeCardTitle: {
    fontSize: 16,
    lineHeight: 22,
  },
  scheduleText: {
    fontSize: 13,
  },
  pillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  tagPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
  },
  tagPillText: {
    fontSize: 12,
  },
  actionWrap: {
    marginTop: 2,
  },
  primaryCTA: {
    height: 48,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  primaryCTAText: {
    fontSize: 15,
  },
});
