import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';

const ThemeContext = createContext();

export const useTheme = () => {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within a ThemeProvider');
  return ctx;
};

const STORAGE_KEY = 'lossly-theme';
const MODES = ['light', 'dark', 'system'];

const systemPrefersDark = () =>
  window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true;

const readStored = () => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return MODES.includes(saved) ? saved : 'system';
  } catch {
    return 'system';
  }
};

export const ThemeProvider = ({ children }) => {
  // 'system' follows the OS; 'light'/'dark' pin it.
  const [mode, setMode] = useState(readStored);
  const [resolved, setResolved] = useState(() =>
    readStored() === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : readStored()
  );

  useEffect(() => {
    const apply = () => {
      const next = mode === 'system' ? (systemPrefersDark() ? 'dark' : 'light') : mode;
      setResolved(next);
      document.documentElement.classList.toggle('dark', next === 'dark');
      // Keeps mobile browser chrome in step with the page.
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', next === 'dark' ? '#08080a' : '#f3f3f8');
    };

    apply();

    try {
      localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // Private browsing — the theme just won't persist.
    }

    if (mode !== 'system') return undefined;

    // Only track the OS while following it.
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [mode]);

  // Cycles light → dark → system, so the OS option stays reachable from one control.
  const cycle = useCallback(() => {
    setMode((m) => MODES[(MODES.indexOf(m) + 1) % MODES.length]);
  }, []);

  return (
    <ThemeContext.Provider value={{ mode, resolved, setMode, cycle, isDark: resolved === 'dark' }}>
      {children}
    </ThemeContext.Provider>
  );
};

export default ThemeContext;
