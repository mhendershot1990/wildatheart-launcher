import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { bridge } from "@/api/client";
import { PageHeader } from "@/components/ui/Panel";
import { Tabs } from "@/components/ui/Tabs";
import { AccountSettings } from "./AccountSettings";
import { Section, SettingToggle } from "./fields";
import { ThisMac } from "./ThisMac";

type Tab = "mac" | "account" | "general";

const TABS: ReadonlyArray<{ id: Tab; label: string }> = [
  { id: "mac", label: "This Mac" },
  { id: "account", label: "Account" },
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
  mac: ThisMac,
  account: AccountSettings,
  general: GeneralSettings,
};

export function Settings() {
  // The tab lives in the URL, so other screens can link to it.
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => t.id === params.get("tab"))?.id ?? "mac";
  const setTab = (next: Tab) => setParams({ tab: next }, { replace: true });
  const Pane = PANES[tab];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title="Settings" />
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      <div className="flex-1 overflow-auto px-6">
        <Pane />
      </div>
    </div>
  );
}
