# For agents

To use this tool, follow [skills/phone-browser-window/SKILL.md](skills/phone-browser-window/SKILL.md).

To change it: `server.mjs` runs the browser and passes on input, `relay.mjs` carries the free link, and `pane.html` is the page on the phone. Run `npm test` after a change. Never add logging of what the user types.
