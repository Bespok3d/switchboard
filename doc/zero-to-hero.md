# Zero to hero: a UI plugin

From nothing to a UI plugin running on a printer, in Fluidd and Mainsail. Each step links to the
full text: [ui-plugins.md](ui-plugins.md) for the rules, [api.md](api.md) for every call.

## 1. Copy the template

Copy [../template/hello-ui/](../template/README.md). Pick an id, like `my-tile`: lower-case words
joined by dashes. Put it in four places:

| Where                           | Change                                           |
| ------------------------------- | ------------------------------------------------ |
| The file name                   | `files/ui-modules/hello-ui.mjs` to `my-tile.mjs` |
| `id` in that file               | `'hello-ui'` to `'my-tile'`                      |
| `manifest.json` `name`          | `"hello-ui"` to `"my-tile"`                      |
| `manifest.json` `install.place` | `src` and `name` to the new file name            |

Keep `"permissions": ["ui-module"]` and the `switchboard` line in `require`.

## 2. Write the file

```js
export default {
  id: 'my-tile',
  title: 'My tile',
  capabilities: [],
  uis: ['fluidd', 'mainsail'],
  minSwitchboardVersion: '0.1.0-pre.7',
  settings: [{ key: 'greeting', label: 'Greeting', type: 'string', default: 'Hello' }],
  onMount (api) {
    const openRequests = new AbortController()
    api.addTile({ name: 'my-tile', title: 'My tile', component: myCard(api) })
    const pollTimer = setInterval(refresh, 5000, api, openRequests.signal)
    return stopPolling.bind(null, pollTimer, openRequests)
  }
}

function stopPolling (pollTimer, openRequests) {
  clearInterval(pollTimer)
  openRequests.abort()
}
```

`myCard` and `refresh` are your own code. The template has a whole one that runs.

| Field                   | Must                                                              |
| ----------------------- | ----------------------------------------------------------------- |
| `id`                    | Lower-case words joined by dashes, unique on the printer          |
| `capabilities`          | A list, `[]` when the UI plugin only adds its own tile            |
| `uis`                   | `'fluidd'`, `'mainsail'` or both                                  |
| `minSwitchboardVersion` | The Switchboard that first had everything you use                 |
| `onMount(api)`          | Adds the tiles, starts the work, returns the stop function        |
| `onUnmount()`           | Optional. Runs after the stop function                            |

## 3. Use the api

| Call                                        | Use it to                                                          |
| ------------------------------------------- | ------------------------------------------------------------------ |
| `api.addTile({ name, title, component })`   | Add a dashboard tile. `titleActions` puts buttons in its title bar |
| `api.patchTile(sharedName, patch)`          | Change a UI tile, like `status` or `camera`, in both UIs           |
| `api.vue`                                   | Build components and `vue.observable` state                        |
| `api.printer.<object>`                      | Read Klipper state, like `print_stats.state`                       |
| `api.moonrakerFetch(path, { signal })`      | Ask Moonraker, with the UI's own login. Check `response.ok`        |
| `api.moonrakerUrl`                          | The printer's Moonraker address, if you need it yourself           |
| `api.gcode(script)`                         | Send G-code. It runs at once, also during a print                  |
| `api.notify(message)`                       | Show a short notice                                                |
| `api.settings.get(key)`, `.set(key, value)` | Read and save your settings, kept on the printer                   |

## 4. Add settings

Each entry is `{ key, label, type, default }`. `type` is `'boolean'`, `'string'` or `'number'`,
and `default` has that type. The user changes them under Settings > UI plugins. A number has no
range check: check it in your code.

## 5. Try it on a printer

On a printer whose Fluidd or Mainsail carries Switchboard:

1. Put the `.mjs` file in `bespok3d/moonraker/ui-modules/` of the printer's config files. In
   Fluidd, drag the file in: its upload button does not offer `.mjs` files.
2. Reload the page. Settings > UI plugins lists it, with its state.
3. After a change, upload it again and reload.
4. When done, delete the file and reload.

"Not loaded" or "Failed" in that list says what is wrong.

## 6. Build and install it

Build the whole plugin with the `b3-builder` command (`npm install -g @bespok3d/builder`) and drag the
`.b3` onto the Bespok3d app window. See
[local-testing.md](https://github.com/Bespok3d/b3-builder/blob/dev/doc/local-testing.md) and
[plugin-zero-to-hero.md](https://github.com/Bespok3d/b3-builder/blob/dev/doc/plugin-zero-to-hero.md).

## Common mistakes

| Mistake                                           | Do this instead                                                   |
| ------------------------------------------------- | ----------------------------------------------------------------- |
| Importing a file next to the UI plugin            | Import only full URLs, like `https://...`                         |
| Using `import.meta.url` as the file's address     | Reach the printer with `api.moonrakerUrl` or `api.moonrakerFetch` |
| Side effects at the top of the file               | Put them in `onMount`: every mount runs the file again            |
| A stop function that leaves timers or requests    | Clear every timer, abort the `AbortController`                    |
| Trusting `api.printer` before the printer answers | Check the object is there before reading inside it                |
| Sending G-code without checking the print         | Check `print_stats.state` first                                   |
| No `minSwitchboardVersion`                        | It is required: the UI plugin is not loaded without it            |
| Calling the api after the stop                    | Expect it to be refused, see After a stop in [api.md](api.md)     |

Stuck? Ask on the [Bespok3d Discord](https://discord.gg/ErHMzNCHrE). Botspok3d there knows all the docs and answers questions.
