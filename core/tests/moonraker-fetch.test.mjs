// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// A ui-plugin runs from its text, with no address of its own, so it reaches the printer's Moonraker
// through the api: at the UI's address and with the UI's login.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSwitchboard, fluiddAdapter } from '../index.mjs'
import { UI_PLUGIN_FOLDER } from '../loader.mjs'
import { PRINTER_URL, fakeHost, uiPluginModule } from './fake-host.mjs'

const MOONRAKER_ANSWER = { ok: true, status: 200 }

// A host whose one ui-plugin keeps its api, and whose fetch answers every request that is not a
// ui-plugin file download, keeping each one so a test sees what reached the printer.
function printerWithUiPlugin (hostOptions = {}) {
  const kept = { api: null, moonrakerRequests: [] }
  const host = fakeHost({
    adapter: fluiddAdapter,
    uiPluginFiles: { 'filaman.mjs': uiPluginModule({ id: 'filaman', onMount: function keepApi (api) { kept.api = api } }) },
    ...hostOptions
  })
  const answeringHost = {
    ...host,
    fetch: async function answerMoonraker (requestUrl, request) {
      if (requestUrl.includes(`/server/files/${UI_PLUGIN_FOLDER}/`)) return host.fetch(requestUrl, request)
      kept.moonrakerRequests.push({ requestUrl, request })
      return MOONRAKER_ANSWER
    }
  }
  return { kept, host: answeringHost, switchboard: createSwitchboard(answeringHost) }
}

test('a UI plugin gets the UI\'s Moonraker address, and its requests go there unchanged when the UI has no login', async () => {
  const { kept, switchboard } = printerWithUiPlugin()
  await switchboard.start(PRINTER_URL)
  assert.equal(kept.api.moonrakerUrl, PRINTER_URL)

  const request = { method: 'POST', body: '{}' }
  const answer = await kept.api.moonrakerFetch('server/filaman/repush', request)
  assert.equal(answer, MOONRAKER_ANSWER)
  assert.deepEqual(kept.moonrakerRequests, [{ requestUrl: `${PRINTER_URL}/server/filaman/repush`, request }])
})

// A UI that hands out a new one-use token each time it is asked, as Moonraker does.
function loggedInConnection (connection) {
  const issuedTokens = []
  return {
    issuedTokens,
    connection: {
      ...connection,
      requestToken: async function issueToken () {
        issuedTokens.push(`one/use+${issuedTokens.length + 1}`)
        return issuedTokens.at(-1)
      }
    }
  }
}

// Each token is good for one request only, so every request asks for its own.
test('with the UI logged in, each request carries its own one-use token, also after a query', async () => {
  const { kept, host } = printerWithUiPlugin()
  const { issuedTokens, connection } = loggedInConnection(host.connection)
  await createSwitchboard({ ...host, connection }).start(PRINTER_URL)
  await kept.api.moonrakerFetch('server/info')
  await kept.api.moonrakerFetch('server/filaman/spool_id?extruder=extruder2')
  const [infoToken, spoolToken] = issuedTokens.slice(-2).map(encodeURIComponent)
  assert.notEqual(infoToken, spoolToken)
  assert.deepEqual(kept.moonrakerRequests.map(moonrakerRequest => moonrakerRequest.requestUrl), [
    `${PRINTER_URL}/server/info?token=${infoToken}`,
    `${PRINTER_URL}/server/filaman/spool_id?extruder=extruder2&token=${spoolToken}`
  ])
})

test('a stopped UI plugin reaches no printer, and has no address any more', async () => {
  const { kept, switchboard } = printerWithUiPlugin()
  await switchboard.start(PRINTER_URL)
  switchboard.stop()
  await assert.rejects(kept.api.moonrakerFetch('server/info'), /has stopped/)
  assert.equal(kept.api.moonrakerUrl, null)
  assert.deepEqual(kept.moonrakerRequests, [])
})

// The token is asked for on the UI's connection, which a switch moves to the new printer.
test('a stop while the token is asked for sends nothing', async () => {
  const heldToken = {}
  const tokenAnswers = [Promise.resolve(null), new Promise(resolve => { heldToken.give = resolve })]
  const { kept, host } = printerWithUiPlugin()
  const tokenHeldHost = { ...host, connection: { ...host.connection, requestToken: () => tokenAnswers.shift() } }
  const heldSwitchboard = createSwitchboard(tokenHeldHost)
  await heldSwitchboard.start(PRINTER_URL)

  const pendingRequest = kept.api.moonrakerFetch('server/info')
  heldSwitchboard.stop()
  heldToken.give('new-printer-token')
  await assert.rejects(pendingRequest, /has stopped/)
  assert.deepEqual(kept.moonrakerRequests, [])
})
