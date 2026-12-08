# wah-launcher

Electron + React + Vite + Tailwind v4 workstation app for the Wild at Heart pipeline. Design docs: `../dev-docs/` (API `04`, data model `02`, write flow `03`, CI/CD `09`).

**Current state: UI only.** Data comes from `src/mock/`; actions call `useNotWired()`. When wiring a feature, keep types in `src/types/api.ts` matching the server's API and replace the mock import, not the component.

## Rules

- Exact versions only. Add deps with `npm install --save-exact`; never commit `^`/`~`. New install scripts must be reviewed (`npm install-scripts ls`) and approved or denied.
- `npm run lint && npm run typecheck && npm test` must pass. ESLint enforces size limits (300 lines/file, 80 lines/function, complexity 8, depth 3) — split components instead of raising them. `src/mock/` is exempt.
- Renderer is sandboxed (`contextIsolation`, no `nodeIntegration`). Anything needing Node/OS access goes through `electron/preload.ts` → `ipcMain.handle` in `electron/main.ts`. The preload must stay CommonJS (`preload.cjs`).
- Status colours/labels come from `src/lib/status.ts` (mirrors the server lifecycles); don't hard-code them in screens.
- GitHub Actions are pinned by full commit SHA with a `# vX.Y.Z` comment.
