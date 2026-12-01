// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSwitchboard, fluiddAdapter, mainsailAdapter } from '../index.mjs'
import { PRINTER_URL, allNodes, createElement, fakeDatabase, fakeHost, uiPluginModule } from './fake-host.mjs'

function noMount () {}

async function renderedPage (adapter, uiPluginFiles, database = fakeDatabase()) {
  const switchboard = createSwitchboard(fakeHost({ adapter, uiPluginFiles, database }))
  await switchboard.start(PRINTER_URL)
  return { switchboard, database, page: () => switchboard.settingsPage.render(createElement) }
}

function rowTitles (pageNode) {
  return allNodes(pageNode).filter(node => node.tag === 'row').map(node => node.data.props.title)
}

function rowControl (pageNode, title) {
  return allNodes(pageNode).find(node => node.tag === 'row' && node.data.props.title === title).children[0]
}

const twoCameras = {
  'a-mjpeg.mjs': uiPluginModule({ id: 'mjpeg', title: 'MJPEG camera', capabilities: ['camera'], onMount: noMount }),
  'b-webrtc.mjs': uiPluginModule({
    id: 'webrtc',
    title: 'WebRTC camera',
    capabilities: ['camera'],
    settings: [{ key: 'fps', label: 'Frames per second', type: 'number', default: 30 }],
    onMount: noMount
  })
}

test('the page lists each UI plugin with a switch, the camera pick, its settings and the reload note', async () => {
  const { page } = await renderedPage(fluiddAdapter, twoCameras)
  assert.deepEqual(rowTitles(page()), [
    'MJPEG camera',
    'WebRTC camera',
    'UI plugin for camera',
    'WebRTC camera: Frames per second',
    'Changes apply after a page reload.'
  ])
  assert.equal(rowControl(page(), 'MJPEG camera').tag, 'switch')
  assert.deepEqual(rowControl(page(), 'UI plugin for camera').data.props.items,
    [{ text: 'MJPEG camera', value: 'mjpeg' }, { text: 'WebRTC camera', value: 'webrtc' }])
})

test('the switch and a setting each write to the database and show the stored value', async () => {
  const { page, database } = await renderedPage(mainsailAdapter, twoCameras)

  await rowControl(page(), 'MJPEG camera').data.on.change(false)
  assert.equal(rowControl(page(), 'MJPEG camera').data.props.inputValue, false)
  assert.equal(rowTitles(page()).includes('UI plugin for camera'), false, 'no pick left with one camera on')

  await rowControl(page(), 'WebRTC camera: Frames per second').data.on.change('15')
  await rowControl(page(), 'WebRTC camera: Frames per second').data.on.change('fast')
  assert.equal(rowControl(page(), 'WebRTC camera: Frames per second').data.props.value, 15)

  assert.deepEqual(database.namespaces.switchboard, { enabled: { mjpeg: false }, config: { webrtc: { fps: 15 } } })
})

test('the pick writes the chosen UI plugin', async () => {
  const { page, database } = await renderedPage(fluiddAdapter, twoCameras)
  await rowControl(page(), 'UI plugin for camera').data.on.change('webrtc')
  assert.deepEqual(database.writes, [{ namespace: 'switchboard', key: 'picks.camera', value: 'webrtc' }])
  assert.equal(rowControl(page(), 'UI plugin for camera').data.props.value, 'webrtc')
})

test('a write that fails is told to the user and changes nothing on the page', async () => {
  const database = { ...fakeDatabase(), postItem: async () => { throw new Error('database is read-only') } }
  const host = fakeHost({ adapter: fluiddAdapter, uiPluginFiles: twoCameras, database })
  const switchboard = createSwitchboard(host)
  const page = () => switchboard.settingsPage.render(createElement)
  await switchboard.start(PRINTER_URL)

  const keyBefore = rowControl(page(), 'MJPEG camera').data.key
  await rowControl(page(), 'MJPEG camera').data.on.change(false)
  assert.equal(rowControl(page(), 'MJPEG camera').data.props.inputValue, true)
  assert.notEqual(rowControl(page(), 'MJPEG camera').data.key, keyBefore, 'the switch is drawn anew, so it shows the stored value')
  assert.deepEqual(host.notices, [{ message: 'Could not save the setting: database is read-only', kind: 'error' }])
})

test('a blank or wrong number is told to the user, saves nothing and redraws the field', async () => {
  const host = fakeHost({ adapter: fluiddAdapter, uiPluginFiles: twoCameras })
  const switchboard = createSwitchboard(host)
  const fpsField = () => rowControl(switchboard.settingsPage.render(createElement), 'WebRTC camera: Frames per second')
  await switchboard.start(PRINTER_URL)

  const keyBefore = fpsField().data.key
  await fpsField().data.on.change('  ')
  await fpsField().data.on.change('fast')
  assert.notEqual(fpsField().data.key, keyBefore)
  assert.equal(fpsField().data.props.value, 30)
  assert.deepEqual(host.database.writes, [])
  assert.deepEqual(host.notices.map(notice => notice.message), ['Frames per second needs a number.', 'Frames per second needs a number.'])
})

test('a UI plugin that is not loaded shows why and has no switch', async () => {
  const { page } = await renderedPage(fluiddAdapter, { 'broken.mjs': new Error('404 Not Found') })
  const row = allNodes(page()).find(node => node.tag === 'row')
  assert.equal(row.data.props.title, 'broken.mjs')
  assert.equal(row.data.props.subTitle, 'Not loaded: It could not be loaded: 404 Not Found')
  assert.deepEqual(row.children, [])
})

test('an empty folder says so, inside each UI\'s own settings frame', async () => {
  const fluidd = await renderedPage(fluiddAdapter, {})
  const fluiddPage = fluidd.page()
  assert.equal(fluiddPage.children[0].tag, 'subheader')
  assert.equal(fluiddPage.children[0].children, 'UI plugins')
  assert.deepEqual(rowTitles(fluiddPage), ['No UI plugins installed.'])

  const mainsail = await renderedPage(mainsailAdapter, {})
  assert.equal(mainsail.page().tag, 'card')
  assert.deepEqual(rowTitles(mainsail.page()), ['No UI plugins installed.'])
})
