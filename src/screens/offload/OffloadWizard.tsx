import { useState } from "react";
import { useCopydStatus } from "@/api/copyd";
import {
  useCameras,
  useOffloads,
  useProject,
  useRolls,
  useShootDays,
  useVolumes,
  useWorkstationMounts,
} from "@/api/queries";
import type { Project } from "@/api/types";
import type { CopydStatus } from "../../../shared/copyd";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useProjectId } from "@/state/project";
import { CopyingStep, PlanPreview } from "./PlanPreview";
import {
  buildRegistration,
  defaultRollName,
  destinationChoices,
  formProblem,
  type OffloadSource,
  type RollForm,
} from "./registration";
import { useOffloadFlow, type FlowPhase, type FlowState } from "./useOffloadFlow";
import { DestinationsStep, RollStep, StepBar } from "./WizardSteps";

const STEPS = ["Roll", "Destinations", "Plan", "Copy"];
const BUSY: Partial<Record<FlowPhase, string>> = {
  scanning: "Scanning…",
  registering: "Registering…",
  starting: "Starting…",
};

function stepFor(phase: FlowPhase, formStep: number): number {
  if (phase === "form") return formStep;
  return phase === "copying" ? 3 : 2;
}

function useChoices(project: Project | undefined, source: OffloadSource, folders: string[]) {
  const mounts = useWorkstationMounts();
  const volumes = useVolumes().data ?? [];
  if (!project) return { choices: [], nasHint: null };
  const list = mounts.data ?? [];
  const choices = destinationChoices({ project, source, mounts: list, volumes, folders });
  const nasHint = choices.some((c) => c.kind === "nas")
    ? null
    : mounts.isError
      ? "NAS unavailable: set this workstation's ID in Settings → Server."
      : `NAS unavailable: no mount for storage root "${project.storage_root_key}" on this workstation (server admin → Workstations).`;
  return { choices, nasHint };
}

interface FooterProps {
  step: number;
  phase: FlowPhase;
  problem: string | null;
  onBack: () => void;
  onNext: () => void;
  onClose: () => void;
}

function nextLabel(step: number, phase: FlowPhase): string {
  if (BUSY[phase]) return BUSY[phase];
  if (phase === "preview") return "Start copy";
  return step === 1 ? "Scan and register" : "Continue";
}

function backLabel(step: number, phase: FlowPhase): string {
  if (step === 0) return "Cancel";
  return phase === "preview" ? "Discard" : "Back";
}

function Footer({ step, phase, problem, onBack, onNext, onClose }: FooterProps) {
  if (phase === "copying") {
    return (
      <Button variant="primary" onClick={onClose}>
        Done
      </Button>
    );
  }
  const busy = Boolean(BUSY[phase]);
  const blocked = step === 1 && phase === "form" && problem !== null;
  return (
    <>
      <Button variant="ghost" onClick={step === 0 ? onClose : onBack} disabled={busy}>
        {backLabel(step, phase)}
      </Button>
      <Button variant="primary" onClick={onNext} disabled={busy || blocked}>
        {nextLabel(step, phase)}
      </Button>
    </>
  );
}

function useWizardData(projectId: string) {
  return {
    project: useProject(projectId).data,
    cameras: useCameras(projectId).data ?? [],
    days: useShootDays(projectId).data ?? [],
    rolls: useRolls(projectId).data ?? [],
    offloads: useOffloads(projectId).data ?? [],
    engine: useCopydStatus().data,
  };
}

function Notices({ engine, error }: { engine?: CopydStatus; error?: string }) {
  return (
    <>
      {engine && engine.helper !== "ready" && engine.error && (
        <p className="mb-3 text-[11px] text-err">Copy engine: {engine.error}</p>
      )}
      {error && <p className="mb-3 text-xs text-err">{error}</p>}
    </>
  );
}

function FlowBody({ state }: { state: FlowState }) {
  if (state.phase === "copying" && state.started) return <CopyingStep started={state.started} />;
  if (state.scan && state.commit) return <PlanPreview scan={state.scan} commit={state.commit} />;
  return (
    <p className="text-xs text-muted">{BUSY[state.phase]} This can take a while for a full card.</p>
  );
}

export function OffloadWizard({ source, onClose }: { source: OffloadSource; onClose: () => void }) {
  const projectId = useProjectId();
  const { project, cameras, days, rolls, offloads, engine } = useWizardData(projectId);
  const flow = useOffloadFlow(projectId);
  const [formStep, setFormStep] = useState(0);
  const [form, setForm] = useState<RollForm>({
    roll: defaultRollName(source),
    camera: null,
    day: null,
    destinations: [],
    folders: [],
  });
  const set = (f: Partial<RollForm>) => setForm((prev) => ({ ...prev, ...f }));
  const { choices, nasHint } = useChoices(project, source, form.folders);
  const existing = rolls.some((r) => r.name === form.roll.trim());
  // The server wants reoffload=true only when the roll already has a completed offload.
  const reoffload = offloads.some(
    (o) => o.roll_name === form.roll.trim() && o.status === "completed",
  );
  const phase = flow.state.phase;
  const step = stepFor(phase, formStep);
  const problem = formProblem(form);
  // Every way out (Cancel, Discard, X, backdrop) withdraws an offload that never started.
  const dismiss = () => {
    void flow.close();
    onClose();
  };
  const onNext = () => {
    if (phase === "preview") return void flow.start();
    if (formStep === 0) return setFormStep(1);
    if (project) void flow.prepare(buildRegistration(project, source, form, choices, reoffload));
  };
  const onBack = () => {
    if (phase === "preview") dismiss();
    else setFormStep(formStep - 1);
  };
  const footer = (
    <Footer
      step={step}
      phase={phase}
      problem={problem}
      onBack={onBack}
      onNext={onNext}
      onClose={dismiss}
    />
  );
  return (
    <Modal title={`Offload ${source.name}`} onClose={dismiss} width="max-w-2xl" footer={footer}>
      <StepBar steps={STEPS} current={step} />
      <p className="mb-3 truncate font-mono text-[11px] text-faint">{source.path}</p>
      <Notices engine={engine} error={flow.state.error} />
      {step === 0 && (
        <RollStep
          form={form}
          set={set}
          cameras={cameras}
          days={days}
          existing={reoffload ? "secured" : existing ? "exists" : null}
          project={projectId}
        />
      )}
      {step === 1 && project && (
        <>
          <DestinationsStep
            form={form}
            set={set}
            project={project}
            choices={choices}
            nasHint={nasHint}
          />
          {problem && <p className="mt-2 text-[11px] text-faint">{problem}</p>}
        </>
      )}
      {step >= 2 && <FlowBody state={flow.state} />}
    </Modal>
  );
}
