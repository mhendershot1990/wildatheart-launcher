import { useState } from "react";
import { useLookups } from "@/api/lookups";
import { useStartOffload } from "@/api/mutations";
import { useCameras, useProject, useRolls, useShootDays, useVolumes } from "@/api/queries";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useProjectId } from "@/state/project";
import type { MountedVolume } from "../../../shared/bridge";
import {
  DestinationsStep,
  destinationPath,
  ReviewStep,
  reviewRows,
  RollStep,
  StepBar,
  type RollForm,
} from "./WizardSteps";

const STEPS = ["Roll", "Destinations", "Review"];

function Footer({
  step,
  setStep,
  last,
  onClose,
  onStart,
  busy,
}: {
  step: number;
  setStep: (n: number) => void;
  last: boolean;
  onClose: () => void;
  onStart: () => void;
  busy: boolean;
}) {
  return (
    <>
      <Button variant="ghost" onClick={step === 0 ? onClose : () => setStep(step - 1)}>
        {step === 0 ? "Cancel" : "Back"}
      </Button>
      {last ? (
        <Button variant="primary" onClick={onStart} disabled={busy}>
          {busy ? "Starting…" : "Start offload"}
        </Button>
      ) : (
        <Button variant="primary" onClick={() => setStep(step + 1)}>
          Continue
        </Button>
      )}
    </>
  );
}

/** Everything the wizard reads: project, its cameras/days/rolls, and mounted destinations. */
function useWizardData(projectId: string) {
  const targets = (useVolumes().data ?? []).filter((v) => v.kind === "nas" || v.kind === "shuttle");
  return {
    project: useProject(projectId).data,
    cameras: useCameras(projectId).data ?? [],
    days: useShootDays(projectId).data ?? [],
    rolls: useRolls(projectId).data ?? [],
    lookups: useLookups(projectId),
    targets,
  };
}

function registration(
  projectId: string,
  source: MountedVolume,
  form: RollForm,
  targets: MountedVolume[],
  existing: boolean,
) {
  return {
    project: projectId,
    roll_name: form.roll,
    camera_uuid: form.camera,
    shoot_day_uuid: form.day,
    source_root: source.mount_path,
    volume_name: source.name,
    destination_labels: targets
      .filter((t) => form.destinations.includes(t.mount_path))
      .map((t) => t.name),
    reoffload: existing,
  };
}

export function OffloadWizard({ source, onClose }: { source: MountedVolume; onClose: () => void }) {
  const projectId = useProjectId();
  const { project, cameras, days, rolls, lookups, targets } = useWizardData(projectId);
  const start = useStartOffload(projectId);
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<RollForm>({
    roll: source.name,
    camera: null,
    day: null,
    destinations: [],
  });
  const set = (f: Partial<RollForm>) => setForm((prev) => ({ ...prev, ...f }));
  const labels = {
    day: lookups.day(form.day)?.day_number,
    camera: lookups.camera(form.camera)?.label,
  };
  const existing = rolls.some((r) => r.name === form.roll);
  const submit = () =>
    start.mutate(registration(projectId, source, form, targets, existing), { onSuccess: onClose });
  const footer = (
    <Footer
      step={step}
      setStep={setStep}
      last={step === STEPS.length - 1}
      onClose={onClose}
      onStart={submit}
      busy={start.isPending}
    />
  );
  return (
    <Modal title={`Offload ${source.name}`} onClose={onClose} width="max-w-2xl" footer={footer}>
      <StepBar steps={STEPS} current={step} />
      {step === 0 && (
        <RollStep form={form} set={set} cameras={cameras} days={days} existing={existing} />
      )}
      {step === 1 && project && (
        <DestinationsStep
          form={form}
          set={set}
          project={project}
          targets={targets}
          preview={destinationPath(project, form, labels)}
        />
      )}
      {step === 2 && <ReviewStep rows={reviewRows(source, form, labels, targets)} />}
    </Modal>
  );
}
