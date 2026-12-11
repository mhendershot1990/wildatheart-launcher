import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle2 } from "lucide-react";

type Tone = "info" | "error";
type Show = (message: string, tone?: Tone) => void;

const ToastContext = createContext<Show>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string; tone: Tone } | null>(null);
  const show = useCallback<Show>((message, tone = "info") => {
    setToast({ message, tone });
    window.setTimeout(() => setToast((t) => (t?.message === message ? null : t)), 3500);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 left-1/2 z-[60] flex max-w-lg -translate-x-1/2 items-center gap-2 rounded-lg border border-line-strong bg-raised px-4 py-2.5 text-[13px] shadow-xl"
        >
          {toast.tone === "error" ? (
            <AlertCircle size={14} className="shrink-0 text-err" />
          ) : (
            <CheckCircle2 size={14} className="shrink-0 text-ok" />
          )}
          {toast.message}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): Show {
  return useContext(ToastContext);
}
