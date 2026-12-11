import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { bridge } from "@/api/client";
import { PageHeader } from "@/components/ui/Panel";
import { Tabs } from "@/components/ui/Tabs";
import { Section, SettingToggle } from "./fields";
import { AccountSettings, PathSettings, ResolveSettings, ServerSettings } from "./SettingsSections";
import { CopyEngineSettings } from "./CopyEngineSettings";

type Tab = "server" | "account" | "paths" | "copy" | "resolve" | "general";

const TABS: ReadonlyArray<{ id: Tab; label: string }> = [
  { id: "server", label: "Server" },
  { id: "account", label: "Account" },
  { id: "paths", label: "Storage" },
  { id: "copy", label: "Copy engine" },
  { id: "resolve", label: "Resolve" },
  { id: "general", label: "General" },
];

function GeneralSettings() {
  const version = useQuery({ queryKey: ["app-version"], queryFn: () => bridge().getVersion() });
  return (
    <>
      <Section title="Behaviour">
        <SettingToggle
          name="showInMenuBar"
          label="Show in menu bar (offload when a card is inserted)"
        />
        <SettingToggle
          name="notifications"
          label="Notify when a roll is secured or an offload fails"
        />
      </Section>
      <Section title="About">
        <div className="text-xs text-muted">Wild at Heart Launcher {version.data ?? ""}</div>
      </Section>
    </>
  );
}

const PANES: Record<Tab, () => ReactNode> = {
  server: ServerSettings,
  account: AccountSettings,
  paths: PathSettings,
  copy: CopyEngineSettings,
  resolve: ResolveSettings,
  general: GeneralSettings,
};

export function Settings() {
  const [tab, setTab] = useState<Tab>("server");
  const Pane = PANES[tab];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title="Settings" subtitle="Settings for this workstation." />
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      <div className="flex-1 overflow-auto px-6">
        <Pane />
      </div>
    </div>
  );
}
