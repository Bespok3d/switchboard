# Switchboard

Switchboard is the missing link between Mainsail and Fluidd. You take care of your panel, and The Operator will take care of the rest.

## What it is

Fluidd and Mainsail have no plugin system. Switchboard adds one, the same in both: a small patch
series puts a loader in each UI, and the loader runs every snap-in file it finds in the
`config/bespok3d/moonraker/ui-modules/` folder of the printer the UI is connected to. One snap-in
file works in both UIs.

The loader lists that folder and reads each file through the UI's own Moonraker connection, at the
same address and with the same login as everything else the UI does. Any printer the UI can talk
to loads its snap-ins, behind a proxy or on any port, with no web server setup.

When the user switches to another printer in the UI, every snap-in of the first printer leaves the
page, and the new printer's snap-ins load from that printer, with its own settings. The page shows
what a direct connection to that printer would show.

- `core/` is the loader and the api, plain JavaScript, with its tests in `core/tests/`.
- `fluidd/patches/` and `mainsail/patches/` are the patch series, one per UI.
- `UPSTREAM` pins the release each series is made for.

## A snap-in

A snap-in is one `.mjs` file whose default export is:

```js
export default {
  id: 'hello',                 // lower-case words joined by dashes, unique
  title: 'Hello',              // optional, shown in settings; the id when left out
  capabilities: ['camera'],    // may be []; of two snap-ins with one capability, the user picks one
  uis: ['fluidd', 'mainsail'], // the UIs it runs in
  settings: [                  // optional; shown in settings, saved in the Moonraker database
    { key: 'fps', label: 'Frames per second', type: 'number', default: 30 }
  ],
  setup (api) {
    api.addTile({ name: 'hello', title: 'Hello', component: HelloComponent })
    const timer = setInterval(checkCamera, 5000)
    return function stop () { clearInterval(timer) } // optional
  }
}
```

`setup` may return a `stop` function. Switchboard calls it when the snap-in leaves the page: when the
user switches to another printer, or when the snap-in fails. It must clear the snap-in's timers,
listeners and requests. After a switch back, the snap-in file runs again, so code at the top of the
file runs again: keep side effects, such as defining a custom element, in `setup`.

A snap-in runs from its text, not from a file address: `import.meta.url` is not its file, and it
can import only full URLs, never a file next to it. It reaches the printer with `moonrakerUrl` and
`moonrakerFetch`. Files it imports are not run again after a switch back, so they must keep no state
of their own.

Its `setup` gets an `api`, the same in both UIs:

| Name | What it does |
| --- | --- |
| `vue` | The UI's own Vue, to build components with |
| `addTile({ name, title, component })` | Adds a dashboard tile in the UI's own frame |
| `patchTile(sharedName, patch)` | Changes one of the UI's own tiles: `patch` takes its component and returns the new one |
| `printer` | The printer state the UI already keeps |
| `moonrakerUrl` | The address the UI reaches the printer's Moonraker at, without a trailing slash |
| `moonrakerFetch(path, request)` | `fetch` of `path` under `moonrakerUrl`, such as `server/info`, with the UI's own login |
| `gcode(script)` | Sends G-code to the printer |
| `notify(message)` | Shows a notice to the user |
| `settings.get(key)`, `settings.set(key, value)` | Reads and saves this snap-in's settings |

Shared tile names: `status`, `toolhead`, `extruder`, `macros`, `temperature`, `camera`, `console`,
`spoolman`, `mmu`, `afc`. In Mainsail, `macros` is the macros panel of the simple macro mode; the
expert mode's macro group panels are not patched. In Fluidd, `extruder` is the Toolhead card, which
holds the extruder controls there.

A snap-in that throws, in `setup` or in a patch, is stopped and the others still run. Its tiles and
patches are removed. A stopped snap-in, and every snap-in of a printer the user switched away from,
has its later `addTile`, `patchTile`, `gcode`, `moonrakerFetch` and `settings.set` calls refused,
its `moonrakerUrl` empty and its later notices dropped, so nothing reaches the printer in front of
the user.

Settings rules: `type` is `boolean`, `string` or `number`; `default` has that type; `key` starts with
a letter and holds only letters, digits, `_` and `-`; each key is used once.

The Switchboard section of each UI's settings turns snap-ins on and off, picks one per capability and
edits their settings. Changes apply after a page reload.

## Build

Needs git, rsync, Node 24 and corepack (Fluidd), npm (Mainsail).

```sh
git submodule update --init
scripts/build.sh fluidd     # result in dist/fluidd/
scripts/build.sh mainsail   # result in dist/mainsail/
```

The gate, `scripts/check.sh`, runs the core tests and checks each series still applies to a fresh
clone of its release. It needs the network.
