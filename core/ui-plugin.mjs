// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// What a ui-plugin file must export, and the entry the switchboard keeps for each file it found.
// A file that breaks the rules becomes an entry with a problem, never an exception.

const KEBAB_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/
export const SETTING_KEY = /^[A-Za-z][A-Za-z0-9_-]*$/
const SETTING_TYPES = ['boolean', 'string', 'number']

const UI_PLUGIN_RULES = Object.freeze([
  { holds: hasDefaultExport, problem: 'It has no default export.' },
  { holds: hasKebabId, problem: 'Its id must be lower-case words joined by dashes.' },
  { holds: hasKebabCapabilities, problem: 'Its capabilities must be a list of lower-case words joined by dashes.' },
  { holds: hasUiList, problem: 'Its uis must be a list of UI names.' },
  { holds: hasOnMount, problem: 'It has no onMount function.' },
  { holds: hasOnUnmountFunction, problem: 'Its onUnmount must be a function.' },
  { holds: hasTextTitle, problem: 'Its title must be text.' },
  { holds: hasValidSettings, problem: 'Its settings must be a list of { key, label, type, default } with unique keys.' }
])

export function isKebabName (candidate) {
  return typeof candidate === 'string' && KEBAB_NAME.test(candidate)
}

// Returns undefined for a file built for the other UI: it is not this UI's business.
export function describeUiPlugin (loadedFile, uiName) {
  if (loadedFile.error) return invalidUiPlugin(loadedFile.file, `It could not be loaded: ${errorText(loadedFile.error)}`)

  const uiPlugin = loadedFile.module?.default
  const problem = UI_PLUGIN_RULES.find(rule => !rule.holds(uiPlugin))?.problem
  if (problem) return invalidUiPlugin(loadedFile.file, problem)
  if (!uiPlugin.uis.includes(uiName)) return undefined

  return Object.freeze({
    file: loadedFile.file,
    id: uiPlugin.id,
    title: uiPlugin.title ?? uiPlugin.id,
    capabilities: Object.freeze([...uiPlugin.capabilities]),
    settingsSchema: Object.freeze([...(uiPlugin.settings ?? [])]),
    ...lifecycleOf(uiPlugin),
    status: 'waiting',
    problem: null
  })
}

// Bound to the file's own export, so `this` in the hooks is the object its author wrote.
function lifecycleOf (uiPlugin) {
  if (isSetupOnly(uiPlugin)) return setupLifecycle(uiPlugin)
  return {
    onMount: uiPlugin.onMount.bind(uiPlugin),
    onUnmount: uiPlugin.onUnmount?.bind(uiPlugin)
  }
}

// A file written before onMount exports setup(api), which may return its stop function. It still
// runs, so a user keeps an old ui-plugin working. Every mount describes the file again, so the
// stop function kept here belongs to this mount alone. A half-moved file may already export
// onUnmount: it runs after the stop function.
function setupLifecycle (uiPlugin) {
  const mountedSetup = { stop: undefined }
  return {
    onMount: mountWithSetup.bind(null, uiPlugin, mountedSetup),
    onUnmount: unmountSetupMount.bind(null, uiPlugin, mountedSetup)
  }
}

async function mountWithSetup (uiPlugin, mountedSetup, api) {
  const stop = await uiPlugin.setup(api)
  if (typeof stop === 'function') mountedSetup.stop = stop.bind(uiPlugin)
}

async function unmountSetupMount (uiPlugin, mountedSetup) {
  await mountedSetup.stop?.()
  await uiPlugin.onUnmount?.()
}

// The first file to claim an id keeps it, in file name order, so the outcome never depends on
// which import finished first.
export function rejectDuplicateIds (uiPlugins) {
  return uiPlugins.map(function rejectLaterClaim (uiPlugin, index) {
    const firstClaim = uiPlugins.findIndex(other => other.status !== 'invalid' && other.id === uiPlugin.id)
    if (uiPlugin.status === 'invalid' || firstClaim === index) return uiPlugin
    return invalidUiPlugin(uiPlugin.file, `The UI plugin in ${uiPlugins[firstClaim].file} already uses the id ${uiPlugin.id}.`)
  })
}

// Both UIs reject a socket call with Moonraker's plain { code, message } record, not an Error,
// and with nothing at all when the socket is closed.
export function errorText (error) {
  if (typeof error?.message === 'string') return error.message
  return error === undefined ? 'No answer from the printer.' : String(error)
}

function invalidUiPlugin (file, problem) {
  return Object.freeze({
    file,
    id: null,
    title: file,
    capabilities: Object.freeze([]),
    settingsSchema: Object.freeze([]),
    onMount: null,
    onUnmount: undefined,
    status: 'invalid',
    problem
  })
}

function hasDefaultExport (uiPlugin) {
  return typeof uiPlugin === 'object' && uiPlugin !== null
}

function hasKebabId (uiPlugin) {
  return isKebabName(uiPlugin.id)
}

function hasKebabCapabilities (uiPlugin) {
  return Array.isArray(uiPlugin.capabilities) && uiPlugin.capabilities.every(isKebabName)
}

function hasUiList (uiPlugin) {
  return Array.isArray(uiPlugin.uis) && uiPlugin.uis.every(uiName => typeof uiName === 'string')
}

function isSetupOnly (uiPlugin) {
  return uiPlugin.onMount === undefined && typeof uiPlugin.setup === 'function'
}

function hasOnMount (uiPlugin) {
  return typeof uiPlugin.onMount === 'function' || isSetupOnly(uiPlugin)
}

function hasOnUnmountFunction (uiPlugin) {
  return uiPlugin.onUnmount === undefined || typeof uiPlugin.onUnmount === 'function'
}

function hasTextTitle (uiPlugin) {
  return uiPlugin.title === undefined || typeof uiPlugin.title === 'string'
}

function hasValidSettings (uiPlugin) {
  if (uiPlugin.settings === undefined) return true
  if (!Array.isArray(uiPlugin.settings) || !uiPlugin.settings.every(isSettingField)) return false
  const keys = uiPlugin.settings.map(field => field.key)
  return new Set(keys).size === keys.length
}

function isSettingField (field) {
  return typeof field === 'object' && field !== null &&
    typeof field.key === 'string' && SETTING_KEY.test(field.key) &&
    typeof field.label === 'string' &&
    SETTING_TYPES.includes(field.type) &&
    typeof field.default === field.type
}
