import { useVersion } from "@/api/queries";
import { PageHeader } from "@/components/ui/Panel";
import { ConnectionFields } from "../login/ConnectionFields";
import { Account } from "./Account";
import { ResolveApp, Section } from "./fields";
import { ThisMac } from "./ThisMac";

export function Settings() {
  const version = useVersion().data;
  return (
    <div className="flex-1 overflow-auto">
      <PageHeader title="Settings" />
      <div className="px-6">
        <ThisMac />
        <Section title="Server" body="Changing the address signs you out.">
          <ConnectionFields />
        </Section>
        <Account />
        <Section title="DaVinci Resolve" body="Makes the proxies after a copy.">
          <ResolveApp />
        </Section>
        <Section title="About">
          <p className="text-xs text-muted">Relay {version}</p>
        </Section>
      </div>
    </div>
  );
}
