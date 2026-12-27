import { useState } from "react";
import { useCopydStatus } from "@/api/copyd";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useProjectId } from "@/state/project";
import type { ScanSummary } from "../../../shared/copyd";
import { CopyingStep } from "./CopyingStep";
import { DestinationsStep } from "./DestinationsStep";
import { FilesStep } from "./FilesStep";
import type { OffloadSource } from "./registration";
import { ReviewStep } from "./ReviewStep";
import { StepBar } from "./StepBar";
import { nextStep, previousStep, STEP_LABELS, STEPS, type StepId } from "./stepFlow";
import { useWizard, type Wizard } from "./useWizard";
import {
  CheckingNotice,
  ExistingBody,
  NestedNotice,
  useExistingDecision,
  type ExistingDecision,
} from "./WizardChecks";
import { WizardFooter } from "./WizardFooter";

// Offload a card, drive or folder (dev-docs/03 §1-3): scan → tag and place its files →
// destinations per copy job → review the plan → copy. With an offload as the source, the files
// it still has waiting get their copy jobs.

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
    </>
  );
}

function useNavigation(w: Wizard, step: StepId, setStep: (s: StepId) => void) {
  const { flow } = w;
  const run = async () => {
    const reg = w.registration();
    if (reg && (await flow.run(reg))) setStep("copy");
  };
  const afterScan = (result: ScanSummary | null) => {
    // A source that only wraps one folder waits on the first step for the user's choice.
    if (result && (!result.nested || w.rest)) setStep("files");
  };
  const scan = async () => afterScan(await flow.scan());
  const scanInner = async () => afterScan(await flow.scanInner());
  const stage = async () => {
    const reg = w.registration();
    if (reg && (await flow.stage(reg))) setStep("review");
  };
  const onNext = async () => {
    if (step === "source" && !flow.state.scan) return scan();
    if (step === "destinations" && w.registersNext) return stage();
    if (step === "review") return run();
    setStep(nextStep(step));
  };
  const onBack = () => setStep(previousStep(step));
  return { onNext, onBack, scanInner, keep: () => setStep("files") };
}

type Navigation = ReturnType<typeof useNavigation>;

function SourceStep({ w, nav }: { w: Wizard; nav: Navigation }) {
  const scan = w.flow.state.scan;
  return (
    <>
      <p className="text-xs text-muted">
        {w.rest
          ? "Reads the source again and lists the files that still wait for a copy job."
          : "Lists every file on the source. Nothing is copied yet: you tag the files, pick where they go and see the plan first."}
      </p>
      {scan && !w.rest && (
        <NestedNotice
          scan={scan}
          busy={Boolean(w.flow.state.busy)}
          onInner={() => void nav.scanInner()}
          onKeep={nav.keep}
        />
      )}
    </>
  );
}

function StepBody({ step, w, nav }: { step: StepId; w: Wizard; nav: Navigation }) {
  if (step === "source") return <SourceStep w={w} nav={nav} />;
  if (step === "files") return <FilesStep w={w} />;
  if (step === "destinations") return <DestinationsStep w={w} />;
  if (step === "review") return <ReviewStep w={w} />;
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
  const [step, setStep] = useState<StepId>("source");
  const w = useWizard(projectId, source, step);
  const nav = useNavigation(w, step, setStep);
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
      next={nextStep(step)}
      busy={busyWith}
      scanned={Boolean(scan)}
      stagesNext={w.registersNext}
      block={w.block}
      onBack={nav.onBack}
      onNext={() => void nav.onNext()}
      onClose={dismiss}
    />
  );
  return (
    <Modal title={titleOf(source)} onClose={dismiss} width="max-w-5xl" footer={footer}>
      <StepBar steps={STEPS.map((s) => STEP_LABELS[s])} current={STEPS.indexOf(step)} />
      <p className="mb-3 truncate font-mono text-[11px] text-faint">
        {scan?.source ?? source.path}
      </p>
      <Notices w={w} />
      {deciding ? (
        <ExistingBody d={decision} busy={busy} />
      ) : (
        <StepBody step={step} w={w} nav={nav} />
      )}
      {!deciding && w.block && <p className="mt-3 text-[11px] text-faint">{w.block}</p>}
    </Modal>
  );
}
