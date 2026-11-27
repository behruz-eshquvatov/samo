import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  SafeAreaView,
  StatusBar,
  Platform,
  StyleSheet,
  ScrollView,
  ImageBackground,
  Dimensions,
  Animated,
  ActivityIndicator,
} from 'react-native';
import { AnimatedPressable } from '../../components/common/AnimatedPressable';
import { useTranslation } from '../../i18n/translations';

const { width } = Dimensions.get('window');
const CARD_WIDTH = (Math.min(width, 480) - 48 - 10) / 2;

interface PersonalizationItem {
  id: string;
  label: string;
  color: string;
  image: string | number;
}

const SAMARKAND_IMG = require('../../assets/samarkand.jpg');
const TASHKENT_IMG = require('../../assets/tashkent.jpg');
const HISTORICAL_IMG = require('../../assets/historical.jpg');
const SILK_ROAD_IMG = require('../../assets/silk_road.jpg');
const CHOYXONA_IMG = require('../../assets/choyxona.jpg');
const MOSQUE_IMG = require('../../assets/mosque.jpg');

const CATEGORIES: PersonalizationItem[] = [
  {
    id: 'historical',
    label: 'Historical',
    color: '#1E293B',
    image: HISTORICAL_IMG,
  },
  {
    id: 'nature',
    label: 'Nature & Mountains',
    color: '#14532D',
    image: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=500&q=75',
  },
  {
    id: 'silk_road',
    label: 'Silk Road Legends',
    color: '#78350F',
    image: SILK_ROAD_IMG,
  },
  {
    id: 'food',
    label: 'Chaikhanas & Plov',
    color: '#7C2D12',
    image: CHOYXONA_IMG,
  },
  {
    id: 'bazaars',
    label: 'Ancient Bazaars',
    color: '#4C1D95',
    image: TASHKENT_IMG,
  },
  {
    id: 'crafts',
    label: 'Crafts & Ceramics',
    color: '#0F766E',
    image: 'https://images.unsplash.com/photo-1565193566173-7a0ee3dbe261?auto=format&fit=crop&w=500&q=75',
  },
];

const PLACES: PersonalizationItem[] = [
  {
    id: 'museums',
    label: 'Museums',
    color: '#312E81',
    image: 'https://images.unsplash.com/photo-1518998053901-5348d3961a04?auto=format&fit=crop&w=500&q=75',
  },
  {
    id: 'madrasahs',
    label: 'Mosques & Madrasahs',
    color: '#1E3A8A',
    image: MOSQUE_IMG,
  },
  {
    id: 'galleries',
    label: 'Art Galleries',
    color: '#701A75',
    image: 'https://images.unsplash.com/photo-1577720580479-7d839d829c73?auto=format&fit=crop&w=500&q=75',
  },
  {
    id: 'parks',
    label: 'Parks & Gardens',
    color: '#166534',
    image: 'https://images.unsplash.com/photo-1585320806297-9794b3e4eeae?auto=format&fit=crop&w=500&q=75',
  },
];

const CITIES: PersonalizationItem[] = [
  {
    id: 'Samarkand',
    label: 'Samarkand',
    color: '#0369A1',
    image: SAMARKAND_IMG,
  },
  {
    id: 'Tashkent',
    label: 'Tashkent',
    color: '#334155',
    image: TASHKENT_IMG,
  },
];

interface PersonalizationScreenProps {
  initialSelected?: {
    categories?: string[];
    places?: string[];
    cities?: string[];
  };
  onContinue: (selected: {
    categories: string[];
    places: string[];
    cities: string[];
  }) => void;
}

export const PersonalizationScreen: React.FC<PersonalizationScreenProps> = ({
  initialSelected,
  onContinue,
}) => {
  const { t } = useTranslation();
  const [selectedCategories, setSelectedCategories] = useState<string[]>(
    initialSelected?.categories ?? []
  );
  const [selectedPlaces, setSelectedPlaces] = useState<string[]>(
    initialSelected?.places ?? []
  );
  const [selectedCities, setSelectedCities] = useState<string[]>(
    initialSelected?.cities ?? []
  );
  const [loadedImages, setLoadedImages] = useState<Record<string, boolean>>({});
  const canContinue =
    selectedCategories.length > 0 &&
    selectedPlaces.length > 0 &&
    selectedCities.length > 0;
  const scrollY = useRef(new Animated.Value(0)).current;
  const headerGap = scrollY.interpolate({
    inputRange: [0, 120],
    outputRange: [48, 12],
    extrapolate: 'clamp',
  });

  const syneFont = Platform.select({
    web: "'Syne', 'Inter', system-ui, sans-serif",
    default: 'Syne_800ExtraBold',
  });

  const interFont = Platform.select({
    web: "'Inter', system-ui, sans-serif",
    default: 'Inter_700Bold',
  });

  const toggleItem = (list: string[], setList: (v: string[]) => void, id: string) => {
    if (list.includes(id)) {
      setList(list.filter((item) => item !== id));
    } else {
      setList([...list, id]);
    }
  };

  const renderGrid = (
    items: PersonalizationItem[],
    selected: string[],
    setSelected: (v: string[]) => void
  ) => (
    <View style={styles.grid}>
      {items.map((item) => {
        const isSelected = selected.includes(item.id);
        return (
          <AnimatedPressable
            key={item.id}
            onPress={() => toggleItem(selected, setSelected, item.id)}
            activeScale={0.96}
            style={[
              styles.card,
              { backgroundColor: item.color },
              isSelected && styles.cardSelected,
            ]}
          >
            <ImageBackground
              source={typeof item.image === 'string' ? { uri: item.image } : item.image}
              style={styles.cardBg}
              imageStyle={{ width: '100%', height: '100%', borderRadius: 16, resizeMode: 'cover' }}
              resizeMode="cover"
              onLoadEnd={() =>
                setLoadedImages((prev) => (prev[item.id] ? prev : { ...prev, [item.id]: true }))
              }
            >
              <View style={styles.cardOverlay} />
              {!loadedImages[item.id] && (
                <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
                  <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                    <ActivityIndicator size="small" color="rgba(255,255,255,0.85)" />
                  </View>
                </View>
              )}
              {isSelected ? (
                <View style={styles.tickCircle}>
                  <Text style={styles.tickIcon}>✓</Text>
                </View>
              ) : (
                <Text style={[styles.cardText, { fontFamily: syneFont }]} numberOfLines={2}>
                  {item.label}
                </Text>
              )}
            </ImageBackground>
          </AnimatedPressable>
        );
      })}
    </View>
  );

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <SafeAreaView style={styles.safeArea}>
        <Animated.ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={Animated.event(
            [{ nativeEvent: { contentOffset: { y: scrollY } } }],
            { useNativeDriver: false }
          )}
        >
          {/* Header: Logo + Title + Description */}
          <Animated.View style={[styles.header, { marginBottom: headerGap }]}>
            <Text style={[styles.brandText, { fontFamily: syneFont }]}>Samo</Text>
            <View style={styles.divider} />
            <Text style={[styles.title, { fontFamily: syneFont }]}>
              {t('pers.title')}
            </Text>
            <Text style={styles.subtitle}>
              {t('pers.subtitle')}
            </Text>
          </Animated.View>

          {/* Section 1: Categories */}
          <Text style={[styles.sectionTitle, { fontFamily: syneFont }]}>
            {t('pers.categories')}
          </Text>
          {renderGrid(CATEGORIES, selectedCategories, setSelectedCategories)}

          {/* Section 2: Places to Add */}
          <Text style={[styles.sectionTitle, { fontFamily: syneFont }]}>
            {t('pers.places')}
          </Text>
          {renderGrid(PLACES, selectedPlaces, setSelectedPlaces)}

          {/* Section 3: Cities to Include */}
          <Text style={[styles.sectionTitle, { fontFamily: syneFont }]}>
            {t('pers.cities')}
          </Text>
          {renderGrid(CITIES, selectedCities, setSelectedCities)}

          {/* Bottom Continue Button (scrolls at the very bottom) */}
          <View style={styles.footer}>
            <AnimatedPressable
              onPress={() => {
                if (canContinue) {
                  onContinue({
                    categories: selectedCategories,
                    places: selectedPlaces,
                    cities: selectedCities,
                  });
                }
              }}
              disabled={!canContinue}
              activeScale={0.96}
              style={[styles.continueBtn, !canContinue && { opacity: 0.45 }]}
            >
              <Text style={[styles.continueBtnText, { fontFamily: syneFont }]}>
                {t('common.continue')}
              </Text>
            </AnimatedPressable>
          </View>
        </Animated.ScrollView>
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
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 56,
    paddingBottom: 36,
  },
  header: {
    alignItems: 'center',
    marginBottom: 28,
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
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'left',
    marginTop: 28,
    marginBottom: 14,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  card: {
    width: '48.5%',
    height: 104,
    borderRadius: 18,
    overflow: 'hidden',
  },
  cardSelected: {
    borderWidth: 2.5,
    borderColor: '#D4AF37',
  },
  cardBg: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  cardOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
  },
  cardText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
    zIndex: 2,
  },
  tickCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#D4AF37',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 3,
  },
  tickIcon: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  footer: {
    paddingTop: 28,
    paddingBottom: 16,
  },
  continueBtn: {
    width: '100%',
    height: 54,
    borderRadius: 999,
    backgroundColor: '#D4AF37',
    justifyContent: 'center',
    alignItems: 'center',
  },
  continueBtnText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
});
