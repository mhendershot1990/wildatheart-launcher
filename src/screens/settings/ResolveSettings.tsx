import { useStudioWorkflows } from "@/api/queries";
import { usePresets } from "@/api/resolveQueries";
import { QueryState } from "@/components/ui/QueryState";
import { Table, Td, Th, Tr } from "@/components/ui/Table";
import { ResolveChecks } from "./ResolveChecks";
import { Section, SettingInput } from "./fields";

function PresetTable() {
  const presets = usePresets();
  return (
    <QueryState query={presets}>
      {(rows) => (
        <div className="rounded-md border border-line">
          <Table>
            <thead>
              <tr>
                <Th>Preset</Th>
                <Th>Resolve preset</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <Tr key={p.uuid}>
                  <Td>{p.label}</Td>
                  <Td className="font-mono text-[11px] text-muted">{p.resolve_preset_name}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
    </QueryState>
  );
}

function WorkflowList() {
  const workflows = useStudioWorkflows();
  return (
    <QueryState query={workflows}>
      {(rows) => (
        <ul className="flex flex-col gap-2">
          {rows.map((r) => (
            <li key={r.uuid} className="text-xs">
              <div className="font-medium">{r.label}</div>
              <div className="font-mono text-[11px] text-faint">
                {r.steps.map((s) => s.type).join(" → ")}
              </div>
            </li>
          ))}
        </ul>
      )}
    </QueryState>
  );
}

export function ResolveSettings() {
  return (
    <>
      <Section
        title="DaVinci Resolve"
        body="Resolve Studio does every render. Headless jobs run here only if this Mac is a render node with wah-resolve-worker running. The app bundle doesn't say which edition is installed: jobs need Studio."
      >
        <ResolveChecks />
        <SettingInput name="resolveAppPath" label="Resolve Studio app" />
      </Section>
      <Section title="Render presets" body="Managed by producers on the server. Read-only here.">
        <PresetTable />
      </Section>
      <Section
        title="Workflows"
        body="Saved steps for offloads and Resolve jobs. Optional: everything also works by hand. Set on the server."
      >
        <WorkflowList />
      </Section>
    </>
  );
}
