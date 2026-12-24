// Free link: the phone and this machine both connect out to a Supabase Realtime channel, so no public address is needed.
// Everything on the channel is encrypted between the two; the relay only sees scrambled data.
import crypto from 'node:crypto';
import WebSocket from 'ws';
import { HttpsProxyAgent } from 'https-proxy-agent';

const { subtle } = crypto.webcrypto;
const enc = new TextEncoder();
const b64 = (u) => Buffer.from(u).toString('base64url');
const un = (s) => new Uint8Array(Buffer.from(String(s), 'base64url'));
const MAX = 180000; // largest picture; Supabase's free plan takes 256 KB a message after encoding

export async function startRelay({ url, key, ticket, onInput, onPhone }) {
  const id = crypto.createHash('sha256').update('channel:' + ticket).digest('hex').slice(0, 40);
  const topic = 'realtime:pbw-' + id;
  const macKey = await subtle.importKey('raw', enc.encode(ticket), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  const mac = async (s) => b64(new Uint8Array(await subtle.sign('HMAC', macKey, enc.encode(s))));
  const me = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const myPub = b64(new Uint8Array(await subtle.exportKey('raw', me.publicKey)));
  let ws, owner = null, ses = null, ref = 1, joined = false;

  const push = (event, payload, t = topic) => {
    if (ws?.readyState === 1) ws.send(JSON.stringify({ topic: t, event, payload, ref: String(ref++) }));
  };
  const cast = (event, payload) => push('broadcast', { type: 'broadcast', event, payload });

  async function hello(p) {
    if (typeof p?.pub !== 'string' || typeof p.n !== 'string' || p.pub.length > 200 || p.n.length > 60) return;
    if (!(await subtle.verify('HMAC', macKey, un(p.mac), enc.encode(`phone|${p.pub}|${p.n}`)))) return;
    if (owner && owner !== p.pub) return cast('no', { pub: p.pub, mac: await mac(`no|${p.pub}|${p.n}`) });
    const pub = await subtle.importKey('raw', un(p.pub), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    if (owner && owner !== p.pub) return;
    owner = p.pub; // the first device keeps the window
    const n = b64(crypto.randomBytes(16));
    const ikm = await subtle.importKey('raw', await subtle.deriveBits({ name: 'ECDH', public: pub }, me.privateKey, 256), 'HKDF', false, ['deriveKey']);
    const mk = (dir, use) =>
      subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode(ticket + p.n + n), info: enc.encode(dir) }, ikm, { name: 'AES-GCM', length: 256 }, false, [use]);
    ses = { out: await mk('to-phone', 'encrypt'), in: await mk('to-browser', 'decrypt'), sent: 0, got: 0, free: true, at: 0 };
    cast('hi', { pub: myPub, n, mac: await mac(`browser|${myPub}|${n}|${p.pub}|${p.n}`) });
    onPhone();
  }
  const iv = (c) => {
    const b = new Uint8Array(12);
    new DataView(b.buffer).setUint32(8, c);
    return b;
  };
  let chain = Promise.resolve();
  async function input(p) {
    const s = ses;
    if (!s || !Number.isInteger(p?.c) || p.c <= s.got) return;
    const o = JSON.parse(Buffer.from(await subtle.decrypt({ name: 'AES-GCM', iv: iv(p.c) }, s.in, un(p.d))).toString());
    s.got = p.c;
    s.seen = Date.now();
    if (o.t === 'ok') s.free = true;
    else if (o.t !== 'ping') onInput(o);
  }

  function connect() {
    const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
    const u = url.replace(/^http/, 'ws').replace(/\/$/, '') + '/realtime/v1/websocket?vsn=1.0.0&apikey=' + encodeURIComponent(key);
    ws = new WebSocket(u, { agent: proxy && u.startsWith('wss:') ? new HttpsProxyAgent(proxy) : undefined, maxPayload: 1 << 20 });
    let beat;
    ws.on('open', () => {
      push('phx_join', { config: { broadcast: { ack: false, self: false }, presence: { key: '' }, private: false } });
      beat = setInterval(() => push('heartbeat', {}, 'phoenix'), 25000);
    });
    ws.on('message', (m) => {
      let e;
      try {
        e = JSON.parse(m);
      } catch {
        return;
      }
      if (e.topic !== topic) return;
      if (e.event === 'phx_reply' && !joined) {
        if (e.payload?.status === 'ok') {
          joined = true;
          ready();
        } else fail(new Error('The relay refused the channel'));
      }
      if (e.event !== 'broadcast') return;
      const { event, payload } = e.payload || {};
      if (event === 'hello') chain = chain.then(() => hello(payload)).catch(() => {});
      if (event === 'in') chain = chain.then(() => input(payload)).catch(() => {});
    });
    ws.on('error', () => {});
    ws.on('close', () => {
      clearInterval(beat);
      setTimeout(connect, 1500);
    });
  }
  let ready, fail;
  const up = new Promise((a, b) => ((ready = a), (fail = b)));
  connect();
  await up;

  return {
    // a phone that has been silent for 40 s gets no more pictures until it is back
    connected: () => !!ses && Date.now() - (ses.seen ?? (ses.seen = Date.now())) < 40000,
    // one picture at a time: the next goes out when the phone has drawn the last one
    idle: () => !!ses && (ses.free || Date.now() - ses.at > 4000),
    fits: (f) => f.length <= MAX,
    async frame(f) {
      const s = ses;
      s.free = false;
      s.at = Date.now();
      const c = ++s.sent;
      cast('pic', { c, d: b64(new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: iv(c) }, s.out, f))) });
    },
  };
}
