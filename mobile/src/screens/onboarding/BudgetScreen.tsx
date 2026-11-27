import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  SafeAreaView,
  StatusBar,
  Platform,
  StyleSheet,
  PanResponder,
  Animated,
  TouchableOpacity,
  Modal,
  TextInput,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { AnimatedPressable } from '../../components/common/AnimatedPressable';
import { FadeTransition } from '../../components/common/FadeTransition';
import { useTranslation } from '../../i18n/translations';

interface WheelColumnProps {
  items: string[];
  selectedIndex: number;
  onSelectIndex: (idx: number) => void;
  width: number;
  syneFont?: string;
}

const ITEM_HEIGHT = 64;
const DRUM_HEIGHT = 250;
const RADIUS = 115;

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

function shortestDelta(targetIdx: number, currentPos: number, count: number): number {
  let d = mod(targetIdx - currentPos, count);
  if (d > count / 2) d -= count;
  return d;
}

const WheelColumn: React.FC<WheelColumnProps> = ({
  items,
  selectedIndex,
  onSelectIndex,
  width,
  syneFont,
}) => {
  const count = items.length;
  const scrollPosAnim = useRef(new Animated.Value(selectedIndex)).current;
  const currentPosRef = useRef(selectedIndex);
  const lastDetentRef = useRef(selectedIndex);
  const dragStartYRef = useRef(0);
  const dragStartPosRef = useRef(0);
  const lastDragYRef = useRef(0);
  const lastDragTimeRef = useRef(0);
  const dragVelocityYRef = useRef(0);
  const [, setTick] = useState(0);

  React.useEffect(() => {
    const id = scrollPosAnim.addListener(({ value }) => {
      currentPosRef.current = value;
      const nearest = mod(Math.round(value), count);
      if (nearest !== lastDetentRef.current) {
        lastDetentRef.current = nearest;
        Haptics.selectionAsync().catch(() => {});
        onSelectIndex(nearest);
      }
      setTick((t) => t + 1);
    });
    return () => scrollPosAnim.removeListener(id);
  }, [count, onSelectIndex, scrollPosAnim]);

  const animateToPos = (toValue: number, velocity: number = 0) => {
    Animated.spring(scrollPosAnim, {
      toValue,
      velocity: velocity * 0.05,
      friction: 9,
      tension: 65,
      useNativeDriver: false,
    }).start();
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dy) > 4,
      onPanResponderGrant: (evt) => {
        scrollPosAnim.stopAnimation((val) => {
          currentPosRef.current = val;
        });
        const pageY = evt.nativeEvent.pageY;
        dragStartYRef.current = pageY;
        lastDragYRef.current = pageY;
        dragStartPosRef.current = currentPosRef.current;
        lastDragTimeRef.current = Date.now();
        dragVelocityYRef.current = 0;
      },
      onPanResponderMove: (evt) => {
        const pageY = evt.nativeEvent.pageY;
        const now = Date.now();
        const dt = Math.max(1, now - lastDragTimeRef.current);
        dragVelocityYRef.current = ((pageY - lastDragYRef.current) / dt) * 1000;
        lastDragYRef.current = pageY;
        lastDragTimeRef.current = now;
        const deltaPos = -(pageY - dragStartYRef.current) / 60;
        scrollPosAnim.setValue(dragStartPosRef.current + deltaPos);
      },
      onPanResponderRelease: () => {
        const vel = -dragVelocityYRef.current / 60;
        const target = Math.round(currentPosRef.current + vel * 0.2);
        animateToPos(target, vel);
      },
      onPanResponderTerminate: () => {
        animateToPos(Math.round(currentPosRef.current));
      },
    })
  ).current;

  const floatingPos = currentPosRef.current;

  return (
    <View style={[styles.wheelWrapper, { width }]} {...panResponder.panHandlers}>
      <View style={styles.cylinderScene}>
        {items.map((label, idx) => {
          const rawOffset = mod(idx - floatingPos + count / 2, count) - count / 2;
          const absOffset = Math.abs(rawOffset);
          if (absOffset > 2.4) return null;

          const angleDeg = rawOffset * 32;
          const angleRad = (angleDeg * Math.PI) / 180;
          const translateY = Math.sin(angleRad) * RADIUS;
          const cosVal = Math.cos(angleRad);
          const scale = Math.max(0.72, 0.75 + 0.25 * cosVal);
          const opacity = Math.max(0, Math.pow(Math.max(0, cosVal), 1.4));
          const isCenter = absOffset < 0.35;
          const isAboveCenter = Math.abs(rawOffset + 1) < 0.35;

          return (
            <TouchableOpacity
              key={`${label}-${idx}`}
              activeOpacity={0.85}
              onPress={() => {
                const delta = shortestDelta(idx, currentPosRef.current, count);
                animateToPos(currentPosRef.current + delta);
              }}
              style={[
                styles.wheelItem,
                {
                  borderBottomWidth: 1,
                  borderBottomColor: isCenter || isAboveCenter ? '#334155' : '#E2E8F0',
                  transform: [
                    { perspective: 900 },
                    { translateY },
                    { rotateX: `${-angleDeg}deg` },
                    { scale },
                  ],
                  opacity,
                  zIndex: Math.round(cosVal * 100),
                },
              ]}
            >
              <Text
                style={[
                  styles.wheelText,
                  {
                    fontFamily: syneFont,
                    color: isCenter ? '#0F172A' : '#64748B',
                    fontWeight: isCenter ? '800' : '600',
                  },
                ]}
                numberOfLines={1}
              >
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const NUMBERS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
const SCALES = ['0', '00', '000', '0 000', '00 000', '000 000'];
const CURRENCIES = ['USD', 'EUR', 'UZS'];

interface BudgetScreenProps {
  initialPreferences?: {
    totalBudget: number;
    budgetCurrency: string;
    userName?: string;
    originCountry: string;
  };
  onComplete: (data: {
    totalBudget: number;
    currency: string;
    name: string;
    originCountry: string;
  }) => void;
}

export const BudgetScreen: React.FC<BudgetScreenProps> = ({ initialPreferences, onComplete }) => {
  const { t } = useTranslation();
  const initialBudget = initialPreferences?.totalBudget ?? 50;
  const initialScale = Math.max(0, SCALES.findIndex((_, index) =>
    NUMBERS.includes(String(initialBudget / 10 ** (index + 1)))
  ));
  const [numIdx, setNumIdx] = useState(() => {
    const index = NUMBERS.indexOf(String(initialBudget / 10 ** (initialScale + 1)));
    return index < 0 ? 4 : index;
  });
  const [scaleIdx, setScaleIdx] = useState(initialScale);
  const [currIdx, setCurrIdx] = useState(() => Math.max(0, CURRENCIES.indexOf(initialPreferences?.budgetCurrency ?? 'USD')));
  const [modalVisible, setModalVisible] = useState(false);
  const [name, setName] = useState(initialPreferences?.userName ?? '');
  const [originCountry, setOriginCountry] = useState(initialPreferences?.originCountry ?? '');

  const syneFont = Platform.select({
    web: "'Syne', 'Inter', system-ui, sans-serif",
    default: 'Syne_800ExtraBold',
  });

  const handleFinish = () => {
    const base = numIdx + 1;
    const scale = SCALES[scaleIdx];
    const mult = Math.pow(10, scale.replace(/\s/g, '').length);
    onComplete({
      totalBudget: base * mult,
      currency: CURRENCIES[currIdx],
      name: name.trim(),
      originCountry: originCountry.trim(),
    });
    setModalVisible(false);
  };

  const liveAmount = (numIdx + 1) * Math.pow(10, SCALES[scaleIdx].replace(/\s/g, '').length);
  const liveCurrency = CURRENCIES[currIdx];
  const approxUsd =
    liveCurrency === 'EUR'
      ? Math.round(liveAmount * 1.08)
      : liveCurrency === 'UZS'
      ? Math.max(1, Math.round(liveAmount / 12850))
      : liveAmount;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <SafeAreaView style={styles.safeArea}>
        <FadeTransition transitionKey="budget" style={{ flex: 1 }}>
          <View style={styles.inner}>
            {/* Top: Samo + Light Line + Title + Subtitle */}
            <View style={{ alignItems: 'center' }}>
              <Text style={[styles.brandText, { fontFamily: syneFont }]}>Samo</Text>
              <View style={styles.divider} />
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[styles.title, { fontFamily: syneFont }]}
              >
                {t('budget.title')}
              </Text>
              <Text style={styles.subtitle}>
                {t('budget.subtitle')}
              </Text>
              <View
                style={{
                  marginTop: 14,
                  paddingHorizontal: 14,
                  paddingVertical: 6,
                  borderRadius: 999,
                  backgroundColor: '#F8FAFC',
                  borderWidth: 1,
                  borderColor: '#E2E8F0',
                }}
              >
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#0F172A' }}>
                  {liveAmount.toLocaleString('en-US')} {liveCurrency}
                  {liveCurrency !== 'USD' ? `  (≈ $${approxUsd} USD)` : ''}
                </Text>
              </View>
            </View>

            {/* Center: 3 Side-by-Side 3D Cylinder Pickers */}
            <View style={styles.wheelsRow}>
              <WheelColumn
                items={NUMBERS}
                selectedIndex={numIdx}
                onSelectIndex={setNumIdx}
                width={56}
                syneFont={syneFont}
              />
              <WheelColumn
                items={SCALES}
                selectedIndex={scaleIdx}
                onSelectIndex={setScaleIdx}
                width={165}
                syneFont={syneFont}
              />
              <WheelColumn
                items={CURRENCIES}
                selectedIndex={currIdx}
                onSelectIndex={setCurrIdx}
                width={78}
                syneFont={syneFont}
              />
            </View>

            {/* Bottom: Generate Trip Button */}
            <View style={{ alignItems: 'center', width: '100%' }}>
              <AnimatedPressable
                onPress={handleFinish}
                activeScale={0.96}
                style={[styles.continueBtn, { flexDirection: 'row', gap: 8 }]}
              >
                <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                  <Path
                    d="M12 2C12.4 7.4 16.6 11.6 22 12C16.6 12.4 12.4 16.6 12 22C11.6 16.6 7.4 12.4 2 12C7.4 11.6 11.6 7.4 12 2Z"
                    fill="#0F172A"
                  />
                </Svg>
                <Text style={[styles.continueBtnText, { fontFamily: syneFont }]}>
                  Generate Trip
                </Text>
              </AnimatedPressable>
            </View>
          </View>
        </FadeTransition>
      </SafeAreaView>

      {/* Almost There Modal */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={[styles.modalTitle, { fontFamily: syneFont }]}>
              Almost there!
            </Text>
            <Text style={styles.modalDesc}>
              We need this data to find the best accommodations for you to stay during your trip.
            </Text>

            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Your name"
              placeholderTextColor="#94A3B8"
              style={styles.input}
            />

            <TextInput
              value={originCountry}
              onChangeText={setOriginCountry}
              placeholder="Where are you from? (e.g. Germany)"
              placeholderTextColor="#94A3B8"
              style={styles.input}
            />

            <AnimatedPressable
              onPress={handleFinish}
              disabled={!name.trim() || !originCountry.trim()}
              activeScale={0.96}
              style={[
                styles.continueBtn,
                { marginTop: 8 },
                (!name.trim() || !originCountry.trim()) && { opacity: 0.45 },
              ]}
            >
              <Text style={[styles.continueBtnText, { fontFamily: syneFont }]}>
                {t('common.continue')}
              </Text>
            </AnimatedPressable>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  safeArea: { flex: 1 },
  inner: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 20,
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
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: '#64748B',
    textAlign: 'center',
    maxWidth: 300,
  },
  wheelsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  wheelWrapper: {
    height: DRUM_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  cylinderScene: {
    width: '100%',
    height: ITEM_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  wheelItem: {
    position: 'absolute',
    height: ITEM_HEIGHT,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  wheelText: {
    fontSize: 19,
    letterSpacing: -0.5,
  },
  continueBtn: {
    width: '100%',
    height: 56,
    borderRadius: 999,
    backgroundColor: '#D4AF37',
    justifyContent: 'center',
    alignItems: 'center',
  },
  continueBtnText: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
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
});
