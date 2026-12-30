import { useEffect, useRef, useState } from "react";
import { useCopydStatus } from "@/api/copyd";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useProjectId } from "@/state/project";
import { CheckStep } from "./CheckStep";
import { CopyingStep } from "./CopyingStep";
import type { OffloadSource } from "./registration";
import { SetupStep } from "./SetupStep";
import { StepBar } from "./StepBar";
import { STEP_LABELS, STEPS, type StepId } from "./stepFlow";
import { useWizard, type Wizard } from "./useWizard";
import {
  CheckingNotice,
  ExistingBody,
  NestedNotice,
  useExistingDecision,
  type ExistingDecision,
} from "./WizardChecks";
import { WizardFooter } from "./WizardFooter";

// Offload a card, drive or folder (dev-docs/03 §1-3): set everything up on one page, check where
// it lands, copy. With an offload as the source, the files it still has waiting are copied.

function Notices({ w }: { w: Wizard }) {
  const engine = useCopydStatus().data;
  const error = w.flow.state.error;
  return (
    <>
      {engine && engine.helper !== "ready" && engine.error && (
        <p className="mb-3 text-[11px] text-err">Copy engine: {engine.error}</p>
      )}
      {error && <p className="mb-3 text-xs text-err">{error}</p>}
      <CheckingNotice w={w} />
      <NestedNotice w={w} />
    </>
  );
}

function useNavigation(w: Wizard, step: StepId, setStep: (s: StepId) => void) {
  const { flow } = w;
  const onNext = async () => {
    if (!flow.state.scan) return void flow.scan();
    if (step === "setup" && !w.registersNext) return setStep("check");
    const reg = w.registration();
    if (!reg) return;
    if (step === "setup") return void ((await flow.stage(reg)) && setStep("check"));
    if (await flow.run(reg)) setStep("copy");
  };
  return { onNext, onBack: () => setStep("setup") };
}

/** The scan runs by itself when the window opens. */
function useScanOnOpen(scan: () => Promise<unknown>) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    void scan();
  });
}

function StepBody({ step, w }: { step: StepId; w: Wizard }) {
  if (step === "setup") return <SetupStep w={w} />;
  if (step === "check") return <CheckStep w={w} />;
  return w.flow.state.started ? <CopyingStep started={w.flow.state.started} /> : null;
}

function DecisionFooter({ d, busy }: { d: ExistingDecision; busy: boolean }) {
  return (
    <Button variant="ghost" onClick={() => void d.cancel()} disabled={busy}>
      Cancel — don't copy
    </Button>
  );
}

const titleOf = ({ name, offload }: OffloadSource) =>
  offload ? `Copy the rest of ${name}` : `Offload ${name}`;

export function OffloadWizard({ source, onClose }: { source: OffloadSource; onClose: () => void }) {
  const projectId = useProjectId();
  const [step, setStep] = useState<StepId>("setup");
  const w = useWizard(projectId, source, step);
  const nav = useNavigation(w, step, setStep);
  useScanOnOpen(w.flow.scan);
  // Every way out (Cancel, X, backdrop) withdraws an offload that never started.
  const dismiss = () => {
    w.flow.close();
    onClose();
  };
  const decision = useExistingDecision(w, setStep);
  const deciding = Boolean(decision.check) && step !== "copy";
  const { busy: busyWith, scan } = w.flow.state;
  const busy = Boolean(busyWith);
  const footer = deciding ? (
    <DecisionFooter d={decision} busy={busy} />
  ) : (
    <WizardFooter
      step={step}
      busy={busyWith}
      scanned={Boolean(scan)}
      block={w.block}
      onBack={nav.onBack}
      onNext={() => void nav.onNext()}
      onClose={dismiss}
    />
  );
  return (
    <Modal title={titleOf(source)} onClose={dismiss} width="max-w-5xl" footer={footer}>
      <StepBar steps={STEPS.map((s) => STEP_LABELS[s])} current={step === "setup" ? 0 : 1} />
      <p className="mb-3 truncate font-mono text-[11px] text-faint">
        {scan?.source ?? source.path}
      </p>
      <Notices w={w} />
      {deciding ? <ExistingBody d={decision} busy={busy} /> : <StepBody step={step} w={w} />}
    </Modal>
  );
}
