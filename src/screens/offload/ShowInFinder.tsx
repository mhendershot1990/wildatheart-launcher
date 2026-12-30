import { FolderSearch } from "lucide-react";
import { bridge } from "@/api/client";
import { useBridgeAction } from "@/api/mutations";
import { Button } from "@/components/ui/Button";

export function ShowInFinder({ folder }: { folder: string }) {
  const run = useBridgeAction();
  return (
    <Button
      size="sm"
      variant="ghost"
      icon={<FolderSearch size={12} />}
      onClick={run(() => bridge().shell.reveal(folder))}
    >
      Show in Finder
    </Button>
  );
}
