"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";

type Toast = { title: string; body: string; warn?: boolean };
const ToastContext = createContext<(t: Toast) => void>(() => {});

export const useToast = () => useContext(ToastContext);

// Sileo-style: a pill drops in, gooey-morphs open to show the body, then collapses and leaves.
// One at a time, role=status so screen readers hear it.
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const [phase, setPhase] = useState<"hidden" | "pill" | "open">("hidden");
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const push = useCallback((t: Toast) => {
    timers.current.forEach(clearTimeout);
    setToast(t);
    setPhase("pill");
    timers.current = [
      setTimeout(() => setPhase("open"), 300),
      setTimeout(() => setPhase("pill"), 3900),
      setTimeout(() => setPhase("hidden"), 4400),
    ];
  }, []);

  const head = toast && (
    <>
      <span className="toast-badge">
        <svg viewBox="0 0 16 16" aria-hidden="true">
          {toast.warn ? <path d="M8 4v5M8 11.5v.5" /> : <path d="M4 8.5l2.5 2.5L12 5.5" />}
        </svg>
      </span>
      <strong>{toast.title}</strong>
    </>
  );

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div
        className={`toast${phase !== "hidden" ? " show" : ""}${phase === "open" ? " open" : ""}${toast?.warn ? " warn" : ""}`}
        role="status"
        aria-live="polite"
      >
        {/* Shapes only; the goo filter fuses pill + body. Text sits on top unfiltered. */}
        <div className="toast-bg" aria-hidden="true">
          <span className="toast-pill">{head}</span>
          <span className="toast-panel" />
        </div>
        {toast && (
          <>
            <div className="toast-head">
              <span className="toast-pill">{head}</span>
            </div>
            <div className="toast-desc">
              <small>{toast.body}</small>
            </div>
          </>
        )}
      </div>
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
        <filter id="toast-goo">
          <feGaussianBlur stdDeviation="5" />
          <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7" result="goo" />
          {/* Draw the crisp shapes over the goo so only the seam between pill and panel is blobby. */}
          <feComposite in="SourceGraphic" in2="goo" operator="atop" />
        </filter>
      </svg>
    </ToastContext.Provider>
  );
}
