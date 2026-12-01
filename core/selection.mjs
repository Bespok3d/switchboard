// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Which snap-ins run: the user's on/off switch, and one pick among the snap-ins that offer the
// same capability, so two camera snap-ins never fight over the camera tile.

export function isEnabled (settings, snapInId) {
  return settings.enabled[snapInId] !== false
}

export function enabledProviders (snapIns, settings, capability) {
  return snapIns.filter(snapIn =>
    snapIn.status !== 'invalid' &&
    isEnabled(settings, snapIn.id) &&
    snapIn.capabilities.includes(capability))
}

export function allCapabilities (snapIns) {
  return [...new Set(snapIns.flatMap(snapIn => snapIn.capabilities))].sort()
}

// A stored pick wins while its snap-in is installed and on; otherwise the first enabled provider,
// in file name order, takes the capability.
export function capabilityPicks (snapIns, settings) {
  const candidates = snapIns.filter(snapIn => snapIn.status !== 'invalid' && isEnabled(settings, snapIn.id))
  return settledPicks(candidates, settings, allCapabilities(snapIns))
}

// A snap-in that wins one capability but loses another does not run, so it gives its win back and
// the picks are made again without it. Each round drops at least one snap-in, so it ends.
function settledPicks (candidates, settings, capabilities) {
  const picks = picksAmong(candidates, settings, capabilities)
  const halfWinners = candidates.filter(snapIn => winsSome(snapIn, picks) && !winsAll(snapIn, picks))
  if (halfWinners.length === 0) return picks
  return settledPicks(candidates.filter(snapIn => !halfWinners.includes(snapIn)), settings, capabilities)
}

function picksAmong (candidates, settings, capabilities) {
  return Object.fromEntries(capabilities.map(function pickFor (capability) {
    const providerIds = candidates.filter(snapIn => snapIn.capabilities.includes(capability)).map(snapIn => snapIn.id)
    const storedPick = settings.picks[capability]
    const pick = providerIds.includes(storedPick) ? storedPick : (providerIds[0] ?? null)
    return [capability, pick]
  }))
}

function winsSome (snapIn, picks) {
  return snapIn.capabilities.some(capability => picks[capability] === snapIn.id)
}

function winsAll (snapIn, picks) {
  return snapIn.capabilities.every(capability => picks[capability] === snapIn.id)
}

export function selectSnapIns (snapIns, settings) {
  const picks = capabilityPicks(snapIns, settings)
  return snapIns.map(snapIn => withSelectionStatus(snapIn, settings, picks))
}

function withSelectionStatus (snapIn, settings, picks) {
  if (snapIn.status === 'invalid') return snapIn
  if (!isEnabled(settings, snapIn.id)) return Object.freeze({ ...snapIn, status: 'off' })
  const lostCapability = snapIn.capabilities.find(capability => picks[capability] !== snapIn.id)
  if (lostCapability) return Object.freeze({ ...snapIn, status: 'not-picked', problem: lostCapability })
  return snapIn
}
