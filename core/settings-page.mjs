// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// The Switchboard settings page: one row per ui-plugin with its on/off switch, the pick among
// ui-plugins that offer the same capability, and each ui-plugin's own settings. It is drawn with the
// UI's own row, switch and field components, so it looks like the rest of that UI's settings.

import { capabilityPicks, enabledProviders, allCapabilities, isEnabled } from './selection.mjs'
import { configValue } from './settings-store.mjs'
import { setCapabilityPick, setUiPluginConfig, setUiPluginEnabled } from './settings-changes.mjs'
import { errorText } from './ui-plugin.mjs'

const RELOAD_NOTE = 'Changes apply after a page reload.'

const STATUS_TEXT = Object.freeze({
  waiting: () => 'Starting',
  running: () => 'On',
  off: () => 'Off',
  'not-picked': uiPlugin => `Off: another UI plugin provides ${uiPlugin.problem}`,
  failed: uiPlugin => `Failed: ${uiPlugin.problem}`,
  invalid: uiPlugin => `Not loaded: ${uiPlugin.problem}`
})

const PHASE_ROWS = Object.freeze({
  idle: () => [{ title: 'Loading the UI plugins' }],
  loading: () => [{ title: 'Loading the UI plugins' }],
  failed: board => [{ title: 'Switchboard could not load the UI plugins', subTitle: board.state.loadProblem }]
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
  if (board.state.uiPlugins.length === 0) return [settingRow(createElement, board, { title: 'No UI plugins installed.' })]
  return [
    ...board.state.uiPlugins.map(uiPlugin => uiPluginRow(createElement, board, uiPlugin)),
    ...pickRows(createElement, board),
    ...board.state.uiPlugins.flatMap(uiPlugin => configRows(createElement, board, uiPlugin)),
    settingRow(createElement, board, { title: RELOAD_NOTE })
  ]
}

function uiPluginRow (createElement, board, uiPlugin) {
  const row = { title: uiPlugin.title, subTitle: STATUS_TEXT[uiPlugin.status](uiPlugin) }
  if (uiPlugin.status === 'invalid') return settingRow(createElement, board, row)
  const control = switchControl(createElement, board, isEnabled(board.state.settings, uiPlugin.id),
    isOn => setUiPluginEnabled(board, uiPlugin.id, isOn))
  return settingRow(createElement, board, row, control)
}

// A pick is only offered where there is a choice: two or more ui-plugins that are on.
function pickRows (createElement, board) {
  const { uiPlugins, settings } = board.state
  const picks = capabilityPicks(uiPlugins, settings)
  return allCapabilities(uiPlugins)
    .map(capability => ({ capability, providers: enabledProviders(uiPlugins, settings, capability) }))
    .filter(choice => choice.providers.length > 1)
    .map(choice => settingRow(createElement, board,
      { title: `UI plugin for ${choice.capability}`, subTitle: 'Only one of them can run.' },
      pickControl(createElement, board, choice, picks[choice.capability])))
}

function pickControl (createElement, board, choice, pickedId) {
  const items = choice.providers.map(uiPlugin => ({ text: uiPlugin.title, value: uiPlugin.id }))
  return createElement(board.host.parts.select, {
    props: { ...board.registry.adapter.fieldProps, items, value: pickedId },
    key: controlKey(board),
    on: { change: uiPluginId => saveOrNotify(board, setCapabilityPick(board, choice.capability, uiPluginId)) }
  })
}

function configRows (createElement, board, uiPlugin) {
  if (uiPlugin.status === 'invalid') return []
  return uiPlugin.settingsSchema.map(field => settingRow(createElement, board,
    { title: `${uiPlugin.title}: ${field.label}` },
    configControl(createElement, board, uiPlugin, field)))
}

function configControl (createElement, board, uiPlugin, field) {
  const value = configValue(board.state.settings, uiPlugin, field.key)
  const save = newValue => setUiPluginConfig(board, uiPlugin.id, field.key, newValue)
  if (field.type === 'boolean') return switchControl(createElement, board, value, save)
  return createElement(board.host.parts.textField, {
    props: { ...board.registry.adapter.fieldProps, value, type: field.type === 'number' ? 'number' : 'text' },
    key: controlKey(board),
    on: { change: typed => saveTypedValue(board, field, typed, save) }
  })
}

// A number field hands over text; only a real number is saved, so a stray letter or a blank
// never lands in the ui-plugin's config as a number.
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
