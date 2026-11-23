import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  Animated,
  Text,
  Image,
  ImageSourcePropType,
} from 'react-native';

export type MascotEmotion =
  | 'idle'
  | 'happy'
  | 'thinking'
  | 'listening'
  | 'poked'
  | 'skeptical'
  | 'guiding'
  | 'welcome';

export interface MascotProps {
  persona?: 'kun' | 'oy';
  emotion?: MascotEmotion;
  size?: number;
  outfit?: 'doppi' | 'scholar' | 'merchant' | 'chef';
  mouthOpen?: number;
  onPoke?: () => void;
  onPress?: () => void;
  showBubble?: boolean;
}

const AGENT_IMAGES: Record<MascotEmotion, ImageSourcePropType> = {
  idle: require('../../assets/agent/agent_idle.png'),
  happy: require('../../assets/agent/agent_happy.png'),
  listening: require('../../assets/agent/agent_listening.png'),
  thinking: require('../../assets/agent/agent_thinking.png'),
  poked: require('../../assets/agent/agent_skeptical.png'),
  skeptical: require('../../assets/agent/agent_skeptical.png'),
  guiding: require('../../assets/agent/agent_guiding.png'),
  welcome: require('../../assets/agent/agent_guiding.png'),
};

export const SafarMascotAvatar: React.FC<MascotProps> = ({
  persona = 'kun',
  emotion = 'idle',
  size = 120,
  outfit = 'doppi',
  mouthOpen = 0.2,
  onPoke,
  onPress,
  showBubble = false,
}) => {
  const isKun = persona === 'kun';
  const [currentEmotion, setCurrentEmotion] = useState<MascotEmotion>(emotion);
  const [bubbleText, setBubbleText] = useState<string | null>(null);

  // Sync internal emotion if external emotion prop updates
  useEffect(() => {
    setCurrentEmotion(emotion);
  }, [emotion]);

  // Micro-Animations using Animated API
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const floatAnim = useRef(new Animated.Value(0)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(0)).current;
  const bubbleOpacity = useRef(new Animated.Value(0)).current;
  const bubbleTranslateY = useRef(new Animated.Value(6)).current;

  // Idle Floating Hover Animation (Gentle floating up and down)
  useEffect(() => {
    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: -4,
          duration: 1600,
          useNativeDriver: true,
        }),
        Animated.timing(floatAnim, {
          toValue: 4,
          duration: 1600,
          useNativeDriver: true,
        }),
      ])
    );
    floatLoop.start();

    return () => floatLoop.stop();
  }, [floatAnim]);

  // Mascot Click Interaction: Elastic Spring + Wobble + Aura Pulse + Cultural Voice Reaction
  const handlePress = () => {
    // Temporarily trigger poked/happy reaction
    const reactionEmotion: MascotEmotion = currentEmotion === 'idle' ? 'happy' : 'skeptical';
    setCurrentEmotion(reactionEmotion);

    // 1. Elastic bouncy squash & stretch
    Animated.sequence([
      Animated.timing(scaleAnim, {
        toValue: 0.84,
        duration: 90,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1.18,
        tension: 110,
        friction: 4,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 0.96,
        tension: 130,
        friction: 6,
        useNativeDriver: true,
      }),
      Animated.spring(scaleAnim, {
        toValue: 1.0,
        tension: 140,
        friction: 7,
        useNativeDriver: true,
      }),
    ]).start();

    // 2. Playful Uzbek greeting wobble rotation
    Animated.sequence([
      Animated.timing(rotateAnim, { toValue: -1.2, duration: 80, useNativeDriver: true }),
      Animated.timing(rotateAnim, { toValue: 1.4, duration: 120, useNativeDriver: true }),
      Animated.timing(rotateAnim, { toValue: -0.8, duration: 100, useNativeDriver: true }),
      Animated.timing(rotateAnim, { toValue: 0.5, duration: 80, useNativeDriver: true }),
      Animated.timing(rotateAnim, { toValue: 0, duration: 80, useNativeDriver: true }),
    ]).start();

    // 3. Aura pulse effect
    pulseAnim.setValue(0);
    Animated.sequence([
      Animated.timing(pulseAnim, { toValue: 1, duration: 300, useNativeDriver: true }),
      Animated.timing(pulseAnim, { toValue: 0, duration: 400, useNativeDriver: true }),
    ]).start();

    // 4. Cultural Greeting Pop-up
    const phrases = isKun
      ? [
          "Assalomu alaykum!",
          "Need directions to Registan?",
          "Try the hot Samarkand non!",
          "Say 'Safar' anytime!",
        ]
      : [
          "Xush kelibsiz!",
          "Quiet starlight walk?",
          "Registan lights are stunning!",
          "Oy is guiding your night.",
        ];
    const phrase = phrases[Math.floor(Math.random() * phrases.length)];
    setBubbleText(phrase);

    bubbleOpacity.setValue(0);
    bubbleTranslateY.setValue(6);
    Animated.parallel([
      Animated.timing(bubbleOpacity, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.spring(bubbleTranslateY, { toValue: 0, tension: 120, friction: 6, useNativeDriver: true }),
    ]).start();

    setTimeout(() => {
      Animated.timing(bubbleOpacity, { toValue: 0, duration: 250, useNativeDriver: true }).start(() => {
        setBubbleText(null);
        setCurrentEmotion(emotion);
      });
    }, 2400);

    if (onPoke) onPoke();
    if (onPress) onPress();
  };

  const spin = rotateAnim.interpolate({
    inputRange: [-1.5, 0, 1.5],
    outputRange: ['-10deg', '0deg', '10deg'],
  });

  const auraScale = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.35],
  });

  const auraOpacity = pulseAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, 0.6, 0],
  });

  const currentImageSource = AGENT_IMAGES[currentEmotion] || AGENT_IMAGES.idle;

  return (
    <View style={styles.wrapper}>
      {/* Interactive Speech Bubble Pop-up */}
      {bubbleText && (
        <Animated.View
          style={[
            styles.speechBubble,
            {
              opacity: bubbleOpacity,
              transform: [{ translateY: bubbleTranslateY }],
            },
          ]}
        >
          <Text style={styles.speechBubbleText}>{bubbleText}</Text>
          <View style={styles.speechBubbleArrow} />
        </Animated.View>
      )}

      <Pressable
        onPress={handlePress}
        style={[styles.container, { width: size, height: size }]}
      >
        {/* Shockwave / Aura pulse ring on tap */}
        <Animated.View
          style={[
            styles.pulseRing,
            {
              width: size * 1.08,
              height: size * 1.08,
              borderRadius: (size * 1.08) / 2,
              borderColor: isKun ? '#D5A66B' : '#5B82E8',
              opacity: auraOpacity,
              transform: [{ scale: auraScale }],
            },
          ]}
        />

        {/* Ambient Halo Behind Character */}
        <View
          style={[
            styles.ambientHalo,
            {
              width: size * 0.88,
              height: size * 0.88,
              borderRadius: (size * 0.88) / 2,
              backgroundColor: isKun ? 'rgba(213, 166, 107, 0.12)' : 'rgba(91, 130, 232, 0.12)',
            },
          ]}
        />

        <Animated.View
          style={[
            styles.imageWrapper,
            {
              width: size,
              height: size,
              transform: [
                { translateY: floatAnim },
                { scale: scaleAnim },
                { rotate: spin },
              ],
            },
          ]}
        >
          <Image
            source={currentImageSource}
            style={{ width: size, height: size }}
            resizeMode="contain"
          />
        </Animated.View>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  container: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  ambientHalo: {
    position: 'absolute',
    zIndex: 1,
  },
  imageWrapper: {
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 2,
  },
  pulseRing: {
    position: 'absolute',
    borderWidth: 2,
    zIndex: 0,
  },
  speechBubble: {
    position: 'absolute',
    top: -34,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 5,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    zIndex: 100,
  },
  speechBubbleText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#292D38',
  },
  speechBubbleArrow: {
    position: 'absolute',
    bottom: -5,
    left: '50%',
    marginLeft: -5,
    width: 10,
    height: 10,
    backgroundColor: '#FFFFFF',
    transform: [{ rotate: '45deg' }],
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#E2E8F0',
  },
});
