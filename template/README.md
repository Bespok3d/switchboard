# Template: a first UI plugin

`hello-ui/` is a whole Bespok3d plugin that adds one UI plugin to Fluidd and Mainsail. Copy it to
start your own. How UI plugins work is in [../doc/ui-plugins.md](../doc/ui-plugins.md), and every
`api` call is in [../doc/api.md](../doc/api.md).

| File                                   | What it is                                               |
| -------------------------------------- | -------------------------------------------------------- |
| `manifest.json`                        | The plugin: it places the UI plugin file on the printer  |
| `files/ui-modules/hello-ui.mjs`        | The UI plugin itself                                     |
| `doc/README.md`, `doc/CHANGELOG.md`    | What the user reads in the app                           |

## Make it yours

Pick an id: lower-case words joined by dashes, like `my-tile`. Then put it in these places:

| Where                                   | What to change                                       |
| --------------------------------------- | ---------------------------------------------------- |
| The file name                           | `files/ui-modules/hello-ui.mjs` to `my-tile.mjs`     |
| `id` in that file                       | `'hello-ui'` to `'my-tile'`                          |
| `manifest.json` `name`                  | `"hello-ui"` to `"my-tile"`                          |
| `manifest.json` `install.place`         | `src` and `name` to the new file name                |

The file name must be the plugin's `name` followed by `.mjs`: the daemon refuses any other name.
The tile's `name` in `addTile` does not have to match the id, but must be unused by the other UI
plugins. Then change `title`, the settings, the tile, `doc/` and the rest of the manifest
(`title`, `description`, `tagline`, `author`, `source`, `homepage`).

Keep these lines of `manifest.json` as they are:

- `"permissions": ["ui-module"]`: the daemon places a UI plugin file only with this permission.
- `"require": [{ "service": "switchboard", "cardinality": "many" }]`: the Fluidd and Mainsail
  plugins provide `switchboard`, which loads UI plugins. Without one of them installed, nothing runs
  the file.

## What the template shows

- `onMount` adds a tile with `api.addTile` and builds it with `api.vue`.
- It asks the printer for `server/info` with `api.moonrakerFetch`, so it uses the UI's own login.
- It keeps asking on a timer, and returns a stop function that clears the timer.
- A failed request shows on the tile; it does not stop the UI plugin.
- A setting, `greeting`, read with `api.settings.get` and shown with `api.notify`.

`core/tests/template.test.mjs` runs this template in both UIs on every gate, so it stays correct
as Switchboard changes.
