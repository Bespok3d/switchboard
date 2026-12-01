#!/usr/bin/env bash
# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: GPL-3.0-only
# Build one UI with the switchboard in it: clone the pinned release, apply the patch series, install
# @bespok3d/switchboard packed from this checkout, build with the UI's own tools, and put the result
# in dist/<ui>/.
#
#   scripts/build.sh fluidd | mainsail
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=/dev/null
. "$REPO_ROOT/scripts/upstream-lib.sh"

UI="${1:-}"
if ! is_known_ui "$UI"; then
    echo "Usage: scripts/build.sh fluidd | mainsail" >&2
    exit 2
fi

# The UIs are built outside the repo so their node_modules never land in it.
WORK_DIR="$(mktemp -d "${TMPDIR:-/tmp}/switchboard-build.XXXXXX")"
trap 'rm -rf "${WORK_DIR:?}"' EXIT
SOURCE_DIR="$WORK_DIR/$UI"

# The UI gets the code in this checkout, packed as it would be published, never a registry copy.
pack_switchboard() {
    npm pack --pack-destination "$WORK_DIR" "$REPO_ROOT" | tail -n 1
}

# Fluidd pins pnpm in package.json and corepack fetches that exact version.
build_fluidd() {
    ( cd "$SOURCE_DIR" && corepack pnpm install --frozen-lockfile \
        && corepack pnpm add "file:$SWITCHBOARD_TARBALL" && corepack pnpm run build )
}

# Mainsail's npm build script also zips the result, which nothing here uses, so only vite runs.
build_mainsail() {
    ( cd "$SOURCE_DIR" && npm ci && npm install "file:$SWITCHBOARD_TARBALL" && ./node_modules/.bin/vite build )
}

echo "Cloning $UI $(upstream_field "$UI" 3)"
clone_upstream "$UI" "$SOURCE_DIR"
echo "Applying the $UI patch series"
apply_series "$UI" "$SOURCE_DIR"
SWITCHBOARD_TARBALL="$WORK_DIR/$(pack_switchboard)"
"build_$UI"
rm -rf "${REPO_ROOT:?}/dist/${UI:?}"
mkdir -p "$REPO_ROOT/dist"
cp -R "$SOURCE_DIR/dist" "$REPO_ROOT/dist/$UI"
echo "Built dist/$UI"
