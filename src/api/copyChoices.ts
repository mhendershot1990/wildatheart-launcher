import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/state/session";
import { errorMessage } from "./client";
import { choices, paths } from "./endpoints";
import { keys } from "./keys";
import { useUpdateRequired } from "./queries";
import { useRegisterThisMac } from "./thisMac";

// What files can be and where they can go (GET /api/v2/choices), the same answer for every tool.
// The launcher keeps what a copy can use, and never needs to know what a type or field means.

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
  /** Only for a file that is made from one other, such as a proxy. */
  needs_source: boolean;
  /** Files keep their names, and the folder is known before there are any. */
  plain: boolean;
}

export interface Variable {
  token: string;
  label: string;
  /** A path made of only these is plain. */
  plain: boolean;
}

/** Storage the server knows, such as a NAS. */
export interface LocationChoice {
  key: string;
  label: string;
  on_this_mac: boolean;
}

export interface TypeChoice {
  key: string;
  label: string;
  fields: FieldChoice[];
  /** The types it can come from. */
  made_from: string[];
  /** Where its files usually go; null when that varies. */
  location: string | null;
  /** The standard path first; none when it has no folder of its own. */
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

export interface Choices {
  /** null: nothing further to choose. */
  homes_label: string | null;
  homes: { id: string; name: string; folder: string | null }[];
  types: TypeChoice[];
  locations: LocationChoice[];
  can_write: boolean;
  can_edit_paths: boolean;
}

export interface CopyChoices extends Choices {
  /** Where the files go unless someone chooses; null when that varies. */
  location: string | null;
  /** What can be made from the copied clips without asking for more. */
  derived: TypeChoice[];
}

/** A card's files have their names already, so a copy keeps to the plain paths. */
function forCopying(all: Choices): CopyChoices {
  const types = all.types
    .filter(({ paths: [standard] }) => standard?.plain)
    .map((type) => ({
      ...type,
      paths: type.paths.filter(({ plain }) => plain),
      variables: type.variables.filter(({ plain }) => plain),
    }));
  const derived = all.types.filter(
    ({ paths: [standard] }) => standard?.needs_source && standard.required.length === 0,
  );
  const usual = new Set(types.map((type) => type.location));
  const [location = null] = usual.size === 1 ? usual : [];
  const locations = all.locations.filter((l) => l.on_this_mac || l.key === location);
  return { ...all, types, derived, location, locations };
}

/** What can be chosen inside `home`; without one, at the top. */
export const useCopyChoices = (home?: string, enabled = true) =>
  useQuery({
    queryKey: keys.choices(home),
    queryFn: () => choices(home),
    select: forCopying,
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
      await client.invalidateQueries({ queryKey: keys.allChoices });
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
  const newer = useUpdateRequired();
  let problem: string | undefined;
  if (newer) problem = `The server needs Relay ${newer} or newer`;
  else if (top.error) problem = errorMessage(top.error);
  else if (top.data?.can_write === false) problem = "You can't add files";
  return { ready: signedIn && top.isSuccess && !problem, signedOut: !signedIn, problem };
}
