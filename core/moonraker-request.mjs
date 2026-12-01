// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// A request to the printer's Moonraker over HTTP, with the login of the UI's own connection.

// Moonraker takes a one-use token on any HTTP request, so a printer with logins on gets one with
// each request, and a printer that needs no login gets none.
export async function withLoginToken (connection, requestUrl) {
  const token = await connection.requestToken()
  if (!token) return requestUrl
  const separator = requestUrl.includes('?') ? '&' : '?'
  return `${requestUrl}${separator}token=${encodeURIComponent(token)}`
}

export function hostFetch (host) {
  return host.fetch ?? globalThis.fetch.bind(globalThis)
}
