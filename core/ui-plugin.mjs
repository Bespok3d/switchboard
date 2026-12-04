// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// What a ui-plugin file must export, and the entry the switchboard keeps for each file it found.
// A file that breaks the rules becomes an entry with a problem, never an exception.

import { upgradeOldUiPlugin } from './old-ui-plugins.mjs'
import { SWITCHBOARD_VERSION, compareVersions, isVersionText } from './version.mjs'

const KEBAB_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/
export const SETTING_KEY = /^[A-Za-z][A-Za-z0-9_-]*$/
const SETTING_TYPES = ['boolean', 'string', 'number']

// Checked before the shape: a file for a newer Switchboard may use a shape this one does not know.
const FORMAT_RULES = Object.freeze([
  { holds: hasVersionText, problem: "Its minSwitchboardVersion must be a version like '0.1.0'." },
  { holds: hasUiList, problem: 'Its uis must be a list of UI names.' }
])

const SHAPE_RULES = Object.freeze([
  { holds: hasKebabId, problem: 'Its id must be lower-case words joined by dashes.' },
  { holds: hasKebabCapabilities, problem: 'Its capabilities must be a list of lower-case words joined by dashes.' },
  { holds: hasOnMount, problem: 'It has no onMount function.' },
  { holds: hasOnUnmountFunction, problem: 'Its onUnmount must be a function.' },
  { holds: hasOnErrorFunction, problem: 'Its onError must be a function.' },
  { holds: hasTextTitle, problem: 'Its title must be text.' },
  { holds: hasValidSettings, problem: 'Its settings must be a list of { key, label, type, default } with unique keys.' }
])

export function isKebabName (candidate) {
  return typeof candidate === 'string' && KEBAB_NAME.test(candidate)
}

// Returns undefined for a file built for the other UI: it is not this UI's business.
export function describeUiPlugin (loadedFile, uiName) {
  if (loadedFile.error) return invalidUiPlugin(loadedFile.file, `It could not be loaded: ${errorText(loadedFile.error)}`)

  const authorExport = loadedFile.module?.default
  if (!hasDefaultExport(authorExport)) return invalidUiPlugin(loadedFile.file, 'It has no default export.')

  const uiPlugin = upgradeOldUiPlugin(authorExport)
  const formatProblem = firstProblem(FORMAT_RULES, uiPlugin)
  if (formatProblem) return invalidUiPlugin(loadedFile.file, formatProblem)
  if (needsNewerSwitchboard(uiPlugin)) return describeNewerUiPlugin(loadedFile.file, uiPlugin, uiName)
  const shapeProblem = firstProblem(SHAPE_RULES, uiPlugin)
  if (shapeProblem) return invalidUiPlugin(loadedFile.file, shapeProblem)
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
  return {
    onMount: uiPlugin.onMount.bind(uiPlugin),
    onUnmount: uiPlugin.onUnmount?.bind(uiPlugin),
    onError: uiPlugin.onError?.bind(uiPlugin)
  }
}

function firstProblem (rules, uiPlugin) {
  return rules.find(rule => !rule.holds(uiPlugin))?.problem
}

function describeNewerUiPlugin (file, uiPlugin, uiName) {
  if (!uiPlugin.uis.includes(uiName)) return undefined
  return invalidUiPlugin(file, `It needs Switchboard ${uiPlugin.minSwitchboardVersion} or newer. This UI has Switchboard ${SWITCHBOARD_VERSION}.`)
}

function needsNewerSwitchboard (uiPlugin) {
  return uiPlugin.minSwitchboardVersion !== undefined && compareVersions(uiPlugin.minSwitchboardVersion, SWITCHBOARD_VERSION) > 0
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
    onError: undefined,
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

function hasOnMount (uiPlugin) {
  return typeof uiPlugin.onMount === 'function'
}

function hasOnUnmountFunction (uiPlugin) {
  return uiPlugin.onUnmount === undefined || typeof uiPlugin.onUnmount === 'function'
}

function hasOnErrorFunction (uiPlugin) {
  return uiPlugin.onError === undefined || typeof uiPlugin.onError === 'function'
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

// A file that names no version was written before the field existed; old-ui-plugins.mjs keeps it running.
function hasVersionText (uiPlugin) {
  return uiPlugin.minSwitchboardVersion === undefined || isVersionText(uiPlugin.minSwitchboardVersion)
}

function isSettingField (field) {
  return typeof field === 'object' && field !== null &&
    typeof field.key === 'string' && SETTING_KEY.test(field.key) &&
    typeof field.label === 'string' &&
    SETTING_TYPES.includes(field.type) &&
    typeof field.default === field.type
}
