# Wild at Heart Launcher

Electron app that runs on each workstation: pick a project, browse raw media and proxies, offload camera cards (via OffShoot), and queue headless Resolve proxy renders. It talks to `wah-server` (see `../dev-docs/`).

> **Status: UI scaffold.** Every screen runs on mock data in `src/mock/`. Buttons that would call the server, OffShoot or Resolve show a "not wired up yet" toast. No backend logic exists yet.

## Develop

```bash
nvm use            # Node version from .nvmrc
npm ci             # never `npm install` in CI; lockfile is the source of truth
npm run dev        # Vite + Electron with hot reload
npm run lint       # eslint + prettier --check
npm run typecheck
npm test           # vitest smoke tests: every screen renders
```

## Build a real app

```bash
npm run dist:dir   # unsigned .app for this Mac → release/mac-*/
npm run dist       # universal .dmg + .zip → release/
```

Unsigned builds open with right-click → Open the first time.

## Layout

| Path | What |
|---|---|
| `electron/main.ts`, `electron/preload.ts` | Window + minimal sandboxed bridge (`window.launcher`) |
| `src/types/api.ts` | Hand-written mirror of the server API/data model. Replace with `openapi-typescript` output once the server publishes `/api/v1/openapi.json`. |
| `src/mock/` | Mock data in the API's shapes |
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
