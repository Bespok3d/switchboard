# Writing a UI plugin

A UI plugin adds to, or changes, the dashboard of Fluidd and Mainsail. Switchboard, built into both
UIs, loads it and gives it one `api` that works the same in both. Every `api` call is in
[api.md](api.md). A whole plugin to copy is in [../template/](../template/README.md).

## The file

A UI plugin is one `.mjs` file, or a folder of `.mjs` files. A Bespok3d plugin places it on the
printer with the `ui-module` class, under the name `<plugin name>.mjs` or `<plugin name>`; the
template shows how. Keep the plugin name, the file or folder name and the `id` the same, as the
template does.

A folder UI plugin runs its `index.mjs`, which exports the UI plugin as below. Its files import each
other with `./<file name>.mjs`; see How it is loaded.

In this example `HelloCard` and `refresh` stand for the UI plugin's own code; the template has a
whole one that runs.

```js
export default {
  id: 'hello-ui',
  title: 'Hello',
  capabilities: [],
  uis: ['fluidd', 'mainsail'],
  minSwitchboardVersion: '0.1.0-pre.7',
  settings: [
    { key: 'greeting', label: 'Greeting', type: 'string', default: 'Hello from the printer' }
  ],
  onMount (api) {
    api.addTile({ name: 'hello-ui', title: 'Hello', component: HelloCard })
    const pollTimer = setInterval(refresh, 5000, api)
    return stopPolling.bind(null, pollTimer)
  }
}

function stopPolling (pollTimer) {
  clearInterval(pollTimer)
}
```

| Field                   | Required | What it is                                                                     |
| ----------------------- | -------- | ------------------------------------------------------------------------------ |
| `id`                    | yes      | Lower-case words joined by dashes. Unique among the printer's UI plugins       |
| `title`                 | no       | The name shown in settings and before each notice. The `id` when left out      |
| `capabilities`          | yes      | A list of lower-case words joined by dashes. May be `[]`. See Capabilities     |
| `uis`                   | yes      | `'fluidd'`, `'mainsail'` or both. Another UI lists it only if it breaks a rule |
| `minSwitchboardVersion` | yes      | The oldest Switchboard it runs on, like `'0.1.0'`. See Versions                |
| `settings`              | no       | The settings the user can change. See Settings                                 |
| `onMount(api)`          | yes      | Runs when the UI plugin joins the page. See Life cycle                         |
| `onUnmount()`           | no       | Runs when it leaves the page. See Life cycle                                   |
| `onError(error)`        | no       | Runs when it fails, with the error. See When it fails                          |

`onMount`, `onUnmount` and `onError` are called with `this` set to the exported object. The stop function is
not: pass it what it needs with `bind`, as the template does.

## How it is loaded

Switchboard lists the folder `config/bespok3d/moonraker/ui-modules/` on the printer, through the
UI's own Moonraker connection. It skips hidden files and folders and every file that does not end
in `.mjs`, and takes the rest in name order. It downloads each file with the UI's login, so it works
behind a proxy, on any port and with Moonraker logins on.

For a folder, it downloads every `.mjs` file in it, and runs `index.mjs`. A folder's files can
import each other:

Every folder there that is not hidden is a UI plugin: keep nothing else there.

- Only with a static `import ... from './<file name>.mjs'`, `export ... from './<file name>.mjs'`
  or `import './<file name>.mjs'`. Never from a sub-folder, `../`, and never with `import()`.
- Switchboard finds these imports by their text, so one written in a comment or a string counts
  too: delete an old import, do not comment it out.
- A file imported by several files runs once per mount.
- Two files that import each other, directly or through others, are refused.
- Only `.mjs` files are downloaded. Other files in the folder, like images, are not reachable.

The file then runs from its text, not from an address. So:

- It can import only full URLs, like `https://...`, and, in a folder, the files next to it as above.
- `import.meta.url` is not the file's address.
- It reaches the printer with `api.moonrakerUrl` and `api.moonrakerFetch`, never with a guessed address.
- Every mount runs the file again, and, in a folder, every file `index.mjs` imports, directly or
  through others. A file nothing imports is downloaded but never runs. State at the top of a file
  starts fresh, and code at the top of a file runs again: keep side effects, like defining a custom
  element, in `onMount`.
- A module it imports runs only once per page. It must keep no state of its own.

## Life cycle

`onMount(api)` runs when the UI plugin joins the page. It may be async. It may return a function:
the stop function.

When the UI plugin leaves the page, Switchboard runs the stop function first, then `onUnmount`.
Together they must clear everything the UI plugin started: timers, listeners, open requests. One
`AbortController` per mount ends the open requests:

```js
export default {
  // id, capabilities, uis, minSwitchboardVersion as above
  onMount (api) {
    const openRequests = new AbortController()
    const pollTimer = setInterval(refresh, 5000, api, openRequests.signal)
    return stopPolling.bind(null, pollTimer, openRequests)
  }
}

function stopPolling (pollTimer, openRequests) {
  clearInterval(pollTimer)
  openRequests.abort()
}

function refresh (api, signal) {
  api.moonrakerFetch('server/info', { signal }).then(showKlippyState, showProblem)
}
```

`showKlippyState` and `showProblem` are the UI plugin's own. The template in
[../template/](../template/README.md) does the same, and also skips a round while the printer has
not answered, so a slow printer does not pile up requests.

A request ended this way rejects: with an `AbortError` when it had gone out, or with
`The UI plugin <id> has stopped.` when it had not. Catch it as any failed request: the UI plugin is
off the page by then, so what it shows is not seen.

- It leaves the page when the user switches to another printer, or when the UI plugin fails.
- `onUnmount` runs once for every `onMount` that was called, also when `onMount` threw.
- When `onMount` is still running, the stop function and `onUnmount` run as soon as it ends.
- Both may be async. When one throws or rejects, Switchboard logs it in the browser console.
- By then the UI plugin is off the page, so its `api` calls are refused. See After a stop in
  [api.md](api.md).

UI plugins mount one at a time, in file name order. Switchboard waits at most 10 seconds for each
`onMount`, each stop function and each `onUnmount`. One still running after that keeps running, but
Switchboard goes on without it. After a switch to
another printer, the new printer's UI plugins mount once the leaving ones are done.

## When it fails

A UI plugin fails when its `onMount` throws or rejects, for example when an `addTile` or `addPage`
in it throws, or when one of its patches throws or returns no component. Then:

- the user sees a notice: `<title> stopped: <the error>`;
- its tiles are removed, and a patched tile goes back to the UI's own;
- its pages leave the left menu, and their address shows an empty page;
- its `onError` runs with the error, then it leaves the page as above;
- the other UI plugins keep running.

`onError` runs once the UI plugin has stopped, so its `api` calls are refused. When the UI plugin
fails while its `onMount` still runs, `onError` waits for that `onMount` to end. The page does not
wait for `onError`; its stop function and `onUnmount` do, for 10 seconds at most. After a switch to
another printer, the new printer's UI plugins mount once they are all done. When `onError` throws
or rejects, Switchboard logs it in the browser console.

An error the UI plugin catches itself does not stop it. The template catches a failed request and
shows it on its tile.

## Settings

Each entry of `settings` is `{ key, label, type, default }`:

- `key` starts with a letter and holds only letters, digits, `_` and `-`. Each key is used once.
- `label` is the text the user sees.
- `type` is `'boolean'`, `'string'` or `'number'`, and `default` has that type.

The user edits them under Settings > UI plugins, in a row titled `<title>: <label>`:

| `type`      | The user sees  | A value                                                                                                                    |
| ----------- | -------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `'boolean'` | A switch       | Saved when the user flips it                                                                                               |
| `'string'`  | A text field   | Saved on Enter, or when the user leaves the field                                                                          |
| `'number'`  | A number field | Saved on Enter, or when the user leaves the field. A blank or not-a-number value is refused with `<label> needs a number.` |

Settings > UI plugins saves a number as a number, text as text and a switch as `true` or `false`.
A number setting has no smallest, largest or step value: check the range in your own code.

Settings > UI plugins is in a different place in each UI:

- Fluidd: the cog in the side bar, Settings. The UI plugins card is the last one on the page.
- Mainsail: the gear in the top bar, Interface Settings, the "UI plugins" tab.

Read them with `api.settings.get(key)` and save them with `api.settings.set(key, value)`. They are
saved in the printer's Moonraker database, so they follow the printer, not the browser.

## Capabilities

A capability names something only one UI plugin should do at a time, like `camera`. When two UI
plugins that are on offer the same capability, Settings > UI plugins shows a row "UI plugin for
<capability>" where the user picks one. The other one does not run, and its row says "Off: another
UI plugin provides <capability>".

- The user's pick wins while that UI plugin is installed and on.
- Otherwise the first one in file name order wins.
- A UI plugin that wins some of its capabilities but not all of them does not run.

A UI plugin that only adds its own tile needs no capability: use `capabilities: []`.

## Versions

`minSwitchboardVersion` is a version like `'0.1.0'` or `'0.1.0-pre.7'`, compared the semver way. A
UI whose Switchboard is older lists the UI plugin as "Not loaded: It needs Switchboard X or newer.
This UI has Switchboard Y." and does not run it.

Set it to the Switchboard version that first had everything your UI plugin uses. Every call in
[api.md](api.md) and every rule here is in `'0.1.0-pre.7'`, except `titleActions` in `addTile`,
which is in `'0.1.0-pre.8'`, and `api.ui`, `api.store`, `api.socket`, `onError`, `addPage` and a
folder UI plugin, which are in `'0.1.0-pre.10'`. When a later Switchboard adds something you use, its entry in
[../CHANGELOG.md](../CHANGELOG.md) names it: use that version.

## How it looks

Fluidd and Mainsail both draw with Vuetify 2. The `api` gives no Vuetify components: build plain
elements with Vuetify 2's class names, like `v-btn`, `pa-4` or `text-caption`, and they look like the
UI's own. In a render function, `this.$vuetify.theme.dark` tells a dark theme from a light one: add
`theme--dark` or `theme--light` to elements that change with it. The template's button shows how.
Theme colour classes, like `warning--text`, take the UI's own colours.

The template builds its tile as a component object whose `render` reads the `api` and the state
from `this.$options`. A render function that is a plain named function then needs nothing from the
outside:

```js
function helloCard (api, card) {
  return { name: 'HelloCard', helloCard: { api, card }, render: renderHelloCard }
}

function renderHelloCard (createElement) {
  const { api, card } = this.$options.helloCard
  return createElement('div', { class: 'pa-4' }, card.klippyState)
}
```

## Try it on a printer

There is no stand-in `api` to run a UI plugin outside Fluidd or Mainsail. Try it on a printer.

On a printer whose Fluidd or Mainsail carries Switchboard, a UI plugin file can be tried without
building a Bespok3d plugin. On a printer with the Bespok3d app, that is the Fluidd or Mainsail
plugin installed from the app.

1. Put the `.mjs` file, or the folder, in the folder `bespok3d/moonraker/ui-modules/` of the
   printer's config files. Create the folder when it is missing.
   In Fluidd: Configuration, open the folder, and drag the file into it. Its upload button does not
   offer `.mjs` files. In Mainsail: Machine, open the folder, and upload or drag the file.
2. Reload the page. Settings > UI plugins lists it, with its state.
3. After a change, upload it again and reload.
4. When done, delete the file or folder there and reload.

A file put there by hand is not a Bespok3d plugin: the app does not list it, update it or remove it.

## What the user sees in settings

Settings > UI plugins lists every UI plugin with a switch to turn it on or off, and its state. While
the list loads it says "Loading the UI plugins". When the folder cannot be read it says "Switchboard
could not load the UI plugins", with the error. With no file it says "No UI plugins installed.".

| State                     | Means                                                        |
| ------------------------- | ------------------------------------------------------------ |
| Starting                  | It is mounting                                               |
| On                        | It runs                                                      |
| Off                       | The user turned it off                                       |
| Off: another UI plugin... | Another UI plugin won its capability                         |
| Failed: ...               | It failed, with the error                                    |
| Not loaded: ...           | The file breaks a rule, with the reason. Listed by file name, or by folder name and `/` |

The reasons for "Not loaded":

- `Its id must be lower-case words joined by dashes.`
- `Its capabilities must be a list of lower-case words joined by dashes.`
- `Its uis must be a list of UI names.`
- `Its minSwitchboardVersion must be a version like '0.1.0'.`
- `It needs Switchboard X or newer. This UI has Switchboard Y.`
- `It has no onMount function.`
- `Its onUnmount must be a function.`
- `Its onError must be a function.`
- `Its title must be text.`
- `Its settings must be a list of { key, label, type, default } with unique keys.`
- `It has no default export.`
- `It could not be loaded: <the error>`: the download or the import failed, for example a syntax
  error. For a folder, also:
  - `The folder <folder> has no index.mjs.`
  - `<file> imports ./<other file>, which is not in the folder <folder>.`
  - `Its files import each other in a loop: <file> imports <file> imports ...`
  - `<file> imports <path>: a file can only import the .mjs files next to it, as ./<file name>.mjs.`
- `The UI plugin in <file> already uses the id <id>.`: two files share an id. The first one in file
  name order runs.

Turning a UI plugin on or off, and picking one for a capability, apply after a page reload. A
setting value applies at once: `api.settings.get` returns the new value.
