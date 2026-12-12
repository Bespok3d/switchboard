# Switchboard

Switchboard is the missing link between Mainsail and Fluidd. You take care of your panel, and The Operator will take care of the rest.

## What it is

Fluidd and Mainsail have no plugin system. Switchboard adds one, the same in both: a small patch
series puts a loader in each UI, and the loader runs every ui-plugin file it finds in the
`config/bespok3d/moonraker/ui-modules/` folder of the printer the UI is connected to. One ui-plugin
file works in both UIs.

The loader lists that folder and reads each file through the UI's own Moonraker connection, at the
same address and with the same login as everything else the UI does. Any printer the UI can talk
to loads its ui-plugins, behind a proxy or on any port, with no web server setup.

When the user switches to another printer in the UI, every ui-plugin of the first printer leaves the
page, and the new printer's ui-plugins load from that printer, with its own settings. The page shows
what a direct connection to that printer would show.

- `core/` is the loader and the api, plain JavaScript, with its tests in `core/tests/`.
- `fluidd/patches/` and `mainsail/patches/` are the patch series, one per UI.
- `UPSTREAM` pins the release each series is made for.

## A ui-plugin

Start with the cheatsheet [doc/zero-to-hero.md](doc/zero-to-hero.md); every doc is listed in
[doc/README.md](doc/README.md). The full guide is [doc/ui-plugins.md](doc/ui-plugins.md), every
`api` call is in [doc/api.md](doc/api.md), and a whole UI plugin to copy is in
[template/](template/README.md).

A ui-plugin is one `.mjs` file whose default export is:

```js
export default {
  id: 'hello', // lower-case words joined by dashes, unique
  title: 'Hello', // optional, shown in settings; the id when left out
  capabilities: ['camera'], // may be []; of two ui-plugins with one capability, the user picks one
  uis: ['fluidd', 'mainsail'], // the UIs it runs in
  minSwitchboardVersion: '0.1.0-pre.7', // the oldest Switchboard it runs on
  settings: [
    // optional; shown in settings, saved in the Moonraker database
    { key: 'fps', label: 'Frames per second', type: 'number', default: 30 }
  ],
  async onMount (api) {
    api.addTile({ name: 'hello', title: 'Hello', component: HelloComponent })
    const cameraTimer = setInterval(checkCamera, 5000, api)
    return stopCamera.bind(null, cameraTimer) // the stop function
  },
  onUnmount () {
    // optional; runs after the stop function
  },
  onError (error) {
    // optional; runs with the error when the ui-plugin fails, before it leaves the page
  }
}

function stopCamera (cameraTimer) {
  clearInterval(cameraTimer)
}
```

`HelloComponent` and `checkCamera` stand for the ui-plugin's own code. A whole one that runs is in
[template/](template/README.md).

`minSwitchboardVersion` is required. A UI whose Switchboard is older lists the ui-plugin under UI
plugins with the reason, and does not run it.

`onMount` runs when the ui-plugin joins the page, and may be async. `onUnmount` runs when it leaves
the page: when the user switches to another printer, or when the ui-plugin fails, after its
`onError`. It must clear the
ui-plugin's timers, listeners and requests. It runs once for every `onMount` that was called, also
when `onMount` threw; when `onMount` is still running, `onUnmount` runs as soon as it ends. It may be
async, and when it throws or rejects Switchboard logs it. The ui-plugin has already left the page
then, so its api calls from `onUnmount` are refused.

`onMount` may return a stop function. It runs once when the ui-plugin leaves the page, before
`onUnmount`. After a switch to another printer, its ui-plugins mount once the leaving ones have
finished mounting and unmounting. An `onMount` or `onUnmount` still running after 10 seconds keeps
running, but no longer holds up the other ui-plugins.

Every mount runs the file again from its text, so state at the top of the file is fresh for every
mount. Code at the top of the file runs again too: keep side effects, such as
defining a custom element, in `onMount`.

A ui-plugin runs from its text, not from a file address: `import.meta.url` is not its file, and it
can import only full URLs, never a file next to it. It reaches the printer with `moonrakerUrl` and
`moonrakerFetch`. Files it imports are not run again after a switch back, so they must keep no state
of their own.

Its `onMount` gets an `api`, the same in both UIs:

| Name                                            | What it does                                                                           |
| ----------------------------------------------- | -------------------------------------------------------------------------------------- |
| `ui`                                            | `'fluidd'` or `'mainsail'`: the UI the ui-plugin runs in                               |
| `vue`                                           | The UI's own Vue, to build components with                                             |
| `store`                                         | The UI's own Vuex store                                                                |
| `socket`                                        | The UI's own Moonraker socket                                                          |
| `addTile({ name, title, component })`           | Adds a dashboard tile in the UI's own frame                                            |
| `patchTile(sharedName, patch)`                  | Changes one of the UI's own tiles: `patch` takes its component and returns the new one |
| `printer`                                       | The printer state the UI already keeps                                                 |
| `moonrakerUrl`                                  | The address the UI reaches the printer's Moonraker at, without a trailing slash        |
| `moonrakerFetch(path, request)`                 | `fetch` of `path` under `moonrakerUrl`, such as `server/info`, with the UI's own login |
| `gcode(script)`                                 | Sends G-code to the printer                                                            |
| `notify(message)`                               | Shows a notice to the user                                                             |
| `settings.get(key)`, `settings.set(key, value)` | Reads and saves this ui-plugin's settings                                              |

Shared tile names: `status`, `toolhead`, `extruder`, `macros`, `temperature`, `camera`, `console`,
`spoolman`, `mmu`, `afc`. In Mainsail, `macros` is the macros panel of the simple macro mode; the
expert mode's macro group panels are not patched. In Fluidd, `extruder` is the Toolhead card, which
holds the extruder controls there.

A ui-plugin that throws, in `onMount` or in a patch, is stopped and the others still run. Its tiles and
patches are removed. A stopped ui-plugin, and every ui-plugin of a printer the user switched away from,
has its later `addTile`, `patchTile`, `gcode`, `moonrakerFetch` and `settings.set` calls refused,
its `moonrakerUrl` empty and its later notices dropped, so nothing reaches the printer in front of
the user.

Settings rules: `type` is `boolean`, `string` or `number`; `default` has that type; `key` starts with
a letter and holds only letters, digits, `_` and `-`; each key is used once.

The UI plugins section of each UI's settings turns ui-plugins on and off, picks one per capability
and edits their settings. On, off and the picks apply after a page reload; a setting value applies
at once.

## Build

Needs git, Node 24 and corepack (Fluidd), npm (Mainsail). The build packs `@bespok3d/switchboard`
from this checkout and installs it into the UI, so it never downloads Switchboard.
Before building, it runs the checks the UI's own CI runs and stops if one fails: Fluidd's lint, type
check, unit tests and circular-import check; Mainsail's lint, format check and unit tests.
Mainsail's Cypress run is left out: its browser binary is not installed.

```sh
scripts/build.sh fluidd     # result in dist/fluidd/
scripts/build.sh mainsail   # result in dist/mainsail/
```

The gate, `scripts/check.sh`, runs the core tests and checks each series still applies to a fresh
clone of its release. It needs the network and the shared gate helpers from npm:

```sh
npm ci
scripts/check.sh
```

## Use it from another repo

Switchboard is the npm package `@bespok3d/switchboard`, published on npm. The patch series makes
Fluidd and Mainsail import it; `scripts/build.sh` adds it to the UI. A repo that ships a built UI
runs this checkout's build script and copies `dist/<ui>/`:

```sh
/path/to/switchboard/scripts/build.sh fluidd   # result in /path/to/switchboard/dist/fluidd/
```

## Questions and help

Talk about Bespok3d on the [Bespok3d Discord](https://discord.gg/ErHMzNCHrE).
Botspok3d is there: it knows all the docs, answers questions, helps sort issues and reports bugs.
