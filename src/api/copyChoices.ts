import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/state/session";
import { errorMessage } from "./client";
import { copyChoices } from "./endpoints";
import { keys } from "./keys";
import { useRegisterThisMac } from "./thisMac";

// What the server offers a copy (GET /api/v2/copy-choices). The launcher shows it and never
// needs to know what a type or field means.

export interface FieldChoice {
  key: string;
  label: string;
  kind: "text" | "choice" | "date" | "yes_no";
  choices: string[];
  required: boolean;
  /** The files' own folder is named after it, so it starts as the source folder's name. */
  names_folder: boolean;
  /** Values already used in the same place. */
  known: string[];
}

export interface TypeChoice {
  key: string;
  label: string;
  fields: FieldChoice[];
}

export interface CopyChoices {
  /** null: nothing further to choose. */
  homes_label: string | null;
  homes: { id: string; name: string; folder: string | null }[];
  types: TypeChoice[];
}

/** What can be chosen inside `home`; without one, at the top. */
export const useCopyChoices = (home?: string, enabled = true) =>
  useQuery({
    queryKey: keys.copyChoices(home),
    queryFn: () => copyChoices(home),
    enabled,
  });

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
