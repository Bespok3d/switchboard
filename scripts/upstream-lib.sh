# SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
# SPDX-License-Identifier: GPL-3.0-only
# The steps build.sh and check.sh share: read the pinned release from UPSTREAM, clone it, and lay a
# UI's patch series over it. Sourced, never run.
#
# shellcheck shell=bash

SWITCHBOARD_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# Args: <ui> <column>, where column 2 is the clone URL, 3 the tag and 4 the commit.
upstream_field() {
    awk -v ui="$1" -v column="$2" '$1 == ui { print $column; exit }' "$SWITCHBOARD_ROOT/UPSTREAM"
}

is_known_ui() {
    [ -n "$1" ] && [ -n "$(upstream_field "$1" 2)" ]
}

# A tag can be moved upstream, so the clone is refused unless it is the commit we made the series on.
clone_upstream() {
    local ui="$1" destination="$2" pinned_commit cloned_commit
    pinned_commit="$(upstream_field "$ui" 4)"
    git -c advice.detachedHead=false clone --quiet --depth 1 --branch "$(upstream_field "$ui" 3)" \
        "$(upstream_field "$ui" 2)" "$destination" || return 1
    cloned_commit="$(git -C "$destination" rev-parse HEAD)"
    if [ "$cloned_commit" != "$pinned_commit" ]; then
        echo "$ui tag $(upstream_field "$ui" 3) is now $cloned_commit, not the pinned $pinned_commit." >&2
        return 1
    fi
}

# Each patch is checked against the tree the earlier ones left, then applied, in series order.
apply_series() {
    local ui="$1" source_dir="$2" patch
    for patch in "$SWITCHBOARD_ROOT/$ui/patches/"*.patch; do
        git -C "$source_dir" apply --check "$patch" || return 1
        git -C "$source_dir" apply "$patch" || return 1
    done
}

# The gate's question: does the series still apply to a fresh clone of its tag?
series_applies() {
    local ui="$1" work_dir status
    work_dir="$(mktemp -d "${TMPDIR:-/tmp}/switchboard-check.XXXXXX")" || return 1
    clone_upstream "$ui" "$work_dir/$ui" && apply_series "$ui" "$work_dir/$ui"
    status=$?
    rm -rf "${work_dir:?}"
    return "$status"
}
