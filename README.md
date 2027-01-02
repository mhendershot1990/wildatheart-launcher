# Relay

Copies cards, drives and folders, checks every file, and keeps a list of the copies on this Mac. It works without a server. With **Server Management** it files footage where `wah-server` says, registers the clips as assets, and can have DaVinci Resolve Studio make proxies afterwards. Relay never encodes media itself. Design docs: `../dev-docs/` (19 for Relay, 20 for proxies).

| Screen | Does |
|---|---|
| **Copy** | Copy a folder to one or more others, or where the server says. Pause, resume, copy what's missing. Shows each copy's verified backups and its files. |
| **Settings** | This Mac's name and folders on the server, the server's address, the account, and where Resolve is. |

Not in Relay for now: syncing audio, building timelines, rendering clips you pick, and workflows. The old versions depended on the old server and were removed; they come back on the new one.

## How it fits together

```
window (React, sandboxed)         main process (Node)
  src/screens/                      electron/copies/     copies, and registering their clips
  src/api/ ── window.launcher ────  electron/proxies/    proxies made by Resolve
              (shared/bridge.ts)    electron/engine/     starts and stops the copy helper
                                    electron/copyd/      talks to the copy helper (wah-copyd)
                                    electron/http.ts     server calls, with the token from the Keychain
                                    electron/events.ts   the server's live events
                                    electron/updater/    installs new versions from the NAS
```

- **All server calls go through the main process.** The server has no CORS (the window is a `file://` page), and the session token never reaches the window. `net.fetch` uses the macOS trust store, so the Caddy CA installed at workstation setup works with no extra config.
- Every request carries `Authorization`, `X-WAH-Workstation` and `X-Request-ID`. A 401 anywhere signs the user out.
- When the server needs a newer Relay (`min_client_version` in `GET /health`), Server Management is off and says so. Copying without it still works.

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
npm test           # vitest
```

## Copying

With **Server Management** ticked, the server says what can be chosen and where each folder goes, and the clips become assets once every file is verified. The launcher shows the server's types and fields without knowing what they mean. **Copy to** picks one of the server's locations. A row can use one of the server's paths, and admins can make new ones, for every project. What couldn't be sent waits in `registered-copies.json` and is tried again every minute. It needs a copy helper with the `group` command, which 0.1.0 doesn't have.

**Make proxies when the copy is done** (`electron/proxies/`, design: dev-docs/20) starts DaVinci Resolve without a window once the clips are registered, renders each clip with a preset saved in Resolve's local library, and registers the files. It waits while someone has Resolve open. `render.lua` runs in Resolve's own script runner (`fuscript`), which **reaches any Resolve that is open**: never run it, or a test that uses it, while someone is working in Resolve. What is still to be made waits in `proxies.json`.

Copying needs the copy helper. In development the app uses `WAH_COPYD_PATH` if set, else
`bin/wah-copyd`, else a release build in a sibling checkout:
`../../copy-manager/.build/release/wah-copyd` (relative to this repo; build it with
`swift build -c release` in copy-manager). Without one, Copy shows "The copy engine isn't
running" with the paths it tried; the app retries on the next copy.

The helper also writes a file for every event, meant for the old server. Relay deletes them when it
starts the helper (`electron/copyd/service.ts`), until the helper stops writing them.

`WAH_SERVER_URL` / `WAH_WORKSTATION_ID` override the stored settings in an unpackaged app only and
are never saved.

The server URL must be `https://` (plain `http://` only for `127.0.0.1` / `localhost`).
Changing it signs out.

## Build a real app

```bash
npm run dist:dir   # unsigned .app for this Mac → release/mac-*/
npm run dist       # universal .dmg + .zip → release/
```

Unsigned builds open with right-click → Open the first time.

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
- electron-builder's `beforePack` hook (`scripts/copyd/beforePack.mjs`) fails `npm run dist` / `dist:dir` when `bin/wah-copyd` or `bin/ffprobe` is missing, not executable or not universal. `WAH_ALLOW_MISSING_COPYD=1` lets a build go ahead when they're **absent** (a broken one still fails): for PR CI and throwaway local builds only, never a release. `npm run dev` doesn't package and doesn't need the helper (see `WAH_COPYD_PATH` above).
- To move to a new helper: publish the copyd release (drafts are invisible to a read-only token), then set `version` and `sha256` (the hex from its `.zip.sha256` asset) in `copyd-version.json` in a PR.

### Releasing

1. Bump `version` in `package.json` in a PR (and `copyd-version.json` if the helper changed), merge.
2. `git tag -a v0.2.0 -m v0.2.0 && git push origin v0.2.0`

### Installing on a workstation

[`scripts/install/Install Relay.command`](scripts/install/Install%20Relay.command) installs or updates the app from the NAS with no Gatekeeper prompt, so unsigned builds open without `xattr` or "Open Anyway". Copy it once into `<NAS share>/_WildAtHeart/software/launcher/` (next to the version folders the server syncs). Editors double-click it in Finder, and it:

1. lists the version folders, newest first, and asks which to install (pick the one promoted in **Admin → Software**; the script can't ask the server without logging in),
2. checks the zip against its `.sha256` and checks the bundle id and version inside it,
3. quits Relay if it's running, after asking (make sure nothing is being copied),
4. replaces `/Applications/Relay.app`, asking for an admin password only if the account can't write there, and puts the old copy back if that fails,
5. removes `com.apple.quarantine` and opens the app.

Run from inside one version folder, it installs that version. If double-clicking says it lacks access privileges, the NAS dropped the executable bit: run `chmod +x` on it from a Mac, or start it with `bash "Install Relay.command"`. While builds are unsigned, the in-app updater refuses updates (`electron/updater/launcher.ts`, `checkTeam`), so this script is also how every update gets installed.
