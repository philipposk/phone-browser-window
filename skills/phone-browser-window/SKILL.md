---
name: phone-browser-window
description: Let the user sign in to a website from their phone, in a browser running on your machine, then carry on in the signed-in session. Use when a task is blocked by a login, a 2FA code or a CAPTCHA that only the user can complete.
---

# Phone browser window

You run a browser on your own machine and send the user one link. They sign in on the site's real page. You then use the same browser.

## You need

- Node 20 or newer, in a throwaway container or virtual machine.
- A public HTTPS address that reaches one port on that machine, including WebSockets. If your machine has none, use a host or tunnel the user has agreed to. Ask before spending their money.

## Steps

1. Install:

   ```sh
   git clone https://github.com/philipposk/phone-browser-window && cd phone-browser-window
   npm install
   npx playwright-core install --with-deps chromium-headless-shell
   ```

2. Start it in the background. Make a new ticket every time:

   ```sh
   export TICKET=$(openssl rand -hex 24)
   START=https://site-to-sign-in-to.example PORT=8080 PROFILE=/tmp/pbw npm start
   ```

   Wait until it prints `ready`.

3. Check that the public address answers with status 200. Do not open the full link yourself: the first device that opens it is the only one that can use it.

4. Send the user `https://PUBLIC-ADDRESS/#TICKET` with these words: "Open this, tap a box in the page, then tap the white bar on top and type. Tell me when you're in."

5. When they say they are signed in, connect:

   ```js
   import { chromium } from 'playwright-core';
   const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
   const page = browser.contexts()[0].pages()[0];
   ```

6. Do only what the user asked for. Then sign out on the site, stop the server and delete the `PROFILE` folder.

## Rules

- Never ask the user to send you a password or code. They type it in the window.
- While they sign in, do not take screenshots, read the page's fields or record its traffic.
- Never publish the link, the ticket, cookies or the profile folder, and never expose port 9222.
- Only start a sign-in the user asked for or agreed to.

## If it goes wrong

- "This link has already been used": restart with a new ticket and send the new link.
- The page loads but no picture appears: the public address is not passing WebSockets.
- The site refuses the sign-in: tell the user. Do not try to disguise the browser.
