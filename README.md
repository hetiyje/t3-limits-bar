<img src="assets/icon.svg" width="64" height="64" alt="">

# t3-limits-bar

Your AI provider limits in a status bar at the bottom of T3 Code, like the one in [Orca](https://orca.dev/).
It also has a [usage board](#usage-board), shows the [dev servers](#dev-servers) each thread is running, and can set up a [two-line sidebar](#sidebar).

![Status bar with the details card open, showing sample data](assets/bar-dark.png)

- Each limit window shows a bar, the percentage, and the time until it resets.
- Hover the bar for plan names, last check time, and saved resets.
- Windows turn amber at 80% used and red at 95%.
- In a narrow window, each provider shrinks to its tightest limit. Below 640px the bar hides.
- "Left" or "used" follows **Settings → Appearance → Show usage consumed** in the desktop app.

## Install

Needs [T3 Code](https://t3.codes) opened at least once, Node 20 or newer, and Git. In PowerShell or Command Prompt:

```powershell
cmd /c "npm install -g --allow-git=all github:hetiyje/t3-limits-bar && t3-limits-bar autostart"
```

The bar appears within a few seconds and comes back after every Windows sign-in. Run the same line to update.
npm 12 and later refuse to install from GitHub without `--allow-git=all`.

To remove it:

```powershell
cmd /c "t3-limits-bar off & npm uninstall -g t3-limits-bar"
```

## Use

```sh
t3-limits-bar on         # show the bar until the next restart
t3-limits-bar autostart  # show it now and after every Windows sign-in
t3-limits-bar off        # hide it, restore your previous theme, undo autostart
t3-limits-bar status     # print the limits in the terminal
t3-limits-bar sidebar    # set up the two-line sidebar
```

If PowerShell says running scripts is disabled, type `t3-limits-bar.cmd` instead of `t3-limits-bar`.

To drop a provider from the bar, turn it off in T3 Code under **Settings → Providers**.

`autostart` adds `t3-limits-bar.cmd` to your Windows Startup folder. If you move Node, run it again.
It is Windows only. `on` is untested on macOS and Linux.

If the updater stops, the bar and the ports fade after five minutes, so old information does not look current.

## Usage board

Hover the button at the right end of the bar to see the tokens you used each day over the last year, like GitHub's
contribution graph, with your busiest day and streaks. Hover a tile for that day's tokens and models.

![Usage board with one tile per day and a day's models, showing sample data](assets/usage-dark.png)

- Tokens include cached input, as on T3 Code's own Usage page.
- Hovering a tile splits that day into its five largest models and "other". Each lab has the colour it has on
  [Artificial Analysis](https://artificialanalysis.ai), and its models are shades of it. With heavy use every day there
  is less room in the theme, so the oldest days show only their total.
- Hover one of the numbers at the top for the same split over the whole year, today, the busiest day or a streak.
- Days saved by an older version of the add-on, whose logs are gone, show the provider instead of the models.
- Colours compare your active days with each other: each of the four shades covers about a quarter of them.
- Days are UTC, because that is how T3 Code's usage command counts them.
- The numbers update every five minutes and cover this computer only.
- Some agents delete logs after about a month. The add-on saves each day's totals in
  `~/.t3/limits-bar-usage.json`, so days it has seen stay on the board. `off` keeps that file.
- The button needs a window at least 720px wide and a T3 Code version with the `t3 usage` command.

## Dev servers

While a thread runs a dev server, its row in the sidebar shows the port: `:5173`, or `:3000 +1` if it runs two.
Servers started in the thread's terminal and by its agent both count. The port appears within a few seconds and
goes away when the server stops. Windows only.

## Sidebar

This optional command groups threads by project. The first line shows the title and time or status.
The second shows the active terminal icon, dev server port and provider logos. It stays in place when
the terminal stops. T3 Code shows the current provider and up to two previous providers for that thread.

```powershell
t3-limits-bar sidebar
```

Then press `Ctrl+R` in T3 Code. Do it before you change any T3 Code setting, because saving one brings the old
sidebar back. If that happens, run the command again.

To set up a new PC with the bar and the sidebar together:

```powershell
cmd /c "npm install -g --allow-git=all github:hetiyje/t3-limits-bar && t3-limits-bar autostart && t3-limits-bar sidebar"
```

This sets T3 Code's own sidebar options in `~/.t3/userdata/client-settings.json` and keeps everything else in that
file. It applies to the desktop app on that PC, not to browsers or phones.

To undo it, turn off **Boring sidebar** in **Settings → Labs** and reset **Sidebar thread rows** in
**Settings → Appearance**. `t3-limits-bar off` leaves the sidebar alone.

## How it works

T3 Code has no plugin API, so this works from the outside:

1. **Data.** T3 Code already checks limits and caches them in `~/.t3/caches/*.json`. The updater reads
   those files, not your tokens, and makes no network requests.
2. **Display.** T3 Code watches `~/.t3/userdata/themes` and applies theme changes live. The updater
   publishes a `limits-bar` theme: the stock colours plus CSS that draws the bar, the board and the ports.
3. **Usage.** The updater runs `t3 usage tokens`, which counts tokens from the agents' logs on this computer.
4. **Dev servers.** Every 5 seconds the updater lists listening ports with `netstat`. For each new program on
   that list, it reads the command line and environment from memory once, to find the thread id that T3 Code
   puts there. It keeps only that id.

No app files are changed, so T3 Code updates do not remove it.

## Limits

- It takes the theme slot. To keep a custom theme, build on its file:
  `t3-limits-bar on --base path/to/theme.json`. Built-in themes such as Ocean have no file to build on.
- CSS cannot handle clicks, so there is no refresh button or account switcher, and a port is not a link.
- CSS cannot add elements either, so a tile's tooltip borrows hidden tags from the page's `<head>`. If a T3 Code
  update leaves fewer of them, the oldest weeks lose their tooltip first.
- The port sits next to the provider's logo. T3 Code's one-line project rows have no logo, so they show no port.
- Ports from 49152 up are not shown, because Windows hands those out to programs at random. Neither are 9229 to
  9239, where Node's debugger listens.
- With some agents, a server is only found if a package script such as `npm run dev` started it.
- Numbers are as fresh as T3 Code's own checks. The card shows when each provider was last checked.
- `src/stock-theme.json` holds the stock colours measured from T3 Code 0.1.17. A later redesign would need new
  measurements. The one known difference is a slightly dimmer 1px composer outline in dark mode.
- If you picked a theme in Settings on this device, `off` may return to the stock look. Pick your theme again.
- The bar reserves space using two T3 Code class names that could change in a release.

## Test

```sh
npm test
```

## License

[MIT](LICENSE)

Provider icons use or are based on [Simple Icons](https://simpleicons.org) (CC0) and
[Lobe Icons](https://github.com/lobehub/lobe-icons) (MIT, Copyright (c) 2023 LobeHub). Logos belong to their owners.
