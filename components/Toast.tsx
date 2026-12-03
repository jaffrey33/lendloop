"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";

type Toast = { title: string; body: string; warn?: boolean };
const ToastContext = createContext<(t: Toast) => void>(() => {});

export const useToast = () => useContext(ToastContext);

// The mock's toast: one at a time, slides up, gone after ~4s. role=status so screen readers hear it.
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const [show, setShow] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const push = useCallback((t: Toast) => {
    setToast(t);
    setShow(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setShow(false), 4200);
  }, []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div
        className={`toast${show ? " show" : ""}`}
        role="status"
        aria-live="polite"
        style={{ borderLeftColor: toast?.warn ? "var(--red)" : "var(--green)" }}
      >
        {toast && (
          <div>
            <strong>{toast.title}</strong>
            <small>{toast.body}</small>
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
