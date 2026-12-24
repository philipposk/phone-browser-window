// Phone-friendly window onto one browser. Input is passed straight to the page and is never logged or stored.
import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import { chromium } from 'playwright-core';
import { startRelay } from './relay.mjs';
const PORT = +(process.env.PORT || 8080),
  TICKET = process.env.TICKET,
  PROFILE = process.env.PROFILE || '/tmp/phone-browser-profile';
const RELAY_URL = process.env.RELAY_URL,
  RELAY_KEY = process.env.RELAY_KEY,
  PAGE = process.env.PAGE || 'https://philipposk.github.io/phone-browser-window/pane.html',
  MINUTES = +(process.env.MINUTES || 60);
if (!TICKET || TICKET.length < 24) throw new Error('TICKET missing');
const W = 390,
  H = 600;
let owner = null; // cookie of the first device that opens the link
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
const ctx = await chromium.launchPersistentContext(PROFILE, {
  headless: process.env.HEADED !== '1',
  executablePath: process.env.CHROME,
  viewport: { width: W, height: H },
  deviceScaleFactor: 2,
  hasTouch: true,
  proxy: proxy ? { server: proxy, bypass: process.env.NO_PROXY || process.env.no_proxy } : undefined,
  args: [
    '--no-sandbox',
    '--disable-save-password-bubble',
    '--remote-debugging-port=9222',
    '--remote-debugging-address=127.0.0.1',
  ],
});
let page = ctx.pages()[0] || (await ctx.newPage()),
  last = null,
  dirty = true;
const socks = new Set();
let relay = null;
async function attach(p) {
  page = p;
  p.on('close', () => {
    const q = ctx.pages();
    if (q.length) attach(q[q.length - 1]);
  });
}
ctx.on('page', (p) => attach(p).catch(() => {}));
await attach(page);
// frames are only taken while the phone is connected; they stay in memory
(async () => {
  for (;;) {
    if (socks.size || relay?.connected()) {
      try {
        let f = await page.screenshot({ type: 'jpeg', quality: 60, caret: 'initial', timeout: 5000 });
        if (relay && !relay.fits(f)) f = await page.screenshot({ type: 'jpeg', quality: 25, caret: 'initial', timeout: 5000 });
        if (!last || !f.equals(last)) {
          last = f;
          dirty = true;
          for (const s of socks) if (s.bufferedAmount < 4e5) s.send(f);
        }
        if (relay && dirty && relay.idle() && relay.fits(last)) {
          dirty = false;
          await relay.frame(last);
        }
      } catch {}
    }
    await new Promise((r) => setTimeout(r, 150));
  }
})();
await page.goto(process.env.START || 'about:blank', { waitUntil: 'domcontentloaded' }).catch(() => {});
const KEYS = new Set(['Enter', 'Backspace', 'Tab', 'Escape']);
async function act(e) {
  const n = (v) => Math.max(0, Math.min(1, +v || 0));
  if (e.t === 'tap') await page.mouse.click(n(e.x) * W, n(e.y) * H);
  else if (e.t === 'scroll') {
    await page.mouse.move(n(e.x) * W, n(e.y) * H);
    await page.mouse.wheel(0, Math.max(-2000, Math.min(2000, +e.dy || 0)));
  } else if (e.t === 'text' && typeof e.s === 'string') await page.keyboard.type(e.s.slice(0, 500));
  else if (e.t === 'key' && KEYS.has(e.k)) await page.keyboard.press(e.k);
  else if (e.t === 'back') await page.goBack({ timeout: 5000 });
  else if (e.t === 'reload') await page.reload({ timeout: 15000 });
}
let chain = Promise.resolve();
const run = (e) => (chain = chain.then(() => act(e)).catch(() => {}));
if (RELAY_URL && RELAY_KEY) {
  relay = await startRelay({ url: RELAY_URL, key: RELAY_KEY, ticket: TICKET, onInput: run, onPhone: () => (dirty = true) });
  // the part after # stays on the phone: it is never sent to the page's host
  console.log('link ' + PAGE + '#' + new URLSearchParams({ r: RELAY_URL, k: RELAY_KEY, t: TICKET }));
  console.log('ready');
  setTimeout(() => ctx.close().finally(() => process.exit(0)), MINUTES * 60000);
} else {
  const eq = (a, b) => a && b && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  const cookie = (r) => (/(?:^|; )pane=([\w-]+)/.exec(r.headers.cookie || '') || [])[1];
  const html = fs.readFileSync(new URL('./pane.html', import.meta.url));
  const srv = http.createServer((q, r) => {
    r.setHeader('Cache-Control', 'no-store');
    r.setHeader('Referrer-Policy', 'no-referrer');
    r.setHeader('X-Robots-Tag', 'noindex');
    r.setHeader('X-Frame-Options', 'DENY');
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/claim' && q.method === 'POST') {
      let b = '';
      q.on('data', (d) => {
        b += d;
        if (b.length > 200) q.destroy();
      });
      q.on('end', () => {
        if (owner && eq(cookie(q), owner)) {
          r.end('ok');
          return;
        }
        if (owner || !eq(b, TICKET)) {
          r.statusCode = 403;
          r.end('no');
          return;
        }
        owner = crypto.randomBytes(24).toString('base64url');
        r.setHeader('Set-Cookie', `pane=${owner}; HttpOnly; Secure; SameSite=Strict; Path=/`);
        r.end('ok');
      });
      return;
    }
    if (u.pathname === '/') {
      r.setHeader('Content-Type', 'text/html; charset=utf-8');
      r.end(html);
      return;
    }
    r.statusCode = 404;
    r.end();
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  srv.on('upgrade', (q, s, h) => {
    let same = false;
    try {
      same = new URL(q.headers.origin).host === q.headers.host;
    } catch {}
    if (!owner || !same || !eq(cookie(q), owner)) {
      s.destroy();
      return;
    }
    wss.handleUpgrade(q, s, h, (w) => wss.emit('connection', w));
  });
  wss.on('connection', (w) => {
    socks.add(w);
    if (last) w.send(last);
    w.on('close', () => socks.delete(w));
    w.on('error', () => {});
    w.on('message', (m) => {
      let e;
      try {
        e = JSON.parse(m);
      } catch {
        return;
      }
      run(e);
    });
  });
  srv.listen(PORT, () => console.log('ready'));
}
