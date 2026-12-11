---
name: release-launcher
description: Publish a new launcher version through the GitHub pipeline — preflight, version bump PR, annotated tag, watch release.yml, report the Release. Only run when a person types /release-launcher.
disable-model-invocation: true
argument-hint: "[patch | minor | major | X.Y.Z]"
---

# /release-launcher

Pushing a `vX.Y.Z` tag on `main` starts `.github/workflows/release.yml`, which re-runs lint/types/tests, builds the macOS app (signed and notarized when the secrets exist), and publishes a GitHub Release with the `.dmg`, `.zip` and `.sha256` files. The tag must match `package.json`'s `version`, or the workflow fails. Design: `../dev-docs/09-ci-cd.md`.

## Hard rules

- **Never** push to `main`, force-push, or move, delete or re-create a tag. A published tag is permanent; fix forward with a new patch version.
- **Never** tag anything except a commit on `origin/main` with green CI.
- **Never** merge the version bump PR yourself. The user merges it.
- If a check fails or something is unclear, **stop and report**.

## 1. Preflight (stop on any failure)

```bash
git fetch origin --tags
git status --porcelain                       # must be empty
gh run list --branch main --workflow ci.yml --limit 1 --json headSha,status,conclusion
git rev-parse origin/main                    # must equal headSha above, completed/success
LAST=$(git describe --tags --abbrev=0 --match 'v*' origin/main 2>/dev/null || echo none)
node -p 'require("./package.json").version'
```

## 2. Pick the version

Show `git log --oneline "$LAST"..origin/main` (everything if `none`), grouped as Added / Changed / Fixed. Propose a version from the argument, or from the changes if there's no argument: breaking change to settings or the server API = major, features = minor, fixes = patch. **Wait for the user to confirm.**

## 3. Version bump PR (skip if package.json already has the version)

```bash
git switch -c chore/release-vX.Y.Z origin/main
npm version X.Y.Z --no-git-tag-version       # updates package.json + package-lock.json
npm run lint && npm run typecheck && npm test
git commit -am "chore: release vX.Y.Z"
git push -u origin HEAD
gh pr create --title "chore: release vX.Y.Z" --body "<release notes>"
```

Tell the user to merge the PR once CI is green, and wait for them to say it's merged.

## 4. Tag and push

```bash
git fetch origin && git switch --detach origin/main
test "$(node -p 'require("./package.json").version')" = "X.Y.Z"
git tag -a vX.Y.Z -m "vX.Y.Z" -m "<release notes>"
git push origin vX.Y.Z
```

## 5. Watch and report

```bash
gh run list --workflow release.yml --limit 1 --json databaseId,url,status
gh run watch <id> --exit-status
gh release view vX.Y.Z --json url,assets --jq '.url, .assets[].name'
```

Report the Release URL and its files. Point out any warning that signing or notarization was skipped, since an unsigned app triggers Gatekeeper warnings on workstations. If the run failed, show the failing step's log (`gh run view <id> --log-failed`) and stop. Don't delete or re-push the tag.
