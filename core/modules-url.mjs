// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Where the printer the UI is connected to serves its snap-ins: the folder at the root of the
// printer's own web server, the same server that passes the UI's requests on to Moonraker.

const MODULES_FOLDER = 'ui-modules/'
const MOONRAKER_PORTS = Object.freeze(new Set(['7125', '7130']))

// Mainsail gives Moonraker's address without a scheme, and its own requests use the page's.
export function printerModulesUrl (moonrakerUrl, pageUrl) {
  const page = new URL(pageUrl)
  return new URL(MODULES_FOLDER, printerWebRoot(new URL(moonrakerUrl, page), page)).href
}

// Moonraker has no path of its own, so an address with a path goes through a web server or a
// proxy in front of it, and the folder sits under that path. Without a path the address may be
// Moonraker itself: the page's own printer keeps the page's origin, and another printer reached on
// a Moonraker port is taken to serve its web UI on the default web port.
function printerWebRoot (moonraker, page) {
  if (moonraker.pathname !== '/') return proxiedWebRoot(moonraker)
  if (moonraker.hostname === page.hostname) return `${page.origin}/`
  if (MOONRAKER_PORTS.has(moonraker.port)) return `${moonraker.protocol}//${moonraker.hostname}/`
  return `${moonraker.origin}/`
}

function proxiedWebRoot (moonraker) {
  const folder = moonraker.pathname.endsWith('/') ? moonraker.pathname : `${moonraker.pathname}/`
  return `${moonraker.origin}${folder}`
}
