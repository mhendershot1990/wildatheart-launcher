import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/state/session";
import { errorMessage } from "./client";
import { copyChoices, paths } from "./endpoints";
import { keys } from "./keys";
import { useRegisterThisMac } from "./thisMac";

// What the server offers a copy (GET /api/v2/copy-choices). The launcher shows it and never
// needs to know what a type or field means.

export interface FieldChoice {
  key: string;
  label: string;
  kind: "text" | "choice" | "date" | "yes_no";
  choices: string[];
  /** The files' own folder is named after it, so it starts as the source folder's name. */
  names_folder: boolean;
  /** Values already used in the same place. */
  known: string[];
}

export interface PathChoice {
  /** null: the standard path. */
  name: string | null;
  /** Its pattern, e.g. `{project.folder}/VIDEO/{day}/{roll}`. */
  folder: string;
  /** The fields that must be filled in. */
  required: string[];
  /** More than one source can go in its folder, so each keeps a folder of its own there. */
  shared: boolean;
}

export interface Variable {
  token: string;
  label: string;
}

/** Storage the server knows, such as a NAS. */
export interface LocationChoice {
  key: string;
  label: string;
}

export interface TypeChoice {
  key: string;
  label: string;
  fields: FieldChoice[];
  /** The standard path first. */
  paths: PathChoice[];
  /** What a new path can be made of; none when the type can't have one. */
  variables: Variable[];
}

export interface PathPreview {
  type: string;
  belongs_to: string;
  fields: Record<string, string | boolean>;
  folder: string;
}

export interface PathSave {
  type: string;
  name: string;
  folder: string;
  /** The name of the path it changes. */
  replaces: string | null;
}

export interface CopyChoices {
  /** null: nothing further to choose. */
  homes_label: string | null;
  homes: { id: string; name: string; folder: string | null }[];
  types: TypeChoice[];
  /** Where the files go unless someone chooses; null when that varies. */
  location: string | null;
  /** That one, and the others this Mac has. */
  locations: LocationChoice[];
  can_edit_paths: boolean;
}

/** What can be chosen inside `home`; without one, at the top. */
export const useCopyChoices = (home?: string, enabled = true) =>
  useQuery({
    queryKey: keys.copyChoices(home),
    queryFn: () => copyChoices(home),
    enabled,
  });

/** The folder a path that isn't saved yet would give. */
export const usePathPreview = (ask: PathPreview) =>
  useQuery({
    queryKey: keys.pathPreview(ask),
    queryFn: () => paths.preview(ask),
    enabled: ask.folder.trim() !== "",
    retry: false,
  });

/** After a path changes, so may every choice and target that uses it. */
function usePathChange<A>(change: (args: A) => Promise<null>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: keys.allCopyChoices });
      await client.invalidateQueries({ queryKey: keys.copyTargets });
    },
  });
}

export const useSavePath = () => usePathChange((body: PathSave) => paths.save(body));

export const useDeletePath = () =>
  usePathChange(({ type, name }: { type: string; name: string }) => paths.remove(type, name));

/** Whether Server Management can be used now, and if not, why. */
export function useServerReady(): { ready: boolean; signedOut: boolean; problem?: string } {
  const signedIn = useSession().status === "signed-in";
  const registered = useRegisterThisMac(signedIn);
  const top = useCopyChoices(undefined, signedIn && registered);
  return {
    ready: signedIn && top.isSuccess,
    signedOut: !signedIn,
    problem: top.error ? errorMessage(top.error) : undefined,
  };
}
