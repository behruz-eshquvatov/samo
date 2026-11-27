import React, { useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { useTranslation } from '../../i18n/translations';
import { Typography } from '../../theme/typography';

const SLIDES = [
  {
    image: require('../../assets/agent/agent_prices_basket.png'),
    titleKey: 'prices.slide1Title' as const,
    descKey: 'prices.slide1Desc' as const,
  },
  {
    image: require('../../assets/agent/agent_prices_sneakers.png'),
    titleKey: 'prices.slide2Title' as const,
    descKey: 'prices.slide2Desc' as const,
  },
  {
    image: require('../../assets/agent/agent_prices_wear.png'),
    titleKey: 'prices.slide3Title' as const,
    descKey: 'prices.slide3Desc' as const,
  },
];

function AskSamoButton({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.askButton}>
      <Text style={styles.askLabel}>{t('prices.askSamoAi')}</Text>
    </Pressable>
  );
}

export function PricesCarousel({ onAskSamo }: { onAskSamo: () => void }) {
  const { colors, isNight } = useTheme();
  const { t } = useTranslation();
  const pages = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (!width || paused) return;
    const timer = setTimeout(() => {
      const next = (active + 1) % SLIDES.length;
      pages.current?.scrollTo({ x: width * next, animated: next !== 0 });
    }, 6000);
    return () => clearTimeout(timer);
  }, [active, paused, width]);

  return (
    <View
      style={styles.carousel}
      onLayout={({ nativeEvent }) => {
        if (width !== nativeEvent.layout.width) {
          setWidth(nativeEvent.layout.width);
          setActive(0);
          pages.current?.scrollTo({ x: 0, animated: false });
        }
      }}
    >
      {width > 0 && (
        <ScrollView
          ref={pages}
          horizontal
          pagingEnabled
          keyboardShouldPersistTaps="handled"
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={({ nativeEvent }) => {
            setActive(Math.max(0, Math.min(SLIDES.length - 1, Math.round(nativeEvent.contentOffset.x / width))));
          }}
        >
          {SLIDES.map((slide, index) => (
            <View
              key={slide.titleKey}
              style={[styles.slide, { width }]}
              aria-hidden={index !== active}
              accessibilityElementsHidden={index !== active}
              importantForAccessibility={index === active ? 'auto' : 'no-hide-descendants'}
            >
              <Image accessible={false} source={slide.image} style={styles.illustration} resizeMode="contain" />
              <Text accessibilityRole="header" style={[styles.title, { color: colors.onSurface }]}>
                {t(slide.titleKey)}
              </Text>
              <Text style={[styles.description, { color: colors.textSecondary }]}>{t(slide.descKey)}</Text>
            </View>
          ))}
        </ScrollView>
      )}
      <View style={styles.controls}>
        {SLIDES.map((slide, index) => (
          <Pressable
            key={slide.titleKey}
            accessibilityRole="button"
            accessibilityLabel={t(slide.titleKey)}
            aria-pressed={index === active}
            onPress={() => pages.current?.scrollTo({ x: index * width, animated: true })}
            style={styles.dotButton}
          >
            <View
              style={[
                styles.dot,
                { backgroundColor: index === active ? '#D4AF37' : isNight ? '#71717A' : '#A1A1AA' },
                index === active && styles.activeDot,
              ]}
            />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function PricesNoResults({ onAskSamo }: { onAskSamo: () => void }) {
  const { colors } = useTheme();
  const { t } = useTranslation();

  return (
    <View style={styles.slide}>
      <Image
        accessible={false}
        source={require('../../assets/agent/agent_prices_oops.png')}
        style={styles.illustration}
        resizeMode="contain"
      />
      <Text accessibilityRole="header" style={[styles.title, { color: colors.onSurface }]}>
        {t('prices.noMatchesTitle')}
      </Text>
      <Text style={[styles.description, { color: colors.textSecondary }]}>
        {t('prices.noMatchesDesc')}
      </Text>
      <AskSamoButton onPress={onAskSamo} />
    </View>
  );
}

const styles = StyleSheet.create({
  carousel: { width: '100%', maxWidth: 420, alignItems: 'stretch' },
  slide: { alignItems: 'center', paddingHorizontal: 12, gap: 6 },
  illustration: { width: 176, height: 176, marginBottom: 4 },
  title: { fontFamily: Typography.display, fontSize: 21, lineHeight: 25, textAlign: 'center' },
  description: { fontFamily: Typography.body, fontSize: 14, lineHeight: 20, maxWidth: 290, textAlign: 'center' },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  dotButton: { minWidth: 16, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 7, height: 7, borderRadius: 4 },
  activeDot: {},
  playButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10 },
  playLabel: { fontFamily: Typography.bodySemiBold, fontSize: 12 },
  askButton: {
    alignSelf: 'center',
    justifyContent: 'center',
    backgroundColor: '#D4AF37',
    borderRadius: 999,
    minHeight: 44,
    paddingHorizontal: 18,
    paddingVertical: 8,
    marginTop: 8,
  },
  askLabel: { color: '#09090B', fontFamily: Typography.display, fontSize: 14 },
});
