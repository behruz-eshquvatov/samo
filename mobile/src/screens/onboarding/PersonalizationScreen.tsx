import React, { useState } from 'react';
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
} from 'react-native';
import { AnimatedPressable } from '../../components/common/AnimatedPressable';

const { width } = Dimensions.get('window');
const CARD_WIDTH = (Math.min(width, 480) - 48 - 10) / 2;

interface PersonalizationItem {
  id: string;
  label: string;
  color: string;
  image: string;
}

const CATEGORIES: PersonalizationItem[] = [
  {
    id: 'historical',
    label: 'Historical',
    color: '#1E293B',
    image: 'https://images.unsplash.com/photo-1596484552834-6a58f850e0a1?auto=format&fit=crop&w=500&q=75',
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
    image: 'https://images.unsplash.com/photo-1548013146-72479768bada?auto=format&fit=crop&w=500&q=75',
  },
  {
    id: 'food',
    label: 'Chaikhanas & Plov',
    color: '#7C2D12',
    image: 'https://images.unsplash.com/photo-1504674900247-0877df9cc836?auto=format&fit=crop&w=500&q=75',
  },
  {
    id: 'bazaars',
    label: 'Ancient Bazaars',
    color: '#4C1D95',
    image: 'https://images.unsplash.com/photo-1533900298318-6b8da08a523e?auto=format&fit=crop&w=500&q=75',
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
    image: 'https://images.unsplash.com/photo-1564769625905-50e93615e769?auto=format&fit=crop&w=500&q=75',
  },
  {
    id: 'fortresses',
    label: 'Fortresses',
    color: '#3F3F46',
    image: 'https://images.unsplash.com/photo-1590073242678-70ee3fc28e8e?auto=format&fit=crop&w=500&q=75',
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
  {
    id: 'observatories',
    label: 'Observatories',
    color: '#0C4A6E',
    image: 'https://images.unsplash.com/photo-1507413245164-6160d8298b31?auto=format&fit=crop&w=500&q=75',
  },
];

const CITIES: PersonalizationItem[] = [
  {
    id: 'Samarkand',
    label: 'Samarkand',
    color: '#0369A1',
    image: 'https://images.unsplash.com/photo-1596484552834-6a58f850e0a1?auto=format&fit=crop&w=500&q=75',
  },
  {
    id: 'Bukhara',
    label: 'Bukhara',
    color: '#92400E',
    image: 'https://images.unsplash.com/photo-1580674285054-bed31e145f59?auto=format&fit=crop&w=500&q=75',
  },
  {
    id: 'Tashkent',
    label: 'Tashkent',
    color: '#334155',
    image: 'https://images.unsplash.com/photo-1513635269975-59663e0ac1ad?auto=format&fit=crop&w=500&q=75',
  },
  {
    id: 'Khiva',
    label: 'Khiva',
    color: '#B45309',
    image: 'https://images.unsplash.com/photo-1548013146-72479768bada?auto=format&fit=crop&w=500&q=75',
  },
  {
    id: 'Shahrisabz',
    label: 'Shahrisabz',
    color: '#15803D',
    image: 'https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=500&q=75',
  },
  {
    id: 'Fergana',
    label: 'Fergana',
    color: '#0F766E',
    image: 'https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=500&q=75',
  },
];

interface PersonalizationScreenProps {
  onContinue: (selected: {
    categories: string[];
    places: string[];
    cities: string[];
  }) => void;
}

export const PersonalizationScreen: React.FC<PersonalizationScreenProps> = ({
  onContinue,
}) => {
  const [selectedCategories, setSelectedCategories] = useState<string[]>(['historical']);
  const [selectedPlaces, setSelectedPlaces] = useState<string[]>(['museums']);
  const [selectedCities, setSelectedCities] = useState<string[]>(['Samarkand', 'Bukhara']);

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
              source={{ uri: item.image }}
              style={styles.cardBg}
              imageStyle={{ borderRadius: 16 }}
              resizeMode="cover"
            >
              <View style={styles.cardOverlay} />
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
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {/* Header: Logo + Title + Description */}
          <View style={styles.header}>
            <Text style={[styles.brandText, { fontFamily: syneFont }]}>Samo</Text>
            <View style={styles.divider} />
            <Text style={[styles.title, { fontFamily: syneFont }]}>
              Personalize Your Trip
            </Text>
            <Text style={styles.subtitle}>
              Pick your favorite themes, places, and cities across Uzbekistan.
            </Text>
          </View>

          {/* Section 1: Categories */}
          <Text style={[styles.sectionTitle, { fontFamily: interFont }]}>
            Categories for you
          </Text>
          {renderGrid(CATEGORIES, selectedCategories, setSelectedCategories)}

          {/* Section 2: Places to Add */}
          <Text style={[styles.sectionTitle, { fontFamily: interFont }]}>
            Places to visit
          </Text>
          {renderGrid(PLACES, selectedPlaces, setSelectedPlaces)}

          {/* Section 3: Cities to Include */}
          <Text style={[styles.sectionTitle, { fontFamily: interFont }]}>
            Cities to include
          </Text>
          {renderGrid(CITIES, selectedCities, setSelectedCities)}

          {/* Bottom Continue Button (scrolls at the very bottom) */}
          <View style={styles.footer}>
            <AnimatedPressable
              onPress={() =>
                onContinue({
                  categories: selectedCategories,
                  places: selectedPlaces,
                  cities: selectedCities,
                })
              }
              activeScale={0.96}
              style={styles.continueBtn}
            >
              <Text style={[styles.continueBtnText, { fontFamily: syneFont }]}>
                Continue
              </Text>
            </AnimatedPressable>
          </View>
        </ScrollView>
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
    paddingTop: 32,
    paddingBottom: 24,
  },
  header: {
    alignItems: 'center',
    marginBottom: 16,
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
    marginTop: 20,
    marginBottom: 10,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  card: {
    width: CARD_WIDTH,
    height: 92,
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
    ...StyleSheet.absoluteFillObject,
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
