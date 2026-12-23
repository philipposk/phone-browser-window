# phone-browser-window

**Control a remote browser from your phone.** Open one link, then tap, scroll and type in a real Chromium browser running on your server.

It is made for AI agents and browser automation that get stuck at a login. You sign in yourself, including the 2FA code, on the site's real page. The agent then carries on in the same session and never needs to be given your password.

<img src="docs/phone.png" alt="A sign-in page from a server's browser shown on a phone, with a bar for typing at the top" width="300">

- **Works with the phone keyboard.** Nothing to install on the phone.
- **Self-hosted.** No account or paid service. Two small files, using Playwright and `ws`.
- **One link, one device.** The first device to open the link gets it, and all others are refused.
- **Same session for the agent.** It connects over the Chrome DevTools Protocol.

## Give it to your agent

It works with any agent that can run commands on its own cloud computer, container or virtual machine: Claude Code, Codex, Cursor and others. Tell it:

> Use https://github.com/philipposk/phone-browser-window so I can sign in from my phone. Follow its SKILL.md.

The agent installs it, starts it and sends you a link. You open the link on your phone and sign in, and the agent continues. The machine needs a public HTTPS address.

The agent's instructions are in [SKILL.md](skills/phone-browser-window/SKILL.md).

## Run it yourself

```sh
npm install
npx playwright-core install chromium-headless-shell
START=https://example.com TICKET=$(openssl rand -hex 24) npm start
```

Put it behind HTTPS (any host that gives you an HTTPS address, or a tunnel), then open `https://your-address/#TICKET` on the phone. Safari only keeps the sign-in cookie over HTTPS.

On the phone: tap a box in the page, then tap the white bar at the top and type. **Next** moves to the next box and **Back** goes back one page.

| Setting | Meaning |
| --- | --- |
| `TICKET` | Secret in the link, at least 24 characters. Required. |
| `START` | First page to open. |
| `PORT` | Default 8080. |
| `CHROME` | Path to a Chromium or headless shell, if not the installed one. |
| `PROFILE` | Folder for the browser profile. Delete it when done. |

## Let the agent continue

After you sign in, a script on the same machine uses the same browser:

```js
import { chromium } from 'playwright-core';

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const page = browser.contexts()[0].pages()[0];
console.log(await page.title());
```

## Safety

- The link works on the first device that opens it. Every other device is refused.
- The secret is after the `#`, so it is not part of the page request or the server's logs.
- What you type is passed to the page and is not logged or stored. Pictures of the page stay in memory and are only taken while a phone is connected.
- **Whoever runs the server can control the browser and could read what you type.** Only use a server you trust, and delete it and its profile afterwards.
- Chromium runs with `--no-sandbox`, so run it in a throwaway container or virtual machine, never on your own computer.
- Port 9222 gives full control of the browser. It listens on the machine itself only. Do not expose it.

## Limits

- Tested in Chromium with iPhone emulation, not yet on a real iPhone.
- One user, one visible page, no sound, no file upload.
- Some sites refuse sign-ins from servers.

## Similar tools

This is not the first tool of its kind. Pick the one that fits:

| Tool | Good when |
| --- | --- |
| [BetterWright](https://github.com/BetterWright/betterwright) | You want a whole browser agent with live view, chat and hand-over to a person. |
| [OpenBrowser](https://github.com/floomhq/openbrowser) | You run many agents and want shared browser profiles with one-time login links. |
| [handraise](https://github.com/Sy-D/handraise) | You use Solari cloud browsers and want hand-over to a phone. |
| [Auto Browser](https://github.com/LvcidPsyche/auto-browser) | You want an MCP server with human takeover over noVNC. |
| [neko](https://github.com/m1k1o/neko) | You want a full shared browser with video and sound. |
| [Browserbase](https://docs.browserbase.com/features/live-view) | You want a hosted service with a live view. |

Use this one when you only need the sign-in step on a phone.

## License

[MIT](LICENSE)
