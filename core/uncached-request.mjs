// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// Snapmaker's Moonraker answers printer.objects.subscribe, .query and .list out of another
// connection's cached reply whenever every object asked for is already covered, and that cache
// never holds configfile.settings. The second browser to open a UI then gets a printer with no
// settings: Fluidd's Tune page empties and Mainsail drops the Extruder panel, or waits on its
// loading screen for good. Naming one object the printer has never heard of, new on every call,
// means no other subscription covers the request and the printer is asked for real. Klipper
// answers an unknown object with nothing, and Moonraker ignores a parameter of objects.list it does
// not know, so this costs one empty entry in the reply. Measured on the bench printer.
//
// The name has to be new on every call, not once per page load: the connection's own previous
// subscription counts as covering it.

const UNKNOWN_OBJECT_PREFIX = 'switchboard_uncached_'
const RANDOM_WORD_COUNT = 2

// getRandomValues, not randomUUID: printers serve the UI over plain http, where randomUUID is missing.
function unknownObjectName () {
  const randomWords = crypto.getRandomValues(new Uint32Array(RANDOM_WORD_COUNT))
  return UNKNOWN_OBJECT_PREFIX + Array.from(randomWords, (randomWord) => randomWord.toString(36)).join('')
}

export function uncachedObjects (objects) {
  return { ...objects, [unknownObjectName()]: null }
}

// Params for printer.objects.list, which asks for no objects and so has nothing else to vary.
export function uncachedListParams () {
  return { [unknownObjectName()]: null }
}
