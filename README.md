# phone-browser-window

**Control a remote browser from your phone.** Open one link, then tap, scroll and type in a real Chromium browser running on your server.

Tell your agent (Claude, Codex, or any other running on a cloud computer or virtual machine):

```text
Install https://github.com/philipposk/phone-browser-window, follow its SKILL.md, and send me the link so I can sign in from my phone.
```

The agent installs it and makes the link. You open the link on your phone and sign in. That's all you do.

It is made for AI agents and browser automation that get stuck at a login. You sign in yourself, including the 2FA code, on the site's real page. The agent then carries on in the same session and never needs to be given your password.

<img src="docs/phone.png" alt="A sign-in page from a server's browser shown on a phone, with a bar for typing at the top" width="300">

- **Works with the phone keyboard.** Nothing to install on the phone.
- **Free by default.** The browser runs on the machine your agent already has. The phone reaches it through a free Supabase project, end-to-end encrypted.
- **One link, one device.** The first device to open the link gets it, and all others are refused.
- **Same session for the agent.** It connects over the Chrome DevTools Protocol.

## How the agent runs it

The full steps for agents are in [SKILL.md](skills/phone-browser-window/SKILL.md). There are two ways to connect the phone.

### Default: the free link

Works on any machine that can reach the internet, even one with no public address. The phone and the browser meet on a [Supabase](https://supabase.com) Realtime channel. You need the address and the *publishable* key of a Supabase project; one on the free plan is enough. No tables are made and nothing is stored.

```sh
npm install
npx playwright-core install chromium-headless-shell
export RELAY_URL=https://YOUR-PROJECT.supabase.co RELAY_KEY=your-publishable-key
START=https://example.com TICKET=$(openssl rand -hex 24) npm start
```

It prints a line that starts with `link`. Open that link on the phone.

### Backup: a machine with a public address, such as Vercel Sandbox

Leave out `RELAY_URL` and `RELAY_KEY`, put port 8080 behind HTTPS, and open `https://your-address/#TICKET` on the phone. Safari only keeps the sign-in cookie over HTTPS. [Vercel Sandbox](https://vercel.com/docs/sandbox) gives you such an address.

> **Warning: Vercel can cost money.** On a paid Vercel team, sandbox time is billed. The free Hobby plan has its own limits, such as 45 minutes per session. Check [the current prices](https://vercel.com/docs/sandbox/pricing) first, and delete the sandbox when you are done.

On the phone: tap a box in the page, then tap the white bar at the top and type. **Next** moves to the next box and **Back** goes back one page.

| Setting | Meaning |
| --- | --- |
| `TICKET` | Secret in the link, at least 24 characters. Required. |
| `START` | First page to open. |
| `RELAY_URL`, `RELAY_KEY` | Address and publishable key of a Supabase project. Set both for the free link. |
| `MINUTES` | How long the free link stays open. Default 60. |
| `PAGE` | Address of your own copy of `pane.html`, if you don't want to use the one on this project's GitHub Pages. |
| `PORT` | For the backup way. Default 8080. |
| `CHROME` | Path to a Chromium or headless shell, if not the installed one. |
| `PROFILE` | Folder for the browser profile. It keeps the sign-in: start again with the same folder to stay signed in. To end it, sign out on the site, stop the server, then delete the folder. |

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
- With the free link, everything between the phone and the browser is encrypted with keys that only the two of them have. Supabase passes it on but cannot read it.
- What you type is passed to the page and is not logged or stored. Pictures of the page stay in memory and are only taken while a phone is connected.
- **Whoever runs the server can control the browser and could read what you type.** Only use a server you trust. The profile folder holds the sign-in, so treat it like a password, and delete it when you no longer need it.
- Chromium runs with `--no-sandbox`, so run it in a throwaway container or virtual machine, never on your own computer.
- Port 9222 gives full control of the browser. It listens on the machine itself only. Do not expose it.

## Limits

- Used on a real iPhone, with both ways to connect. Not yet tried on a real Android phone.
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
