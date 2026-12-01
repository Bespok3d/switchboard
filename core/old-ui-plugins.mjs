// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Keeps a ui-plugin written for an older Switchboard running. Each change that broke old files
// gets an upgrade here, tied to the version that broke them; a file runs every upgrade made after
// the version it names. Kept out of the docs on purpose: authors should write for the current shape.

import { compareVersions, isVersionText } from './version.mjs'

// A file that names no version was written before minSwitchboardVersion existed.
const BEFORE_ANY_VERSION = '0.0.0'

const UI_PLUGIN_UPGRADES = Object.freeze([
  { madeOldAt: '0.1.0-pre.4', upgrade: upgradeSetupToOnMount }
])

// A version that is not a version is left alone, so the rules refuse the file with a clear reason.
export function upgradeOldUiPlugin (uiPlugin) {
  const declaredVersion = uiPlugin.minSwitchboardVersion ?? BEFORE_ANY_VERSION
  if (!isVersionText(declaredVersion)) return uiPlugin
  return UI_PLUGIN_UPGRADES
    .filter(change => compareVersions(change.madeOldAt, declaredVersion) > 0)
    .reduce((upgradedPlugin, change) => change.upgrade(upgradedPlugin), uiPlugin)
}

// Before 0.1.0-pre.4 a file exported setup(api), which may return its stop function. The upgraded
// file inherits everything else from the author's own export. Every mount describes the file again,
// so the stop function kept here belongs to this mount alone. A half-moved file may already export
// onUnmount: it runs after the stop function.
function upgradeSetupToOnMount (uiPlugin) {
  if (!isSetupOnly(uiPlugin)) return uiPlugin
  const mountedSetup = { stop: undefined }
  return Object.assign(Object.create(uiPlugin), {
    onMount: mountWithSetup.bind(null, uiPlugin, mountedSetup),
    onUnmount: setupUnmount(uiPlugin, mountedSetup)
  })
}

// An onUnmount that is not a function stays as written, so the rules still refuse it.
function setupUnmount (uiPlugin, mountedSetup) {
  if (uiPlugin.onUnmount !== undefined && typeof uiPlugin.onUnmount !== 'function') return uiPlugin.onUnmount
  return unmountSetupMount.bind(null, uiPlugin, mountedSetup)
}

async function mountWithSetup (uiPlugin, mountedSetup, api) {
  const stop = await uiPlugin.setup(api)
  if (typeof stop === 'function') mountedSetup.stop = stop.bind(uiPlugin)
}

async function unmountSetupMount (uiPlugin, mountedSetup) {
  await mountedSetup.stop?.()
  await uiPlugin.onUnmount?.()
}

function isSetupOnly (uiPlugin) {
  return uiPlugin.onMount === undefined && typeof uiPlugin.setup === 'function'
}
