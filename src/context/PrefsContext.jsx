import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { requestNotificationPermission } from '../lib/notify';

const PrefsCtx = createContext(null);
export const usePrefs = () => useContext(PrefsCtx);

const systemTheme = () =>
  window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';

export function PrefsProvider({ children }) {
  const [theme, setThemeState] = useState(() => localStorage.getItem('cloak_theme') || 'dark'); // dark | light | system
  const [sysTheme, setSysTheme] = useState(systemTheme);
  const [soundEnabled, setSound] = useState(() => localStorage.getItem('cloak_sound') !== 'off');
  const [notificationsEnabled, setNotif] = useState(() => localStorage.getItem('cloak_notifications') !== 'off');

  const effectiveTheme = theme === 'system' ? sysTheme : theme;

  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => setSysTheme(mq.matches ? 'light' : 'dark');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', effectiveTheme);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', effectiveTheme === 'light' ? '#efedff' : '#07080b');
  }, [effectiveTheme]);

  const setTheme = useCallback((t) => {
    localStorage.setItem('cloak_theme', t);
    setThemeState(t);
  }, []);

  const toggleTheme = useCallback(() => setTheme(effectiveTheme === 'dark' ? 'light' : 'dark'), [effectiveTheme, setTheme]);

  const toggleSound = useCallback(() => {
    setSound((v) => {
      localStorage.setItem('cloak_sound', v ? 'off' : 'on');
      return !v;
    });
  }, []);

  const toggleNotifications = useCallback(() => {
    setNotif((v) => {
      const next = !v;
      localStorage.setItem('cloak_notifications', next ? 'on' : 'off');
      if (next) requestNotificationPermission();
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ theme, effectiveTheme, setTheme, toggleTheme, soundEnabled, toggleSound, notificationsEnabled, toggleNotifications }),
    [theme, effectiveTheme, setTheme, toggleTheme, soundEnabled, toggleSound, notificationsEnabled, toggleNotifications]
  );

  return <PrefsCtx.Provider value={value}>{children}</PrefsCtx.Provider>;
}
