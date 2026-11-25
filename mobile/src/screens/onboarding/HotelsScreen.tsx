import React, { useState } from 'react';
import {
  View,
  Text,
  SafeAreaView,
  StatusBar,
  Platform,
  StyleSheet,
  ScrollView,
  Modal,
  TextInput,
  Image,
} from 'react-native';
import { AnimatedPressable } from '../../components/common/AnimatedPressable';
import { FadeTransition } from '../../components/common/FadeTransition';

const SAMARKAND_IMG = require('../../assets/samarkand.jpg');
const TASHKENT_IMG = require('../../assets/tashkent.jpg');
const HISTORICAL_IMG = require('../../assets/historical.jpg');
const MOSQUE_IMG = require('../../assets/mosque.jpg');

const COUNTRIES = [
  'United States', 'United Kingdom', 'Germany', 'France', 'Italy', 'Spain',
  'Japan', 'South Korea', 'China', 'India', 'Turkey', 'UAE', 'Russia',
  'Kazakhstan', 'Uzbekistan', 'Canada', 'Australia', 'Netherlands', 'Switzerland',
  'Poland', 'Malaysia', 'Indonesia', 'Singapore', 'Saudi Arabia', 'Brazil',
];

const HOTELS = [
  {
    id: 'registan-plaza',
    name: 'Registan Plaza Hotel',
    city: 'Samarkand',
    pricePerNight: 75,
    desc: 'Steps from Registan Square with courtyard breakfast and airport transfer.',
    image: SAMARKAND_IMG,
  },
  {
    id: 'bibikhanum-boutique',
    name: 'Bibikhanum Boutique Hotel',
    city: 'Samarkand',
    pricePerNight: 62,
    desc: 'Traditional carved-wood rooms overlooking the Bibi-Khanym Mosque.',
    image: HISTORICAL_IMG,
  },
  {
    id: 'lotte-tashkent',
    name: 'Lotte City Hotel Tashkent',
    city: 'Tashkent',
    pricePerNight: 95,
    desc: 'Central Tashkent stay near Mustaqillik Square, metro, and Chorsu Bazaar.',
    image: TASHKENT_IMG,
  },
  {
    id: 'hyatt-tashkent',
    name: 'Hyatt Regency Tashkent',
    city: 'Tashkent',
    pricePerNight: 120,
    desc: 'Modern comfort with spa, pool, and quick access to Minor Mosque.',
    image: MOSQUE_IMG,
  },
];

interface HotelsScreenProps {
  onComplete: (data: { name: string; originCountry: string; selectedHotels: string[] }) => void;
}

export const HotelsScreen: React.FC<HotelsScreenProps> = ({ onComplete }) => {
  const [stage, setStage] = useState<'modal' | 'ready'>('modal');
  const [name, setName] = useState('');
  const [originCountry, setOriginCountry] = useState('');
  const [selectedHotels, setSelectedHotels] = useState<string[]>(['registan-plaza', 'lotte-tashkent']);

  const syneFont = Platform.select({
    web: "'Syne', 'Inter', system-ui, sans-serif",
    default: 'Syne_800ExtraBold',
  });

  const toggleHotel = (id: string) => {
    setSelectedHotels((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <SafeAreaView style={styles.safeArea}>
        <FadeTransition transitionKey="hotels" style={{ flex: 1 }}>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.header}>
              <Text style={[styles.title, { fontFamily: syneFont }]}>
                Recommended Hotels
              </Text>
              <Text style={styles.subtitle}>
                Select where you’d like to stay in Samarkand and Tashkent.
              </Text>
            </View>

            <View style={styles.list}>
              {stage === 'modal'
                ? [0, 1, 2, 3, 4].map((idx) => (
                    <View key={idx} style={styles.skeletonCard}>
                      <View style={styles.skeletonLineShort} />
                      <View style={styles.skeletonLineTitle} />
                      <View style={styles.skeletonLineBody} />
                    </View>
                  ))
                : HOTELS.map((hotel) => {
                    const isSelected = selectedHotels.includes(hotel.id);
                    return (
                      <AnimatedPressable
                        key={hotel.id}
                        onPress={() => toggleHotel(hotel.id)}
                        activeScale={0.97}
                        style={[styles.card, isSelected && styles.cardSelected]}
                      >
                        <Image source={hotel.image} style={styles.cardImage} resizeMode="cover" />
                        <View style={styles.cardBody}>
                          <View style={styles.cardTop}>
                            <Text style={styles.cityTag}>{hotel.city.toUpperCase()}</Text>
                            <Text style={styles.priceText}>~${hotel.pricePerNight}/night</Text>
                          </View>
                          <Text style={[styles.cardTitle, { fontFamily: syneFont }]}>
                            {hotel.name}
                          </Text>
                          <Text style={styles.cardDesc}>{hotel.desc}</Text>
                        </View>
                      </AnimatedPressable>
                    );
                  })}
            </View>

            {stage === 'ready' && (
              <AnimatedPressable
                onPress={() =>
                  onComplete({
                    name: name.trim(),
                    originCountry: originCountry.trim(),
                    selectedHotels,
                  })
                }
                activeScale={0.96}
                style={[styles.continueBtn, { marginTop: 24 }]}
              >
                <Text style={[styles.continueBtnText, { fontFamily: syneFont }]}>
                  Finish & Open App
                </Text>
              </AnimatedPressable>
            )}
          </ScrollView>
        </FadeTransition>
      </SafeAreaView>

      {/* Almost There Modal */}
      <Modal visible={stage === 'modal'} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={[styles.modalTitle, { fontFamily: syneFont }]}>
              Almost there!
            </Text>

            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Your name"
              placeholderTextColor="#94A3B8"
              style={styles.input}
            />

            <View style={{ position: 'relative', zIndex: 20 }}>
              <TextInput
                value={originCountry}
                onChangeText={setOriginCountry}
                placeholder="Where are you from? (e.g. Germany)"
                placeholderTextColor="#94A3B8"
                style={styles.input}
              />

              {originCountry.trim().length > 0 &&
                !COUNTRIES.some(
                  (c) => c.toLowerCase() === originCountry.trim().toLowerCase()
                ) && (
                  <View style={styles.suggestionsBox}>
                    {COUNTRIES.filter((c) =>
                      c.toLowerCase().includes(originCountry.trim().toLowerCase())
                    )
                      .slice(0, 4)
                      .map((country) => (
                        <AnimatedPressable
                          key={country}
                          onPress={() => setOriginCountry(country)}
                          activeScale={0.98}
                          style={styles.suggestionItem}
                        >
                          <Text style={styles.suggestionText}>{country}</Text>
                        </AnimatedPressable>
                      ))}
                  </View>
                )}
            </View>

            <AnimatedPressable
              onPress={() => setStage('ready')}
              disabled={!name.trim() || !originCountry.trim()}
              activeScale={0.96}
              style={[
                styles.continueBtn,
                { marginTop: 8 },
                (!name.trim() || !originCountry.trim()) && { opacity: 0.45 },
              ]}
            >
              <Text style={[styles.continueBtnText, { fontFamily: syneFont }]}>
                Continue
              </Text>
            </AnimatedPressable>

            <Text style={[styles.modalDesc, { marginTop: 4, marginBottom: 0, fontSize: 12 }]}>
              We need this data to find the best accommodations for you to stay during your trip.
            </Text>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  safeArea: { flex: 1 },
  scroll: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 56,
    paddingBottom: 36,
  },
  header: {
    alignItems: 'center',
    marginBottom: 24,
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
    color: '#64748B',
    textAlign: 'center',
    maxWidth: 300,
  },
  list: { gap: 14 },
  skeletonCard: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 20,
    padding: 18,
    gap: 10,
  },
  skeletonLineShort: {
    width: 80,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#E2E8F0',
  },
  skeletonLineTitle: {
    width: '70%',
    height: 20,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
  },
  skeletonLineBody: {
    width: '90%',
    height: 14,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
  },
  card: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 20,
    overflow: 'hidden',
  },
  cardSelected: {
    borderColor: '#D4AF37',
    backgroundColor: '#FFFBEB',
  },
  cardImage: {
    width: '100%',
    height: 140,
  },
  cardBody: {
    padding: 16,
    gap: 6,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cityTag: {
    fontSize: 11,
    fontWeight: '700',
    color: '#D4AF37',
    letterSpacing: 1,
  },
  priceText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#EF4444',
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  cardDesc: {
    fontSize: 13,
    lineHeight: 19,
    color: '#64748B',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    gap: 12,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
  },
  modalDesc: {
    fontSize: 14,
    lineHeight: 20,
    color: '#64748B',
    textAlign: 'center',
    marginBottom: 4,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 15,
    color: '#0F172A',
  },
  suggestionsBox: {
    position: 'absolute',
    top: 52,
    left: 0,
    right: 0,
    zIndex: 30,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 6,
  },
  suggestionItem: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  suggestionText: {
    fontSize: 14,
    color: '#0F172A',
    fontWeight: '500',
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
