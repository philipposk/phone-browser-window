---
name: phone-browser-window
description: Let the user sign in to a website from their phone, in a browser running on your machine, then carry on in the signed-in session. Use when a task is blocked by a login, a 2FA code or a CAPTCHA that only the user can complete.
---

# Phone browser window

You run a browser on your own machine and send the user one link. They sign in on the site's real page. You then use the same browser.

## You need

- Node 20 or newer, in a throwaway container or virtual machine.
- The address and publishable key of a Supabase project the user agrees to use (the free plan is enough). This is the default and costs nothing.
- Only if that is not possible: a public HTTPS address that reaches one port on that machine, including WebSockets. See "Backup: Vercel" below.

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
   export RELAY_URL=https://PROJECT.supabase.co RELAY_KEY=PUBLISHABLE-KEY
   START=https://site-to-sign-in-to.example PROFILE=/tmp/pbw npm start
   ```

   If you kept a `PROFILE` folder from an earlier sign-in, start with that one. Once the server prints `ready`, connect as in step 5. If the user is still signed in, skip steps 3 and 4.

   Wait until it prints `link …` and then `ready`. Never use a secret or service-role key as `RELAY_KEY`: it is part of the link.

3. Do not open the link yourself: the first device that opens it is the only one that can use it.

4. Send the user the whole printed link, including the part after `#`, with these words: "Open this, tap a box in the page, then tap the white bar on top and type. Tell me when you're in."

5. When they say they are signed in, connect:

   ```js
   import { chromium } from 'playwright-core';
   const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
   const page = browser.contexts()[0].pages()[0];
   ```

6. Do only what the user asked for. Then ask whether to stay signed in, unless they already told you. To stay signed in, stop the server and keep the `PROFILE` folder for next time. Otherwise sign out on the site, stop the server and delete the folder.

## Backup: Vercel

Use this only when the free link can't be used, and **ask the user first: Vercel can cost them money**. On a paid Vercel team, sandbox time is billed. The free Hobby plan may cover it, with its own limits. Check https://vercel.com/docs/sandbox/pricing and tell them the likely cost.

Run the same steps inside a Vercel Sandbox (or any machine with a public HTTPS address) with port 8080 open and without `RELAY_URL` and `RELAY_KEY`. Check that the public address answers with status 200, then send `https://PUBLIC-ADDRESS/#TICKET`. Delete the sandbox as soon as you are done. That deletes the profile too, so tell the user they will have to sign in again next time.

## Rules

- Never ask the user to send you a password or code. They type it in the window.
- While they sign in, do not take screenshots, read the page's fields or record its traffic.
- Never publish the link, the ticket, cookies or the profile folder, and never expose port 9222.
- Only start a sign-in the user asked for or agreed to.

## If it goes wrong

- "This link has already been used": restart with a new ticket and send the new link.
- The page loads but no picture appears: with the free link, check that `RELAY_URL` and `RELAY_KEY` belong to the same project and that the project is not paused. With a public address, it is not passing WebSockets.
- The site refuses the sign-in: tell the user. Do not try to disguise the browser.
