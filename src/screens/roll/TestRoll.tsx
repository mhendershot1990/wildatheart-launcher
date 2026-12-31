import { PageHeader } from "@/components/ui/Panel";
import { EngineBanner } from "@/screens/offload/EngineBanner";
import { RollForm } from "./RollForm";
import { RollJobs } from "./RollJobs";

/** The thin line (dev-docs/18): one BRAW roll into a project of the new system. */
export function TestRoll() {
  return (
    <div className="overflow-y-auto pb-6">
      <PageHeader
        title="Test roll"
        subtitle="Copies one BRAW roll into a project of the new system. Test footage only."
      />
      <EngineBanner />
      <div className="flex max-w-2xl flex-col gap-4 px-6">
        <RollForm />
        <RollJobs />
      </div>
    </div>
  );
}
