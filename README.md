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
- **`ci.yml`** (PRs + `main`): lint, types, tests, `npm audit`, and an unsigned `.app` build on macOS.
- **`release.yml`** (tag `vX.Y.Z` on `main`, matching `package.json` version): builds the universal `.dmg`/`.zip`, writes sha256 files, publishes a GitHub Release. Signs and notarizes only when these repo secrets exist, otherwise builds unsigned with a warning:

| Secret | Value |
|---|---|
| `MAC_CERT_P12_BASE64` | Developer ID Application certificate (.p12, base64) |
| `MAC_CERT_PASSWORD` | its password |
| `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID` | for notarization |

### Releasing

1. Bump `version` in `package.json` in a PR, merge.
2. `git tag -a v0.2.0 -m v0.2.0 && git push origin v0.2.0`
