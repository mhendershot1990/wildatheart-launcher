import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useNotWired } from "@/components/ui/Toast";
import type { MountedVolume } from "@/types/api";
import { DestinationsStep, ReviewStep, RollStep, StepBar, type RollForm } from "./WizardSteps";

const STEPS = ["Roll", "Destinations", "Review"];

// Later: scan card → POST /api/v1/offloads (manifest + clip grouping) → offshoot:// setSource/setDestination/start.
export function OffloadWizard({ source, onClose }: { source: MountedVolume; onClose: () => void }) {
  const notWired = useNotWired();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<RollForm>({
    roll: source.name,
    camera: source.name.charAt(0).match(/[A-Z]/) ? source.name.charAt(0) : "A",
    day: 3,
    destinations: ["v5", "v4"],
  });
  const set = (f: Partial<RollForm>) => setForm((prev) => ({ ...prev, ...f }));
  const last = step === STEPS.length - 1;

  return (
    <Modal
      title={`Offload ${source.name}`}
      onClose={onClose}
      width="max-w-2xl"
      footer={
        <>
          <Button variant="ghost" onClick={step === 0 ? onClose : () => setStep(step - 1)}>
            {step === 0 ? "Cancel" : "Back"}
          </Button>
          {last ? (
            <Button variant="primary" onClick={notWired("Start offload in OffShoot")}>
              Start offload
            </Button>
          ) : (
            <Button variant="primary" onClick={() => setStep(step + 1)}>
              Continue
            </Button>
          )}
        </>
      }
    >
      <StepBar steps={STEPS} current={step} />
      {step === 0 && <RollStep form={form} set={set} />}
      {step === 1 && <DestinationsStep form={form} set={set} />}
      {step === 2 && <ReviewStep source={source} form={form} />}
    </Modal>
  );
}
