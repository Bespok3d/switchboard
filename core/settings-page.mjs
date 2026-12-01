// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// The Switchboard settings page: one row per snap-in with its on/off switch, the pick among
// snap-ins that offer the same capability, and each snap-in's own settings. It is drawn with the
// UI's own row, switch and field components, so it looks like the rest of that UI's settings.

import { capabilityPicks, enabledProviders, allCapabilities, isEnabled } from './selection.mjs'
import { configValue } from './settings-store.mjs'
import { setCapabilityPick, setSnapInConfig, setSnapInEnabled } from './settings-changes.mjs'
import { errorText } from './snap-in.mjs'

const RELOAD_NOTE = 'Changes apply after a page reload.'

const STATUS_TEXT = Object.freeze({
  waiting: () => 'Starting',
  running: () => 'On',
  off: () => 'Off',
  'not-picked': snapIn => `Off: another snap-in provides ${snapIn.problem}`,
  failed: snapIn => `Failed: ${snapIn.problem}`,
  invalid: snapIn => `Not loaded: ${snapIn.problem}`
})

const PHASE_ROWS = Object.freeze({
  idle: () => [{ title: 'Loading the snap-ins' }],
  loading: () => [{ title: 'Loading the snap-ins' }],
  failed: board => [{ title: 'Switchboard could not load the snap-ins', subTitle: board.state.loadProblem }]
})

export function createSettingsPage (board) {
  return {
    name: 'SwitchboardSettings',
    render (createElement) {
      const rows = pageRows(createElement, board)
      return board.registry.adapter.settingsSection(createElement, board.host.parts, withDividers(createElement, board, rows))
    }
  }
}

function pageRows (createElement, board) {
  const phaseRows = PHASE_ROWS[board.state.phase]
  if (phaseRows) return phaseRows(board).map(row => settingRow(createElement, board, row))
  if (board.state.snapIns.length === 0) return [settingRow(createElement, board, { title: 'No snap-ins installed.' })]
  return [
    ...board.state.snapIns.map(snapIn => snapInRow(createElement, board, snapIn)),
    ...pickRows(createElement, board),
    ...board.state.snapIns.flatMap(snapIn => configRows(createElement, board, snapIn)),
    settingRow(createElement, board, { title: RELOAD_NOTE })
  ]
}

function snapInRow (createElement, board, snapIn) {
  const row = { title: snapIn.title, subTitle: STATUS_TEXT[snapIn.status](snapIn) }
  if (snapIn.status === 'invalid') return settingRow(createElement, board, row)
  const control = switchControl(createElement, board, isEnabled(board.state.settings, snapIn.id),
    isOn => setSnapInEnabled(board, snapIn.id, isOn))
  return settingRow(createElement, board, row, control)
}

// A pick is only offered where there is a choice: two or more snap-ins that are on.
function pickRows (createElement, board) {
  const { snapIns, settings } = board.state
  const picks = capabilityPicks(snapIns, settings)
  return allCapabilities(snapIns)
    .map(capability => ({ capability, providers: enabledProviders(snapIns, settings, capability) }))
    .filter(choice => choice.providers.length > 1)
    .map(choice => settingRow(createElement, board,
      { title: `Snap-in for ${choice.capability}`, subTitle: 'Only one of them can run.' },
      pickControl(createElement, board, choice, picks[choice.capability])))
}

function pickControl (createElement, board, choice, pickedId) {
  const items = choice.providers.map(snapIn => ({ text: snapIn.title, value: snapIn.id }))
  return createElement(board.host.parts.select, {
    props: { ...board.registry.adapter.fieldProps, items, value: pickedId },
    key: controlKey(board),
    on: { change: snapInId => saveOrNotify(board, setCapabilityPick(board, choice.capability, snapInId)) }
  })
}

function configRows (createElement, board, snapIn) {
  if (snapIn.status === 'invalid') return []
  return snapIn.settingsSchema.map(field => settingRow(createElement, board,
    { title: `${snapIn.title}: ${field.label}` },
    configControl(createElement, board, snapIn, field)))
}

function configControl (createElement, board, snapIn, field) {
  const value = configValue(board.state.settings, snapIn, field.key)
  const save = newValue => setSnapInConfig(board, snapIn.id, field.key, newValue)
  if (field.type === 'boolean') return switchControl(createElement, board, value, save)
  return createElement(board.host.parts.textField, {
    props: { ...board.registry.adapter.fieldProps, value, type: field.type === 'number' ? 'number' : 'text' },
    key: controlKey(board),
    on: { change: typed => saveTypedValue(board, field, typed, save) }
  })
}

// A number field hands over text; only a real number is saved, so a stray letter or a blank
// never lands in the snap-in's config as a number.
function saveTypedValue (board, field, typed, save) {
  if (field.type !== 'number') return saveOrNotify(board, save(String(typed)))
  const text = String(typed).trim()
  const number = Number(text)
  if (text === '' || !Number.isFinite(number)) return refuseSave(board, `${field.label} needs a number.`)
  return saveOrNotify(board, save(number))
}

function switchControl (createElement, board, isOn, save) {
  return createElement(board.host.parts.switch, {
    props: { inputValue: Boolean(isOn), hideDetails: true },
    key: controlKey(board),
    class: board.registry.adapter.switchClass,
    on: { change: newValue => saveOrNotify(board, save(Boolean(newValue))) }
  })
}

function settingRow (createElement, board, row, control) {
  return createElement(board.host.parts.row, { props: { title: row.title, subTitle: row.subTitle } },
    control ? [control] : [])
}

function withDividers (createElement, board, rows) {
  return rows.flatMap((row, index) => index === 0
    ? [row]
    : [createElement(board.host.parts.divider, { class: board.registry.adapter.dividerClass }), row])
}

function saveOrNotify (board, saving) {
  return saving.catch(error => refuseSave(board, `Could not save the setting: ${errorText(error)}`))
}

// Vuetify's switch, select and field keep what the user clicked or typed until their value prop
// changes. A refused save leaves that prop as it was, so a new key draws the controls anew and
// they show the stored value again.
function refuseSave (board, message) {
  board.host.notify(message, 'error')
  board.state.refusedSaves += 1
}

function controlKey (board) {
  return `refused-${board.state.refusedSaves}`
}
