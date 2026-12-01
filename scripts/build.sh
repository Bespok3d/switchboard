#!/usr/bin/env bash
# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: GPL-3.0-only
# Build one UI with the switchboard in it: clone the pinned release, copy core in, apply the patch
# series, build with the UI's own tools, and put the result in dist/<ui>/.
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

# The patches import core from src/switchboard/core/. Its tests stay here: the UI never runs them.
copy_core() {
    mkdir -p "$SOURCE_DIR/src/switchboard/core"
    rsync -a --exclude tests "$REPO_ROOT/core/" "$SOURCE_DIR/src/switchboard/core/"
}

# Fluidd pins pnpm in package.json and corepack fetches that exact version.
build_fluidd() {
    ( cd "$SOURCE_DIR" && corepack pnpm install --frozen-lockfile && corepack pnpm run build )
}

# Mainsail's npm build script also zips the result, which nothing here uses, so only vite runs.
build_mainsail() {
    ( cd "$SOURCE_DIR" && npm ci && ./node_modules/.bin/vite build )
}

echo "Cloning $UI $(upstream_field "$UI" 3)"
clone_upstream "$UI" "$SOURCE_DIR"
copy_core
echo "Applying the $UI patch series"
apply_series "$UI" "$SOURCE_DIR"
"build_$UI"
rm -rf "${REPO_ROOT:?}/dist/${UI:?}"
mkdir -p "$REPO_ROOT/dist"
cp -R "$SOURCE_DIR/dist" "$REPO_ROOT/dist/$UI"
echo "Built dist/$UI"
