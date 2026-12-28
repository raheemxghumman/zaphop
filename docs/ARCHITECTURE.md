# How ZapHop works

## The pieces

```mermaid
flowchart TB
    subgraph Apps
        W[Web app]
        D[Windows app]
        A[Android app]
        X[Extension]
        S[iPhone Shortcuts]
    end
    C[["packages/core<br/>HopClient"]]
    W --> C
    D --> C
    A --> C
    X --> C
    subgraph Supabase
        R[(Postgres<br/>zh_* functions)]
        T[Realtime]
        F[Edge function: hop]
        B[(Storage: relay)]
    end
    C -->|calls| R
    T -->|“something is waiting”| C
    C -->|sealed files| F
    F --> B
    S -->|plain HTTPS| F
    C <-->|WebRTC, files| C
```

Every app uses the same `HopClient`. An app only supplies a `Platform` object: how to store things, write the clipboard, save a file and show a notification.

## Identity

A device registers and gets a random token. The server stores only a hash of it. All tables live in a private schema; apps can only call the `zh_*` functions, and each one checks the token first.

Devices belong to **spaces**. Your own devices form a personal space. A workspace is a shared space. Joining takes a six-character code that works once and expires in ten minutes, and guessing is rate limited.

An account is optional. It attaches to the personal space, so signing in on a new device joins it.

## Text

```mermaid
sequenceDiagram
    participant L as Laptop
    participant S as Server
    participant P as Phone
    L->>S: zh_send(text)
    S-->>P: Realtime: item waiting
    P->>S: zh_pull
    S->>P: text
    P->>P: write to clipboard
    P->>S: zh_ack
    S->>S: delete the text
```

The realtime message never contains the text. If a device is offline, the item waits for up to 24 hours. A web app that is closed gets a push notification that says something arrived, not what.

Two rules prevent loops and leaks:

- A client remembers the last text it wrote to the clipboard and never sends it back.
- Automatic clipboard sending only works inside your personal space. The server enforces this.

## Files

Direct transfers use WebRTC. The sender offers, the receiver opens a place to write, then three data channels carry 1 MB segments in parallel. The receiver confirms what is on disk, so after a dropped connection only the missing segments are sent again.

If no direct route is found within the time limit and the file is under 50 MB, it is sealed and relayed: AES-GCM for the content, and the key wrapped for each receiving device with ECDH (P-256). The server stores bytes it cannot open and deletes them on delivery.

| Platform | Where files go |
|---|---|
| Web | Private browser storage, then a download or the share sheet |
| Windows | The folder you chose, marked as downloaded from the internet |
| Android | Download/ZapHop, written in place through `MediaStore` |
| Extension | Downloads/ZapHop |

## Android in the background

Only one side listens at a time. While the app is on screen, the interface receives. When it goes away it hands over to `HopService`, a foreground service that keeps the realtime connection, writes text to the clipboard and remembers it for the interface.

Android lets no background app *read* the clipboard, so sending needs a tap: the text selection menu, the share sheet, the Quick Settings button or the notification.

## iPhone

iOS lets no website or app read the clipboard in the background either. Shortcuts can, when the person starts them. “Zap” posts the clipboard to `/send`; “Hop” fetches from `/get`. Each uses a code that belongs to that iPhone and can be cancelled.

Signing a Shortcut takes a Mac signed in to iCloud, or an iPhone. The app shows the steps to build both by hand. Once somebody shares theirs as iCloud links, the owner can paste those into the dashboard, and everyone else gets a one-tap install.

## No internet

The Windows app can serve a small page on the local network under a random address. A phone that opens it can exchange text and files with the laptop. If there is no network, the app tries to create one with Wi-Fi Direct, which depends on the laptop’s adapter.
