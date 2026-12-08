import { Loader2 } from "lucide-react";

export function Splash() {
  return (
    <div className="drag flex h-full items-center justify-center text-muted">
      <Loader2 size={18} className="animate-spin" />
    </div>
  );
}
