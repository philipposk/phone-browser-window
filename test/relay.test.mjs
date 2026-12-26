// Free link: page on one address, browser elsewhere, meeting on a relay. Uses a stand-in relay unless RELAY_URL is set.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { WebSocketServer } from 'ws';
import { chromium, devices } from 'playwright-core';

let typed = '';
const seen = [];
const site = http
  .createServer((q, r) => {
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/v') typed = u.searchParams.get('v');
    r.setHeader('Content-Type', 'text/html');
    r.end(
      u.pathname === '/pane.html'
        ? readFileSync(new URL('../pane.html', import.meta.url))
        : '<body style="background:#0a0"><input style="position:fixed;top:0;left:0;width:390px;height:100px" oninput="fetch(\'/v?v=\'+encodeURIComponent(this.value))">',
    );
  })
  .listen(0, '127.0.0.1');
await new Promise((r) => site.once('listening', r));
const at = `http://127.0.0.1:${site.address().port}`;
const wss = new WebSocketServer({ server: site });
wss.on('connection', (w) =>
  w.on('message', (m) => {
    const e = JSON.parse(m);
    seen.push(String(m));
    if (e.event === 'phx_join') w.topic = e.topic;
    if (e.event !== 'broadcast') return w.send(JSON.stringify({ topic: e.topic, event: 'phx_reply', payload: { status: 'ok', response: {} }, ref: e.ref }));
    for (const o of wss.clients) if (o !== w && o.topic === e.topic) o.send(JSON.stringify({ topic: e.topic, event: 'broadcast', payload: e.payload, ref: null }));
  }),
);

const ticket = crypto.randomBytes(24).toString('hex');
const server = spawn(process.execPath, ['server.mjs'], {
  env: { RELAY_URL: at, RELAY_KEY: 'test', ...process.env, PAGE: at + '/pane.html', TICKET: ticket, PROFILE: mkdtempSync(join(tmpdir(), 'pbw-')), START: at + '/' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
const phone = await chromium.launch({ executablePath: process.env.CHROME });
try {
  const link = await new Promise((resolve, reject) => {
    let s = '';
    server.stdout.on('data', (d) => {
      s += d;
      if (s.includes('ready')) resolve(/link (\S+)/.exec(s)[1]);
    });
    server.on('exit', () => reject(new Error('server stopped')));
  });
  const page = await (await phone.newContext({ ...devices['iPhone 14'] })).newPage();
  page.on('pageerror', (e) => console.log('page error', e.message));
  await page.goto(link);
  await page.getByText('Tap a box').waitFor();
  assert.equal(new URL(page.url()).hash, '');
  const green = () =>
    page.waitForFunction(() => {
      const [r, g] = document.getElementById('s').getContext('2d').getImageData(400, 900, 1, 1).data;
      return g > 120 && r < 60;
    });
  await green();
  const write = async (s) => {
    const box = await page.locator('#s').boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + 50);
    await page.locator('#k').tap();
    await page.keyboard.type(s);
  };
  const is = async (s) => {
    for (let i = 0; i < 60 && typed !== s; i++) await page.waitForTimeout(100);
    assert.equal(typed, s);
  };
  const t0 = Date.now();
  await write('hello@example.com');
  await page.keyboard.press('Backspace');
  await is('hello@example.co');
  console.log('typed in', Date.now() - t0, 'ms');
  await page.reload(); // the same phone keeps the window
  await page.getByText('Tap a box').waitFor();
  await green();
  await write('m');
  await is('hello@example.com');

  const other = await (await phone.newContext()).newPage();
  await other.goto(link);
  await other.getByText('already been used').waitFor();
  for (const selector of ['#k', '#t', '#b']) assert.equal(await other.locator(selector).isEnabled(), false);
  const wrong = await (await phone.newContext()).newPage();
  await wrong.goto(link.replace(ticket, crypto.randomBytes(24).toString('hex')));
  await wrong.waitForTimeout(1500);
  assert.equal(await wrong.getByText('Tap a box').count(), 0);
  // nothing readable passes through the relay
  if (!process.env.RELAY_URL) {
    assert.ok(seen.some((m) => m.includes('"pic"')));
    for (const m of seen) assert.ok(!m.includes(ticket) && !m.includes('"text"') && !m.includes('/9j/'));
  }
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  console.log('ok');
} finally {
  await phone.close();
  server.kill('SIGKILL');
  wss.close();
  site.closeAllConnections();
  site.close();
}
