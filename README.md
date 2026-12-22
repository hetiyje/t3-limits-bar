<img src="assets/icon.svg" width="64" height="64" alt="">

# t3-limits-bar

Your AI provider limits in a status bar at the bottom of T3 Code, like the one in [Orca](https://orca.dev/).

![Status bar with the details card open, showing sample data](assets/bar-dark.png)

- Each limit window shows a bar, the percentage, and the time until it resets.
- Hover the bar for plan names, last check time, and saved resets.
- Windows turn amber at 80% used and red at 95%.
- In a narrow window, each provider shrinks to its tightest limit. Below 640px the bar hides.
- "Left" or "used" follows **Settings → Appearance → Show usage consumed** in the desktop app.

## Install

Needs [T3 Code](https://t3.codes) opened at least once, Node 22 or newer, and Git. In PowerShell:

```powershell
npm install -g github:hetiyje/t3-limits-bar; t3-limits-bar autostart
```

The bar appears within a few seconds and comes back after every Windows sign-in. Run the same line to update.

To remove it:

```powershell
t3-limits-bar off; npm uninstall -g t3-limits-bar
```

## Use

```sh
t3-limits-bar on         # show the bar until the next restart
t3-limits-bar autostart  # show it now and after every Windows sign-in
t3-limits-bar off        # hide it, restore your previous theme, undo autostart
t3-limits-bar status     # print the limits in the terminal
```

To drop a provider from the bar, turn it off in T3 Code under **Settings → Providers**.

`autostart` adds `t3-limits-bar.cmd` to your Windows Startup folder. If you move Node, run it again.
It is Windows only. `on` is untested on macOS and Linux.

If the updater stops, the bar fades after five minutes so old numbers do not look current.

## How it works

T3 Code has no plugin API, so this uses two things it does support:

1. **Data.** T3 Code already checks limits and caches them in `~/.t3/caches/*.json`. The updater reads
   those files. It never touches your tokens and makes no network requests.
2. **Display.** T3 Code watches `~/.t3/userdata/themes` and applies theme changes live. The updater
   publishes a `limits-bar` theme: the stock colours plus CSS that draws the bar.

No app files are changed, so T3 Code updates do not remove it.

## Limits

- It takes the theme slot. To keep a custom theme, build on its file:
  `t3-limits-bar on --base path/to/theme.json`. Built-in themes such as Ocean have no file to build on.
- CSS cannot handle clicks, so there is no refresh button or account switcher.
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
