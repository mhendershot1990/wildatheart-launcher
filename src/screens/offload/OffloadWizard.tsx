import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useCopydStatus } from "@/api/copyd";
import { Modal } from "@/components/ui/Modal";
import { useProjectId } from "@/state/project";
import { DetailsStep } from "./DetailsStep";
import { ModeStep } from "./ModeStep";
import { CopyingStep } from "./PlanPreview";
import type { OffloadSource } from "./registration";
import type { ScanSummary } from "../../../shared/copyd";
import { ReviewStep } from "./ReviewStep";
import type { SendToProps } from "./SendTo";
import { useWizard, type Wizard } from "./useWizard";
import { DestinationsStep, StepBar } from "./WizardSteps";
import { WizardFooter } from "./WizardFooter";
import { nextStep, previousStep, STEP_LABELS, stepsFor, type StepId } from "./stepFlow";
import { needsStaging } from "./usePlanPreview";
import { Button } from "@/components/ui/Button";
import {
  CheckingNotice,
  ExistingBody,
  NestedNotice,
  useExistingDecision,
  type ExistingDecision,
} from "./WizardChecks";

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
      <CheckingNotice w={w} />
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

function useSendTo(w: Wizard): SendToProps | undefined {
  const { chosen, setChosen } = w;
  const onChoose = useCallback(
    (key: string, profile: string | null) =>
      setChosen((prev) => {
        const next = { ...prev };
        delete next[key];
        if (profile) next[key] = profile;
        return next;
      }),
    [setChosen],
  );
  const overrides = w.preview.data?.overrides;
  const targets = useMemo(
    () => new Map((overrides ?? []).map((o) => [o.path, o.target_folder])),
    [overrides],
  );
  if (w.form.layout !== "rules") return undefined;
  return { profiles: w.profiles, chosen, targets, onChoose };
}

function ReviewBody({ w }: BodyProps) {
  const { form, flow } = w;
  const sendTo = useSendTo(w);
  const rollName =
    form.layout === "rules" ? form.roll.trim() : (flow.state.staged?.roll_name ?? null);
  return (
    <ReviewStep
      preview={w.preview.data}
      rollName={rollName}
      items={w.items}
      excluded={w.excluded}
      onExcludedChange={w.setExcluded}
      sendTo={sendTo}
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
  const afterScan = (result: ScanSummary | null) => {
    // A source that only wraps one folder waits on the Mode step for the user's choice.
    if (result && !result.nested)
      setStep(nextStep(stepsFor(w.form.layout, needsStaging(result)), "mode"));
  };
  const scan = async () => afterScan(await flow.scan());
  const scanInner = async () => afterScan(await flow.scanInner());
  const keep = () => setStep(nextStep(w.steps, "mode"));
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
  return { next, onNext, onBack, scanInner, keep };
}

type Navigation = ReturnType<typeof useNavigation>;

function WizardBody({ nav, ...props }: BodyProps & { step: StepId; nav: Navigation }) {
  const { step, w } = props;
  const scan = w.flow.state.scan;
  return (
    <>
      <StepBody {...props} />
      {step === "mode" && scan && (
        <NestedNotice
          scan={scan}
          busy={Boolean(w.flow.state.busy)}
          onInner={() => void nav.scanInner()}
          onKeep={nav.keep}
        />
      )}
      {w.block && step !== "mode" && step !== "copy" && (
        <p className="mt-2 text-[11px] text-faint">{w.block}</p>
      )}
    </>
  );
}

function DecisionFooter({ d, busy }: { d: ExistingDecision; busy: boolean }) {
  return (
    <Button variant="ghost" onClick={() => void d.cancel()} disabled={busy}>
      Cancel — don't copy
    </Button>
  );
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
  const decision = useExistingDecision(w, setStep);
  const deciding = Boolean(decision.check) && step !== "copy";
  const busy = Boolean(w.flow.state.busy);
  const footer = deciding ? (
    <DecisionFooter d={decision} busy={busy} />
  ) : (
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
      <p className="mb-3 truncate font-mono text-[11px] text-faint">
        {w.flow.state.scan?.source ?? source.path}
      </p>
      <Notices w={w} />
      {deciding ? (
        <ExistingBody d={decision} busy={busy} />
      ) : (
        <WizardBody step={step} w={w} projectId={projectId} nav={nav} />
      )}
    </Modal>
  );
}
