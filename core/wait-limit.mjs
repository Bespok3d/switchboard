// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// An onMount or an onUnmount that never ends must not hold the other ui-plugins off the page.

export const WAIT_LIMIT_MS = 10_000

// True when the work ended within the wait limit, false when the limit came first. The work goes on
// either way.
export function withinWaitLimit (work) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(false), WAIT_LIMIT_MS)
    work.then(() => resolve(true), reject).finally(() => clearTimeout(timer))
  })
}
