import { useState, type ReactNode } from "react";
import { useCopydStatus } from "@/api/copyd";
import { Modal } from "@/components/ui/Modal";
import { useProjectId } from "@/state/project";
import { DetailsStep } from "./DetailsStep";
import { ModeStep } from "./ModeStep";
import { CopyingStep } from "./PlanPreview";
import type { OffloadSource } from "./registration";
import { ReviewStep } from "./ReviewStep";
import { useWizard, type Wizard } from "./useWizard";
import { DestinationsStep, StepBar } from "./WizardSteps";
import { WizardFooter } from "./WizardFooter";
import { nextStep, previousStep, STEP_LABELS, stepsFor, type StepId } from "./stepFlow";
import { needsStaging } from "./usePlanPreview";

// Offload a card or folder (dev-docs/03 §1-3): mode → scan → (camera card: missing values) →
// review the plan → destinations → copy. Big sources pick destinations before the plan.

function Notices({ w }: { w: Wizard }) {
  const engine = useCopydStatus().data;
  const error = w.flow.state.error;
  return (
    <>
      {engine && engine.helper !== "ready" && engine.error && (
        <p className="mb-3 text-[11px] text-err">Copy engine: {engine.error}</p>
      )}
      {error && <p className="mb-3 text-xs text-err">{error}</p>}
    </>
  );
}

type BodyProps = { w: Wizard; projectId: string };

function DetailsBody({ w, projectId }: BodyProps) {
  const props = { form: w.form, set: w.set, cameras: w.cameras, days: w.days };
  return (
    <DetailsStep {...props} existing={w.existing} preview={w.preview.data} project={projectId} />
  );
}

function ReviewBody({ w }: BodyProps) {
  const { form, flow } = w;
  const rollName =
    form.layout === "rules" ? form.roll.trim() : (flow.state.staged?.roll_name ?? null);
  return (
    <ReviewStep
      preview={w.preview.data}
      rollName={rollName}
      items={w.items}
      excluded={w.excluded}
      onExcludedChange={w.setExcluded}
    />
  );
}

function DestinationsBody({ w }: BodyProps) {
  if (!w.project) return null;
  const registersNext = w.big && !w.flow.state.staged;
  const props = { form: w.form, set: w.set, project: w.project, choices: w.choices };
  return <DestinationsStep {...props} nasHint={w.nasHint} registersNext={registersNext} />;
}

function ModeBody({ w }: BodyProps) {
  return w.project ? <ModeStep form={w.form} set={w.set} project={w.project} /> : null;
}

function CopyBody({ w }: BodyProps) {
  const { started, commit } = w.flow.state;
  return started ? <CopyingStep started={started} commit={commit} /> : null;
}

const BODIES: Record<StepId, (props: BodyProps) => ReactNode> = {
  mode: ModeBody,
  details: DetailsBody,
  review: ReviewBody,
  destinations: DestinationsBody,
  copy: CopyBody,
};

function StepBody({ step, ...props }: BodyProps & { step: StepId }) {
  const Body = BODIES[step];
  return <Body {...props} />;
}

function useNavigation(w: Wizard, step: StepId, setStep: (s: StepId) => void) {
  const { flow } = w;
  const next = nextStep(w.steps, step);
  const run = async () => {
    const reg = w.registration();
    if (reg && (await flow.run(reg))) setStep("copy");
  };
  const scan = async () => {
    const result = await flow.scan();
    if (result) setStep(nextStep(stepsFor(w.form.layout, needsStaging(result)), "mode"));
  };
  const stage = async () => {
    const reg = w.registration();
    if (reg && (await flow.stage(reg))) setStep(next);
  };
  const onNext = async () => {
    if (step === "mode" && !flow.state.scan) return scan();
    if (step === "destinations" && w.big && !flow.state.staged) return stage();
    if (next === "copy") return run();
    setStep(next);
  };
  const onBack = async () => {
    const back = previousStep(w.steps, step);
    // Going back to a big source's destinations withdraws its registered file list.
    if (back === "destinations" && flow.state.staged) await flow.unstage();
    setStep(back);
  };
  return { next, onNext, onBack };
}

export function OffloadWizard({ source, onClose }: { source: OffloadSource; onClose: () => void }) {
  const projectId = useProjectId();
  const [step, setStep] = useState<StepId>("mode");
  const w = useWizard(projectId, source, step);
  const nav = useNavigation(w, step, setStep);
  // Every way out (Cancel, X, backdrop) withdraws an offload that never started.
  const dismiss = () => {
    w.flow.close();
    onClose();
  };
  const footer = (
    <WizardFooter
      step={step}
      next={nav.next}
      busy={w.flow.state.busy}
      scanned={Boolean(w.flow.state.scan)}
      stagesNext={w.big && !w.flow.state.staged}
      block={w.block}
      onBack={() => void nav.onBack()}
      onNext={() => void nav.onNext()}
      onClose={dismiss}
    />
  );
  return (
    <Modal title={`Offload ${source.name}`} onClose={dismiss} width="max-w-3xl" footer={footer}>
      <StepBar steps={w.steps.map((s) => STEP_LABELS[s])} current={w.steps.indexOf(step)} />
      <p className="mb-3 truncate font-mono text-[11px] text-faint">{source.path}</p>
      <Notices w={w} />
      <StepBody step={step} w={w} projectId={projectId} />
      {w.block && step !== "mode" && step !== "copy" && (
        <p className="mt-2 text-[11px] text-faint">{w.block}</p>
      )}
    </Modal>
  );
}
