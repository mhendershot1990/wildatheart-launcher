// Integration points that still need building. Each IPC handler rejects so the UI shows a clear
// error instead of pretending to work. Replace one function at a time.

function notImplemented(feature: string): never {
  throw new Error(`${feature} is not implemented yet`);
}

export const offshoot = {
  // Look for OffShoot.app and read its version from Info.plist.
  status: () => notImplemented("OffShoot detection"),
  // Generate one hook script per event from the template (dev-docs/03 §Hook spool).
  installHooks: () => notImplemented("OffShoot hook install"),
  // Store the offshoot_hook API key in the Keychain for the hook scripts.
  setHookKey: () => notImplemented("Hook key storage"),
  // offshoot://setSource, setDestination, start — one call each, checking the response log.
  startOffload: () => notImplemented("Starting offloads in OffShoot"),
  // offshoot://restartTransfer?id=…, then the renderer calls POST /offloads/{uuid}/retry.
  restartTransfer: () => notImplemented("Restarting OffShoot transfers"),
};

export const resolve = {
  openClip: () => notImplemented("Opening clips in Resolve"),
  relinkProxies: () => notImplemented("Relinking proxies in Resolve"),
};

export const card = {
  // Walk the card (file-system info only) and group files into clips (dev-docs/03 §1).
  scan: () => notImplemented("Card scanning"),
};
