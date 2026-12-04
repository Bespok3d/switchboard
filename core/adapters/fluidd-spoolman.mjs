// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// What is Fluidd's own about Spoolman. Fluidd has one spool picker for the whole page, opened and
// answered through its store, so a lane's spool dialog drives it the way Fluidd's own AFC lane does
// (AfcCardUnitLaneBody.vue, v1.38.1), and a tool's the way its own Spoolman card does
// (SpoolmanCard.vue, v1.38.1).

import { errorText } from '../ui-plugin.mjs'

const LANE_OBJECT_PREFIX = 'AFC_lane '

export const fluiddSpoolman = Object.freeze({
  installed: store => store.getters['server/componentSupport']('spoolman'),
  address: store => store.getters['spoolman/getSpoolmanUrl'],
  spools: store => store.state.spoolman.spools,
  refreshAction: 'spoolman/init',
  laneSpoolDialog,
  toolSpoolDialog
})

// `lanePort` is how the dialog reaches the UI and the printer for its ui-plugin: `store`,
// `printer()`, and `gcode` and `notify`, which are refused once the ui-plugin stops.
function laneSpoolDialog (lanePort) {
  return {
    name: 'SwitchboardLaneSpoolDialog',
    props: { lane: { type: String, required: true }, value: { type: Boolean, default: false } },
    lanePort,
    data: () => ({ pickerOpen: false, filamentShown: false }),
    watch: { value: { handler: followValue, immediate: true } },
    created: followSpoolPicker,
    render: drawFilamentDialog
  }
}

function followValue (shown) {
  if (!shown) return showFilamentDialog(this, false)
  if (fluiddSpoolman.installed(this.$options.lanePort.store)) return openSpoolPicker(this)
  this.filamentShown = true
}

// The same request Fluidd's AFC lane makes: pick a spool only, the lane's own one picked, with a
// way out to type the filament in by hand.
function openSpoolPicker (laneDialog) {
  laneDialog.pickerOpen = true
  laneDialog.$options.lanePort.store.commit('spoolman/setDialogState', {
    show: true, spoolSelectionOnly: true, selectedSpoolId: laneSpoolId(laneDialog), allowManualEntry: true
  })
}

// Vue stops the watch when the dialog goes.
function followSpoolPicker () {
  this.$watch(() => this.$options.lanePort.store.state.spoolman.dialog, pickerDialog => takePickerAnswer(this, pickerDialog))
}

function takePickerAnswer (laneDialog, pickerDialog) {
  if (pickerDialog.show || !laneDialog.pickerOpen) return
  laneDialog.pickerOpen = false
  if (pickerDialog.switchToManualEntry) return switchToFilamentDialog(laneDialog, pickerDialog)
  laneDialog.$emit('input', false)
  if (pickerDialog.selectedSpoolId === laneSpoolId(laneDialog)) return
  sendLaneSpool(laneDialog.$options.lanePort, laneDialog.lane, pickerDialog.selectedSpoolId)
}

function switchToFilamentDialog (laneDialog, pickerDialog) {
  laneDialog.$options.lanePort.store.commit('spoolman/setDialogState', { ...pickerDialog, switchToManualEntry: false, allowManualEntry: false })
  laneDialog.filamentShown = true
}

function sendLaneSpool (lanePort, laneName, spoolId) {
  lanePort.gcode(`SET_SPOOL_ID LANE=${laneName} SPOOL_ID=${spoolId ?? ''}`)
    .catch(error => lanePort.notify(errorText(error)))
}

// Fluidd keeps no spool as undefined, the lane reports it as null.
function laneSpoolId (laneDialog) {
  return laneDialog.$options.lanePort.printer()[LANE_OBJECT_PREFIX + laneDialog.lane]?.spool_id ?? undefined
}

function drawFilamentDialog (createElement) {
  return createElement('AfcUnitLaneFilamentDialog', {
    props: { value: this.filamentShown, name: this.lane },
    on: { input: shown => showFilamentDialog(this, shown) }
  })
}

function showFilamentDialog (laneDialog, shown) {
  laneDialog.filamentShown = shown
  if (!shown && laneDialog.value) laneDialog.$emit('input', false)
}

// `lanePort` is the same as a lane's. Fluidd's picker sets the tool macro's spool_id itself, so this
// dialog only opens it and closes when it closes. Without Spoolman there is no picker: it closes at
// once.
function toolSpoolDialog (lanePort) {
  return {
    name: 'SwitchboardToolSpoolDialog',
    props: { tool: { type: String, required: true }, value: { type: Boolean, default: false } },
    lanePort,
    data: () => ({ pickerOpen: false }),
    watch: { value: { handler: openToolSpoolPicker, immediate: true } },
    created: followToolSpoolPicker,
    render: createElement => createElement()
  }
}

function openToolSpoolPicker (shown) {
  if (!shown) return
  if (!fluiddSpoolman.installed(this.$options.lanePort.store)) return this.$emit('input', false)
  this.pickerOpen = true
  this.$options.lanePort.store.commit('spoolman/setDialogState', { show: true, targetMacro: this.tool })
}

function followToolSpoolPicker () {
  this.$watch(() => this.$options.lanePort.store.state.spoolman.dialog.show, pickerShown => closeWithToolSpoolPicker(this, pickerShown))
}

function closeWithToolSpoolPicker (toolDialog, pickerShown) {
  if (pickerShown || !toolDialog.pickerOpen) return
  toolDialog.pickerOpen = false
  toolDialog.$emit('input', false)
}
