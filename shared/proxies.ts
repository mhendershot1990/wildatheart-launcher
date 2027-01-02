// Files made from copied clips with Resolve, such as proxies (dev-docs/20).

/** What to make from a copy's clips. The type comes from the server's choices. */
export interface ProxyChoice {
  type: string;
  label: string;
  /** A render preset saved in Resolve. */
  preset: string;
  /** The Resolve project they are made in. A new name makes a new project. */
  project: string;
}

/** Whether this Mac can make them. */
export interface ProxySetup {
  presets: string[];
  /** Why it can't. */
  problem?: string;
}

export type ProxyState =
  | { state: "waiting"; note?: string }
  | { state: "making"; made: number; total: number }
  | { state: "done"; files: number }
  | { state: "failed"; problem: string };
