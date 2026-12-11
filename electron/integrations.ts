// Integration points that still need building. Each IPC handler rejects so the UI shows a clear
// error instead of pretending to work. Replace one function at a time. (Copying is wah-copyd:
// see electron/engine/.)

function notImplemented(feature: string): never {
  throw new Error(`${feature} is not implemented yet`);
}

export const resolve = {
  openClip: () => notImplemented("Opening clips in Resolve"),
  relinkProxies: () => notImplemented("Relinking proxies in Resolve"),
};
