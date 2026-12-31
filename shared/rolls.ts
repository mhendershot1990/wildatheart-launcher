// Offloading one roll into the generic asset system (/api/v2, dev-docs/18 "the thin line").

/** AssetOut: anything the server tracks. */
export interface CatalogAsset {
  id: string;
  type: string;
  name: string;
  belongs_to: string | null;
  folder: string | null;
  fields: Record<string, unknown>;
}

export interface RollRequest {
  /** The folder with the clips. */
  source: string;
  /** The asset the clips will belong to. */
  home: string;
  /** Values for the server's fields: day, session, camera, roll. */
  fields: Record<string, string>;
}

/** How sending a copied roll to the server went. */
export interface RollResult {
  jobId: string;
  /** Clips the server has. */
  clips: number;
  error?: string;
}
