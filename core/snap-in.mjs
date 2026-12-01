// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// What a snap-in file must export, and the entry the switchboard keeps for each file it found.
// A file that breaks the rules becomes an entry with a problem, never an exception.

const KEBAB_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/
export const SETTING_KEY = /^[A-Za-z][A-Za-z0-9_-]*$/
const SETTING_TYPES = ['boolean', 'string', 'number']

const SNAP_IN_RULES = Object.freeze([
  { holds: hasDefaultExport, problem: 'It has no default export.' },
  { holds: hasKebabId, problem: 'Its id must be lower-case words joined by dashes.' },
  { holds: hasKebabCapabilities, problem: 'Its capabilities must be a list of lower-case words joined by dashes.' },
  { holds: hasUiList, problem: 'Its uis must be a list of UI names.' },
  { holds: hasSetup, problem: 'It has no setup function.' },
  { holds: hasTextTitle, problem: 'Its title must be text.' },
  { holds: hasValidSettings, problem: 'Its settings must be a list of { key, label, type, default } with unique keys.' }
])

export function isKebabName (candidate) {
  return typeof candidate === 'string' && KEBAB_NAME.test(candidate)
}

// Returns undefined for a file built for the other UI: it is not this UI's business.
export function describeSnapIn (loadedFile, uiName) {
  if (loadedFile.error) return invalidSnapIn(loadedFile.file, `It could not be loaded: ${errorText(loadedFile.error)}`)

  const snapIn = loadedFile.module?.default
  const problem = SNAP_IN_RULES.find(rule => !rule.holds(snapIn))?.problem
  if (problem) return invalidSnapIn(loadedFile.file, problem)
  if (!snapIn.uis.includes(uiName)) return undefined

  return Object.freeze({
    file: loadedFile.file,
    id: snapIn.id,
    title: snapIn.title ?? snapIn.id,
    capabilities: Object.freeze([...snapIn.capabilities]),
    settingsSchema: Object.freeze([...(snapIn.settings ?? [])]),
    setup: snapIn.setup,
    status: 'waiting',
    problem: null
  })
}

// The first file to claim an id keeps it, in file name order, so the outcome never depends on
// which import finished first.
export function rejectDuplicateIds (snapIns) {
  return snapIns.map(function rejectLaterClaim (snapIn, index) {
    const firstClaim = snapIns.findIndex(other => other.status !== 'invalid' && other.id === snapIn.id)
    if (snapIn.status === 'invalid' || firstClaim === index) return snapIn
    return invalidSnapIn(snapIn.file, `The snap-in in ${snapIns[firstClaim].file} already uses the id ${snapIn.id}.`)
  })
}

// Both UIs reject a socket call with Moonraker's plain { code, message } record, not an Error,
// and with nothing at all when the socket is closed.
export function errorText (error) {
  if (typeof error?.message === 'string') return error.message
  return error === undefined ? 'No answer from the printer.' : String(error)
}

function invalidSnapIn (file, problem) {
  return Object.freeze({
    file,
    id: null,
    title: file,
    capabilities: Object.freeze([]),
    settingsSchema: Object.freeze([]),
    setup: null,
    status: 'invalid',
    problem
  })
}

function hasDefaultExport (snapIn) {
  return typeof snapIn === 'object' && snapIn !== null
}

function hasKebabId (snapIn) {
  return isKebabName(snapIn.id)
}

function hasKebabCapabilities (snapIn) {
  return Array.isArray(snapIn.capabilities) && snapIn.capabilities.every(isKebabName)
}

function hasUiList (snapIn) {
  return Array.isArray(snapIn.uis) && snapIn.uis.every(uiName => typeof uiName === 'string')
}

function hasSetup (snapIn) {
  return typeof snapIn.setup === 'function'
}

function hasTextTitle (snapIn) {
  return snapIn.title === undefined || typeof snapIn.title === 'string'
}

function hasValidSettings (snapIn) {
  if (snapIn.settings === undefined) return true
  if (!Array.isArray(snapIn.settings) || !snapIn.settings.every(isSettingField)) return false
  const keys = snapIn.settings.map(field => field.key)
  return new Set(keys).size === keys.length
}

function isSettingField (field) {
  return typeof field === 'object' && field !== null &&
    typeof field.key === 'string' && SETTING_KEY.test(field.key) &&
    typeof field.label === 'string' &&
    SETTING_TYPES.includes(field.type) &&
    typeof field.default === field.type
}
