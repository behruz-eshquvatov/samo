import React from 'react';
import {
  Pressable,
  StyleProp,
  ViewStyle,
  GestureResponderEvent,
} from 'react-native';

export interface AnimatedPressableProps {
  onPress?: (event: GestureResponderEvent) => void;
  onLongPress?: (event: GestureResponderEvent) => void;
  style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
  children: React.ReactNode;
  activeScale?: number;
  activeOpacity?: number;
  disabled?: boolean;
}

/**
 * AnimatedPressable provides micro-interaction tactile feedback
 * using React Native's standard Pressable API with zero layout collapse
 * or lost style properties on iOS, Android, and Web.
 */
export const AnimatedPressable: React.FC<AnimatedPressableProps> = ({
  onPress,
  onLongPress,
  style,
  children,
  activeScale = 0.96,
  activeOpacity = 0.88,
  disabled = false,
}) => {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      style={({ pressed }) => {
        const resolvedStyle = typeof style === 'function' ? style({ pressed }) : style;
        if (pressed && !disabled) {
          return [
            resolvedStyle,
            {
              opacity: activeOpacity,
              transform: [{ scale: activeScale }],
            },
          ];
        }
        return resolvedStyle;
      }}
    >
      {children}
    </Pressable>
  );
};
