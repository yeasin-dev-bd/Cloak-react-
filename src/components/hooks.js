import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

export function useGoBack(fallback = '/') {
  const navigate = useNavigate();
  return useCallback(() => {
    if (window.history.state && window.history.state.idx > 0) navigate(-1);
    else navigate(fallback, { replace: true });
  }, [navigate, fallback]);
}

export function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

// Re-renders every `interval` ms and returns the ms left until `iso` (or null if no deadline).
export function useMsLeft(iso, interval = 1000) {
  const calc = () => (iso ? new Date(iso).getTime() - Date.now() : null);
  const [ms, setMs] = useState(calc);
  useEffect(() => {
    setMs(calc());
    if (!iso) return undefined;
    const t = setInterval(() => setMs(calc()), interval);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iso, interval]);
  return ms;
}
