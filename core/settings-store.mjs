// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// The switchboard settings live in the Moonraker database, so they follow the printer and not the
// browser. One namespace holds the on/off switches, the capability picks and each ui-plugin's config.

export const SETTINGS_NAMESPACE = 'switchboard'
// Moonraker answers a missing namespace with HTTP 404, and its websocket turns every 404 into the
// JSON-RPC code -32601. Both UIs talk to the database over the websocket.
const MISSING_NAMESPACE_CODE = -32601
const SETTINGS_SECTIONS = Object.freeze(['enabled', 'picks', 'config'])

export function emptySettings () {
  return Object.freeze({ enabled: {}, picks: {}, config: {} })
}

// A printer that never saved a switchboard setting has no namespace yet: that is the empty
// document, not an error.
export async function readSettings (connection) {
  try {
    const stored = await connection.getItem(SETTINGS_NAMESPACE)
    return normalizeSettings(stored?.value)
  } catch (error) {
    if (error?.code === MISSING_NAMESPACE_CODE) return emptySettings()
    throw error
  }
}

export function normalizeSettings (storedValue) {
  const document = isPlainRecord(storedValue) ? storedValue : {}
  return Object.freeze(Object.fromEntries(SETTINGS_SECTIONS.map(section =>
    [section, isPlainRecord(document[section]) ? document[section] : {}])))
}

// Moonraker splits a database key on dots into nested records; this mirrors that write locally,
// so the page shows the new value without reading the whole namespace back.
export function withPathValue (record, path, value) {
  const [step, ...rest] = path
  if (rest.length === 0) return { ...record, [step]: value }
  const child = isPlainRecord(record[step]) ? record[step] : {}
  return { ...record, [step]: withPathValue(child, rest, value) }
}

export function isPlainRecord (candidate) {
  return typeof candidate === 'object' && candidate !== null && !Array.isArray(candidate)
}

// A ui-plugin reads its stored value, or the default its settings list declares.
export function configValue (settings, uiPlugin, key) {
  const stored = Object.hasOwn(settings.config, uiPlugin.id) ? settings.config[uiPlugin.id] : {}
  if (isPlainRecord(stored) && Object.hasOwn(stored, key)) return stored[key]
  return uiPlugin.settingsSchema.find(field => field.key === key)?.default
}
