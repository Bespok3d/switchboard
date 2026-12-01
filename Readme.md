# Switchboard

Switchboard is the missing link between Mainsail and Fluidd. You take care of your panel, and The Operator will take care of the rest.

## What it is

Fluidd and Mainsail have no plugin system. Switchboard adds one, the same in both: a small patch
series puts a loader in each UI, and the loader runs every snap-in file it finds in the
`/ui-modules/` folder of the UI's own web server. One snap-in file works in both UIs.

The web server must list that folder as JSON. With nginx:

```nginx
location /ui-modules/ {
    alias /path/to/ui-modules/;
    autoindex on;
    autoindex_format json;
}
```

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
  }
}
```

Its `setup` gets an `api`, the same in both UIs:

| Name | What it does |
| --- | --- |
| `vue` | The UI's own Vue, to build components with |
| `addTile({ name, title, component })` | Adds a dashboard tile in the UI's own frame |
| `patchTile(sharedName, patch)` | Changes one of the UI's own tiles: `patch` takes its component and returns the new one |
| `printer` | The printer state the UI already keeps |
| `gcode(script)` | Sends G-code to the printer |
| `notify(message)` | Shows a notice to the user |
| `settings.get(key)`, `settings.set(key, value)` | Reads and saves this snap-in's settings |

Shared tile names: `status`, `toolhead`, `extruder`, `macros`, `temperature`, `camera`, `console`,
`spoolman`, `mmu`, `afc`. In Mainsail, `macros` is the macros panel of the simple macro mode; the
expert mode's macro group panels are not patched. In Fluidd, `extruder` is the Toolhead card, which
holds the extruder controls there.

A snap-in that throws, in `setup` or in a patch, is stopped for this page and the others still run.
Its tiles and patches are removed. Its later `addTile`, `gcode` and `settings.set` calls are refused,
and its later notices are dropped.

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
