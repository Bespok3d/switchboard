// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Which ui-plugins run: the user's on/off switch, and one pick among the ui-plugins that offer the
// same capability, so two camera ui-plugins never fight over the camera tile.

export function isEnabled (settings, uiPluginId) {
  return settings.enabled[uiPluginId] !== false
}

export function enabledProviders (uiPlugins, settings, capability) {
  return uiPlugins.filter(uiPlugin =>
    uiPlugin.status !== 'invalid' &&
    isEnabled(settings, uiPlugin.id) &&
    uiPlugin.capabilities.includes(capability))
}

export function allCapabilities (uiPlugins) {
  return [...new Set(uiPlugins.flatMap(uiPlugin => uiPlugin.capabilities))].sort()
}

// A stored pick wins while its ui-plugin is installed and on; otherwise the first enabled provider,
// in file name order, takes the capability.
export function capabilityPicks (uiPlugins, settings) {
  const candidates = uiPlugins.filter(uiPlugin => uiPlugin.status !== 'invalid' && isEnabled(settings, uiPlugin.id))
  return settledPicks(candidates, settings, allCapabilities(uiPlugins))
}

// A ui-plugin that wins one capability but loses another does not run, so it gives its win back and
// the picks are made again without it. Each round drops at least one ui-plugin, so it ends.
function settledPicks (candidates, settings, capabilities) {
  const picks = picksAmong(candidates, settings, capabilities)
  const halfWinners = candidates.filter(uiPlugin => winsSome(uiPlugin, picks) && !winsAll(uiPlugin, picks))
  if (halfWinners.length === 0) return picks
  return settledPicks(candidates.filter(uiPlugin => !halfWinners.includes(uiPlugin)), settings, capabilities)
}

function picksAmong (candidates, settings, capabilities) {
  return Object.fromEntries(capabilities.map(function pickFor (capability) {
    const providerIds = candidates.filter(uiPlugin => uiPlugin.capabilities.includes(capability)).map(uiPlugin => uiPlugin.id)
    const storedPick = settings.picks[capability]
    const pick = providerIds.includes(storedPick) ? storedPick : (providerIds[0] ?? null)
    return [capability, pick]
  }))
}

function winsSome (uiPlugin, picks) {
  return uiPlugin.capabilities.some(capability => picks[capability] === uiPlugin.id)
}

function winsAll (uiPlugin, picks) {
  return uiPlugin.capabilities.every(capability => picks[capability] === uiPlugin.id)
}

export function selectUiPlugins (uiPlugins, settings) {
  const picks = capabilityPicks(uiPlugins, settings)
  return uiPlugins.map(uiPlugin => withSelectionStatus(uiPlugin, settings, picks))
}

function withSelectionStatus (uiPlugin, settings, picks) {
  if (uiPlugin.status === 'invalid') return uiPlugin
  if (!isEnabled(settings, uiPlugin.id)) return Object.freeze({ ...uiPlugin, status: 'off' })
  const lostCapability = uiPlugin.capabilities.find(capability => picks[capability] !== uiPlugin.id)
  if (lostCapability) return Object.freeze({ ...uiPlugin, status: 'not-picked', problem: lostCapability })
  return uiPlugin
}
