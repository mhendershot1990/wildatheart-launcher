# Wiring wah-copyd and the updater into the launcher

`electron/copyd/` and `electron/updater/` are self-contained: they import nothing from the rest of
`electron/`, `shared/` or `src/`. This note lists what the IPC layer has to add to use them.
Wired up in `electron/engine/` (handlers in `handlers.ts`, lifecycle in `index.ts`).

## Main process (`electron/main.ts` / `electron/ipc.ts`)

The launcher's settings and credentials modules (`electron/settings.ts`, `electron/credentials.ts`
from the in-progress app wiring) are passed in as getters:

```ts
import { createElectronCopydService, type SessionAccess } from "./copyd/electron";
import { createElectronUpdater, installUpdateOnQuit } from "./updater/electron";
import { hasAgentKey, saveAgentKey, clearAgentKey } from "./copyd/agentKey";

const session: SessionAccess = {
  serverUrl: () => readSettings().serverUrl,
  workstationId: () => readSettings().workstationId,
  sessionToken: () => readToken(),
};

// after app.whenReady():
const copyd = createElectronCopydService(session); // throws if the binary is missing
void copyd.start(); // spawns wah-copyd, waits for `ready`, starts the spool sender

const updater = createElectronUpdater({ ...session, nasMountPath: () => readSettings().nasMountPath });
const stopHelper = () => copyd.stop(); // pauses running jobs; they resume next start
const quitHook = updater
  ? installUpdateOnQuit(updater, {
      // Ask while the helper still answers: no swap with unfinished jobs or unsent events.
      canSwap: () =>
        canSwapNow({
          helperStatus: () => copyd.request("status") as Promise<HelperStatus>,
          senderPending: () => copyd.sender.current.pending,
        }),
      stopHelper,
      onDeferred: (reason) => log.info(`Update held until a later quit: ${reason}`),
    })
  : null;
// The quit hook owns the quit sequence (guard → stop helper → swap). Without an updater (dev,
// unpackaged), stop the helper directly. Don't register both.
if (!quitHook) app.on("before-quit", () => void stopHelper());
updater?.start(); // now + hourly
```

(`canSwapNow` and `HelperStatus` come from `./updater/swapGuard`.)

- Call `updater.checkNow()` when the SSE stream delivers `software.promoted`
  (`electron/events.ts`).
- Call `copyd.sender.kick()` after login and after the copy-agent key is saved, so events spooled
  while logged out go out straight away.
- "Restart to update" calls `await quitHook.relaunch()`. It runs the same guard and returns
  `{ ok: false, reason }` instead of quitting when a copy is unfinished; show the reason.
- When `updater.current.launcher.rollback` is true, show its `message` ("Rolling back to X…")
  rather than "Update available": an admin promoted an older build on purpose.

## Frame list (`fileTypes.ts`)

`offloads.scan` and `offloads.start` read `GET /api/v1/file-types` (the session's token, 5 s
timeout) and pass its `frame` list to wah-copyd as `frameExtensions`, so the helper groups image
sequences exactly like the server (its metadata records are matched to the server's clips). One
read per `scan` and one per `start`; the index job reuses the copy job's params. If the read
fails the param is left out and wah-copyd uses its built-in default (logged with
`console.warn`); an offload is never blocked by it. `retry` keeps the clips grouped when the job
was created, and wah-copyd's `rerun` reuses the job's stored list. The pinned wah-copyd 0.1.0
ignores the param (its params are a plain JSON object); 0.2.0 and later honour it.

## IPC channels to add (`ipc.ts`, `preload.ts`, `shared/bridge.ts`, `src/test/fakeBridge.ts`)

These replace the `offshoot:*` and `card:scan` stubs in `electron/integrations.ts`.

| Channel | Handler | Notes |
|---|---|---|
| `copyd:status` | `copyd.status()` | `{helper, version, protocol, spool, sender}` |
| `copyd:scan` | `copyd.offloads.scan(mountPath)` | returns the summary under a `scanId`, with `source` and `nested` (the folder holds only one folder, `engine/sourceShape.ts`); the scan (manifest path, counts) stays in main |
| `copyd:scan-inner` | `copyd.offloads.scan(keptScan.source/nested.inner)` | takes `scanId`; "use the inner folder instead": scans the kept scan's only folder and forgets the outer scan |
| `copyd:manifest` | `readManifestFiles(keptScan.manifestPath)` | takes `scanId`; the scan's files (`path`, `size`, `kind`, `clip` hint) for the wizard's list and inline plan preview |
| `copyd:stage` | `copyd.offloads.stage(reg, keptScan)` | takes `(reg, scanId)`; POST /offloads + manifest pages, no commit, once per scan: a big source is previewed by offload uuid |
| `copyd:register` | `offloads.stage` + `offloads.commit`, or `offloads.commitStaged` | takes `(reg, scanId)`; a staged offload is PATCHed to `reg` first; a refused commit keeps it staged (refusals become actionable messages, `copyd/register.ts`); returns the server's `CommitOut` (kept in main) |
| `copyd:discard` | `copyd.offloads.cancel(stagedUuid)` | takes `scanId`; the wizard closed: forgets the scan and cancels its staged offload |
| `copyd:add-jobs` | `copyd.offloads.addJobs(...)` | takes `(offloadUuid, {jobs, tags, copy_rows, exclude}, scanId)`; copy jobs for the files of a registered offload that still wait; kept like a registration, with the new jobs only |
| `copyd:withdraw` | `copyd.offloads.withdraw(keptCommit, added)` | takes `offloadUuid`; takes back what `register` or `add-jobs` made before it starts; the scan stays |
| `copyd:check-targets` | `engine/targetCheck.ts` over `offloads.planPages(keptCommit)` | takes `offloadUuid` (registered here, not started); per destination: planned targets already on disk, identical (size + mtime) or different, and any `ascmhl/` history |
| `copyd:start` | `copyd.offloads.start(keptCommit, overwrite)` | takes `(offloadUuid, {overwrite?})`, only for registrations kept here. One wah-copyd job per copy job, with that job's own `verifyMode` and `hashAlgos` (`copyd/startJobs.ts`); one that can't start is cancelled on the server and the others go on. Refused while planned targets exist (checked again now) unless `overwrite` confirms a check the user saw; only then is `overwrite: true` passed to `startJob`. The pinned 0.1.0 ignores that field and replaces targets, so the launcher's check is the only guard until the pin moves |
| `copyd:retry` | `copyd.offloads.retry(copyJobUuid, jobId, destinationLabel?)` | the job must be this copy job's (`externalRef`) in this helper |
| `copyd:cancel` | `copyd.offloads.cancel(offloadUuid, jobIds)` | the whole offload; same job check |
| `copyd:cancel-job` | `copyd.offloads.cancelCopyJob(copyJobUuid, jobIds)` | one copy job: its files wait for another one |
| `copyd:pause` / `copyd:resume` | `copyd.request("pause"/"resume", {jobId})` | |
| `copyd:jobs` | `copyd.request("jobs", {limit})` | |
| `copyd:queue` / `copyd:move-job` | `status().queue` / `copyd.request("moveJob", {jobId, direction})` | this workstation's waiting copies, next one first; one runs at a time |
| `copyd:set-agent-key` | `saveAgentKey(key)` then `copyd.sender.kick()` | replaces `offshoot:set-hook-key`; key never returns to the renderer |
| `copyd:has-agent-key` | `hasAgentKey()` | |
| events `copyd:event` | `copyd.onEvent(e => win.webContents.send("copyd:event", e))` | `progress`, `fileFinished`, `jobState`, `jobCompleted`, `volumeRemoved`, `metadataReady`, `memoryPressure`, `internalError` |
| events `copyd:status` | `copyd.onStatus(s => win.webContents.send("copyd:status", s))` | |
| `updater:status` / `updater:check` / `updater:relaunch` | `updater.current` / `updater.checkNow()` / `quitHook.relaunch()` | plus push on `onStatus` |

Types for the bridge: copy `ScanResult`, `JobDetail`, `OffloadRegistration`, `CommitOut` from
`electron/copyd/types.ts`, `CopydStatus` from `service.ts`, `UpdaterStatus` from
`updater/updater.ts`. Remove `OffloadStartRequest` and the `offshoot` bridge group.

`OffloadRegistration` is the `POST /offloads` body minus `file_count`/`bytes` (filled in from the
scan): `project, roll_name?, camera_uuid?, shoot_day_uuid?, source_root, volume_name?,
volume_uuid?, reoffload?, jobs, tags, copy_rows, exclude`. Each of `jobs` has its own
`destinations`, `verify_mode` and `extra_checksums`; `workflow: null` is the files placed by hand.
A destination is `{kind: "locations"}` (each file goes to the locations of its paths) or a shuttle
drive with an optional path of its own. The plan's `targets` give each file's path per destination
root; this needs the wah-copyd release after 0.1.0.

## Packaging

- `electron-builder.yml` has `extraResources: bin/{wah-copyd,ffprobe}` → `Contents/Resources/bin`
  and `bin/licenses` → `Contents/Resources/licenses` (licences, FFmpeg source offer, `release.json`
  under `licenses/wah-copyd/`). `bin/` is git-ignored and filled by `node scripts/fetch-copyd.mjs`
  from the copyd release pinned (version + sha256) in `copyd-version.json`; `--from <zip>` uses a
  local `wah-copyd-<version>.zip` instead. It verifies the sha256 against the pin and the release's
  `.zip.sha256`, and that both binaries are executable and universal.
- `release.yml` runs it with the `COPYD_READ_TOKEN` secret (read-only access to the copyd repo)
  before `npm run dist`, and checks the built app contains both binaries afterwards.
- electron-builder's `beforePack` hook (`scripts/copyd/beforePack.mjs`) fails any package build
  whose `bin/` lacks either binary or has a non-executable / non-universal one, so a missing helper
  no longer slips through as a warning. `WAH_ALLOW_MISSING_COPYD=1` (set only by `ci.yml`'s PR
  package job, which has no token) allows a build with the binaries *absent*.
- Both are Mach-O files inside the bundle, so electron-builder signs them with the app's identity
  and hardened runtime (entitlements are inherited); `codesign --verify --deep --strict` on the
  update path covers them.
- Development: set `WAH_COPYD_PATH=/path/to/copy-manager/.build/release/wah-copyd` (it finds
  `.build/ffprobe/ffprobe` itself), or drop a build in `<repo>/bin/`.

## Behaviour worth knowing

- **Spool sender:** oldest first, 5 s timeout, delete after 2xx (incl. `duplicate`). 401/403 pause
  it (state `unauthorized`), network/5xx back off 5 s → 5 min. 400/404/409/413/422 move the file
  to `<spool>/rejected/` with a `.reason.txt` so one bad file can't block the queue (the doc says
  "stays"; this keeps it but out of the way). `job.completed` / `metadata.ready` upload their file
  in pages *before* the spool file is deleted, so a crash mid-upload simply redoes it.
- **Retry** holds the sender while it runs wah-copyd `retry` + `POST /retry`, so a fast retry
  can't upload its log under the old attempt.
- **Updater** replaces any version that differs from the promoted one (older too: promoting the
  previous build is the documented rollback). It refuses on: path outside the NAS share, size or
  sha256 mismatch, `codesign --verify --deep --strict` failure, bundle id ≠
  `film.wildatheart.launcher`, `CFBundleShortVersionString` ≠ server version, signing team ≠ the
  running app's team, unsigned running app, or no write access to the app's folder. Only a
  packaged app updates (`createElectronUpdater` returns null in dev). The plugin is checked by
  sha256 + manifest id/version (it isn't code-signed) and installed with renames into
  `/Library/Application Support/Blackmagic Design/DaVinci Resolve/Workflow Integration Plugins`
  (needs that folder to be writable by the user).

## Helper that won't start

If `copyd.status().helper` is `"failed"`, the helper stopped with a fatal code a restart can't
fix and the launcher won't restart it. Today that's only `store_newer_than_helper`: a rollback
installed a helper older than its database (dev-docs/04, wah-copyd fatal codes). Show "Copy engine
is older than its database: ask an admin to promote a newer launcher" and disable offloads; nothing
on disk was changed, and promoting a newer build fixes it.
