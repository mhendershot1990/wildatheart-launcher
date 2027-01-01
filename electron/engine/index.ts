import path from "node:path";
import { app, BrowserWindow, ipcMain } from "electron";
import { createCopies } from "../copies/copies";
import { createRegister } from "../copies/register";
import { createServerCopies } from "../copies/serverCopies";
import { hasAgentKey, saveAgentKey } from "../copyd/agentKey";
import {
  createElectronCopydService,
  electronServerClient,
  type SessionAccess,
} from "../copyd/electron";
import { unwrap } from "../copyd/serverClient";
import type { OffloadOut } from "../copyd/types";
import { readToken } from "../credentials";
import { createProxies } from "../proxies/proxies";
import { isResolveOpen, proxySetup, renderInResolve } from "../proxies/resolve";
import { readSettings } from "../settings";
import { createElectronUpdater, installUpdateOnQuit } from "../updater/electron";
import { canSwapNow, type HelperStatus } from "../updater/swapGuard";
import type { Updater } from "../updater/updater";
import { engineHandlers } from "./handlers";
import { EngineHolder } from "./holder";

// Main-process wiring for wah-copyd and the updater (copyd/WIRING.md): one engine for the app's
// lifetime, its events pushed to every window, and the quit sequence that stops the helper.

const session: SessionAccess = {
  serverUrl: () => readSettings().serverUrl,
  workstationId: () => readSettings().workstationId,
  sessionToken: () => readToken(),
};

function broadcast(channel: string, value: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.webContents.isDestroyed()) win.webContents.send(channel, value);
  }
}

const engine = new EngineHolder({
  create: () => createElectronCopydService(session),
  onEvent: (event) => {
    broadcast("copyd:event", event);
    register.onEvent(event);
  },
  onStatus: (status) => broadcast("copyd:status", status),
});

const onServer = {
  copyd: () => engine.get(),
  server: electronServerClient(session, session.sessionToken),
  serverUrl: session.serverUrl,
};
const proxies = createProxies({
  ...onServer,
  isResolveOpen,
  render: renderInResolve,
  file: path.join(app.getPath("userData"), "proxies.json"),
});
const register = createRegister({
  ...onServer,
  file: path.join(app.getPath("userData"), "registered-copies.json"),
  onRegistered: (jobId, { home, proxies: choice }, footage) => {
    if (choice) proxies.add(jobId, home, choice, footage);
  },
});
const SEND_WAITING_MS = 60_000;
const PROXIES_MS = 10_000;

let updater: Updater | null = null;
let quitHook: ReturnType<typeof installUpdateOnQuit> | null = null;

function installQuit(): void {
  const stopHelper = () => engine.stop();
  updater = createElectronUpdater(session, (s) => broadcast("updater:status", s));
  quitHook = updater
    ? installUpdateOnQuit(updater, {
        // Ask while the helper still answers: no swap with unfinished jobs or unsent events.
        canSwap: () =>
          canSwapNow({
            helperStatus: async () =>
              (await engine.get()).request("status") as Promise<HelperStatus>,
            senderPending: () => engine.current?.sender.current.pending ?? 0,
          }),
        stopHelper,
        onDeferred: (reason) => console.info(`Update held until a later quit: ${reason}`),
      })
    : null;
  // Without an updater (dev, unpackaged) the quit hook doesn't exist: stop the helper directly.
  if (!quitHook) app.on("before-quit", () => void stopHelper());
}

/** After app ready: start the helper (a missing binary is reported, not thrown) and the updater. */
export function startEngine(): void {
  installQuit();
  engine.get().catch((err: unknown) => console.warn(`wah-copyd not started: ${String(err)}`));
  updater?.start();
  void register.sendWaiting();
  setInterval(() => void register.sendWaiting(), SEND_WAITING_MS);
  setInterval(() => void proxies.work(), PROXIES_MS);
  app.on("will-quit", proxies.quit);
}

export function registerEngineIpc(): void {
  const handlers = engineHandlers({
    engine,
    agentKey: { save: saveAgentKey, has: hasAgentKey },
    getOffload: async (uuid) => {
      const server = electronServerClient(session, session.sessionToken);
      const path = `/api/v1/offloads/${encodeURIComponent(uuid)}`;
      return unwrap<OffloadOut>(await server.call("GET", path), "Loading the offload");
    },
    updater: {
      status: () => updater?.current ?? null,
      check: async () => (updater ? updater.checkNow() : null),
      relaunch: async () =>
        quitHook
          ? quitHook.relaunch()
          : { ok: false, reason: "updates only run in the installed app" },
    },
  });
  const { startAll, ...copies } = createCopies(() => engine.get());
  const serverCopies = createServerCopies({ ...onServer, startAll, onStarted: register.expect });
  const { registration, registerAgain } = register;
  const { proxyState, makeAgain, stopMaking } = proxies;
  const copyHandlers = Object.entries({
    ...copies,
    ...serverCopies,
    registration,
    registerAgain,
    proxySetup,
    proxyState,
    makeAgain,
    stopMaking,
  }).map(([name, fn]) => [`copies:${name}`, fn] as const);
  for (const [channel, fn] of [...Object.entries(handlers), ...copyHandlers]) {
    ipcMain.handle(channel, (_event, ...args: unknown[]) =>
      (fn as (...a: unknown[]) => unknown)(...args),
    );
  }
}

/** SSE `software.promoted`: check for the new build now rather than at the next hourly check. */
export function onServerEvent(type: string): void {
  if (type === "software.promoted") void updater?.checkNow();
}

/** After login: send events spooled while nobody was signed in. */
export function afterLogin(): void {
  engine.resumeSender();
  void register.sendWaiting();
}

/** The server URL changed: nothing spooled for the old server may go to the new one. */
export function onServerChanged(): void {
  engine.pauseSender();
}
