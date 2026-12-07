#!/usr/bin/env bash
# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: GPL-3.0-only
# This repo's own gate: it must pass from this repo's root, with no sibling repo cloned
# (the shared tooling comes from npm). It needs the network: each patch series is checked against a fresh clone of its tag.
# No -e: run_check must keep going after a failed check, so the summary lists every failure.
set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# The shared gate helpers and the detectors that enforce a workspace-wide rule come from the
# @bespok3d/tooling dev dependency pinned in package.json. This is the only line that knows where they are.
B3D_TOOLING="${B3D_TOOLING:-$(cd "$REPO_ROOT" && npx --no-install b3d-tooling-path 2> /dev/null)}"
if [ ! -f "$B3D_TOOLING/gate-lib.sh" ]; then
    echo "The shared gate helpers are missing: @bespok3d/tooling is not installed." >&2
    echo "Run this once from the repo root, then try again:" >&2
    echo "  npm ci" >&2
    exit 1
fi

# shellcheck source=/dev/null
. "$B3D_TOOLING/gate-lib.sh"
# shellcheck source=/dev/null
. "$REPO_ROOT/scripts/upstream-lib.sh"

cd "$REPO_ROOT" || exit 1

echo ""
echo "switchboard gate"

workflow_pinning_check "$REPO_ROOT"
em_dash_check "$REPO_ROOT" --suffix .patch --suffix .mts --name UPSTREAM
shellcheck_repo "$REPO_ROOT/scripts"
run_check "core tests" node --test "$REPO_ROOT"/core/tests/*.test.mjs
run_check "fluidd series applies to $(upstream_field fluidd 3)" series_applies fluidd
run_check "mainsail series applies to $(upstream_field mainsail 3)" series_applies mainsail

gate_summary || exit 1
