import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  Pressable,
  Platform,
  StatusBar,
  ImageBackground,
} from 'react-native';
import { Colors } from '../theme/colors';
import { StopSquareIcon, MicIcon } from '../components/common/SvgIcons';
import { SafarMascotAvatar } from '../components/mascot/SafarMascotAvatar';
import { SubtleVoiceVisualizerBg } from '../components/audio/SubtleVoiceVisualizerBg';

export const VoiceProfilingScreen: React.FC = () => {
  const [isRecording, setIsRecording] = useState(true);
  const [persona, setPersona] = useState<'kun' | 'oy'>('kun');

  return (
    <ImageBackground
      source={require('../assets/samo_setup_bg.png')}
      style={styles.bgWrapper}
      resizeMode="cover"
    >
      <SubtleVoiceVisualizerBg
        mode={isRecording ? 'listening' : 'speaking'}
        centerOffsetY={160}
      />
      <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        {/* Top Status Pill */}
        <View style={styles.statusPill}>
          <View style={styles.pulseDot} />
          <Text style={styles.statusText}>
            {isRecording ? 'Listening… Safar is nodding along' : 'Processing your trip preferences…'}
          </Text>
        </View>

        {/* Mascot Character Stage */}
        <View style={styles.mascotStage}>
          <SafarMascotAvatar
            persona={persona}
            emotion={isRecording ? 'listening' : 'thinking'}
            outfit={isRecording ? 'doppi' : 'scholar'}
            size={180}
            mouthOpen={isRecording ? 0.3 : 0.0}
            onPoke={() => setPersona(persona === 'kun' ? 'oy' : 'kun')}
          />
          <Text style={styles.pokeHint}>(Tap mascot to switch Kun/Oy)</Text>
        </View>

        {/* Live Transcript Card */}
        <View style={styles.transcriptCard}>
          <Text style={styles.transcriptTag}>YOU • LIVE TRANSCRIPT</Text>
          <Text style={styles.transcriptBody}>
            “I'm from Germany, staying 5 days in Tashkent and Samarkand. I brought around $600. I love historic architecture and street food, but I really don't like boring museums…”
          </Text>
        </View>

        {/* Semantic Understanding Chips */}
        <View style={styles.chipsSection}>
          <Text style={styles.chipsTitle}>What Safar understood so far:</Text>
          <View style={styles.chipsWrap}>
            <View style={styles.chipNeutral}>
              <Text style={styles.chipTextNeutral}>From Germany</Text>
            </View>
            <View style={styles.chipNeutral}>
              <Text style={styles.chipTextNeutral}>5 days</Text>
            </View>
            <View style={styles.chipNeutral}>
              <Text style={styles.chipTextNeutral}>Tashkent • Samarkand</Text>
            </View>
            <View style={styles.chipGreen}>
              <Text style={styles.chipTextGreen}>Budget $600 • ~$120/day</Text>
            </View>
            <View style={styles.chipAmber}>
              <Text style={styles.chipTextAmber}>Loves architecture, street food</Text>
            </View>
            <View style={styles.chipRed}>
              <Text style={styles.chipTextRed}>Skip museums</Text>
            </View>
          </View>
        </View>

        {/* Stop Recording Circle Button */}
        <View style={styles.stopButtonArea}>
          <View style={styles.glowOuter}>
            <Pressable
              onPress={() => setIsRecording(!isRecording)}
              style={styles.stopCircle}
            >
              {isRecording ? (
                <StopSquareIcon size={20} color="#FFFFFF" />
              ) : (
                <MicIcon size={20} color="#FFFFFF" />
              )}
            </Pressable>
          </View>
          <Text style={styles.bottomHint}>
            {isRecording ? "Tap when you're done talking" : 'Tap to speak again'}
          </Text>
        </View>
      </View>
    </SafeAreaView>
  </ImageBackground>
  );
};

const styles = StyleSheet.create({
  bgWrapper: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  safeArea: {
    flex: 1,
    paddingTop: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 6 : 0,
    backgroundColor: '#121624',
  },
  container: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 16,
    justifyContent: 'space-between',
  },
  statusPill: {
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 4,
  },
  pulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.status.danger,
  },
  statusText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: Colors.day.textPrimary,
  },
  mascotStage: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 10,
  },
  pokeHint: {
    fontSize: 10.5,
    color: '#9AA3B8',
    marginTop: 6,
  },
  transcriptCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 4,
  },
  transcriptTag: {
    fontSize: 10.5,
    fontWeight: '800',
    color: Colors.day.brandSecondary,
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  transcriptBody: {
    fontSize: 14.5,
    lineHeight: 22,
    fontWeight: '500',
    color: Colors.day.textPrimary,
  },
  chipsSection: {
    marginTop: 10,
  },
  chipsTitle: {
    fontSize: 12,
    color: '#CBD5E1',
    fontWeight: '600',
    marginBottom: 8,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chipNeutral: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  chipTextNeutral: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.day.textPrimary,
  },
  chipGreen: {
    backgroundColor: 'rgba(46, 155, 104, 0.25)',
    borderWidth: 1,
    borderColor: Colors.status.success,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  chipTextGreen: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4ADE80',
  },
  chipAmber: {
    backgroundColor: 'rgba(229, 149, 36, 0.25)',
    borderWidth: 1,
    borderColor: Colors.status.warning,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  chipTextAmber: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FBBF24',
  },
  chipRed: {
    backgroundColor: 'rgba(217, 67, 67, 0.25)',
    borderWidth: 1,
    borderColor: Colors.status.danger,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  chipTextRed: {
    fontSize: 12,
    fontWeight: '700',
    color: '#F87171',
  },
  stopButtonArea: {
    alignItems: 'center',
    marginBottom: 20,
  },
  glowOuter: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: 'rgba(217, 67, 67, 0.25)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  stopCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: Colors.status.danger,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: Colors.status.danger,
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 6,
  },
  bottomHint: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 8,
    fontWeight: '500',
  },
});
