import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { Info } from "lucide-react";

const ToastContext = createContext<(message: string) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState<string | null>(null);
  const show = useCallback((text: string) => {
    setMessage(text);
    window.setTimeout(() => setMessage((m) => (m === text ? null : m)), 2400);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      {message && (
        <div className="fixed bottom-5 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-2 rounded-lg border border-line-strong bg-raised px-4 py-2.5 text-[13px] shadow-xl">
          <Info size={14} className="text-accent" />
          {message}
        </div>
      )}
    </ToastContext.Provider>
  );
}

/** Placeholder handler for actions that will call the server / OffShoot / Resolve later. */
export function useNotWired() {
  const show = useContext(ToastContext);
  return useCallback(
    (action: string) => () => show(`${action} — not wired up yet (UI scaffold)`),
    [show],
  );
}
