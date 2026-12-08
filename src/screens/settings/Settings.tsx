import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Toggle } from "@/components/ui/Field";
import { PageHeader } from "@/components/ui/Panel";
import { Tabs } from "@/components/ui/Tabs";
import { useNotWired } from "@/components/ui/Toast";
import {
  AccountSettings,
  OffShootSettings,
  PathSettings,
  ResolveSettings,
  Section,
  ServerSettings,
} from "./SettingsSections";

type Tab = "server" | "account" | "paths" | "offshoot" | "resolve" | "general";

const TABS: ReadonlyArray<{ id: Tab; label: string }> = [
  { id: "server", label: "Server" },
  { id: "account", label: "Account" },
  { id: "paths", label: "Storage" },
  { id: "offshoot", label: "OffShoot" },
  { id: "resolve", label: "Resolve" },
  { id: "general", label: "General" },
];

function GeneralSettings() {
  const notWired = useNotWired();
  const [tray, setTray] = useState(true);
  const [notify, setNotify] = useState(true);
  const [version, setVersion] = useState("dev");
  useEffect(() => {
    void window.launcher?.getVersion().then(setVersion);
  }, []);
  return (
    <>
      <Section title="Behaviour">
        <Toggle
          checked={tray}
          onChange={setTray}
          label="Show in menu bar (offload when a card is inserted)"
        />
        <Toggle
          checked={notify}
          onChange={setNotify}
          label="Notify when a roll is secured or an offload fails"
        />
      </Section>
      <Section title="About">
        <div className="text-xs text-muted">Wild at Heart Launcher {version}</div>
        <div className="flex gap-2">
          <Button onClick={notWired("Check for updates")}>Check for updates</Button>
          <Button variant="ghost" onClick={notWired("Open logs")}>
            Show logs
          </Button>
        </div>
      </Section>
    </>
  );
}

const PANES: Record<Tab, () => React.ReactNode> = {
  server: ServerSettings,
  account: AccountSettings,
  paths: PathSettings,
  offshoot: OffShootSettings,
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
