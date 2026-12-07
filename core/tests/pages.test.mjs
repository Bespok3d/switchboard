// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// A ui-plugin adds a page: the UI's left menu lists it, its address draws it, and it leaves both
// when its ui-plugin leaves the page.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PAGE_ROUTE_NAME, PAGE_ROUTE_PATH, createPageView, createSwitchboard, fluiddAdapter, mainsailAdapter, pageAddress,
  registeredPages
} from '../index.mjs'
import { PRINTER_URL, createElement, fakeHost, uiPluginModule } from './fake-host.mjs'

const UI_ADAPTERS = [fluiddAdapter, mainsailAdapter]
const pageContent = { name: 'HelloPageContent' }
const helloPage = Object.freeze({ name: 'hello', path: 'hello', title: 'Hello', icon: 'M12 2L2 22h20Z', component: pageContent })

function pageUiPlugin (uiPluginId, pages) {
  return uiPluginModule({
    id: uiPluginId,
    onMount: function addPages (api) { pages.forEach(page => api.addPage(page)) }
  })
}

async function startedWith (adapter, uiPluginFiles) {
  const host = fakeHost({ adapter, uiPluginFiles })
  const switchboard = createSwitchboard(host)
  await switchboard.start(PRINTER_URL)
  return { host, switchboard }
}

function menuTitles (host) {
  return registeredPages(host.registry).map(page => page.title)
}

// Draws the page view as the UI's router would, with the page path taken from the address.
function drawPageAt (host, pagePath) {
  const pageView = createPageView(host.registry)
  return pageView.render.call({ $route: { params: { pagePath } }, $options: pageView }, createElement)
}

function uiPluginStatus (switchboard, uiPluginId) {
  return switchboard.state.uiPlugins.find(uiPlugin => uiPlugin.id === uiPluginId).status
}

UI_ADAPTERS.forEach(function pageTestsFor (adapter) {
  test(`${adapter.uiName}: an added page is in the menu and its address draws it`, async () => {
    const { host } = await startedWith(adapter, { 'hello.mjs': pageUiPlugin('hello-page', [helloPage]) })

    assert.deepEqual(menuTitles(host), ['Hello'])
    assert.equal(registeredPages(host.registry)[0].uiPluginId, 'hello-page')
    assert.equal(pageAddress(registeredPages(host.registry)[0]), '/ui-plugins/hello')
    const drawn = drawPageAt(host, 'hello')
    assert.equal(drawn.tag, pageContent)
    assert.equal(drawn.data.key, 'hello')
  })

  test(`${adapter.uiName}: an address no page has draws an empty page`, async () => {
    const { host } = await startedWith(adapter, { 'hello.mjs': pageUiPlugin('hello-page', [helloPage]) })

    assert.equal(drawPageAt(host, 'nothing-here').tag, 'div')
  })

  test(`${adapter.uiName}: a printer switch takes the pages out of the menu and off their address`, async () => {
    const { host, switchboard } = await startedWith(adapter, { 'hello.mjs': pageUiPlugin('hello-page', [helloPage]) })

    switchboard.stop()
    assert.deepEqual(menuTitles(host), [])
    assert.equal(drawPageAt(host, 'hello').tag, 'div')
  })
})

test('the route every page is drawn at', () => {
  assert.equal(PAGE_ROUTE_NAME, 'switchboard-page')
  assert.equal(PAGE_ROUTE_PATH, '/ui-plugins/:pagePath')
})

test('a ui-plugin that fails takes only its own pages away', async () => {
  const otherPage = { ...helloPage, name: 'other', path: 'other', title: 'Other' }
  const { host, switchboard } = await startedWith(fluiddAdapter, {
    'hello.mjs': pageUiPlugin('hello-page', [helloPage]),
    'broken.mjs': uiPluginModule({
      id: 'broken-page',
      onMount: function addThenFail (api) {
        api.addPage(otherPage)
        throw new Error('no camera found')
      }
    })
  })

  assert.equal(uiPluginStatus(switchboard, 'broken-page'), 'failed')
  assert.deepEqual(menuTitles(host), ['Hello'])
})

test('a second page at a taken path fails the ui-plugin that adds it, and the first page stays', async () => {
  const samePath = { ...helloPage, name: 'copy', title: 'Copy' }
  const { host, switchboard } = await startedWith(fluiddAdapter, {
    'a-first.mjs': pageUiPlugin('first-page', [helloPage]),
    'b-second.mjs': pageUiPlugin('second-page', [samePath])
  })

  assert.equal(uiPluginStatus(switchboard, 'second-page'), 'failed')
  assert.match(switchboard.state.uiPlugins.find(uiPlugin => uiPlugin.id === 'second-page').problem, /The page "hello" at "hello" is already added by the UI plugin first-page/)
  assert.deepEqual(menuTitles(host), ['Hello'])
})

const badPages = [
  [{ ...helloPage, name: 'Hello Page' }, /addPage needs a name of lower-case words/],
  [{ ...helloPage, path: 'my/page' }, /needs a path of lower-case words/],
  [{ ...helloPage, title: undefined }, /needs a title/],
  [{ ...helloPage, icon: undefined }, /needs an icon/],
  [{ ...helloPage, component: undefined }, /needs a component/]
]

badPages.forEach(function refusalTestFor ([badPage, expectedProblem]) {
  test(`addPage refuses a page that does not match ${expectedProblem}`, async () => {
    const { host, switchboard } = await startedWith(fluiddAdapter, { 'bad.mjs': pageUiPlugin('bad-page', [badPage]) })

    assert.equal(uiPluginStatus(switchboard, 'bad-page'), 'failed')
    assert.match(switchboard.state.uiPlugins[0].problem, expectedProblem)
    assert.deepEqual(menuTitles(host), [])
  })
})

test('a ui-plugin of the printer switched away from cannot add a page', async () => {
  const kept = {}
  const { host, switchboard } = await startedWith(fluiddAdapter, {
    'late.mjs': uiPluginModule({ id: 'late-page', onMount: function keepApi (api) { kept.api = api } })
  })

  switchboard.stop()
  assert.throws(() => kept.api.addPage(helloPage), /has stopped/)
  assert.deepEqual(menuTitles(host), [])
})
