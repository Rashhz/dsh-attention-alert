# DSH Attention Alert

A local plugin for DeepSeek Harness Web that gets your attention when an agent turn finishes or the agent is waiting for you.

It is a DSH bundle (`@qqq/dsh-attention-alert`) that adds page-side reminders in every open Harness Web page and can optionally send macOS notifications from the Host that runs `dsh web`.

## Features

- **In-page reminder banner** when a turn finishes or an approval, question, or plan review is pending. Clicking the close button dismisses it.
- **Short two-tone chime** through Web Audio to make background tabs audible.
- **Tab title marker** (`● 需要回答 — …`, `● 需要审批 — …`, or `● 任务结束 — …`) while the document is hidden.
- **System notifications** through the browser Notification API when the page is a secure context (HTTPS) and notification permission has been granted. Otherwise the page banner, chime, and title marker are used.
- **Optional macOS notifications from the Host** so a reminder can still appear when the tab is closed or in the background.

## How it detects events

For every Session known to the page, not only the one currently visible:

- A turn is finished when that Session's `api-session/status` state goes from running to idle. Sessions already running when the page loads are picked up from the Session list baseline, so a reload during a turn does not lose the reminder.
- An approval or question is pending when `uiSession.pendingInteractions` contains a new interaction of kind `approval`, `question`, or `plan-review`. The reminder fires once per transition into the waiting state. `plan-review` is shown as a question.
- Pending requests are read through the public `pendingInteractions` view on the `uiSession` service, which works both before and after DSH 0.2.2 separated `sessionStatus` into its own sub-service.

## Compatibility and status

- Version in this repository: **0.9.1**.
- Compatibility checked against DSH **0.3.0-rc.5** Web and the installed **0.4.0-rc.1** runtime interfaces.
- One known compatibility fix is included since 0.9.1: the client no longer accesses the separately injected `sessionStatus` sub-service directly. This fixes page-side reminders on newer DSH versions where that access failed during plugin startup.
- The plugin is a local bundle. It is not published to npm.

## Installation

Requirements: a DeepSeek Harness Web profile. The optional Host-side notifications run inside the Node.js runtime that DSH already provides.

1. Clone this repository into a directory you keep, for example:

   ```sh
   git clone https://github.com/Rashhz/dsh-attention-alert.git
   ```

2. Register the cloned directory in your DSH Web profile as a local bundle named `@qqq/dsh-attention-alert`.

   A manual profile setup needs two entries in the profile's `package.json`:

   ```jsonc
   {
     "dependencies": {
       "@qqq/dsh-attention-alert": "link:/absolute/path/to/dsh-attention-alert"
     },
     "dsh": {
       "profile": {
         "bundles": [
           // …your existing bundles…
           "@qqq/dsh-attention-alert"
         ]
       }
     }
   }
   ```

   The profile used in the original setup is the `web` profile. Use the local-bundle installation path you normally use for a local DSH plugin.

3. Open the Harness page in a browser. In a secure context (for example HTTPS, or localhost / loopback), allow browser notifications when prompted. On plain HTTP to a non-local address the browser blocks the Notification API, so the plugin uses its in-page reminders instead.

## Configuration (Host-side macOS notifications only)

The page-side banner, chime, tab marker, and browser system notifications need no configuration. The Host-side notifications are **off by default** to avoid double alerts on the machine running `dsh web`.

To enable them, add a `config` block to the `attention-alert` row in your profile patch (`~/.dsh/profiles/web/cordis.patch.yml` in the original setup):

```yaml
- id: attention-alert
  config:
    hostNotifications: true
```

| Field | Default | Meaning |
|---|---|---|
| `hostNotifications` | `false` | Also post a macOS notification from the Host process. |
| `onTurnEnd` | `true` | Notify when a turn ends. |
| `onQuestion` | `true` | Notify when the agent asks a question. |
| `onApproval` | `true` | Notify when an approval is requested and still pending. |
| `includeSubagent` | `false` | Notify for subagent Sessions too. |
| `turnCooldownMs` | `1500` | Minimum gap between turn reminders for one Session. |
| `approvalDelayMs` | `1200` | Wait before an approval reminder; a quick decision cancels it. |
| `sound` | `"Glass"` | macOS notification sound name; an empty string makes it silent. |
| `fallbackSound` | `true` | Play a local sound if the notification cannot be posted. |
| `appName` | `"DSH"` | Notification title. |
| `language` | `"zh"` | Host-side wording, `zh` or `en`. |

Host notifications use `/usr/bin/osascript` with arguments only (no shell), so Session titles and question text are not executed as code. macOS attributes them to **Script Editor**; allow notifications for Script Editor in **System Settings → Notifications** if needed.

## Limitations

- A browser with no open Harness page cannot be reminded. The page-side channel has no push. The Host-side macOS path is the only reminder that survives losing the tab, and only on the Mac running the Host.
- Browser autoplay policy may suppress the chime until the page has been interacted with; the banner still appears.
- In-page notification needs HTTPS for browser system notifications. Without it, reminders are banner-only plus chime and tab title.
- The banner shows one live notice at a time; a burst of Sessions replaces the previous notice rather than stacking them.
- In-page turn-finished banners fade after about five seconds; question and approval banners stay for about 30 seconds or until dismissed.

## Files

| Path | Purpose |
|---|---|
| `index.js` | Host half: optional macOS notifications via `osascript`. |
| `client.js` | Browser half: event listeners, notification channels, banner and permission prompt. |
| `cordis.patch.yml` | Bundle patch that inserts the `attention-alert` row. |
| `package.json` | Bundle metadata, exports, and DSH client manifest. |
| `locale/` | Plugin catalogue title and description. |
| `icon.svg` | Plugin icon. |

## License

MIT. See [LICENSE](LICENSE).
