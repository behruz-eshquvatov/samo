import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Animated, Easing } from 'react-native';

interface LiveAudioVisualizerBarsProps {
  isPlaying?: boolean;
  barCount?: number;
  color?: string;
  maxHeight?: number;
}

export const LiveAudioVisualizerBars: React.FC<LiveAudioVisualizerBarsProps> = ({
  isPlaying = true,
  barCount = 12,
  color = '#0284C7',
  maxHeight = 22,
}) => {
  // Animated heights for each frequency bar
  const animValues = useRef(
    Array.from({ length: barCount }).map(
      () => new Animated.Value(0.3 + Math.random() * 0.4)
    )
  ).current;

  useEffect(() => {
    if (!isPlaying) {
      animValues.forEach((val) => {
        Animated.timing(val, {
          toValue: 0.2,
          duration: 300,
          useNativeDriver: false,
        }).start();
      });
      return;
    }

    const animations = animValues.map((val, idx) => {
      const duration = 400 + Math.random() * 500;
      return Animated.loop(
        Animated.sequence([
          Animated.timing(val, {
            toValue: 0.25 + Math.random() * 0.75,
            duration: duration,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: false,
          }),
          Animated.timing(val, {
            toValue: 0.15 + Math.random() * 0.5,
            duration: duration,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: false,
          }),
        ])
      );
    });

    animations.forEach((anim) => anim.start());

    return () => {
      animations.forEach((anim) => anim.stop());
    };
  }, [isPlaying]);

  return (
    <View style={styles.container}>
      {animValues.map((anim, idx) => {
        const heightInterpolated = anim.interpolate({
          inputRange: [0, 1],
          outputRange: [3, maxHeight],
        });
        return (
          <Animated.View
            key={idx}
            style={[
              styles.bar,
              {
                height: heightInterpolated,
                backgroundColor: color,
              },
            ]}
          />
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    height: 24,
  },
  bar: {
    width: 3.2,
    borderRadius: 1.6,
  },
});
