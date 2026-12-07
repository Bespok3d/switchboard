# The api

`onMount(api)` gets one `api`. It cannot be changed. Every call works the same in Fluidd and in
Mainsail, except `store` and `socket`, which are each UI's own. How a UI plugin is written and
loaded is in [ui-plugins.md](ui-plugins.md).

| Name                                            | What it does                                                         |
| ----------------------------------------------- | -------------------------------------------------------------------- |
| `vue`                                           | The UI's own Vue 2, to build components with                         |
| `ui`                                            | `'fluidd'` or `'mainsail'`: the UI the UI plugin runs in             |
| `store`                                         | The UI's own Vuex store                                              |
| `socket`                                        | The UI's own Moonraker socket                                        |
| `addTile({ name, title, component })`           | Adds a dashboard tile in the UI's own frame                          |
| `patchTile(sharedName, patch)`                  | Changes one of the UI's own tiles                                    |
| `addPage({ name, path, title, icon, component })` | Adds a page with an entry in the UI's left menu                    |
| `printer`                                       | Every Klipper object the UI keeps, by name                           |
| `moonrakerUrl`                                  | The address the UI reaches the printer's Moonraker at                |
| `moonrakerFetch(path, request)`                 | `fetch` of a Moonraker path, with the UI's own login                 |
| `gcode(script)`                                 | Sends G-code to the printer                                          |
| `notify(message)`                               | Shows a notice to the user                                           |
| `spoolman`                                      | Spoolman as the UI knows it: installed, address, spools, refresh     |
| `laneSpoolDialog`                               | The UI's own spool dialog for an AFC lane, as a component            |
| `toolSpoolDialog`                               | The UI's own Spoolman spool dialog for a tool, as a component        |
| `settings.get(key)`, `settings.set(key, value)` | Reads and saves this UI plugin's settings                            |

## vue

The Vue the UI itself runs, Vue 2. Use it for `vue.observable` state and to
build components. A component may be an object or a function, as Vue 2 takes it.

### Parts by name

A render function can use the UI's parts by name, as the UI's own templates do:

- every Vuetify 2 component and directive, in both UIs: `h('v-btn', ...)`, `directives: [{ name: 'ripple' }]`;
- the UI's own components, by their file name: `h('app-btn', ...)` in Fluidd. They differ
  between the UIs, so check `ui` first. A file name two of the UI's files share is not there.
  They load on first use, so the first render shows them a moment later.

## ui

`'fluidd'` or `'mainsail'`: the UI the UI plugin runs in. Use it before `store`, `socket` or a part
only one UI has.

## store

The UI's own Vuex 3 store, as the UI uses it: `store.state`, `store.getters`, `store.watch`,
`store.subscribe`, `store.dispatch`, `store.commit`. Fluidd and Mainsail keep different state, so
read the UI's own source for the names, and check `ui` first.

A watch or subscription keeps running after the UI plugin stops. Undo it in `onUnmount`: both
`store.watch` and `store.subscribe` return the function that does it.

## socket

The UI's own Moonraker socket (`Vue.$socket` in both UIs), with the UI's own login. Its calls differ
between Fluidd and Mainsail: read the UI's own source, and check `ui` first.

Unlike `gcode` and `moonrakerFetch`, it is not stopped with the UI plugin: after a stop it still
reaches the printer the UI is connected to now. Stop using it in `onUnmount`.

## addTile({ name, title, component, titleActions })

Adds a tile to the dashboard. The UI draws it in its own frame, with `title` on top and `component`
inside.

- `name`: lower-case words joined by dashes. A tile name can be added only once on the page.
- `title`: text.
- `component`: a Vue 2 component.
- `titleActions`, optional: a Vue 2 component drawn in the frame's title bar, on the right, for
  buttons that act on the whole tile. Fluidd hides it while the user arranges the dashboard.

| UI       | The frame                     | Where a new tile goes                                                                  |
| -------- | ----------------------------- | -------------------------------------------------------------------------------------- |
| Fluidd   | A card the user can drag      | At the end of the first column. The user can move it                                   |
| Mainsail | A panel the user can collapse | At the end of the first column. The user can move it in Interface Settings > Dashboard |

Where the user puts a tile is saved with the UI's own dashboard layout. When the UI plugin is gone,
its tile is hidden, and comes back at the same place when the UI plugin is back.

It throws:

- `addTile needs a name of lower-case words joined by dashes.`
- `addTile "<name>" needs a title.`
- `addTile "<name>" needs a component.`
- `addTile "<name>" needs titleActions to be a component.`
- `The tile "<name>" is already added by the UI plugin <id>.`

## addPage({ name, path, title, icon, component })

Adds a page. The UI lists it in its left menu, under its own pages, and draws it at
`/ui-plugins/<path>`.

- `name`: lower-case words joined by dashes. A page name can be added only once on the page.
  Mainsail saves where the user puts the menu entry under this name.
- `path`: lower-case words joined by dashes. The page's address is `/ui-plugins/<path>`.
- `title`: text, shown in the menu.
- `icon`: an SVG path on a 24 by 24 grid, like the `@mdi/js` icons the UIs use, for example
  `'M6 2h9l5 5v15H6Z'`.
- `component`: a Vue 2 component, drawn as the whole page.

| UI       | The menu entry                                                                              |
| -------- | ------------------------------------------------------------------------------------------- |
| Fluidd   | After Settings. The user cannot move it                                                     |
| Mainsail | After Machine. The user can hide or move it in Interface Settings > Navigation              |

When the UI plugin leaves the page, its entry leaves the menu and its address shows an empty page.
When it is back, both are back.

It throws:

- `addPage needs a name of lower-case words joined by dashes.`
- `addPage "<name>" needs a path of lower-case words joined by dashes.`
- `addPage "<name>" needs a title.`
- `addPage "<name>" needs an icon.`
- `addPage "<name>" needs a component.`
- `The page "<name>" at "<path>" is already added by the UI plugin <id>.`

## patchTile(sharedName, patch)

Changes one of the UI's own tiles. `patch` gets the UI's component for that tile and returns the new
one, for example one that wraps it.

`sharedName` is one of these names. Each one means the same tile in both UIs:

| Shared name   | Fluidd                | Mainsail                 |
| ------------- | --------------------- | ------------------------ |
| `status`      | `printer-status-card` | `status-panel`           |
| `toolhead`    | `toolhead-card`       | `toolhead-control-panel` |
| `extruder`    | `toolhead-card`       | `extruder-control-panel` |
| `macros`      | `macros-card`         | `macros-panel`           |
| `temperature` | `temperature-card`    | `temperature-panel`      |
| `camera`      | `camera-card`         | `webcam-panel`           |
| `console`     | `console-card`        | `miniconsole-panel`      |
| `spoolman`    | `spoolman-card`       | `spoolman-panel`         |
| `mmu`         | `mmu-card`            | `mmu-panel`              |
| `afc`         | `afc-card`            | `afc-panel`              |

- In Fluidd, `extruder` is the Toolhead card, which holds the extruder controls there.
- In Mainsail, `macros` is the macros panel of the simple macro mode. The expert mode's macro group
  panels are not patched.

`patch` runs while the dashboard draws. When it throws, or returns no component, the UI plugin
fails, and the tile goes back to the UI's own. The error for no component is
`The patch for <the UI's tile name> returned no component.`

It throws:

- `patchTile "<name>" needs a patch function.`
- `Unknown shared tile "<name>". Known tiles: status, toolhead, ...`

## printer

The printer state the UI already keeps. It is read each time, so it is always the current one.

It holds every Klipper object of the printer by its name, as Moonraker reports it, such as
`api.printer.print_stats.state` or `api.printer.extruder.temperature`. Klipper's own docs list
every object and field; `print_stats.state` is one of `standby`, `printing`, `paused`, `complete`,
`cancelled` and `error`. Neither UI follows `menu` nor `menu <name>` objects.

An object the printer has not reported yet is missing. Fluidd starts only these objects with
stand-in values, until the printer reports them: `webhooks` (`state` is `'shutdown'`),
`idle_timeout` (`state` is `'Idle'`), `toolhead` (`position` is `[0, 0, 0]`), `gcode_move`,
`system_stats` and `configfile`. Every other object, like `print_stats` or `extruder`, is missing
in both UIs until then. Mainsail may run a UI plugin before the printer has reported anything, so
`api.printer` can be empty at first. Check an object is there before you read inside it, and do
not trust a value before the printer is ready.

Mainsail moves `webhooks` out of the printer state, so `api.printer.webhooks` is never there in
Mainsail. To know whether Klipper is ready, in both UIs, ask Moonraker:

```js
const response = await api.moonrakerFetch('server/info', { signal })
const { result } = await response.json()
const isKlipperReady = result.klippy_state === 'ready'
```

Read in a render function, a change redraws the tile, also of a field inside an object, like
`extruder.temperature`. A value read once in `onMount` does not change.

Both UIs keep their own fields next to the objects: Mainsail `hostname` and `software_version`,
Fluidd `objects`. Read only Klipper objects, so the UI plugin works in both.

## moonrakerUrl

The address the UI reaches the printer's Moonraker at, with no `/` at the end. It follows the UI
through a proxy and on any port. It is `null` once the UI plugin has stopped.

## moonrakerFetch(path, request)

`fetch` of `${moonrakerUrl}/${path}`, such as `moonrakerFetch('server/info')`. `request` is the
`fetch` options, and is optional.

In Fluidd, every request first asks Moonraker for a new one-use login token and adds it, so it
works on a printer with Moonraker logins on. A user Moonraker trusts gets no token. Mainsail adds no
token.

It returns the `fetch` answer as it is: check `response.ok` yourself. Moonraker answers in JSON,
with the data under `result`:

```js
const response = await api.moonrakerFetch('printer/objects/query?print_stats', { signal })
if (!response.ok) throw new Error(`The printer answered ${response.status}.`)
const { result } = await response.json()
const printState = result.status.print_stats.state
```

`request.signal` works as in `fetch`. Pass the signal of an `AbortController` and abort it in the
stop function, so a request still open ends when the UI plugin leaves the page. See Life cycle in
[ui-plugins.md](ui-plugins.md).

## gcode(script)

Sends G-code through the UI's own connection, such as `gcode('G28')`. It returns a promise:

- It resolves with Moonraker's answer, `'ok'`, once Klipper has run the script.
- It rejects with Moonraker's error when the script fails in Klipper, for example an unknown
  command or a homing error. That error is a plain `{ code, message }` object, not an `Error`.
  Fluidd also shows its own error notice then.
- When the UI is not connected to the printer, Fluidd rejects with an `Error`, and Mainsail rejects
  with `undefined`.

Switchboard keeps no queue and makes no check of its own: the script goes straight to Klipper, also
during a print. Check `print_stats.state` before you send anything that must not run while printing.

## notify(message)

Shows a notice to the user, as `<title>: <message>`. There is one kind of notice. Fluidd shows it
as its own notice, for 2 seconds. Mainsail shows it as its own toast, for 3 seconds.

## spoolman

What the UI itself knows of Spoolman. Read in a render function, a change redraws the tile.

| Name        | What it is                                                                          |
| ----------- | ----------------------------------------------------------------------------------- |
| `installed` | `true` when Moonraker has its Spoolman part on                                      |
| `address`   | Spoolman's web address, worked out the way the UI does it. `undefined` without one  |
| `spools`    | The spools the UI has loaded from Spoolman                                          |
| `refresh()` | Has the UI load the spools again. Returns a promise                                 |

## laneSpoolDialog

The dialog the UI's own AFC lane opens when the user clicks its spool, as a component with the
props `lane`, the lane's name, and `value`, `true` to show it. It emits `input` with `false` when it
closes: set `value` back to `false` then, or the next `true` shows nothing.

```js
h(api.laneSpoolDialog, {
  props: { lane: 'lane1', value: this.dialogShown },
  on: { input: shown => { this.dialogShown = shown } }
})
```

| UI       | With Spoolman                                                             | Without Spoolman            |
| -------- | ------------------------------------------------------------------------- | --------------------------- |
| Fluidd   | Its spool picker. The spool picked is sent with `SET_SPOOL_ID` by `gcode` | Its lane filament dialog    |
| Mainsail | Its lane spool dialog, which sends `SET_SPOOL_ID` itself                  | Its lane filament dialog    |

In Fluidd, the picker's "enter by hand" opens the lane filament dialog, as in Fluidd's own AFC lane.
In Mainsail, the dialog sends through Mainsail's own socket, so a stop does not refuse it.

## toolSpoolDialog

The spool dialog the UI's own Spoolman part opens for a tool, as a component with the props `tool`,
the tool's macro name such as `'T0'`, and `value`, `true` to show it. It emits `input` with `false`
when it closes, as `laneSpoolDialog` does.

```js
h(api.toolSpoolDialog, {
  props: { tool: 'T0', value: this.dialogShown },
  on: { input: shown => { this.dialogShown = shown } }
})
```

The UI's own dialog sets the macro's `spool_id` with `SET_GCODE_VARIABLE`, and saves it with
`SAVE_VARIABLE` when the printer has `[save_variables]`. Fluidd also makes the spool picked the
active spool when the macro's `active` is set; Mainsail also writes the tool's filament for
OrcaSlicer. Both send through the UI's own socket, so a stop does not refuse them. Without Spoolman,
it emits `input` with `false` at once and shows nothing.

## settings.get(key) and settings.set(key, value)

`settings.get(key)` returns the saved value, or the `default` of that key in `settings`. Read in a
render function, a new value redraws the tile. A value read once in `onMount` stays the old one.

`settings.set(key, value)` saves the value in the printer's Moonraker database, and returns a
promise. It does not check that the key is in `settings`, nor the value's type. Only the keys in
`settings` show in Settings > UI plugins. It rejects with
`"<key>" is not a valid setting name.` when the key does not start with a letter or holds other
characters than letters, digits, `_` and `-`.

## After a stop

A UI plugin stops when it fails, or when the user switches to another printer. Its timers and
handlers may still call the `api`. Switchboard's own calls then send nothing to the printer in front
of the user. `store` and `socket` are the UI's own and are not stopped: undo what the UI plugin
started with them in `onUnmount`.

| Call                                      | After a stop                                                  |
| ----------------------------------------- | ------------------------------------------------------------- |
| `addTile`, `patchTile`, `addPage`         | Throws `The UI plugin <id> has stopped.`                      |
| `moonrakerFetch`, `gcode`, `settings.set` | Rejects with `The UI plugin <id> has stopped.`                |
| `spoolman.refresh`                        | Rejects with `The UI plugin <id> has stopped.`                |
| `notify`                                  | Does nothing                                                  |
| `moonrakerUrl`                            | `null`                                                        |
| `settings.get`                            | Works. After a printer switch, the `default`                  |
| `printer`                                 | The state of the printer now on the page                      |
| `vue`, `ui`                               | Work                                                          |
| `store`, `socket`                         | Work, on the printer now on the page                          |
| `spoolman` values, `laneSpoolDialog`      | Work. In Fluidd, the spool picked is not sent                 |
| `toolSpoolDialog`                         | Works, through the UI's own socket                            |
