<div align="center">

<img src="apps/web/public/icon.svg" width="88" alt="" />

# ZapHop

**Copy on one device, paste on another. Send files of any size between them.**

[![Checks](https://github.com/raheemxghumman/zaphop/actions/workflows/ci.yml/badge.svg)](https://github.com/raheemxghumman/zaphop/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/raheemxghumman/zaphop?color=ff5a1f&label=release)](https://github.com/raheemxghumman/zaphop/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-14161a)](LICENSE)
![No account needed](https://img.shields.io/badge/account-not_needed-0b7a4b)

![Windows](https://img.shields.io/badge/Windows-app-0078D4)
![Android](https://img.shields.io/badge/Android-app-3DDC84?logo=android&logoColor=white)
![iPhone](https://img.shields.io/badge/iPhone-Shortcuts-000000?logo=apple&logoColor=white)
![Chrome](https://img.shields.io/badge/Chrome_·_Edge_·_Brave-extension-4285F4?logo=googlechrome&logoColor=white)
![Web](https://img.shields.io/badge/Any_browser-web_app-ff5a1f)

[Open ZapHop](https://zaphop.netlify.app) · [Install it](https://zaphop.netlify.app/install) · [How it works](docs/ARCHITECTURE.md) · [Run your own](docs/SELF_HOSTING.md)

<img src="docs/images/app.png" width="860" alt="ZapHop on a computer: devices on top, a box to type or paste in, and recent items on the right" />

</div>

## What it does

- **Text** you copy on one device is ready to paste on the others, usually in about a second.
- **Files** go straight from device to device, at the speed of your Wi-Fi, with no size limit. An interrupted transfer carries on where it stopped.
- **Different networks** work too: phone on mobile data, laptop at the office.
- **Workspaces** let you share with other people. They only get what you send them.
- **One-time links** send a text or file to somebody who doesn’t have ZapHop. The link opens once.
- **No account needed.** If you make one, a lost phone doesn’t cost you your setup.

## How you use it

| | Copying | Pasting | Files |
|---|---|---|---|
| **Windows** app | <kbd>Ctrl</kbd> <kbd>C</kbd>, and that’s all | <kbd>Ctrl</kbd> <kbd>V</kbd> | Right-click, Send to, ZapHop |
| **Android** app | Select text, tap ZapHop. Or the Quick Settings button | Just paste | Share to ZapHop |
| **iPhone** | Copy, then double-tap the back of the phone | Press the Action Button, then paste | Pick them in the web app |
| **Mac, Linux**, any Chromium browser | <kbd>Alt</kbd> <kbd>Shift</kbd> <kbd>C</kbd>, or switch on automatic sending | Just paste | Drag into the page |

Apple doesn’t let any app read the iPhone clipboard in the background, which is why it needs a gesture. Android has the same rule for reading, but not for writing.

## Getting started

1. Open [ZapHop](https://zaphop.netlify.app) or install the app on your first device, and give it a name.
2. Choose **Add your other device**. Scan the code with your phone, or type its six characters on another computer.
3. Copy something.

```mermaid
flowchart LR
    A([First device]) -->|makes a code| B{{6 characters or QR,<br/>works once, 10 minutes}}
    B -->|scan or type| C([Second device])
    C --> D[Same devices, everywhere]
    D -.optional.-> E[(Account:<br/>brings it all back<br/>on a new phone)]
```

## Which road a file takes

```mermaid
flowchart TD
    S([You send a file]) --> O{Is the other<br/>device open?}
    O -->|yes| W{Same Wi-Fi?}
    W -->|yes| L[Straight across your network]
    W -->|no| I[Straight over the internet,<br/>encrypted device to device]
    O -->|no| R[Locked on your device,<br/>held up to 24 hours,<br/>50 MB at most]
    L --> D([Delivered])
    I --> D
    R -->|deleted on delivery| D
```

No internet at all? The Windows app can host a small page that your phone opens over the same Wi-Fi network or hotspot. Text you write in ZapHop without internet waits, and sends itself when the connection returns.

## Privacy, plainly

| | Can the server read it? | How long is it kept? |
|---|---|---|
| Text | Technically yes, because iPhone Shortcuts can’t decrypt. It is encrypted on the way. | Until your devices have it, 24 hours at most |
| Files, direct | It never sees them | Not at all |
| Files, waiting for a device | No, they are locked before upload. The exception is a file for an iPhone that only uses the Shortcut. | Until delivered, 24 hours at most |
| One-time links | No, the key is in the part of the link that browsers don’t send | Until opened, or its expiry |

On Windows, copies that a password manager marks as secret are never sent. There are no ads and no trackers.

## What’s in here

```
packages/core        The engine: identity, delivery, encryption, transfers. Shared by every app.
apps/web             The website and the interface that Windows and Android reuse. React, Vite.
apps/desktop         The Windows app. Electron, plus a small C# helper for its own Wi-Fi network.
apps/android         The Android app. Capacitor, with Kotlin for background work.
apps/extension       The browser extension. Manifest V3.
apps/shortcuts       The iPhone Shortcuts, written as code.
supabase             Database schema, functions and the one edge function.
scripts              Set-up, deployment and end-to-end tests.
```

## Developing

You need Node 24 or newer.

```bash
npm install
npm run dev                          # the web app, on http://localhost:5173
npm test                             # unit tests
npm run typecheck
```

| Build | Command | Result |
|---|---|---|
| Website | `npm run build` | `apps/web/dist` |
| Windows | `npm run dist -w @zaphop/desktop` | `apps/desktop/release/ZapHop-Setup.exe` |
| Android | `npm run apk -w @zaphop/android` | `apps/android/release/ZapHop.apk` |
| Extension | `npm run build -w @zaphop/extension` | `apps/extension/release/ZapHop-Extension.zip` |

End-to-end tests drive the real apps against the real backend: `test:web`, `test:accounts`, `test:desktop`, `test:android` (the interface against a stand-in for the native layer) and `test:extension`. Keep `npm run dev` running next to them. `test:desktop:own` runs the desktop test on a separate clipboard, so you can keep working.

Bug reports and pull requests are welcome. Please include which two devices you were using.

## License

[MIT](LICENSE)
