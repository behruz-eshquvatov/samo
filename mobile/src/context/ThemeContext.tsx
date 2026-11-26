import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { AppState } from 'react-native';
import { Colors } from '../theme/colors';
import { readLocalValue, writeLocalValue } from '../services/localStorage';

export type ThemeMode = 'day' | 'night';

const THEME_KEY = 'samo_theme_v1';

function loadThemeSettings(): { autoThemeByTime: boolean; mode: ThemeMode } {
  const deviceMode = getThemeForDeviceTime();
  try {
    const raw = readLocalValue(THEME_KEY);
    const saved = raw ? JSON.parse(raw) : null;
    if (saved?.autoThemeByTime === false && (saved.mode === 'day' || saved.mode === 'night')) {
      return { autoThemeByTime: false, mode: saved.mode };
    }
  } catch {
    // Fall back to the device clock when saved settings cannot be read.
  }
  return { autoThemeByTime: true, mode: deviceMode };
}

export function getThemeForDeviceTime(date: Date = new Date()): ThemeMode {
  const hour = date.getHours();
  // Day (Kun): 06:00 - 18:59 | Night (Oy): 19:00 - 05:59
  return hour >= 6 && hour < 19 ? 'day' : 'night';
}

interface ThemeContextType {
  mode: ThemeMode;
  isNight: boolean;
  autoThemeByTime: boolean;
  colors: typeof Colors.day | typeof Colors.night;
  toggleTheme: () => void;
  setTheme: (mode: ThemeMode) => void;
  setAutoThemeByTime: (enabled: boolean) => void;
  toggleAutoThemeByTime: () => void;
}

const ThemeContext = createContext<ThemeContextType>({
  mode: getThemeForDeviceTime(),
  isNight: getThemeForDeviceTime() === 'night',
  autoThemeByTime: true,
  colors: getThemeForDeviceTime() === 'night' ? Colors.night : Colors.day,
  toggleTheme: () => {},
  setTheme: () => {},
  setAutoThemeByTime: () => {},
  toggleAutoThemeByTime: () => {},
});

export const ThemeProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [initialSettings] = useState(loadThemeSettings);
  const [autoThemeByTime, setAutoThemeByTimeState] = useState(initialSettings.autoThemeByTime);
  const [mode, setMode] = useState<ThemeMode>(initialSettings.mode);

  useEffect(() => {
    writeLocalValue(THEME_KEY, JSON.stringify({ autoThemeByTime, mode }));
  }, [autoThemeByTime, mode]);

  useEffect(() => {
    if (!autoThemeByTime) return;

    const syncTheme = () => {
      setMode(getThemeForDeviceTime());
    };

    syncTheme();
    const interval = setInterval(syncTheme, 30000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') syncTheme();
    });

    return () => {
      clearInterval(interval);
      sub.remove();
    };
  }, [autoThemeByTime]);

  const setAutoThemeByTime = (enabled: boolean) => {
    setAutoThemeByTimeState(enabled);
    if (enabled) {
      setMode(getThemeForDeviceTime());
    }
  };

  const toggleAutoThemeByTime = () => {
    setAutoThemeByTime(!autoThemeByTime);
  };

  const toggleTheme = () => {
    setAutoThemeByTimeState(false);
    setMode((prev) => (prev === 'day' ? 'night' : 'day'));
  };

  const setTheme = (newMode: ThemeMode) => {
    setAutoThemeByTimeState(false);
    setMode(newMode);
  };

  const isNight = mode === 'night';
  const colors = isNight ? Colors.night : Colors.day;

  return (
    <ThemeContext.Provider
      value={{
        mode,
        isNight,
        autoThemeByTime,
        colors,
        toggleTheme,
        setTheme,
        setAutoThemeByTime,
        toggleAutoThemeByTime,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
