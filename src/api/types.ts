// Response shapes from wah-server. They match server/src/wah_server/schemas.

export interface Health {
  version: string;
  db_ok: boolean;
  min_client_version: string;
}

export interface Me {
  must_change_password: boolean;
}

/** StorageRootOut: a location. */
export interface StorageRoot {
  uuid: string;
  key: string;
  label: string;
}

/** MountOut: this Mac's folder for a location. */
export interface WorkstationMount {
  storage_root_key: string;
  mount_path: string;
}

/** WorkstationOut */
export interface Workstation {
  uuid: string;
  display_name: string;
  mounts: WorkstationMount[];
}
