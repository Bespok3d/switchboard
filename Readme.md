# Switchboard

Switchboard is the missing link between Mainsail and Fluidd. You take care of your panel, and The Operator will take care of the rest.

## What it is

Fluidd and Mainsail have no plugin system. Switchboard adds one, the same in both: a small patch
series puts a loader in each UI, and the loader runs every snap-in file it finds in the
`/ui-modules/` folder of the web server of the printer the UI is connected to. One snap-in file
works in both UIs.

When the user switches to another printer in the UI, every snap-in of the first printer leaves the
page, and the new printer's snap-ins load from that printer's own `/ui-modules/` folder, with its own
settings. The page shows what a direct connection to that printer would show.

The web server must list that folder as JSON. A page served by one printer reads another printer's
folder when the user switches to it, so the folder also needs a CORS header. With nginx:

```nginx
location /ui-modules/ {
    alias /path/to/ui-modules/;
    autoindex on;
    autoindex_format json;
    add_header Access-Control-Allow-Origin * always;
}
```

The folder sits at the root of the web server that passes the UI's requests on to Moonraker.
Moonraker has no path of its own, so when the UI's Moonraker address holds a path, the address goes
through that web server or a proxy, and the folder is found under that path. Without a path, the
page's own printer uses the page's address, another printer reached on Moonraker's port (7125 or
7130) is taken to serve its web UI on the default web port, and any other port is taken to be its
web server.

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
listeners and requests. After a switch back, the snap-in file is imported again, so code at the top
of the file runs again: keep side effects, such as defining a custom element, in `setup`. Files the
snap-in imports itself are not imported again, so they must keep no state of their own.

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

A snap-in that throws, in `setup` or in a patch, is stopped and the others still run. Its tiles and
patches are removed. A stopped snap-in, and every snap-in of a printer the user switched away from,
has its later `addTile`, `patchTile`, `gcode` and `settings.set` calls refused, and its later notices
dropped, so nothing reaches the printer in front of the user.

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
