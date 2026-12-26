// Exercise the shipped phone document without any account, relay or cloud service.
import { readFile } from 'node:fs/promises';
import { once, EventEmitter } from 'node:events';
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright-core';

const html = await readFile(new URL('../pane.html', import.meta.url), 'utf8');
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  const page = await browser.newPage({ ...devices['iPhone 14'] });
  const commands = [];
  let peer;
  const events = new EventEmitter();
  await page.route('http://pane.invalid/**', route => route.fulfill(
    route.request().method() === 'POST'
      ? { status: 200, body: '' }
      : { contentType: 'text/html', body: html }
  ));
  await page.routeWebSocket('**/w', ws => { peer = ws; ws.onMessage(msg => { commands.push(JSON.parse(msg)); events.emit('command'); }); });
  // Hold claim pending so the initial rendering state cannot race a local websocket.
  let acceptClaim;
  const claim = new Promise(resolve => { acceptClaim = resolve; });
  await page.route('**/claim', route => acceptClaim(route));
  await page.goto('http://pane.invalid/#synthetic-test');
  const controls = ['#k', '#t', '#b'];
  const check = async (enabled, msg) => {
    for (const selector of controls) assert.equal(await page.locator(selector).isEnabled(), enabled, msg + ' ' + selector);
  };
  await check(false, 'Connecting should disable typing/navigation');
  await (await claim).fulfill({ status: 200, body: '' });
  await page.getByText('Tap a box').waitFor();
  await check(true, 'Connected should enable controls');
  await Promise.all([once(events, 'command', { signal: AbortSignal.timeout(5000) }), page.locator('#t').click()]);
  assert.deepEqual(commands, [{ t: 'key', k: 'Tab' }]);
  await peer.close({ code: 1000 });
  await page.getByText(/Reconnecting/).waitFor();
  await check(false, 'Disconnected should disable controls');
  await page.getByText('Tap a box').waitFor();
  await check(true, 'Reconnected should enable controls');
  console.log('ok: connecting, active, interrupted and reconnected; real pane, mock transport');
} finally { await browser.close(); }
