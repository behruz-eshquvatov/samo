import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  Pressable,
  Platform,
  StatusBar,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Animated,
  PanResponder,
  Dimensions,
  Image,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import {
  AudioModule,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from 'expo-audio';
import * as Speech from 'expo-speech';
import { StopSquareIcon, MicIcon } from '../components/common/SvgIcons';
import { VoiceRibbonWave } from '../components/audio/VoiceRibbonWave';
import { askGemma, ChatMessage } from '../services/openrouter';
import { fetchElevenLabsAudio } from '../services/elevenlabs';
import { useTheme } from '../context/ThemeContext';
import { useTranslation } from '../i18n/translations';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');
const COLLAPSED_HEIGHT = Math.round(SCREEN_HEIGHT * 0.48);
const EXPANDED_HEIGHT = Math.round(SCREEN_HEIGHT * 0.88);

// Persists chat history in memory for the current app session until app restart
let sessionChatHistory: ChatMessage[] = [];

interface VoiceProfilingScreenProps {
  autoGreetAndListen?: boolean;
  initialInput?: string;
}

export const VoiceProfilingScreen: React.FC<VoiceProfilingScreenProps> = ({
  autoGreetAndListen = false,
  initialInput = '',
}) => {
  const { isNight, colors } = useTheme();
  const { t } = useTranslation();
  const [isRecording, setIsRecording] = useState(false);
  const [persona, setPersona] = useState<'kun' | 'oy'>('kun');
  const [inputText, setInputText] = useState(initialInput);
  const [messages, setMessages] = useState<ChatMessage[]>(sessionChatHistory);
  const [isLoading, setIsLoading] = useState(false);
  const [isMuted, setIsMuted] = useState(false);

  useEffect(() => {
    sessionChatHistory = messages;
  }, [messages]);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);

  const recognitionRef = useRef<any>(null);
  const pauseTimerRef = useRef<any>(null);
  const latestTranscriptRef = useRef('');
  const scrollViewRef = useRef<any>(null);

  const sheetHeight = useRef(new Animated.Value(COLLAPSED_HEIGHT)).current;
  const currentHeightRef = useRef(COLLAPSED_HEIGHT);
  const dragStartHeightRef = useRef(COLLAPSED_HEIGHT);

  const syneFont = Platform.select({
    web: "'Syne', 'Inter', system-ui, sans-serif",
    default: 'Syne_800ExtraBold',
  });

  const animateSheet = (toValue: number, expanded: boolean) => {
    setIsExpanded(expanded);
    currentHeightRef.current = toValue;
    Animated.spring(sheetHeight, {
      toValue,
      friction: 9,
      tension: 65,
      useNativeDriver: false,
    }).start();
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dy) > 4,
      onPanResponderGrant: () => {
        sheetHeight.stopAnimation((val) => {
          currentHeightRef.current = val;
          dragStartHeightRef.current = val;
        });
      },
      onPanResponderMove: (_, gs) => {
        const next = Math.min(
          EXPANDED_HEIGHT,
          Math.max(COLLAPSED_HEIGHT, dragStartHeightRef.current - gs.dy)
        );
        sheetHeight.setValue(next);
        currentHeightRef.current = next;
      },
      onPanResponderRelease: (_, gs) => {
        const mid = (COLLAPSED_HEIGHT + EXPANDED_HEIGHT) / 2;
        if (gs.vy < -0.3 || (gs.vy <= 0.3 && currentHeightRef.current > mid)) {
          animateSheet(EXPANDED_HEIGHT, true);
        } else {
          animateSheet(COLLAPSED_HEIGHT, false);
        }
      },
    })
  ).current;

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const nativeRecordingRef = useRef<InstanceType<typeof AudioModule.AudioRecorder> | null>(null);

  const speakText = async (text: string, onDone?: () => void) => {
    if (isMuted) {
      onDone?.();
      return;
    }

    if (Platform.OS !== 'web') {
      try {
        Speech.stop();
        const clean = text.replace(/\*\*/g, '').replace(/[#*_`]/g, '');
        setIsSpeaking(true);
        Speech.speak(clean, {
          onDone: () => {
            setIsSpeaking(false);
            onDone?.();
          },
          onError: () => {
            setIsSpeaking(false);
            onDone?.();
          },
        });
      } catch {
        setIsSpeaking(false);
        onDone?.();
      }
      return;
    }

    if (typeof window === 'undefined') {
      onDone?.();
      return;
    }

    // Stop any currently playing audio
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    try {
      setIsSpeaking(true);
      const audioUrl = await fetchElevenLabsAudio(text);
      const audio = new window.Audio(audioUrl);
      audioRef.current = audio;
      audio.onended = () => {
        setIsSpeaking(false);
        URL.revokeObjectURL(audioUrl);
        onDone?.();
      };
      audio.onerror = () => {
        setIsSpeaking(false);
        URL.revokeObjectURL(audioUrl);
        onDone?.();
      };
      await audio.play();
    } catch {
      // Fallback to browser speechSynthesis if ElevenLabs fails
      setIsSpeaking(false);
      if ('speechSynthesis' in window) {
        const clean = text.replace(/\*\*/g, '').replace(/[#*_`]/g, '');
        const utterance = new SpeechSynthesisUtterance(clean);
        utterance.onstart = () => setIsSpeaking(true);
        utterance.onend = () => {
          setIsSpeaking(false);
          onDone?.();
        };
        utterance.onerror = () => {
          setIsSpeaking(false);
          onDone?.();
        };
        window.speechSynthesis.speak(utterance);
      } else {
        onDone?.();
      }
    }
  };

  const sendMessageText = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || isLoading) return;

    const nextMessages: ChatMessage[] = [...messages, { role: 'user', content: trimmed }];
    setMessages(nextMessages);
    setInputText('');
    latestTranscriptRef.current = '';
    setIsLoading(true);
    setErrorMsg(null);

    try {
      const reply = await askGemma(nextMessages);
      setMessages([...nextMessages, { role: 'assistant', content: reply }]);
      speakText(reply);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to reach Samo');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSend = () => sendMessageText(inputText);

  const stopListeningAndSend = () => {
    if (pauseTimerRef.current) {
      clearTimeout(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      recognitionRef.current = null;
    }
    setIsRecording(false);
    if (latestTranscriptRef.current.trim()) {
      sendMessageText(latestTranscriptRef.current);
    }
  };

  const toggleMic = async () => {
    if (isRecording) {
      if (Platform.OS !== 'web' && nativeRecordingRef.current) {
        try {
          await nativeRecordingRef.current.stop();
        } catch {}
        nativeRecordingRef.current = null;
        setIsRecording(false);
        return;
      }
      stopListeningAndSend();
      return;
    }

    if (Platform.OS !== 'web') {
      try {
        const perm = await requestRecordingPermissionsAsync();
        if (!perm.granted) {
          setErrorMsg('Microphone permission is required.');
          return;
        }
        await setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: true,
        });
        const recorder = new AudioModule.AudioRecorder(RecordingPresets.HIGH_QUALITY);
        await recorder.prepareToRecordAsync();
        recorder.record();
        nativeRecordingRef.current = recorder;
        setErrorMsg(null);
        setIsRecording(true);
      } catch {
        setErrorMsg('Could not start microphone recording.');
      }
      return;
    }

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setErrorMsg('Speech recognition is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    setErrorMsg(null);
    latestTranscriptRef.current = '';
    setInputText('');

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = 'en-US';

    recognition.onresult = (event: any) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      latestTranscriptRef.current = transcript;
      setInputText(transcript);

      if (pauseTimerRef.current) clearTimeout(pauseTimerRef.current);
      if (transcript.trim()) {
        pauseTimerRef.current = setTimeout(() => {
          stopListeningAndSend();
        }, 1500);
      }
    };

    recognition.onerror = (event: any) => {
      setErrorMsg(`Mic error: ${event.error}`);
      setIsRecording(false);
    };

    recognition.onend = () => {
      setIsRecording(false);
    };

    recognitionRef.current = recognition;
    recognition.start();
    setIsRecording(true);
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isNight ? 'light-content' : 'dark-content'} />
      <SafeAreaView style={styles.safeArea}>
        {/* Top Half: Dynamic State Mascot + Mute Toggle */}
        <View style={styles.topHalf}>
          <View style={styles.mascotWrap}>
            <Image
              source={
                isRecording
                  ? require('../assets/agent/agent_listening.png')
                  : isLoading
                  ? require('../assets/agent/agent_thinking.png')
                  : isSpeaking
                  ? require('../assets/agent/agent_guiding.png')
                  : require('../assets/agent/agent_happy.png')
              }
              style={{ width: 250, height: 250 }}
              resizeMode="contain"
            />
          </View>

          <Pressable
            onPress={() => {
              const next = !isMuted;
              setIsMuted(next);
              if (next) {
                if (audioRef.current) {
                  audioRef.current.pause();
                  audioRef.current = null;
                }
                if (Platform.OS === 'web' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
                  window.speechSynthesis.cancel();
                } else {
                  Speech.stop();
                }
                setIsSpeaking(false);
              }
            }}
            style={styles.muteBtn}
          >
            {isMuted ? (
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M11 5L6 9H2V15H6L11 19V5Z"
                  stroke="#EF4444"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <Path
                  d="M23 9L17 15M17 9L23 15"
                  stroke="#EF4444"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            ) : (
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M11 5L6 9H2V15H6L11 19V5Z"
                  stroke="#0F172A"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <Path
                  d="M15.54 8.46C16.4774 9.39764 17.004 10.6692 17.004 11.995C17.004 13.3208 16.4774 14.5924 15.54 15.53M19.07 4.93C20.9447 6.80528 21.9979 9.34836 21.9979 12C21.9979 14.6516 20.9447 17.1947 19.07 19.07"
                  stroke="#0F172A"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            )}
          </Pressable>
        </View>

        {/* Bottom Half: Draggable Chat Sheet */}
        <Animated.View style={[styles.chatSheet, { height: sheetHeight }]}>
          {/* Drag Handle */}
          <View
            {...panResponder.panHandlers}
            style={styles.dragHandleArea}
          >
            <View style={styles.dragHandleBar} />
          </View>

          {/* Messages */}
          <ScrollView
            ref={scrollViewRef}
            style={styles.messagesScroll}
            contentContainerStyle={[
              styles.messagesContent,
              messages.length === 0 && { flexGrow: 1, justifyContent: 'center' },
            ]}
            showsVerticalScrollIndicator={false}
            onContentSizeChange={() =>
              scrollViewRef.current?.scrollToEnd({ animated: true })
            }
          >
            {messages.length === 0 && (
              <View style={styles.emptyWrap}>
                <Text style={styles.emptyText}>
                  {t('voice.empty')}
                </Text>
              </View>
            )}

            {messages.map((msg, i) => (
              <View
                key={i}
                style={msg.role === 'user' ? styles.userBubble : styles.assistantPlain}
              >
                <Text style={styles.bubbleText}>
                  {msg.content
                    .replace(/^[ \t]*[-*]\s+/gm, '• ')
                    .split(/(\*\*[^*]+\*\*)/g)
                    .map((part, idx) =>
                      part.startsWith('**') && part.endsWith('**') ? (
                        <Text key={idx} style={{ fontFamily: syneFont, fontWeight: '800' }}>
                          {part.slice(2, -2)}
                        </Text>
                      ) : (
                        part
                      )
                    )}
                </Text>
              </View>
            ))}

            {isLoading && (
              <View style={styles.loadingRow}>
                <ActivityIndicator size="small" color="#0F172A" />
                <Text style={styles.loadingText}>{t('voice.thinking')}</Text>
              </View>
            )}

            {errorMsg && <Text style={styles.errorText}>{errorMsg}</Text>}
          </ScrollView>

          {/* Input + Mic + Send */}
          <View style={styles.inputBar}>
            <Pressable
              onPress={toggleMic}
              style={[
                styles.micBtn,
                { backgroundColor: isRecording ? '#EF4444' : '#F1F5F9' },
              ]}
            >
              {isRecording ? (
                <StopSquareIcon size={18} color="#FFFFFF" />
              ) : (
                <MicIcon size={18} color="#0F172A" />
              )}
            </Pressable>

            <TextInput
              value={inputText}
              onChangeText={setInputText}
              onSubmitEditing={handleSend}
              placeholder={isRecording ? t('voice.listening') : t('voice.askAnything')}
              placeholderTextColor="#94A3B8"
              style={styles.textInput}
            />

            <Pressable
              onPress={handleSend}
              disabled={isLoading || !inputText.trim()}
              style={[
                styles.sendBtn,
                (isLoading || !inputText.trim()) && { opacity: 0.45 },
              ]}
            >
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
                <Path
                  d="M22 2L11 13M22 2L15 22L11 13M22 2L2 9L11 13"
                  stroke="#0F172A"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </Svg>
            </Pressable>
          </View>
        </Animated.View>
      </SafeAreaView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  safeArea: {
    flex: 1,
  },
  topHalf: {
    height: SCREEN_HEIGHT - COLLAPSED_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 16,
    paddingHorizontal: 24,
    position: 'relative',
  },
  muteBtn: {
    position: 'absolute',
    bottom: 16,
    right: 20,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  brandText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: 2,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    marginBottom: 12,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  mascotWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  waveCircleOuter: {
    position: 'absolute',
    width: 240,
    height: 240,
    borderRadius: 120,
    zIndex: 0,
  },
  waveCircleInner: {
    position: 'absolute',
    width: 200,
    height: 200,
    borderRadius: 100,
    zIndex: 1,
  },
  chatSheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#F8FAFC',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 20,
    paddingBottom: 20,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 8,
  },
  dragHandleArea: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  dragHandleBar: {
    width: 44,
    height: 5,
    borderRadius: 999,
    backgroundColor: '#CBD5E1',
  },
  messagesScroll: {
    flex: 1,
    width: '100%',
  },
  messagesContent: {
    gap: 10,
    paddingBottom: 12,
  },
  emptyWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 32,
    paddingHorizontal: 16,
  },
  emptyText: {
    fontSize: 14,
    lineHeight: 20,
    color: '#64748B',
    textAlign: 'center',
  },
  assistantPlain: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
    paddingHorizontal: 4,
    maxWidth: '92%',
  },
  userBubble: {
    alignSelf: 'flex-end',
    backgroundColor: '#FEF3C7',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#FDE68A',
    maxWidth: '82%',
  },
  bubbleTag: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 1,
    marginBottom: 4,
  },
  bubbleText: {
    fontSize: 14,
    lineHeight: 20,
    color: '#0F172A',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 8,
  },
  loadingText: {
    color: '#64748B',
    fontSize: 13,
  },
  errorText: {
    color: '#EF4444',
    fontSize: 13,
    paddingHorizontal: 4,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 10,
  },
  micBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  textInput: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    color: '#0F172A',
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 11,
    fontSize: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sendBtn: {
    width: 44,
    height: 44,
    backgroundColor: '#D4AF37',
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendBtnText: {
    color: '#0F172A',
    fontWeight: '800',
    fontSize: 14,
  },
});
