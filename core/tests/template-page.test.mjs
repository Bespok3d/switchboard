// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// The page template authors copy must run as written, in both UIs: its menu entry, its address and
// the print state it shows, and it leaves the menu when the ui-plugin leaves the page.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createPageView, createSwitchboard, fluiddAdapter, mainsailAdapter, registeredPages } from '../index.mjs'
import { PRINTER_URL, allNodes, createElement, fakeHost } from './fake-host.mjs'
import * as helloPageFile from '../../template/hello-page/files/ui-modules/hello-page.mjs'

const UI_ADAPTERS = [fluiddAdapter, mainsailAdapter]

async function startedWithTemplate (adapter, printer) {
  const host = fakeHost({ adapter, printer, uiPluginFiles: { 'hello-page.mjs': helloPageFile } })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)
  return { host, switchboard }
}

// Draws the page as the UI's router would at /ui-plugins/hello, then the template's own content.
function drawnHelloPage (host) {
  const pageView = createPageView(host.registry)
  const pageContent = pageView.render.call({ $route: { params: { pagePath: 'hello' } }, $options: pageView }, createElement).tag
  return pageContent.render.call({ $options: pageContent }, createElement)
}

function printStateLine (drawnPage) {
  return allNodes(drawnPage).find(node => node.tag === 'p').children
}

UI_ADAPTERS.forEach(function templatePageTestsFor (adapter) {
  test(`${adapter.uiName}: the page template is in the left menu at /ui-plugins/hello`, async () => {
    const { host, switchboard } = await startedWithTemplate(adapter, {})

    assert.equal(switchboard.state.uiPlugins[0].status, 'running')
    const [helloPage] = registeredPages(host.registry)
    assert.deepEqual([helloPage.name, helloPage.path, helloPage.title], ['hello-page', 'hello', 'Hello'])
  })

  test(`${adapter.uiName}: the page template shows what the printer is doing`, async () => {
    const { host } = await startedWithTemplate(adapter, { print_stats: { state: 'printing' } })

    assert.equal(printStateLine(drawnHelloPage(host)), 'The printer is printing.')
  })

  test(`${adapter.uiName}: the page template says so before the printer reports its state`, async () => {
    const { host } = await startedWithTemplate(adapter, {})

    assert.equal(printStateLine(drawnHelloPage(host)), 'The printer has not said what it is doing yet.')
  })

  test(`${adapter.uiName}: the page template leaves the menu when it leaves the page`, async () => {
    const { host, switchboard } = await startedWithTemplate(adapter, {})

    await switchboard.stop()
    assert.deepEqual(registeredPages(host.registry), [])
  })
})
