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
} from 'react-native';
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

const NUMBERS = Array.from({ length: 30 }, (_, i) => String(i + 1));
const UNITS = ['Day', 'Week', 'Month'];

interface DurationScreenProps {
  initialDays?: number;
  onContinue: (durationDays: number) => void;
}

export const DurationScreen: React.FC<DurationScreenProps> = ({ initialDays = 5, onContinue }) => {
  const { t } = useTranslation();
  const translatedUnits = [t('duration.day'), t('duration.week'), t('duration.month')];
  const [numIdx, setNumIdx] = useState(Math.max(0, Math.min(29, initialDays - 1)));
  const [unitIdx, setUnitIdx] = useState(0); // default Day

  const syneFont = Platform.select({
    web: "'Syne', 'Inter', system-ui, sans-serif",
    default: 'Syne_800ExtraBold',
  });

  const handleContinue = () => {
    const count = numIdx + 1;
    const unit = UNITS[unitIdx];
    const rawDays = unit === 'Week' ? count * 7 : unit === 'Month' ? count * 30 : count;
    onContinue(Math.max(1, Math.min(30, rawDays)));
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />
      <SafeAreaView style={styles.safeArea}>
        <FadeTransition transitionKey="duration" style={{ flex: 1 }}>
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
                {t('duration.title')}
              </Text>
              <Text style={styles.subtitle}>
                {t('duration.subtitle')}
              </Text>
            </View>

            {/* Center: 2 Side-by-Side 3D Cylinder Pickers */}
            <View style={styles.wheelsRow}>
              <WheelColumn
                items={NUMBERS}
                selectedIndex={numIdx}
                onSelectIndex={setNumIdx}
                width={110}
                syneFont={syneFont}
              />
              <WheelColumn
                items={translatedUnits}
                selectedIndex={unitIdx}
                onSelectIndex={setUnitIdx}
                width={150}
                syneFont={syneFont}
              />
            </View>

            {/* Bottom: Continue Button */}
            <View style={{ alignItems: 'center', width: '100%' }}>
              <AnimatedPressable
                onPress={handleContinue}
                activeScale={0.96}
                style={styles.continueBtn}
              >
                <Text style={[styles.continueBtnText, { fontFamily: syneFont }]}>
                  {t('common.continue')}
                </Text>
              </AnimatedPressable>
            </View>
          </View>
        </FadeTransition>
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  safeArea: { flex: 1 },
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
    gap: 16,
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
    fontSize: 28,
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
});
