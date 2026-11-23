import React, { useEffect, useRef } from 'react';
import { Animated, StyleProp, ViewStyle, StyleSheet } from 'react-native';

interface FadeTransitionProps {
  transitionKey: string | number | boolean;
  children: React.ReactNode;
  duration?: number;
  slideDistance?: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * FadeTransition provides a smooth cross-fade and micro-slide effect
 * whenever the transitionKey changes (e.g., switching options, tabs, steps).
 * Enforces width: '100%' so child buttons and containers never collapse horizontally.
 */
export const FadeTransition: React.FC<FadeTransitionProps> = ({
  transitionKey,
  children,
  duration = 240,
  slideDistance = 5,
  style,
}) => {
  const fadeAnim = useRef(new Animated.Value(0.15)).current;
  const slideAnim = useRef(new Animated.Value(slideDistance)).current;

  useEffect(() => {
    fadeAnim.setValue(0.15);
    slideAnim.setValue(slideDistance);

    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration,
        useNativeDriver: true,
      }),
    ]).start();
  }, [transitionKey, duration, slideDistance]);

  return (
    <Animated.View
      style={[
        styles.fullWidth,
        style,
        {
          opacity: fadeAnim,
          transform: [{ translateY: slideAnim }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  fullWidth: {
    width: '100%',
  },
});
