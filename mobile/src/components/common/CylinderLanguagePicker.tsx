import React, { useRef, useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  PanResponder,
  Animated,
  TouchableOpacity,
  Dimensions,
  Platform,
} from 'react-native';
import * as Haptics from 'expo-haptics';

export interface LanguageItem {
  code: string;
  name: string;
  enName: string;
  greeting?: string;
}

interface CylinderLanguagePickerProps {
  languages: LanguageItem[];
  selectedCode: string;
  onSelectLanguage: (code: string) => void;
  accentColor?: string;
  isDark?: boolean;
}

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const ITEM_HEIGHT = 76;
const DRUM_HEIGHT = 340;
const RADIUS = 155;

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

function shortestDelta(targetIdx: number, currentPos: number, count: number): number {
  let d = mod(targetIdx - currentPos, count);
  if (d > count / 2) {
    d -= count;
  }
  return d;
}

export const CylinderLanguagePicker: React.FC<CylinderLanguagePickerProps> = ({
  languages,
  selectedCode,
  onSelectLanguage,
  accentColor = '#09090B',
  isDark = false,
}) => {
  const count = languages.length;
  const initialIndex = Math.max(
    0,
    languages.findIndex((l) => l.code === selectedCode)
  );

  // Animated floating position
  const scrollPosAnim = useRef(new Animated.Value(initialIndex)).current;
  const currentPosRef = useRef(initialIndex);
  const lastDetentRef = useRef(initialIndex);
  const dragStartYRef = useRef(0);
  const dragStartPosRef = useRef(0);
  const lastDragYRef = useRef(0);
  const lastDragTimeRef = useRef(0);
  const dragVelocityYRef = useRef(0);

  const [, setRerender] = useState(0);

  // In web preview, ensure Unbounded and Syne Google Fonts with full Cyrillic support are injected
  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const id = 'samo-cylinder-fonts';
      if (!document.getElementById(id)) {
        const link = document.createElement('link');
        link.id = id;
        link.rel = 'stylesheet';
        link.href =
          'https://fonts.googleapis.com/css2?family=Unbounded:wght@700;800;900&family=Syne:wght@700;800&family=Inter:wght@400;500;600;700;800&display=swap';
        document.head.appendChild(link);
      }
    }
  }, []);

  useEffect(() => {
    const listenerId = scrollPosAnim.addListener(({ value }) => {
      currentPosRef.current = value;
      const nearestDetent = mod(Math.round(value), count);
      if (nearestDetent !== lastDetentRef.current) {
        lastDetentRef.current = nearestDetent;
        Haptics.selectionAsync().catch(() => {});
        onSelectLanguage(languages[nearestDetent].code);
      }
      setRerender((r) => r + 1);
    });

    return () => {
      scrollPosAnim.removeListener(listenerId);
    };
  }, [count, languages, onSelectLanguage, scrollPosAnim]);

  // Handle external selection change
  useEffect(() => {
    const currentActive = mod(Math.round(currentPosRef.current), count);
    const targetIdx = languages.findIndex((l) => l.code === selectedCode);
    if (targetIdx !== -1 && targetIdx !== currentActive) {
      const delta = shortestDelta(targetIdx, currentPosRef.current, count);
      animateToPos(currentPosRef.current + delta);
    }
  }, [selectedCode, count, languages]);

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
      onMoveShouldSetPanResponder: (_, gestureState) => Math.abs(gestureState.dy) > 4,
      onPanResponderGrant: (evt) => {
        scrollPosAnim.stopAnimation((value) => {
          currentPosRef.current = value;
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
        const dy = pageY - lastDragYRef.current;

        dragVelocityYRef.current = (dy / dt) * 1000;
        lastDragYRef.current = pageY;
        lastDragTimeRef.current = now;

        const totalDy = pageY - dragStartYRef.current;
        // Sensitivity: 75px drag = 1 item slot
        const deltaPos = -totalDy / 75;
        scrollPosAnim.setValue(dragStartPosRef.current + deltaPos);
      },
      onPanResponderRelease: () => {
        const vel = -dragVelocityYRef.current / 75; // items per second
        let target = currentPosRef.current + vel * 0.22;
        target = Math.round(target);
        animateToPos(target, vel);
      },
      onPanResponderTerminate: () => {
        animateToPos(Math.round(currentPosRef.current));
      },
    })
  ).current;

  const currentFloatingPos = currentPosRef.current;
  const activeIndex = mod(Math.round(currentFloatingPos), count);

  return (
    <View style={styles.container}>
      {/* Drum Container */}
      <View style={styles.wheelWrapper} {...panResponder.panHandlers}>
        {/* Cylinder Items */}
        <View style={styles.cylinderScene}>
          {languages.map((lang, idx) => {
            const rawOffset = mod(idx - currentFloatingPos + count / 2, count) - count / 2;
            const absOffset = Math.abs(rawOffset);

            // Only render 5 visible items (center, ±1, ±2)
            if (absOffset > 2.4) return null;

            // 3D Angle in radians (32 deg per slot so ±2 at 64 deg are still clearly visible)
            const angleDeg = rawOffset * 32;
            const angleRad = (angleDeg * Math.PI) / 180;

            // 3D cylindrical projection with real rotateX perspective
            const translateY = Math.sin(angleRad) * RADIUS;
            const cosVal = Math.cos(angleRad);
            const scale = Math.max(0.72, 0.75 + 0.25 * cosVal);
            const opacity = Math.max(0, Math.pow(Math.max(0, cosVal), 1.4));

            const isCenter = absOffset < 0.35;
            const isAboveCenter = Math.abs(rawOffset + 1) < 0.35;
            const fontName = Platform.select({
              web: "'Syne', 'Inter', system-ui, sans-serif",
              default: 'Syne_800ExtraBold',
            });

            return (
              <TouchableOpacity
                key={lang.code}
                activeOpacity={0.85}
                onPress={() => {
                  const delta = shortestDelta(idx, currentPosRef.current, count);
                  animateToPos(currentPosRef.current + delta);
                }}
                style={[
                  styles.langItem,
                  {
                    borderBottomWidth: 1,
                    borderBottomColor:
                      isCenter || isAboveCenter
                        ? (isDark ? 'rgba(255, 255, 255, 0.45)' : '#334155')
                        : (isDark ? 'rgba(255, 255, 255, 0.1)' : '#E2E8F0'),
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
                    styles.langName,
                    {
                      fontFamily: fontName,
                      color: isCenter
                        ? (isDark ? '#FFFFFF' : '#0F172A')
                        : (isDark ? '#64748B' : '#64748B'),
                      fontWeight: isCenter ? '800' : '600',
                    },
                  ]}
                  numberOfLines={1}
                >
                  {lang.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    paddingVertical: 12,
  },
  topHint: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1.4,
    fontFamily: 'Inter_600SemiBold',
    marginBottom: 10,
    textTransform: 'uppercase',
  },
  wheelWrapper: {
    width: Platform.OS === 'web' ? '100%' : Math.min(SCREEN_WIDTH - 32, 420),
    height: DRUM_HEIGHT,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  fadeOverlayTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 48,
    zIndex: 20,
  },
  fadeOverlayBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 48,
    zIndex: 20,
  },
  centerGuide: {
    position: 'absolute',
    width: '92%',
    height: ITEM_HEIGHT,
    borderTopWidth: 1.5,
    borderBottomWidth: 1.5,
    zIndex: 5,
  },
  cylinderScene: {
    width: '100%',
    height: ITEM_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  langItem: {
    position: 'absolute',
    height: ITEM_HEIGHT,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  langName: {
    fontSize: 34,
    letterSpacing: -1,
  },
  langCodeBadge: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  langCodeText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
    letterSpacing: 0.8,
  },
  selectedReadout: {
    marginTop: 14,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readoutText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    letterSpacing: 0.2,
  },
  readoutBold: {
    fontFamily: 'Inter_600SemiBold',
    fontWeight: '700',
  },
  quickControls: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  pillBtn: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 7,
  },
  pillBtnText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
  },
});
