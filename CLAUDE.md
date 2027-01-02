# Relay (wah-launcher)

Electron + React + Vite + Tailwind v4 workstation app for the Wild at Heart pipeline. Design docs: `../dev-docs/` (API `04`, data model `02`, write flow `03`, CI/CD `09`).

**Current state:** two screens, Copy and Settings. Copying needs no server; Server Management uses the server's `/api/v2` and shows the types, fields and paths it offers without knowing what they mean. Copies run through the bundled `wah-copyd` helper (`electron/copyd/`, started by `electron/engine/`). Relay never encodes media itself: proxies after a copy (`electron/proxies/`) start Resolve on this Mac. Never run `electron/proxies/render.lua` or `fuscript` in a test: it reaches the Resolve that is open.

- Server calls go renderer → `window.launcher.api.request` → main process (`electron/http.ts`). Never `fetch` the server from the renderer (no CORS, and the token lives only in the main process).
- Keep `src/api/types.ts` in step with `../server/src/wah_server/schemas/`.
- One function per endpoint in `src/api/endpoints.ts`; screens use hooks from `queries.ts` / `mutations.ts`, never `request` directly.
- New IPC: add it to `shared/bridge.ts`, `electron/preload.ts` and `electron/ipc.ts` (copying and proxies: `electron/engine/index.ts`), and to the fake in `src/test/fakeBridge.ts`. Types both sides use live in `shared/`.
- Tests use `src/test/fakeBridge.ts` + `fixtures.ts`; there is no mock data in the app.

## Rules

- Exact versions only. Add deps with `npm install --save-exact`; never commit `^`/`~`. New install scripts must be reviewed (`npm install-scripts ls`) and approved or denied.
- `npm run lint && npm run typecheck && npm test` must pass. ESLint enforces size limits (300 lines/file, 80 lines/function, complexity 8, depth 3) — split components instead of raising them.
- Renderer is sandboxed (`contextIsolation`, no `nodeIntegration`). Anything needing Node/OS access goes through `electron/preload.ts` → `ipcMain.handle` in `electron/main.ts`. The preload must stay CommonJS (`preload.cjs`).
- GitHub Actions are pinned by full commit SHA with a `# vX.Y.Z` comment.

## Git workflow

`main` is protected (PR + green CI, linear history). Design: `../dev-docs/09-ci-cd.md`.

- **Never commit on `main`.** Start each task from fresh `origin/main` on a branch: `git fetch origin && git switch -c <type>/<short-name> origin/main` (`feat/`, `fix/`, `chore/`, `docs/`, `refactor/`). If another task already has a branch or worktree, don't touch it.
- Commit at each working step. Conventional Commit subject (`feat: add roll import`), body says why. Never commit secrets, `.env`, databases or build output.
- Before pushing, run what CI runs: `npm run lint && npm run typecheck && npm test`.
- When the task is done: `git push -u origin HEAD`, then `gh pr create` with a summary and how it was tested, and report the PR link. The user merges it: never run `gh pr merge`.
- If CI fails on your PR, fix it on the same branch with a new commit. Never force-push a branch someone else has reviewed.
- **Never** create, move or delete tags, create GitHub Releases, or push to `main`. Releasing happens only through `/release-launcher`, started by the user.
