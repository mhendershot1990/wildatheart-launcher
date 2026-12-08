# wah-launcher

Electron + React + Vite + Tailwind v4 workstation app for the Wild at Heart pipeline. Design docs: `../dev-docs/` (API `04`, data model `02`, write flow `03`, CI/CD `09`).

**Current state: UI only.** Data comes from `src/mock/`; actions call `useNotWired()`. When wiring a feature, keep types in `src/types/api.ts` matching the server's API and replace the mock import, not the component.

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
- When the task is done: `git push -u origin HEAD`, then `gh pr create` with a summary and how it was tested. The user merges; don't merge PRs yourself.
- If CI fails on your PR, fix it on the same branch with a new commit. Never force-push a branch someone else has reviewed.
- **Never** create, move or delete tags, create GitHub Releases, or push to `main`. Releasing happens only through `/release-launcher`, started by the user.
