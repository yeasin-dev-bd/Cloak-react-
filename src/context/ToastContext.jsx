import { createContext, useCallback, useContext, useRef, useState } from 'react';

const ToastCtx = createContext(null);
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null);
  const timer = useRef(null);

  const showToast = useCallback((message, type = '') => {
    clearTimeout(timer.current);
    setToast({ message, type, id: Date.now() });
    timer.current = setTimeout(() => setToast(null), 2200);
  }, []);

  return (
    <ToastCtx.Provider value={showToast}>
      {children}
      {toast && (
        <div key={toast.id} className={`toast ${toast.type}`} role="status">
          {toast.type === 'success' ? '✓ ' : toast.type === 'error' ? '✕ ' : ''}
          {toast.message}
        </div>
      )}
    </ToastCtx.Provider>
  );
}
