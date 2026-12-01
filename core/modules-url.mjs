// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Where the printer the UI is connected to serves its snap-ins. That is the printer's own web
// server, which shares the host with Moonraker but not always the port.

const MODULES_PATH = '/ui-modules/'
const MOONRAKER_DEFAULT_PORTS = Object.freeze({ 'http:': '7125', 'https:': '7130' })

export function printerModulesUrl (moonrakerUrl, pageUrl) {
  return new URL(MODULES_PATH, printerWebOrigin(new URL(moonrakerUrl), new URL(pageUrl))).href
}

// The page's own printer keeps the page's origin, whichever port the UI reached Moonraker on. A
// printer reached straight on Moonraker's default port serves its web UI on the default web port.
function printerWebOrigin (printer, page) {
  if (printer.hostname === page.hostname) return page.origin
  if (printer.port === MOONRAKER_DEFAULT_PORTS[printer.protocol]) return `${printer.protocol}//${printer.hostname}`
  return printer.origin
}
