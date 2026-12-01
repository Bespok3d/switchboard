// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// The template authors copy must run as written, in both UIs: its tile, its button, its setting and
// its polling, which stops when the ui-plugin leaves the page.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSwitchboard, fluiddAdapter, mainsailAdapter } from '../index.mjs'
import { UI_PLUGIN_FOLDER } from '../loader.mjs'
import { PRINTER_URL, allNodes, createElement, fakeHost } from './fake-host.mjs'
import * as helloUiFile from '../../template/hello-ui/files/ui-modules/hello-ui.mjs'

const POLL_INTERVAL_MS = 5000
const KLIPPY_READY = Object.freeze({ ok: true, status: 200, json: async () => ({ result: { klippy_state: 'ready' } }) })
const LOGIN_NEEDED = Object.freeze({ ok: false, status: 401 })
const NEVER_ANSWERED = new Promise(function neverAnswer () {})

const UIS = [
  { adapter: fluiddAdapter, tileName: 'switchboard-hello-ui-card' },
  { adapter: mainsailAdapter, tileName: 'switchboard-hello-ui-panel' }
]

// A printer with the template installed, whose Moonraker gives every request the same answer and
// keeps the address and the stop signal of each one.
function printerWithTemplate (adapter, moonrakerAnswer) {
  const moonrakerRequests = []
  const requestStopSignals = []
  const host = fakeHost({ adapter, uiPluginFiles: { 'hello-ui.mjs': helloUiFile } })
  const answeringHost = {
    ...host,
    fetch: async function answerMoonraker (requestUrl, request) {
      if (requestUrl.includes(`/server/files/${UI_PLUGIN_FOLDER}/`)) return host.fetch(requestUrl, request)
      moonrakerRequests.push(requestUrl)
      requestStopSignals.push(request?.signal)
      return moonrakerAnswer
    }
  }
  return { host: answeringHost, moonrakerRequests, requestStopSignals, switchboard: createSwitchboard(answeringHost) }
}

function settled () {
  return new Promise(setImmediate)
}

// The UI draws the tile in its own frame; the template's card is the frame's one child.
function renderedCard (host, tileName) {
  const tile = host.registry.state.tiles.find(entry => entry.componentName === tileName)
  const card = tile.component.render(createElement).children[0].tag
  return card.render.call({ $options: card, $vuetify: { theme: { dark: true } } }, createElement)
}

function stateLine (renderedTree) {
  return allNodes(renderedTree).find(node => node.tag === 'span').children
}

function greetingButton (renderedTree) {
  return allNodes(renderedTree).find(node => node.tag === 'button')
}

UIS.forEach(function testTemplateIn ({ adapter, tileName }) {
  test(`${adapter.uiName}: the template's tile shows the Klipper state the printer reports`, async (context) => {
    const { host, moonrakerRequests, switchboard } = printerWithTemplate(adapter, KLIPPY_READY)
    context.after(() => switchboard.stop())
    await switchboard.start(PRINTER_URL)
    await settled()

    assert.equal(switchboard.state.uiPlugins[0].status, 'running')
    assert.deepEqual(moonrakerRequests, [`${PRINTER_URL}/server/info`])
    assert.equal(stateLine(renderedCard(host, tileName)), 'Klipper is ready.')
  })

  test(`${adapter.uiName}: the template's button shows the greeting setting`, async (context) => {
    const { host, switchboard } = printerWithTemplate(adapter, KLIPPY_READY)
    context.after(() => switchboard.stop())
    await switchboard.start(PRINTER_URL)

    const button = greetingButton(renderedCard(host, tileName))
    assert.match(button.data.class, /theme--dark/)
    button.data.on.click()
    assert.deepEqual(host.notices.at(-1), { message: 'Hello: Hello from the printer', kind: 'info' })
  })

  test(`${adapter.uiName}: a printer that refuses the request shows why on the card, and the template keeps running`, async (context) => {
    const { host, switchboard } = printerWithTemplate(adapter, LOGIN_NEEDED)
    context.after(() => switchboard.stop())
    await switchboard.start(PRINTER_URL)
    await settled()

    assert.equal(switchboard.state.uiPlugins[0].status, 'running')
    assert.equal(stateLine(renderedCard(host, tileName)), 'The printer answered 401 to server/info.')
  })

  test(`${adapter.uiName}: the template asks again on every poll, and stops asking when it leaves the page`, async (context) => {
    context.mock.timers.enable({ apis: ['setInterval'] })
    const { moonrakerRequests, switchboard } = printerWithTemplate(adapter, KLIPPY_READY)
    await switchboard.start(PRINTER_URL)
    await settled()
    context.mock.timers.tick(POLL_INTERVAL_MS)
    await settled()
    assert.equal(moonrakerRequests.length, 2)

    switchboard.stop()
    context.mock.timers.tick(POLL_INTERVAL_MS * 3)
    await settled()
    assert.equal(moonrakerRequests.length, 2)
  })

  test(`${adapter.uiName}: the template asks no more while the printer has not answered`, async (context) => {
    context.mock.timers.enable({ apis: ['setInterval'] })
    const { moonrakerRequests, switchboard } = printerWithTemplate(adapter, NEVER_ANSWERED)
    context.after(() => switchboard.stop())
    await switchboard.start(PRINTER_URL)
    await settled()
    context.mock.timers.tick(POLL_INTERVAL_MS * 3)
    await settled()

    assert.equal(moonrakerRequests.length, 1)
  })

  test(`${adapter.uiName}: the template ends its open request when it leaves the page`, async (context) => {
    context.mock.timers.enable({ apis: ['setInterval'] })
    const { requestStopSignals, switchboard } = printerWithTemplate(adapter, NEVER_ANSWERED)
    context.after(() => switchboard.stop())
    await switchboard.start(PRINTER_URL)
    await settled()
    assert.equal(requestStopSignals[0].aborted, false)

    await switchboard.stop()
    await settled()
    assert.equal(requestStopSignals[0].aborted, true)
  })
})
