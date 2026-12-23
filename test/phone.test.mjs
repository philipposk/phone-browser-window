// Opens the window as an iPhone, types into a local page, and checks a second device is refused.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright-core';

const PORT = 8123;
let typed = '';
const target = http
  .createServer((q, r) => {
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/v') typed = u.searchParams.get('v');
    r.setHeader('Content-Type', 'text/html');
    r.end('<input style="position:fixed;top:0;left:0;width:390px;height:100px" oninput="fetch(\'/v?v=\'+encodeURIComponent(this.value))">');
  })
  .listen(0, '127.0.0.1');
await new Promise((r) => target.once('listening', r));

const ticket = crypto.randomBytes(24).toString('hex');
const server = spawn(process.execPath, ['server.mjs'], {
  env: { ...process.env, PORT, TICKET: ticket, PROFILE: mkdtempSync(join(tmpdir(), 'pbw-')), START: `http://127.0.0.1:${target.address().port}/` },
  stdio: ['ignore', 'pipe', 'inherit'],
});
const phone = await chromium.launch({ executablePath: process.env.CHROME });
try {
  await new Promise((resolve, reject) => {
    server.stdout.on('data', (d) => String(d).includes('ready') && resolve());
    server.on('exit', () => reject(new Error('server stopped')));
  });
  const base = `http://localhost:${PORT}/#${ticket}`;
  const page = await (await phone.newContext({ ...devices['iPhone 14'] })).newPage();
  await page.goto(base);
  await page.getByText('Tap a box').waitFor();
  const box = await page.locator('#s').boundingBox();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + 40);
  await page.locator('#k').tap();
  await page.keyboard.type('hello@example.com');
  await page.keyboard.press('Backspace');
  for (let i = 0; i < 40 && typed !== 'hello@example.co'; i++) await page.waitForTimeout(100);
  assert.equal(typed, 'hello@example.co');

  const other = await (await phone.newContext()).newPage();
  await other.goto(base);
  await other.getByText('already been used').waitFor();
  console.log('ok');
} finally {
  await phone.close();
  server.kill('SIGKILL');
  target.close();
}
