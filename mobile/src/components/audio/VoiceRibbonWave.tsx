import React, { useEffect, useState, useRef } from 'react';
import { View, Dimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';

interface VoiceRibbonWaveProps {
  mode: 'idle' | 'listening' | 'speaking' | 'thinking';
}

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const WAVE_WIDTH = Math.min(SCREEN_WIDTH, 480);
const WAVE_HEIGHT = 180;
const RIBBON_COUNT = 8;

export const VoiceRibbonWave: React.FC<VoiceRibbonWaveProps> = ({ mode }) => {
  const [phase, setPhase] = useState(0);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    let last = Date.now();
    const tick = () => {
      const now = Date.now();
      const dt = (now - last) / 1000;
      last = now;
      const speed =
        mode === 'speaking'
          ? 5.2
          : mode === 'listening'
          ? 3.8
          : mode === 'thinking'
          ? 2.4
          : 1.1;
      setPhase((p) => p + dt * speed);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [mode]);

  const baseAmp =
    mode === 'speaking'
      ? 42
      : mode === 'listening'
      ? 34
      : mode === 'thinking'
      ? 20
      : 10;

  const strokeColor =
    mode === 'listening'
      ? '#14B8A6'
      : mode === 'speaking'
      ? '#D4AF37'
      : mode === 'thinking'
      ? '#6366F1'
      : '#94A3B8';

  const buildPath = (ribbonIdx: number) => {
    const midY = WAVE_HEIGHT / 2;
    const points = 44;
    const ribbonOffset = (ribbonIdx - RIBBON_COUNT / 2) * 0.22;
    let d = '';

    for (let i = 0; i <= points; i++) {
      const t = i / points;
      const x = t * WAVE_WIDTH;
      // Taper smoothly to 0 at left & right edges
      const envelope = Math.sin(t * Math.PI);
      const wave1 = Math.sin(t * 7.5 + phase + ribbonOffset);
      const wave2 = Math.cos(t * 11.5 - phase * 0.8 + ribbonOffset * 1.4) * 0.45;
      const y = midY + (wave1 + wave2) * baseAmp * envelope * (0.65 + (ribbonIdx / RIBBON_COUNT) * 0.35);
      d += i === 0 ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
    }
    return d;
  };

  return (
    <View style={{ width: WAVE_WIDTH, height: WAVE_HEIGHT, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={WAVE_WIDTH} height={WAVE_HEIGHT} viewBox={`0 0 ${WAVE_WIDTH} ${WAVE_HEIGHT}`}>
        {Array.from({ length: RIBBON_COUNT }).map((_, idx) => (
          <Path
            key={idx}
            d={buildPath(idx)}
            fill="none"
            stroke={strokeColor}
            strokeWidth={idx === 0 || idx === RIBBON_COUNT - 1 ? 1.8 : 1.1}
            strokeOpacity={0.18 + (idx / RIBBON_COUNT) * 0.38}
          />
        ))}
      </Svg>
    </View>
  );
};
