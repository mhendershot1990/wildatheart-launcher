import { Button } from "@/components/ui/Button";
import type { FlowBusy } from "./useOffloadFlow";
import type { StepId } from "./stepFlow";

const BUSY: Record<FlowBusy, string> = {
  scanning: "Scanning…",
  staging: "Registering files…",
  starting: "Starting…",
  checking: "Checking destinations…",
  withdrawing: "Withdrawing…",
};

export interface FooterProps {
  step: StepId;
  busy?: FlowBusy;
  scanned: boolean;
  /** Why the next button is off, said next to it. */
  block: string | null;
  onBack: () => void;
  onNext: () => void;
  onClose: () => void;
}

export function nextLabel({ step, busy, scanned }: FooterProps): string {
  if (busy) return BUSY[busy];
  if (!scanned) return "Read the files again";
  return step === "check" ? "Start copy" : "Continue";
}

export function WizardFooter(props: FooterProps) {
  const { step, busy, block, onBack, onNext, onClose } = props;
  if (step === "copy") {
    return (
      <Button variant="primary" onClick={onClose}>
        Done
      </Button>
    );
  }
  const first = step === "setup";
  return (
    <>
      {block && !busy && (
        <p role="status" className="mr-auto self-center text-xs text-warn">
          {block}
        </p>
      )}
      <Button variant="ghost" onClick={first ? onClose : onBack} disabled={!first && Boolean(busy)}>
        {first ? "Cancel" : "Back"}
      </Button>
      <Button variant="primary" onClick={onNext} disabled={Boolean(busy) || block !== null}>
        {nextLabel(props)}
      </Button>
    </>
  );
}
