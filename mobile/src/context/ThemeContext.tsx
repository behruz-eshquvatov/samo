import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { AppState } from 'react-native';
import { Colors } from '../theme/colors';

export type ThemeMode = 'day' | 'night';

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
  const [autoThemeByTime, setAutoThemeByTimeState] = useState<boolean>(true);
  const [mode, setMode] = useState<ThemeMode>(() => getThemeForDeviceTime());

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
