#!/bin/bash
# Install or update Wild at Heart Launcher from the NAS, with no Gatekeeper prompt.
#
# Put this file in <NAS share>/_WildAtHeart/software/launcher/ (next to the version folders the
# server syncs) and double-click it in Finder. It:
#   1. lists the version folders, newest first, and asks which one to install
#      (pick the version promoted in Admin → Software),
#   2. checks the zip against its .sha256 and checks the bundle id and version,
#   3. quits the launcher if it's running (after asking),
#   4. replaces /Applications/Wild at Heart Launcher.app (asks for an admin password only if
#      this account can't write to /Applications), restoring the old copy if that fails,
#   5. removes the quarantine flag, so macOS doesn't block the unsigned app, and opens it.
#
# It also works from inside a single version folder (it then installs that version).
# Testing only: WAH_INSTALL_DEST overrides the install path, WAH_INSTALL_YES=1 skips the dialogs.

set -euo pipefail

APP_NAME="Wild at Heart Launcher"
BUNDLE_ID="film.wildatheart.launcher"
DEST="${WAH_INSTALL_DEST:-/Applications/$APP_NAME.app}"
AUTO="${WAH_INSTALL_YES:-0}"
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK=""

cleanup() { [ -n "$WORK" ] && rm -rf "$WORK"; return 0; }
trap cleanup EXIT

# --- dialogs (text goes through argv, never pasted into AppleScript source) ----------------

say() { printf '%s\n' "$*" >&2; }

alert() { # alert <message>
  say "$1"
  [ "$AUTO" = 1 ] && return 0
  osascript - "$1" "$APP_NAME" >/dev/null <<'EOF' || true
on run argv
  display dialog (item 1 of argv) with title (item 2 of argv) buttons {"OK"} default button "OK"
end run
EOF
}

fail() { alert "Install failed: $1"; exit 1; }

confirm() { # confirm <message> <ok button>; returns 1 if the user cancels
  say "$1"
  [ "$AUTO" = 1 ] && return 0
  osascript - "$1" "$2" "$APP_NAME" >/dev/null 2>&1 <<'EOF'
on run argv
  display dialog (item 1 of argv) with title (item 3 of argv) buttons {"Cancel", item 2 of argv} default button (item 2 of argv) cancel button "Cancel"
end run
EOF
}

choose() { # choose <item>...; prints the chosen item, or nothing if cancelled
  if [ "$AUTO" = 1 ]; then printf '%s' "$1"; return 0; fi
  osascript - "$@" 2>/dev/null <<'EOF' || true
on run argv
  set picked to choose from list argv with title "Wild at Heart Launcher" with prompt "Which version? Pick the one promoted in Admin → Software (newest is selected)." default items {item 1 of argv}
  if picked is false then return ""
  return item 1 of picked
end run
EOF
}

# --- pick a build --------------------------------------------------------------------------

is_version() { [[ $1 =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; }

zip_in() { # zip_in <folder>: the one launcher .zip in it
  local found=("$1"/*.zip)
  [ -e "${found[0]}" ] || return 1
  printf '%s' "${found[0]}"
}

pick_folder() {
  if zip_in "$HERE" >/dev/null && is_version "$(basename "$HERE")"; then
    printf '%s' "$HERE"
    return 0
  fi
  local versions=() d
  for d in "$HERE"/*/; do
    d="$(basename "$d")"
    is_version "$d" && zip_in "$HERE/$d" >/dev/null && versions+=("$d")
  done
  [ ${#versions[@]} -gt 0 ] || fail "no version folders with a .zip next to this script ($HERE)."
  local sorted=()
  while IFS= read -r d; do sorted+=("$d"); done < <(printf '%s\n' "${versions[@]}" | sort -t. -k1,1nr -k2,2nr -k3,3nr)
  local picked
  picked="$(choose "${sorted[@]}")"
  [ -n "$picked" ] || { say "Cancelled."; exit 0; }
  printf '%s' "$HERE/$picked"
}

# --- checks --------------------------------------------------------------------------------

verify_zip() { # verify_zip <zip>
  local sumfile="$1.sha256" expected actual
  [ -f "$sumfile" ] || fail "$(basename "$sumfile") is missing, so the download can't be checked."
  expected="$(awk '{print tolower($1); exit}' "$sumfile")"
  actual="$(shasum -a 256 "$1" | awk '{print $1}')"
  [ "$expected" = "$actual" ] || fail "checksum mismatch for $(basename "$1"). The copy on the NAS is damaged or was changed."
}

plist_value() { /usr/bin/plutil -extract "$2" raw -o - "$1/Contents/Info.plist" 2>/dev/null; }

check_bundle() { # check_bundle <app> <version>
  [ "$(plist_value "$1" CFBundleIdentifier)" = "$BUNDLE_ID" ] || fail "the zip doesn't contain $APP_NAME."
  local built
  built="$(plist_value "$1" CFBundleShortVersionString)"
  [ "$built" = "$2" ] || fail "the zip holds version $built, but its folder says $2."
}

# --- install -------------------------------------------------------------------------------

is_running() {
  [ "$(osascript -e "application id \"$BUNDLE_ID\" is running" 2>/dev/null)" = true ]
}

quit_running() {
  is_running || return 0
  confirm "$APP_NAME is running. Make sure no offload is in progress, then quit it to continue." "Quit and Install" ||
    { say "Cancelled."; exit 0; }
  osascript -e "tell application id \"$BUNDLE_ID\" to quit" >/dev/null 2>&1 || true
  local i
  for i in $(seq 1 60); do is_running || return 0; sleep 1; done
  fail "$APP_NAME didn't quit. Quit it yourself (it may be finishing an offload) and run this again."
}

# Runs as the user, or as root through the admin prompt. Keeps the old app until the new one is in.
SWAP='set -u
new="$1"; dest="$2"; bak="$dest.wah-previous"
rm -rf "$bak"
if [ -e "$dest" ]; then mv "$dest" "$bak" || exit 1; fi
if mv "$new" "$dest"; then
  rm -rf "$bak"
else
  [ -e "$bak" ] && mv "$bak" "$dest"
  exit 1
fi
/usr/bin/xattr -dr com.apple.quarantine "$dest" 2>/dev/null || true'

swap_in() { # swap_in <new app>
  local parent
  parent="$(dirname "$DEST")"
  if [ -w "$parent" ] && { [ ! -e "$DEST" ] || [ -w "$DEST" ]; }; then
    /bin/bash -c "$SWAP" _ "$1" "$DEST"
    return
  fi
  say "Asking for an administrator password to write to $parent…"
  osascript - "$SWAP" "$1" "$DEST" >/dev/null <<'EOF'
on run argv
  do shell script "/bin/bash -c " & quoted form of (item 1 of argv) & " _ " & quoted form of (item 2 of argv) & " " & quoted form of (item 3 of argv) with administrator privileges
end run
EOF
}

main() {
  local folder version zip app
  folder="$(pick_folder)"
  [ -n "$folder" ] || exit 0 # cancelled
  version="$(basename "$folder")"
  zip="$(zip_in "$folder")"
  say "Installing $APP_NAME $version from $folder"

  verify_zip "$zip"
  WORK="$(mktemp -d "${TMPDIR:-/tmp}/wah-install.XXXXXX")"
  /usr/bin/ditto -x -k "$zip" "$WORK" || fail "couldn't unzip $(basename "$zip")."
  app="$WORK/$APP_NAME.app"
  [ -d "$app" ] || fail "the zip doesn't contain \"$APP_NAME.app\"."
  check_bundle "$app" "$version"
  /usr/bin/xattr -dr com.apple.quarantine "$app" 2>/dev/null || true

  quit_running
  swap_in "$app" || fail "couldn't replace $DEST. The previous version was left in place."

  [ "$AUTO" = 1 ] || open "$DEST"
  alert "$APP_NAME $version is installed. You can close the Terminal window."
}

main "$@"
