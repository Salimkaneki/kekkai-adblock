# Kekkai-Adblock

**English** | [Français](README.fr.md)

Kekkai-Adblock is a Manifest V3 extension for Chrome, Edge, and Brave. It blocks ads, popups, and forced redirects on streaming websites.

## Table of contents

- [Features](#features)
- [Installation](#installation)
- [Quick start](#quick-start)
- [Troubleshooting](#troubleshooting)
- [Project structure](#project-structure)
- [Tests](#tests)
- [Future improvements](#future-improvements)

## Features

### Ad and redirect protection

| Protection | How it works |
|---|---|
| Ad requests | Blocked everywhere with `declarativeNetRequest`: around 80 ad networks (Adsterra, PopAds, ExoClick, Propeller, Monetag, and more), plus a customizable list |
| Popups and forced windows | On protected websites, `window.open` calls—including calls from new iframes—are blocked when they lead off-site |
| Forced clicks and links | Programmatic `a.click()` and `dispatchEvent` calls, trap links, and invisible overlays are blocked or removed |
| JavaScript redirects | The Navigation API cancels navigations that were not initiated by the user |
| Advertising tabs | If an ad tab still opens, it is closed and the extension returns to the previous tab |
| Activity log | The popup shows blocked actions to help identify false positives |

### Video player tools

| Tool | How it works |
|---|---|
| Player detection | After an episode starts, the popup can suggest protecting the player's domain. Select **Not the player** to move on to the next domain |
| Element picker | Select **Hide an element**, then click the element to remove. Use the up arrow to select its parent, or Esc to cancel |
| Skip opening | A button appears over the video during the first six minutes. Press **O** to skip 85 seconds at any time; the action can be undone |
| Resume playback | Playback position is saved for up to 300 episodes, and a **Resume** option is offered when you return |

Video tools also work in players embedded from another domain, as long as the parent page is protected.

### Additional protections and options

Notification permission requests are always blocked on protected websites.

In **Settings**, you can also bypass some anti-adblock scripts by replacing ad scripts with stubs and removing “Disable your ad blocker” messages.

## Installation

1. Open your browser's extensions page:
   - Chrome: `chrome://extensions`
   - Edge: `edge://extensions`
   - Brave: `brave://extensions`
2. Enable **Developer mode**.
3. Select **Load unpacked** and choose the `kekkai-adblock` project folder.
4. Pin the shield icon to your toolbar for quick access to the popup.

After changing the code, reload the extension from its card. Reload the affected page if needed.

## Quick start

1. Open a streaming website and click the Kekkai-Adblock icon.
2. Turn on **Protection on this site**. Protection takes effect immediately without reloading the page.
3. Use **Alt+Shift+K** to quickly toggle protection for the current site. You can change this shortcut at `chrome://extensions/shortcuts`.
4. Check **Activity** in the popup to see blocked actions. Domain exceptions in Settings apply to network requests, not to popups or external redirects.

## Troubleshooting

- **An external link or redirect is blocked:** This is expected protection behavior. Domain exceptions allow network requests, but do not allow external popups or redirects.
- **The player redirects to a mirror domain:** Enable protection for that domain as well.
- **A website stops working correctly:** Turn off **Protection on this site**. Ad request blocking remains active on other websites; if a network rule is causing the issue, allow the relevant domain in Settings.

## Project structure

- `manifest.json`: extension configuration and permissions.
- `domain-utils.js`: shared domain normalization and matching utilities.
- `background.js`: service worker for ad tabs, redirects, content scripts, and custom rules.
- `rules/ads.json`: static ad network blocking rules.
- `rules/antiadblock.json`: redirects to ad-blocker stubs.
- `content/guard-main.js`: page-context protections, including `window.open`, forced clicks, and the Navigation API.
- `content/guard-isolated.js`: trap overlays, element picker, and blocking activity reporting.
- `content/cosmetic.css`: hides common ad placements.
- `content/video.js`: skip opening and resume playback.
- `stubs/`: replacement scripts for `adsbygoogle`, GPT, and FuckAdBlock.
- `popup/`: extension interface.
- `icons/`: extension icons.

## Tests

Domain utility tests use the Node.js built-in test runner:

```sh
node --test tests/domain-utils.test.js
```

## Future improvements

- Add domains to `rules/ads.json` based on the activity log or the DevTools Network panel.
- Import a list such as EasyList after converting it to the DNR format.
- To support Firefox, adapt the APIs in use and add `browser_specific_settings`. The `world: "MAIN"` option for `registerContentScripts` requires Firefox 128 or later.
