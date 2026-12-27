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
  next: StepId;
  busy?: FlowBusy;
  scanned: boolean;
  /** Leaving Destinations registers the file list first (big sources). */
  stagesNext: boolean;
  block: string | null;
  onBack: () => void;
  onNext: () => void;
  onClose: () => void;
}

export function nextLabel({ step, next, busy, scanned, stagesNext }: FooterProps): string {
  if (busy) return BUSY[busy];
  if (step === "source") return scanned ? "Continue" : "Scan";
  if (step === "destinations" && stagesNext) return "Register files";
  return next === "copy" ? "Start copy" : "Continue";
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
  return (
    <>
      <Button
        variant="ghost"
        onClick={step === "source" ? onClose : onBack}
        disabled={Boolean(busy)}
      >
        {step === "source" ? "Cancel" : "Back"}
      </Button>
      <Button variant="primary" onClick={onNext} disabled={Boolean(busy) || block !== null}>
        {nextLabel(props)}
      </Button>
    </>
  );
}
