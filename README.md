# Wild at Heart Launcher

Electron app that runs on each workstation: pick a project, browse raw media and proxies, offload cards, drives and folders (with the bundled `wah-copyd` copy engine), and send clips to DaVinci Resolve Studio as Resolve jobs (import, sync, timelines, proxy renders), which a Resolve worker runs. The launcher never encodes media. It talks to `wah-server` (see `../dev-docs/`).

> **Status:** the UI talks to the real server API. Login, sessions, projects, shoot days, cameras and rolls work against `wah-server` today. Screens for clips, offloads and Resolve jobs call the endpoints from `dev-docs/04-api.md` (`/resolve-jobs`, `/render-presets`, `/workflows`); an endpoint a server doesn't have yet shows "Not available on this server yet". Offloads run through `wah-copyd` (two steps: set up, then check where everything lands and copy; the source is read by itself); workflows are optional everywhere. A file can go to several locations, and a shuttle drive can have its own path. A Full workflow goes on to Resolve by itself once its copy is verified. Resolve on this Mac is checked by `electron/resolveStatus.ts` (installed + version, running, External scripting, the headless worker); the title bar's Resolve dot opens the checks in Settings → This Mac.

## How it fits together

```
renderer (React, sandboxed)          main process (Node)                  wah-server
  src/api/queries.ts  ──┐
  src/api/mutations.ts ─┼─ window.launcher ─ electron/ipc.ts ─ electron/http.ts ── HTTPS /api/v1/*
  src/api/live.ts ──────┘   (shared/bridge.ts)   │              electron/events.ts ─ SSE /api/v1/events
                                                 ├ electron/credentials.ts  token in Keychain (safeStorage)
                                                 ├ electron/settings.ts     ~/Library/Application Support/…/settings.json
                                                 ├ electron/volumes.ts      /Volumes listing, eject
                                                 ├ electron/engine/         wah-copyd + updater wiring (copyd:*, updater:*)
                                                 │   └ electron/copyd/      helper process, offload flow, spool sender
                                                 └ electron/resolveStatus.ts Resolve on this Mac (resolve:status, read-only)
```

- **All server calls go through the main process.** The server has no CORS (the renderer is a `file://` page), and the session token never reaches the renderer. `net.fetch` uses the macOS trust store, so the Caddy CA installed at workstation setup works with no extra config.
- Every request carries `Authorization`, `X-WAH-Workstation` and `X-Request-ID`; creating POSTs add `Idempotency-Key`; PATCH sends `If-Match` (dev-docs/04).
- Errors keep the server's shape (`ApiError` with `code`, `message`, `details`, `request_id`). A 401 anywhere signs the user out; a 404 on a list shows "not available on this server yet".
- Data loading is [TanStack Query](https://tanstack.com/query). Live events (`offload.updated`, `resolve_job.*`, `asset.updated`, …) invalidate the matching queries in `src/api/live.ts`.
- `GET /health` gates the app: `min_client_version` newer than the app shows "Update required".

## Develop

```bash
nvm use            # Node version from .nvmrc
npm ci             # never `npm install` in CI; lockfile is the source of truth
npm run dev        # Vite + Electron with hot reload

# Against a local server (from ../server):
#   uv run wah-server migrate && uv run wah-server create-admin --username you
#   uv run wah-server serve --port 8000
npm run dev:local  # same, with the server URL forced to http://127.0.0.1:8000 for this run
#   WAH_WORKSTATION_ID=<uuid> npm run dev:local   also forces the id this Mac gets at sign-in
npm run lint       # eslint + prettier --check
npm run typecheck
npm test           # vitest: every screen renders from fixture API responses
```

**Copy without a server** (on the sign-in window, or **Copy (new)** in the sidebar) copies a folder to one or more others, checks every file and keeps a list on this Mac. It needs no login (`src/screens/copies/`, `electron/copies/`).

With **Server Management** ticked there, the server says what can be chosen and where each folder goes, and the clips become assets once every file is verified. The launcher shows the server's types and fields without knowing what they mean. **Copy to** picks one of the server's locations. A row can use one of the server's paths, and admins can make new ones, for every project. What couldn't be sent waits in `registered-copies.json` and is tried again every minute. It needs a copy helper with the `group` command, which 0.1.0 doesn't have.

**Make proxies when the copy is done** (`electron/proxies/`, design: dev-docs/20) starts DaVinci Resolve without a window once the clips are registered, renders each clip with a preset saved in Resolve's local library, and registers the files. It waits while someone has Resolve open. `render.lua` runs in Resolve's own script runner (`fuscript`), which **reaches any Resolve that is open**: never run it, or a test that uses it, while someone is working in Resolve. What is still to be made waits in `proxies.json`.

Offloads need the copy helper. In development the app uses `WAH_COPYD_PATH` if set, else
`bin/wah-copyd`, else a release build in a sibling checkout:
`../../copy-manager/.build/release/wah-copyd` (relative to this repo; build it with
`swift build -c release` in copy-manager). Without one, Volumes shows "The copy engine isn't
running" with the paths it tried; the app retries on the next offload.

`WAH_SERVER_URL` / `WAH_WORKSTATION_ID` override the stored settings in an unpackaged app only and
are never saved.

The server URL must be `https://` (plain `http://` only for `127.0.0.1` / `localhost`).
Changing it signs out, forgets the copy-agent key and holds the helper's unsent events until
someone signs in to the new server.

## Build a real app

```bash
npm run dist:dir   # unsigned .app for this Mac → release/mac-*/
npm run dist       # universal .dmg + .zip → release/
```

Unsigned builds open with right-click → Open the first time.

## Layout

| Path | What |
|---|---|
| `shared/bridge.ts` | The typed contract between main process and renderer |
| `electron/` | Window, IPC handlers, HTTP, SSE, Keychain, settings, volumes, integration stubs |
| `src/api/` | Types, client, one function per endpoint, query hooks, mutations, live events |
| `src/test/` | Fake bridge + fixtures in the server's shapes, used only by tests |
| `src/components/ui/` | Buttons, pills, tables, fields, modal, toast |
| `src/components/shell/` | Title bar, project switcher, sidebar |
| `src/screens/` | Login, Projects, Raw media, Proxies, Volumes + offload wizard, Offloads, Transcode jobs, Settings |

## CI/CD

Follows `../dev-docs/09-ci-cd.md`:

- **Everything pinned**: exact versions in `package.json` (CI fails on `^`/`~`), committed `package-lock.json`, Node in `.nvmrc`, npm in the workflows, every Action by full commit SHA, runner images by version (`macos-15`, `ubuntu-24.04`). Renovate opens PRs for updates.
- **Install scripts**: npm `allowScripts` in `package.json` lists every dependency install script that's been reviewed (denied: `electron-winstaller`, `fsevents`).
- **`ci.yml`** (PRs + `main`): lint, types, tests, `npm audit`, and an unsigned `.app` build on macOS. That build has no token for the private copyd repo, so it packages **without** the copy helper, with `WAH_ALLOW_MISSING_COPYD=1` set to let it through the guard (below).
- **`release.yml`** (tag `vX.Y.Z` on `main`, matching `package.json` version): builds the universal `.dmg`/`.zip`, writes sha256 files, publishes a GitHub Release. Signs and notarizes only when these repo secrets exist, otherwise builds unsigned with a warning:

| Secret | Value |
|---|---|
| `MAC_CERT_P12_BASE64` | Developer ID Application certificate (.p12, base64) |
| `MAC_CERT_PASSWORD` | its password |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | for notarization |
| `COPYD_READ_TOKEN` | **required.** Fine-grained PAT, resource owner `mhendershot1990`, only the `wildatheart-copyd` repo, permission *Contents: Read-only*. The launcher's own `GITHUB_TOKEN` can't read another private repo. The release job fails if it's missing. |

### The copy helper (wah-copyd)

The app ships `wah-copyd` and its LGPL `ffprobe` in `Contents/Resources/bin`, with their licences, the FFmpeg source offer and `release.json` in `Contents/Resources/licenses/wah-copyd`. They come from a **published** release of `mhendershot1990/wildatheart-copyd`, pinned exactly in `copyd-version.json`:

```json
{ "repository": "mhendershot1990/wildatheart-copyd", "version": "0.1.0", "sha256": "<sha256 of wah-copyd-0.1.0.zip>" }
```

- `npm run fetch-copyd` (= `node scripts/fetch-copyd.mjs`) downloads `wah-copyd-<version>.zip` and its `.zip.sha256` from tag `v<version>` (with `gh` if installed, else the REST API; needs `GH_TOKEN` or `GITHUB_TOKEN`), checks the zip's sha256 against the pin **and** the `.sha256` asset, checks `release.json`'s version, unzips into `bin/` and checks both binaries are executable and universal (`lipo -archs`: arm64 + x86_64). Any mismatch fails.
- `node scripts/fetch-copyd.mjs --from path/to/wah-copyd-<version>.zip` does the same from a local zip (e.g. copy-manager's `.build/dist/`; a sibling `.zip.sha256` is checked too when present).
- electron-builder's `beforePack` hook (`scripts/copyd/beforePack.mjs`) fails `npm run dist` / `dist:dir` when `bin/wah-copyd` or `bin/ffprobe` is missing, not executable or not universal. `WAH_ALLOW_MISSING_COPYD=1` lets a build go ahead when they're **absent** (a broken one still fails): for PR CI and throwaway local builds only, never a release. `npm run dev` doesn't package and doesn't need the helper (see `WAH_COPYD_PATH` in `electron/copyd/WIRING.md`).
- To move to a new helper: publish the copyd release (drafts are invisible to a read-only token), then set `version` and `sha256` (the hex from its `.zip.sha256` asset) in `copyd-version.json` in a PR.

### Releasing

1. Bump `version` in `package.json` in a PR (and `copyd-version.json` if the helper changed), merge.
2. `git tag -a v0.2.0 -m v0.2.0 && git push origin v0.2.0`

### Installing on a workstation

[`scripts/install/Install Launcher.command`](scripts/install/Install%20Launcher.command) installs or updates the app from the NAS with no Gatekeeper prompt, so unsigned builds open without `xattr` or "Open Anyway". Copy it once into `<NAS share>/_WildAtHeart/software/launcher/` (next to the version folders the server syncs). Editors double-click it in Finder, and it:

1. lists the version folders, newest first, and asks which to install (pick the one promoted in **Admin → Software**; the script can't ask the server without logging in),
2. checks the zip against its `.sha256` and checks the bundle id and version inside it,
3. quits the launcher if it's running, after asking (make sure no offload is in progress),
4. replaces `/Applications/Wild at Heart Launcher.app`, asking for an admin password only if the account can't write there, and puts the old copy back if that fails,
5. removes `com.apple.quarantine` and opens the app.

Run from inside one version folder, it installs that version. If double-clicking says it lacks access privileges, the NAS dropped the executable bit: run `chmod +x` on it from a Mac, or start it with `bash "Install Launcher.command"`. While builds are unsigned, the in-app updater refuses updates (`electron/updater/launcher.ts`, `checkTeam`), so this script is also how every update gets installed.

## Wiring checklist

What's left once the server phases land. Each item is one place in the code.

| Feature | Where | Needs |
|---|---|---|
| Open a clip in the editor's Resolve (button disabled, says why) | the Resolve plugin | the plugin's job runner |
| `session` jobs ("My open Resolve" target, disabled) | `src/screens/transcode/sendGate.ts` | the plugin's job runner |
| Clip Awareness upload | after offload reaches `reconciling` | `POST /offloads/{uuid}/clip-metadata` |
| Generated types | replace `src/api/types.ts` | `openapi-typescript` against `/api/v1/openapi.json` |

## API gaps

The launcher needs these from the server beyond what `dev-docs/04-api.md` promises today. Each is marked `ASSUMED` in `src/api/types.ts`.

| Needed | Used by |
|---|---|
| The Macs that run Resolve jobs, readable by non-admins (today only `GET /admin/workstations`) | Transcode jobs → Macs that run Resolve jobs |
| A per-worker "last seen" (`last_seen_at` is any request from that workstation, the launcher included) | Settings → This Mac "Headless worker" (uses the worker process on this Mac and the last job it claimed) |
| `JobOut` says who sent the job | Cancel (shown to producers/admins only, who may cancel any job) |
| Clip list rows include `copies`, `bytes` and which presets have proxies (`has_proxy`) | Raw media, Proxies (shows each clip's latest job item from the newest 20 jobs instead) |
| `PATCH` responses / `GET /me` include `display_name` (today it comes from the login response) | Title bar after restart |
