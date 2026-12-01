// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// A small ui-plugin to copy: a Hello tile in Fluidd and in Mainsail that shows Klipper's state,
// asks the printer for it every few seconds, and has one button that shows the greeting setting.

const POLL_INTERVAL_MS = 5000
const GREETING_KEY = 'greeting'

export default {
  id: 'hello-ui',
  title: 'Hello',
  capabilities: [],
  uis: ['fluidd', 'mainsail'],
  minSwitchboardVersion: '0.1.0-pre.7',
  settings: [
    { key: GREETING_KEY, label: 'Greeting', type: 'string', default: 'Hello from the printer' }
  ],
  onMount (api) {
    const card = api.vue.observable({ klippyState: null, problem: null, isAsking: false })
    const openRequests = new AbortController()
    api.addTile({ name: 'hello-ui', title: 'Hello', component: helloCard(api, card) })
    refreshKlippyState(api, card, openRequests.signal)
    const pollTimer = setInterval(refreshKlippyState, POLL_INTERVAL_MS, api, card, openRequests.signal)
    return stopPolling.bind(null, pollTimer, openRequests)
  }
}

// The stop function: Switchboard runs it when the ui-plugin leaves the page. It ends the timer and
// the request still waiting for the printer.
function stopPolling (pollTimer, openRequests) {
  clearInterval(pollTimer)
  openRequests.abort()
}

// Never throws, so a printer that does not answer shows on the card instead of stopping the ui-plugin.
// A request ended by the stop function shows nothing: the card is off the page.
// A slow printer skips a round rather than piling up requests whose late answers overwrite newer ones.
async function refreshKlippyState (api, card, stopSignal) {
  if (card.isAsking) return
  card.isAsking = true
  try {
    const info = await moonrakerResult(api, 'server/info', stopSignal)
    card.klippyState = info.klippy_state
    card.problem = null
  } catch (error) {
    if (stopSignal.aborted) return
    card.problem = error.message
  } finally {
    card.isAsking = false
  }
}

async function moonrakerResult (api, path, stopSignal) {
  const response = await api.moonrakerFetch(path, { signal: stopSignal })
  if (!response.ok) throw new Error(`The printer answered ${response.status} to ${path}.`)
  const body = await response.json()
  return body.result
}

// The api and the state ride on the component's own options, so the render function reads them
// from `this.$options` and needs no closure.
function helloCard (api, card) {
  return {
    name: 'HelloCard',
    helloCard: { api, card },
    render: renderHelloCard
  }
}

function renderHelloCard (createElement) {
  const { api, card } = this.$options.helloCard
  return createElement('div', { class: 'pa-4' }, [
    createElement('span', stateText(card)),
    greetingButton(createElement, api, this.$vuetify.theme.dark)
  ])
}

function stateText (card) {
  if (card.problem) return card.problem
  return `Klipper is ${card.klippyState ?? 'not known yet'}.`
}

// Plain elements with Vuetify's classes look like the UI's own buttons, in both UIs.
function greetingButton (createElement, api, isDarkTheme) {
  const themeClass = isDarkTheme ? 'theme--dark' : 'theme--light'
  return createElement('button', {
    class: `v-btn v-btn--text v-btn--rounded v-size--small ml-2 ${themeClass}`,
    attrs: { type: 'button' },
    on: { click: showGreeting.bind(null, api) }
  }, [createElement('span', { class: 'v-btn__content' }, 'Say hello')])
}

function showGreeting (api) {
  api.notify(api.settings.get(GREETING_KEY))
}
