# Relay (wah-launcher)

Electron + React + Vite + Tailwind v4 workstation app for the Wild at Heart pipeline. Design docs: `../dev-docs/` (API `04`, data model `02`, write flow `03`, CI/CD `09`).

**Current state:** screens read and write the real server API through `src/api/`. Endpoints the server hasn't built yet show "Not available on this server yet". Offloads run through the bundled `wah-copyd` helper (`electron/copyd/`, wired up in `electron/engine/`, channels `copyd:*`); Resolve jobs go to the server (`/resolve-jobs`) and run in a Resolve worker; the launcher only checks Resolve on this Mac (`electron/resolveStatus.ts`, channel `resolve:status`) and never encodes media itself. Exception: proxies after a copy (`electron/proxies/`), which start Resolve on this Mac. Never run `electron/proxies/render.lua` or `fuscript` in a test: it reaches the Resolve that is open. README has the wiring checklist and the API gaps.

- Server calls go renderer → `window.launcher.api.request` → main process (`electron/http.ts`). Never `fetch` the server from the renderer (no CORS, and the token lives only in the main process).
- Keep `src/api/types.ts` in step with `../server/src/wah_server/schemas/`. Fields the server doesn't provide yet are marked `ASSUMED`.
- One function per endpoint in `src/api/endpoints.ts`; screens use hooks from `queries.ts` / `mutations.ts`, and render through `QueryState` for loading/error/empty.
- New IPC: add it to `shared/bridge.ts`, `electron/preload.ts` and `electron/ipc.ts` (copy engine: `electron/engine/handlers.ts`), and to the fake in `src/test/fakeBridge.ts`. Copy-engine types the renderer sees live in `shared/copyd.ts`; `electron/copydTypesCheck.ts` fails the typecheck if they drift from `electron/copyd/`.
- Tests use `src/test/fakeBridge.ts` + fixtures; there is no mock data in the app.

## Rules

- Exact versions only. Add deps with `npm install --save-exact`; never commit `^`/`~`. New install scripts must be reviewed (`npm install-scripts ls`) and approved or denied.
- `npm run lint && npm run typecheck && npm test` must pass. ESLint enforces size limits (300 lines/file, 80 lines/function, complexity 8, depth 3) — split components instead of raising them. `src/mock/` is exempt.
- Renderer is sandboxed (`contextIsolation`, no `nodeIntegration`). Anything needing Node/OS access goes through `electron/preload.ts` → `ipcMain.handle` in `electron/main.ts`. The preload must stay CommonJS (`preload.cjs`).
- Status colours/labels come from `src/lib/status.ts` (mirrors the server lifecycles); don't hard-code them in screens.
- GitHub Actions are pinned by full commit SHA with a `# vX.Y.Z` comment.

## Git workflow

`main` is protected (PR + green CI, linear history). Design: `../dev-docs/09-ci-cd.md`.

- **Never commit on `main`.** Start each task from fresh `origin/main` on a branch: `git fetch origin && git switch -c <type>/<short-name> origin/main` (`feat/`, `fix/`, `chore/`, `docs/`, `refactor/`). If another task already has a branch or worktree, don't touch it.
- Commit at each working step. Conventional Commit subject (`feat: add roll import`), body says why. Never commit secrets, `.env`, databases or build output.
- Before pushing, run what CI runs: `npm run lint && npm run typecheck && npm test`.
- When the task is done: `git push -u origin HEAD`, then `gh pr create` with a summary and how it was tested, and report the PR link. The user merges it: never run `gh pr merge`.
- If CI fails on your PR, fix it on the same branch with a new commit. Never force-push a branch someone else has reviewed.
- **Never** create, move or delete tags, create GitHub Releases, or push to `main`. Releasing happens only through `/release-launcher`, started by the user.
