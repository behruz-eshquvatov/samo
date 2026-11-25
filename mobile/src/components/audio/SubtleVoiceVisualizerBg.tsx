import React, { useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  Dimensions,
  Animated,
  Easing,
  StyleProp,
  ViewStyle,
} from 'react-native';
import Svg, {
  Path,
  Circle,
  Defs,
  LinearGradient,
  Stop,
  G,
  Line,
  Rect,
} from 'react-native-svg';

const { width, height } = Dimensions.get('window');

export interface SubtleVoiceVisualizerBgProps {
  mode?: 'speaking' | 'listening' | 'wake_word' | 'idle';
  centerOffsetY?: number; // Distance from top for the mascot sonic center (default: ~170)
  style?: StyleProp<ViewStyle>;
}

export const SubtleVoiceVisualizerBg: React.FC<SubtleVoiceVisualizerBgProps> = ({
  mode = 'speaking',
  centerOffsetY = 175,
  style,
}) => {
  // Sonic Ripple Rings (expanding from mascot)
  const ring1Scale = useRef(new Animated.Value(0.85)).current;
  const ring1Opacity = useRef(new Animated.Value(0.3)).current;

  const ring2Scale = useRef(new Animated.Value(0.75)).current;
  const ring2Opacity = useRef(new Animated.Value(0.22)).current;

  const ring3Scale = useRef(new Animated.Value(0.65)).current;
  const ring3Opacity = useRef(new Animated.Value(0.15)).current;

  // Wave undulations (vertical breathing of audio ribbons)
  const wave1Y = useRef(new Animated.Value(0)).current;
  const wave2Y = useRef(new Animated.Value(0)).current;
  const wave3Y = useRef(new Animated.Value(0)).current;

  // Astrolabe slow rotation
  const astrolabeRotate = useRef(new Animated.Value(0)).current;

  // Ambient sound spectrum bars breathing
  const spectrumBreath = useRef(new Animated.Value(0.8)).current;

  // Glow pulse for star nodes
  const starGlow = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    // 1. Sonic Ripple Loop 1
    const animRing1 = Animated.loop(
      Animated.parallel([
        Animated.timing(ring1Scale, {
          toValue: 1.5,
          duration: mode === 'listening' ? 2200 : 3000,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.sequence([
          Animated.timing(ring1Opacity, {
            toValue: 0.5,
            duration: 700,
            easing: Easing.linear,
            useNativeDriver: true,
          }),
          Animated.timing(ring1Opacity, {
            toValue: 0,
            duration: mode === 'listening' ? 1500 : 2300,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
        ]),
      ])
    );

    // 2. Sonic Ripple Loop 2 (Staggered)
    const animRing2 = Animated.loop(
      Animated.sequence([
        Animated.delay(700),
        Animated.parallel([
          Animated.timing(ring2Scale, {
            toValue: 1.6,
            duration: mode === 'listening' ? 2400 : 3200,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.sequence([
            Animated.timing(ring2Opacity, {
              toValue: 0.4,
              duration: 800,
              easing: Easing.linear,
              useNativeDriver: true,
            }),
            Animated.timing(ring2Opacity, {
              toValue: 0,
              duration: mode === 'listening' ? 1600 : 2400,
              easing: Easing.out(Easing.quad),
              useNativeDriver: true,
            }),
          ]),
        ]),
      ])
    );

    // 3. Sonic Ripple Loop 3 (Staggered further)
    const animRing3 = Animated.loop(
      Animated.sequence([
        Animated.delay(1400),
        Animated.parallel([
          Animated.timing(ring3Scale, {
            toValue: 1.7,
            duration: mode === 'listening' ? 2600 : 3400,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.sequence([
            Animated.timing(ring3Opacity, {
              toValue: 0.3,
              duration: 900,
              easing: Easing.linear,
              useNativeDriver: true,
            }),
            Animated.timing(ring3Opacity, {
              toValue: 0,
              duration: mode === 'listening' ? 1700 : 2500,
              easing: Easing.out(Easing.quad),
              useNativeDriver: true,
            }),
          ]),
        ]),
      ])
    );

    // 4. Wave 1 undulation (Harmonic sine sway)
    const animWave1 = Animated.loop(
      Animated.sequence([
        Animated.timing(wave1Y, {
          toValue: 12,
          duration: 2200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(wave1Y, {
          toValue: -12,
          duration: 2200,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    // 5. Wave 2 undulation
    const animWave2 = Animated.loop(
      Animated.sequence([
        Animated.timing(wave2Y, {
          toValue: -16,
          duration: 2900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(wave2Y, {
          toValue: 16,
          duration: 2900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    // 6. Wave 3 undulation
    const animWave3 = Animated.loop(
      Animated.sequence([
        Animated.timing(wave3Y, {
          toValue: 10,
          duration: 3600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(wave3Y, {
          toValue: -10,
          duration: 3600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    // 7. Slow Celestial Rotation
    const animRotate = Animated.loop(
      Animated.timing(astrolabeRotate, {
        toValue: 1,
        duration: 38000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    // 8. Spectrum breathing
    const animSpectrum = Animated.loop(
      Animated.sequence([
        Animated.timing(spectrumBreath, {
          toValue: 1.35,
          duration: mode === 'listening' ? 1100 : 1700,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(spectrumBreath, {
          toValue: 0.75,
          duration: mode === 'listening' ? 1100 : 1700,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    // 9. Star node glow pulse
    const animStar = Animated.loop(
      Animated.sequence([
        Animated.timing(starGlow, {
          toValue: 0.85,
          duration: 1500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(starGlow, {
          toValue: 0.25,
          duration: 1500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    animRing1.start();
    animRing2.start();
    animRing3.start();
    animWave1.start();
    animWave2.start();
    animWave3.start();
    animRotate.start();
    animSpectrum.start();
    animStar.start();

    return () => {
      animRing1.stop();
      animRing2.stop();
      animRing3.stop();
      animWave1.stop();
      animWave2.stop();
      animWave3.stop();
      animRotate.stop();
      animSpectrum.stop();
      animStar.stop();
    };
  }, [mode]);

  const rotationInterpolate = astrolabeRotate.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  // Color schemes based on mode:
  // - Speaking (Samo speaking to user): Warm Bukhara gold (#D4A66B) and celestial turquoise (#06B6D4)
  // - Listening (Microphone active): Vibrant cyan/teal (#06B6D4) and emerald ripple (#10B981)
  // - Wake word: Cyan radar beacon (#38BDF8)
  const isSpeaking = mode === 'speaking';
  const isListening = mode === 'listening';

  const primaryGlow = isSpeaking ? '#D4A66B' : isListening ? '#06B6D4' : '#38BDF8';
  const secondaryGlow = isSpeaking ? '#38BDF8' : isListening ? '#10B981' : '#818CF8';
  const tertiaryGlow = isSpeaking ? '#F59E0B' : isListening ? '#0891B2' : '#60A5FA';

  return (
    <View style={[styles.container, style]} pointerEvents="none">
      {/* ============================================================== */}
      {/* LAYER 1: CELESTIAL ASTROLABE ROTATING RAYS & SONIC RIPPLES      */}
      {/* ============================================================== */}
      <View style={[styles.centerOrigin, { top: centerOffsetY }]}>
        {/* Animated Sonic Ripple 1 */}
        <Animated.View
          style={[
            styles.sonicRing,
            {
              borderColor: primaryGlow,
              transform: [{ scale: ring1Scale }],
              opacity: ring1Opacity,
            },
          ]}
        />

        {/* Animated Sonic Ripple 2 */}
        <Animated.View
          style={[
            styles.sonicRing,
            styles.sonicRing2,
            {
              borderColor: secondaryGlow,
              transform: [{ scale: ring2Scale }],
              opacity: ring2Opacity,
            },
          ]}
        />

        {/* Animated Sonic Ripple 3 */}
        <Animated.View
          style={[
            styles.sonicRing,
            styles.sonicRing3,
            {
              borderColor: tertiaryGlow,
              transform: [{ scale: ring3Scale }],
              opacity: ring3Opacity,
            },
          ]}
        />

        {/* Slow Rotating Celestial Orbit Coordinates */}
        <Animated.View
          style={[
            styles.astrolabeWrapper,
            {
              transform: [{ rotate: rotationInterpolate }],
            },
          ]}
        >
          <Svg width="360" height="360" viewBox="0 0 360 360">
            <Circle
              cx="180"
              cy="180"
              r="135"
              stroke={primaryGlow}
              strokeWidth="1"
              strokeDasharray="4,10"
              opacity="0.22"
            />
            <Circle
              cx="180"
              cy="180"
              r="170"
              stroke={secondaryGlow}
              strokeWidth="0.8"
              strokeDasharray="2,14"
              opacity="0.18"
            />
            {/* 8 Radial Astrolabe Navigation Marks */}
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
              const rad = (deg * Math.PI) / 180;
              const x1 = 180 + Math.cos(rad) * 125;
              const y1 = 180 + Math.sin(rad) * 125;
              const x2 = 180 + Math.cos(rad) * 145;
              const y2 = 180 + Math.sin(rad) * 145;
              return (
                <Line
                  key={deg}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={secondaryGlow}
                  strokeWidth="1.2"
                  opacity="0.3"
                />
              );
            })}
          </Svg>
        </Animated.View>
      </View>

      {/* ============================================================== */}
      {/* LAYER 2: AMBIENT VERTICAL SOUND SPECTRUM BEAMS (BACKGROUND)    */}
      {/* ============================================================== */}
      <Animated.View
        style={[
          styles.spectrumContainer,
          {
            transform: [{ scaleY: spectrumBreath }],
          },
        ]}
      >
        <Svg width={width} height="120" viewBox={`0 0 ${width} 120`}>
          <Defs>
            <LinearGradient id="beamGrad" x1="0" y1="1" x2="0" y2="0">
              <Stop offset="0%" stopColor={primaryGlow} stopOpacity="0" />
              <Stop offset="60%" stopColor={primaryGlow} stopOpacity="0.15" />
              <Stop offset="100%" stopColor={secondaryGlow} stopOpacity="0" />
            </LinearGradient>
          </Defs>
          {Array.from({ length: 24 }).map((_, i) => {
            const barW = 3;
            const spacing = width / 24;
            const x = i * spacing + spacing / 2;
            // Gaussian harmonic curve around center
            const distFromCenter = Math.abs(i - 11.5) / 11.5;
            const barH = 30 + Math.cos(distFromCenter * Math.PI * 0.9) * 60;
            const y = 60 - barH / 2;
            return (
              <Rect
                key={i}
                x={x}
                y={y}
                width={barW}
                height={Math.max(0, barH)}
                rx={1.5}
                fill="url(#beamGrad)"
                opacity={0.35 + (1 - distFromCenter) * 0.45}
              />
            );
          })}
        </Svg>
      </Animated.View>

      {/* ============================================================== */}
      {/* LAYER 3: UNDULATING SILK ROAD HARMONIC AUDIO RIBBONS           */}
      {/* ============================================================== */}
      <View style={styles.wavesAbsoluteContainer}>
        {/* Wave Ribbon 1 (Lower Resonant Frequency) */}
        <Animated.View
          style={[
            StyleSheet.absoluteFillObject,
            {
              transform: [{ translateY: wave1Y }],
            },
          ]}
        >
          <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
            <Defs>
              <LinearGradient id="wave1Grad" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0%" stopColor={primaryGlow} stopOpacity="0.04" />
                <Stop offset="30%" stopColor={primaryGlow} stopOpacity="0.38" />
                <Stop offset="70%" stopColor={secondaryGlow} stopOpacity="0.32" />
                <Stop offset="100%" stopColor={primaryGlow} stopOpacity="0.04" />
              </LinearGradient>
            </Defs>
            <Path
              d={`M-40 ${height * 0.42} C ${width * 0.25} ${height * 0.36}, ${width * 0.75} ${height * 0.48}, ${width + 40} ${height * 0.40}`}
              stroke="url(#wave1Grad)"
              strokeWidth="3.5"
              fill="none"
            />
          </Svg>
        </Animated.View>

        {/* Wave Ribbon 2 (Mid-Frequency Voice Harmonic) */}
        <Animated.View
          style={[
            StyleSheet.absoluteFillObject,
            {
              transform: [{ translateY: wave2Y }],
            },
          ]}
        >
          <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
            <Defs>
              <LinearGradient id="wave2Grad" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0%" stopColor={secondaryGlow} stopOpacity="0.02" />
                <Stop offset="40%" stopColor={secondaryGlow} stopOpacity="0.42" />
                <Stop offset="80%" stopColor={tertiaryGlow} stopOpacity="0.35" />
                <Stop offset="100%" stopColor={secondaryGlow} stopOpacity="0.02" />
              </LinearGradient>
            </Defs>
            <Path
              d={`M-40 ${height * 0.46} C ${width * 0.3} ${height * 0.52}, ${width * 0.7} ${height * 0.39}, ${width + 40} ${height * 0.47}`}
              stroke="url(#wave2Grad)"
              strokeWidth="2.8"
              fill="none"
            />
          </Svg>
        </Animated.View>

        {/* Wave Ribbon 3 (High Harmonic Treble) */}
        <Animated.View
          style={[
            StyleSheet.absoluteFillObject,
            {
              transform: [{ translateY: wave3Y }],
            },
          ]}
        >
          <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
            <Defs>
              <LinearGradient id="wave3Grad" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0%" stopColor={tertiaryGlow} stopOpacity="0" />
                <Stop offset="50%" stopColor={primaryGlow} stopOpacity="0.30" />
                <Stop offset="100%" stopColor={secondaryGlow} stopOpacity="0" />
              </LinearGradient>
            </Defs>
            <Path
              d={`M-30 ${height * 0.50} C ${width * 0.35} ${height * 0.45}, ${width * 0.65} ${height * 0.54}, ${width + 30} ${height * 0.49}`}
              stroke="url(#wave3Grad)"
              strokeWidth="2"
              strokeDasharray="4,6"
              fill="none"
            />
          </Svg>
        </Animated.View>
      </View>

      {/* ============================================================== */}
      {/* LAYER 4: CELESTIAL STARDUST / HARMONIC RESONANCE NODES         */}
      {/* ============================================================== */}
      <Animated.View
        style={[
          styles.starNodesContainer,
          {
            opacity: starGlow,
          },
        ]}
      >
        <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
          {/* Subtle constellation stardust nodes along sound frequency paths */}
          {[
            { cx: width * 0.18, cy: height * 0.38, r: 2.2, color: primaryGlow },
            { cx: width * 0.38, cy: height * 0.42, r: 3.0, color: secondaryGlow },
            { cx: width * 0.62, cy: height * 0.46, r: 2.5, color: primaryGlow },
            { cx: width * 0.82, cy: height * 0.41, r: 3.2, color: tertiaryGlow },
            { cx: width * 0.28, cy: height * 0.51, r: 2.0, color: secondaryGlow },
            { cx: width * 0.72, cy: height * 0.53, r: 2.8, color: primaryGlow },
          ].map((star, idx) => (
            <G key={idx}>
              <Circle
                cx={star.cx}
                cy={star.cy}
                r={star.r * 2.2}
                fill={star.color}
                opacity={0.18}
              />
              <Circle
                cx={star.cx}
                cy={star.cy}
                r={star.r}
                fill="#FFFFFF"
                opacity={0.85}
              />
            </G>
          ))}
        </Svg>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
    zIndex: 0,
  },
  centerOrigin: {
    position: 'absolute',
    left: '50%',
    marginLeft: -180,
    width: 360,
    height: 360,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sonicRing: {
    position: 'absolute',
    width: 190,
    height: 190,
    borderRadius: 95,
    borderWidth: 1.5,
  },
  sonicRing2: {
    width: 230,
    height: 230,
    borderRadius: 115,
    borderWidth: 1.2,
    borderStyle: 'dashed',
  },
  sonicRing3: {
    width: 270,
    height: 270,
    borderRadius: 135,
    borderWidth: 1,
  },
  astrolabeWrapper: {
    position: 'absolute',
    width: 360,
    height: 360,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spectrumContainer: {
    position: 'absolute',
    top: 240,
    left: 0,
    right: 0,
    height: 120,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.6,
  },
  wavesAbsoluteContainer: {
    ...StyleSheet.absoluteFillObject,
  },
  starNodesContainer: {
    ...StyleSheet.absoluteFillObject,
  },
});
