import React, { createContext, useContext, useState, ReactNode } from 'react';
import { Colors } from '../theme/colors';

export type ThemeMode = 'day' | 'night';

interface ThemeContextType {
  mode: ThemeMode;
  isNight: boolean;
  colors: typeof Colors.day | typeof Colors.night;
  toggleTheme: () => void;
  setTheme: (mode: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextType>({
  mode: 'day',
  isNight: false,
  colors: Colors.day,
  toggleTheme: () => {},
  setTheme: () => {},
});

export const ThemeProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [mode, setMode] = useState<ThemeMode>('day');

  const toggleTheme = () => {
    setMode((prev) => (prev === 'day' ? 'night' : 'day'));
  };

  const setTheme = (newMode: ThemeMode) => {
    setMode(newMode);
  };

  const isNight = mode === 'night';
  const colors = isNight ? Colors.night : Colors.day;

  return (
    <ThemeContext.Provider value={{ mode, isNight, colors, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
