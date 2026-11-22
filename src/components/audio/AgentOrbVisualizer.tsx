import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Animated, Easing } from 'react-native';

interface AgentOrbVisualizerProps {
  size?: number; // Size of the center agent orb (default 56)
  isNight?: boolean;
  isActive?: boolean;
}

export const AgentOrbVisualizer: React.FC<AgentOrbVisualizerProps> = ({
  size = 56,
  isNight = false,
  isActive = true,
}) => {
  const ring1Scale = useRef(new Animated.Value(1)).current;
  const ring1Opacity = useRef(new Animated.Value(0.4)).current;

  const ring2Scale = useRef(new Animated.Value(1)).current;
  const ring2Opacity = useRef(new Animated.Value(0.3)).current;

  const ring3Scale = useRef(new Animated.Value(1)).current;
  const ring3Opacity = useRef(new Animated.Value(0.2)).current;

  useEffect(() => {
    if (!isActive) return;

    // Ring 1 Loop
    const anim1 = Animated.loop(
      Animated.parallel([
        Animated.timing(ring1Scale, {
          toValue: 1.5,
          duration: 2200,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.sequence([
          Animated.timing(ring1Opacity, {
            toValue: 0.45,
            duration: 600,
            useNativeDriver: true,
          }),
          Animated.timing(ring1Opacity, {
            toValue: 0,
            duration: 1600,
            useNativeDriver: true,
          }),
        ]),
      ])
    );

    // Ring 2 Loop (Staggered)
    const anim2 = Animated.loop(
      Animated.sequence([
        Animated.delay(650),
        Animated.parallel([
          Animated.timing(ring2Scale, {
            toValue: 1.85,
            duration: 2400,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.sequence([
            Animated.timing(ring2Opacity, {
              toValue: 0.35,
              duration: 700,
              useNativeDriver: true,
            }),
            Animated.timing(ring2Opacity, {
              toValue: 0,
              duration: 1700,
              useNativeDriver: true,
            }),
          ]),
        ]),
      ])
    );

    // Ring 3 Loop (Staggered)
    const anim3 = Animated.loop(
      Animated.sequence([
        Animated.delay(1300),
        Animated.parallel([
          Animated.timing(ring3Scale, {
            toValue: 2.2,
            duration: 2600,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.sequence([
            Animated.timing(ring3Opacity, {
              toValue: 0.25,
              duration: 800,
              useNativeDriver: true,
            }),
            Animated.timing(ring3Opacity, {
              toValue: 0,
              duration: 1800,
              useNativeDriver: true,
            }),
          ]),
        ]),
      ])
    );

    anim1.start();
    anim2.start();
    anim3.start();

    return () => {
      anim1.stop();
      anim2.stop();
      anim3.stop();
    };
  }, [isActive]);

  const primaryColor = isNight ? '#38BDF8' : '#D4A66B';
  const secondaryColor = isNight ? '#06B6D4' : '#E8A338';
  const tertiaryColor = isNight ? '#818CF8' : '#0284C7';

  return (
    <View style={[styles.container, { width: size, height: size }]} pointerEvents="none">
      {/* Outer Sonic Ripple 3 */}
      <Animated.View
        style={[
          styles.ring,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderColor: tertiaryColor,
            borderWidth: 1,
            transform: [{ scale: ring3Scale }],
            opacity: ring3Opacity,
          },
        ]}
      />

      {/* Middle Sonic Ripple 2 */}
      <Animated.View
        style={[
          styles.ring,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderColor: secondaryColor,
            borderWidth: 1.2,
            borderStyle: 'dashed',
            transform: [{ scale: ring2Scale }],
            opacity: ring2Opacity,
          },
        ]}
      />

      {/* Inner Sonic Ripple 1 */}
      <Animated.View
        style={[
          styles.ring,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderColor: primaryColor,
            borderWidth: 1.5,
            transform: [{ scale: ring1Scale }],
            opacity: ring1Opacity,
          },
        ]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: -1,
  },
  ring: {
    position: 'absolute',
  },
});
