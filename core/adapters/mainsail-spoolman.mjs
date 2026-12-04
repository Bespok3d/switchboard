// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: GPL-3.0-only
// What is Mainsail's own about Spoolman. Mainsail draws one spool dialog per AFC lane, which sends
// SET_SPOOL_ID for the lane itself, so a lane's spool dialog draws the ones Mainsail's own AFC lane
// draws (AfcPanelUnitLaneBody.vue, v2.19.0). Its spool dialog for a tool sets the tool macro's
// spool_id itself, as its own Spoolman tool menu uses it
// (SpoolmanToolsDropdownItem.vue, v2.19.0).

// Moonraker's own host names, which Mainsail swaps for the host its socket talks to.
const MOONRAKER_LOCAL_HOSTS = Object.freeze(['localhost', '127.0.0.1', '::1'])

export const mainsailSpoolman = Object.freeze({
  installed: store => store.state.server.components.includes('spoolman'),
  address: spoolmanAddress,
  spools: store => store.state.server.spoolman.spools,
  refreshAction: 'server/spoolman/refreshSpools',
  laneSpoolDialog,
  toolSpoolDialog
})

// Mainsail's own rule for the address, from its base mixin: Spoolman's configured address, on the
// socket's host when Moonraker names itself.
function spoolmanAddress (store) {
  const configured = store.state.server.config.config?.spoolman?.server
  if (!configured) return undefined
  return addressOnSocketHost(configured, store.state.socket.hostname)
}

function addressOnSocketHost (configured, socketHost) {
  try {
    const address = new URL(configured)
    if (MOONRAKER_LOCAL_HOSTS.includes(address.hostname)) address.hostname = socketHost
    return address.toString()
  } catch {
    return undefined
  }
}

// `lanePort` is how the dialog reaches the UI for its ui-plugin; Mainsail's dialogs only need its
// `store`.
function laneSpoolDialog (lanePort) {
  return {
    name: 'SwitchboardLaneSpoolDialog',
    props: { lane: { type: String, required: true }, value: { type: Boolean, default: false } },
    lanePort,
    render: drawLaneDialog
  }
}

function drawLaneDialog (createElement) {
  if (mainsailSpoolman.installed(this.$options.lanePort.store)) {
    return createElement('SpoolmanChangeSpoolDialog', { props: { value: this.value, afcLane: this.lane }, on: this.$listeners })
  }
  return createElement('AfcUnitLaneFilamentDialog', { props: { value: this.value, name: this.lane }, on: this.$listeners })
}

// Without Spoolman Mainsail has no spool dialog for a tool: it closes at once.
function toolSpoolDialog (lanePort) {
  return {
    name: 'SwitchboardToolSpoolDialog',
    props: { tool: { type: String, required: true }, value: { type: Boolean, default: false } },
    lanePort,
    watch: { value: { handler: closeWithoutSpoolman, immediate: true } },
    render: drawToolDialog
  }
}

function closeWithoutSpoolman (shown) {
  if (shown && !mainsailSpoolman.installed(this.$options.lanePort.store)) this.$emit('input', false)
}

function drawToolDialog (createElement) {
  if (!mainsailSpoolman.installed(this.$options.lanePort.store)) return createElement()
  return createElement('SpoolmanChangeSpoolDialog', { props: { value: this.value, tool: this.tool }, on: this.$listeners })
}
