#!/usr/bin/env bash
# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: GPL-3.0-only
# This repo's own gate: it must pass from this repo's root, with no sibling repo cloned except
# lib_bespok3d. It needs the network: each patch series is checked against a fresh clone of its tag.
# No -e: run_check must keep going after a failed check, so the summary lists every failure.
set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# The shared gate helpers and the detectors that enforce a workspace-wide rule live in one place.
# See lib_bespok3d/tooling/README.md. This is the only line that knows where they are.
B3D_TOOLING="${B3D_TOOLING:-$REPO_ROOT/lib_bespok3d/tooling}"
# lib_bespok3d is a submodule. A clone made without it leaves an empty directory here, so say what
# is actually wrong instead of letting every check below fail on a missing file.
if [ ! -f "$B3D_TOOLING/gate-lib.sh" ]; then
    echo "The shared gate helpers are missing: the lib_bespok3d submodule is not checked out." >&2
    echo "Run this once from the repo root, then try again:" >&2
    echo "  git submodule sync --recursive && git submodule update --init --recursive" >&2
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
