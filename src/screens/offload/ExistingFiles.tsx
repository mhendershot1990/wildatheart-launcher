import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Table, Td, Th } from "@/components/ui/Table";
import type { DestinationCheck, TargetCheck } from "../../../shared/copyd";
import { ExistingList } from "./ExistingList";
import { existingSummary, joinLabels, overwriteLabel, type ExistingSummary } from "./existing";

// Shown instead of starting the copy when planned files are already at a destination.
// wah-copyd replaces an existing target without comparing it (copy-manager CopyPipeline), so
// nothing is overwritten unless the user says so here, naming the destination.

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function DestinationRow({ d }: { d: DestinationCheck }) {
  return (
    <tr>
      <Td className="font-medium">{d.label}</Td>
      <Td className="tabular-nums text-muted">{d.checked}</Td>
      <Td className="tabular-nums">{d.identical + d.different}</Td>
      <Td className="tabular-nums text-muted">{d.identical}</Td>
      <Td className={d.different > 0 ? "tabular-nums text-warn" : "tabular-nums text-muted"}>
        {d.different}
        {d.unreadable > 0 && ` (${d.unreadable} unreadable)`}
      </Td>
    </tr>
  );
}

function PerDestination({ check }: { check: TargetCheck }) {
  return (
    <div className="overflow-auto rounded-md border border-line">
      <Table>
        <thead>
          <tr>
            <Th>Destination</Th>
            <Th>Planned</Th>
            <Th>Already there</Th>
            <Th>Identical</Th>
            <Th>Different</Th>
          </tr>
        </thead>
        <tbody>
          {check.destinations.map((d) => (
            <DestinationRow key={d.label} d={d} />
          ))}
        </tbody>
      </Table>
    </div>
  );
}

/** An existing ASC-MHL history is normal for a re-offload or retry: information, not a conflict. */
function History({ check }: { check: TargetCheck }) {
  const lines = check.destinations.flatMap((d) =>
    d.history.map((h) => ({ key: `${d.label}|${h.folder}`, label: d.label, ...h })),
  );
  if (lines.length === 0) return null;
  return (
    <div className="rounded-md bg-raised px-2.5 py-1.5 text-[11px] text-muted">
      An earlier copy went here (ASC-MHL history found), which is normal for a re-offload or retry;
      this copy adds a new generation:
      <ul className="mt-1">
        {lines.map((h) => (
          <li key={h.key}>
            {h.label}: <span className="font-mono">{h.folder || "(project folder)"}/ascmhl</span> ·{" "}
            {plural(h.generations, "generation")}
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface ExistingActions {
  busy: boolean;
  onExclude: () => void;
  onOverwrite: () => void;
  /** Why excluding isn't possible (too many to list), or null. */
  excludeBlock: string | null;
}

function Exclude({ s, actions }: { s: ExistingSummary; actions: ExistingActions }) {
  return (
    <div className="flex flex-col gap-1">
      <div>
        <Button
          size="sm"
          onClick={actions.onExclude}
          disabled={actions.busy || actions.excludeBlock !== null}
        >
          Exclude {plural(s.files, "existing file")}
        </Button>
      </div>
      <p className="text-[11px] text-faint">
        {actions.excludeBlock ??
          "Registers the offload again without them: they're listed with the roll but this copy doesn't copy or verify them (on any destination). A clip with one existing file is left out whole."}
      </p>
    </div>
  );
}

function Overwrite({ s, actions }: { s: ExistingSummary; actions: ExistingActions }) {
  const [sure, setSure] = useState(false);
  const needsConfirm = s.different > 0;
  return (
    <div className="flex flex-col gap-1.5">
      {needsConfirm && (
        <label className="flex items-start gap-2 text-[11px] text-warn">
          <input
            type="checkbox"
            className="mt-0.5 accent-accent"
            checked={sure}
            onChange={(e) => setSure(e.target.checked)}
          />
          Replace {plural(s.different, "different file")} on {joinLabels(s.differentOn)} with the
          card's version. The files there now are deleted and can't be recovered.
        </label>
      )}
      <div>
        <Button
          size="sm"
          variant={needsConfirm ? "danger" : "secondary"}
          onClick={actions.onOverwrite}
          disabled={actions.busy || (needsConfirm && !sure)}
        >
          {overwriteLabel(s)}
        </Button>
      </div>
    </div>
  );
}

export function ExistingFiles({ check, ...actions }: ExistingActions & { check: TargetCheck }) {
  const s = existingSummary(check);
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-warn">
        {plural(s.files, "planned file")} {s.files === 1 ? "is" : "are"} already on{" "}
        {joinLabels(s.existingOn)}: {s.identical} identical, {s.different} different. Nothing has
        been copied yet.
      </p>
      <PerDestination check={check} />
      <History check={check} />
      <p className="text-[11px] text-faint">
        Identical means the same size and modification time as on the card (not hashed). The copy
        engine replaces a file that's already there without comparing it, and has no way to skip
        one, so skipping identical files isn't offered.
      </p>
      <ExistingList existing={check.existing} />
      <Exclude s={s} actions={actions} />
      <Overwrite s={s} actions={actions} />
    </div>
  );
}
