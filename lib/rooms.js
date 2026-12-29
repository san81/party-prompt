// Phone mics: a room links one main screen (the "host") with players' phones. The server is a
// dumb relay with no game rules. Phones turn speech into text themselves and send only the
// words; the host page decides who may answer and judges guesses exactly as it judges its own
// mic. Rooms live in memory (one instance on Render); a restart drops them and both sides
// recreate or rejoin on their own.
//
// Host:   POST /api/room/create {code?, key?} → {code, key}   (code+key resumes the same room)
//         GET  /api/room/host?code&key   (SSE: "phones" roster, "msg" {pid, type, data})
//         POST /api/room/push {code, key, to?, type, data}   (to a phone, or all; "state" is kept for late joiners)
//         POST /api/room/close {code, key}
// Phone:  POST /api/room/join {code} → {pid, token}
//         GET  /api/room/phone?code&pid&token   (SSE: "state", "msg" {type, data})
//         POST /api/room/send {code, pid, token, type, data}   (type: hello | say | confirm)

import { randomBytes, randomInt } from 'node:crypto';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';   // no I or O: they read like 1 and 0
const MAX_ROOMS = 2000, MAX_PHONES = 30;
const IDLE_MS = 2 * 60 * 60 * 1000;           // a room nobody touched for 2 hours is dropped
const PHONE_TYPES = ['hello', 'say', 'confirm'];
const rooms = new Map();                      // code -> { code, key, host, phones: Map, state, touched }
const hits = new Map();                       // rate-limit buckets: name -> [timestamps]

const token = () => randomBytes(12).toString('base64url');
const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const json = (v) => { try { const s = JSON.stringify(v ?? null); return s.length <= 2000 ? s : null; } catch { return null; } };

// At most `n` calls per `ms` for each name (an address, a phone).
function limited(name, n, ms) {
  const now = Date.now(), list = (hits.get(name) || []).filter((t) => now - t < ms);
  if (list.length >= n) { hits.set(name, list); return true; }
  list.push(now); hits.set(name, list);
  if (hits.size > 10000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > 60000) hits.delete(k);
  return false;
}

function newCode() {
  for (let i = 0; i < 50; i++) {
    const code = Array.from({ length: 4 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
    if (!rooms.has(code)) return code;
  }
  return null;
}

function event(res, type, data) {
  if (res && !res.writableEnded) res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
}
function openStream(req, res, onClose) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',   // proxies must pass events through at once
  });
  res.write('retry: 2000\n\n');
  const ping = setInterval(() => res.write(': ping\n\n'), 20000);   // keeps idle proxies from closing it
  req.on('close', () => { clearInterval(ping); onClose(); });
}

const roster = (room) => [...room.phones.entries()].map(([pid, p]) => ({ pid, name: p.name, seat: p.seat, online: Boolean(p.res) }));
const tellHost = (room, type, data) => event(room.host, type, data);
const touch = (room) => { room.touched = Date.now(); };
function hostRoom(q) {
  const room = rooms.get(str(q.code, 8).toUpperCase());
  return room && q.key === room.key ? room : null;
}
function phoneOf(q) {
  const room = rooms.get(str(q.code, 8).toUpperCase()), p = room?.phones.get(q.pid);
  return p && q.token === p.token ? { room, p } : null;
}

export function createRoom(body, address) {
  // Resuming (host page reloaded, or the server restarted) keeps the code the phones know.
  const want = str(body.code, 8).toUpperCase(), key = str(body.key, 40);
  const have = rooms.get(want);
  if (have && key && have.key === key) { touch(have); return { code: have.code, key: have.key }; }
  if (limited(`create ${address}`, 10, 60000)) return [429, { error: 'slow down' }];
  if (rooms.size >= MAX_ROOMS) return [503, { error: 'too many rooms' }];
  const code = /^[A-Z]{4}$/.test(want) && !have && key ? want : newCode();
  if (!code) return [503, { error: 'no free code' }];
  const room = { code, key: key && code === want ? key : token(), host: null, phones: new Map(), state: null, touched: Date.now() };
  rooms.set(code, room);
  return { code, key: room.key };
}

export function hostStream(req, res, q) {
  const room = hostRoom(q);
  if (!room) return false;
  if (room.host) room.host.end();               // a newer tab of the host takes over
  openStream(req, res, () => { if (room.host === res) room.host = null; touch(room); });
  room.host = res; touch(room);
  event(res, 'phones', roster(room));
  return true;
}

export function pushToPhones(body) {
  const room = hostRoom(body);
  if (!room) return [404, { error: 'no room' }];
  const type = str(body.type, 20), data = json(body.data);
  if (!type || data === null) return [400, { error: 'bad message' }];
  touch(room);
  const msg = JSON.parse(data);
  if (type === 'state') { room.state = msg; for (const p of room.phones.values()) event(p.res, 'state', msg); }
  else if (body.to) event(room.phones.get(body.to)?.res, 'msg', { type, data: msg });
  else for (const p of room.phones.values()) event(p.res, 'msg', { type, data: msg });
  return { ok: true };
}

export function closeRoom(body) {
  const room = hostRoom(body);
  if (!room) return { ok: true };
  for (const p of room.phones.values()) { event(p.res, 'closed', {}); p.res?.end(); }
  room.host?.end();
  rooms.delete(room.code);
  return { ok: true };
}

export function joinRoom(body, address) {
  if (limited(`join ${address}`, 20, 60000)) return [429, { error: 'slow down' }];
  const room = rooms.get(str(body.code, 8).toUpperCase());
  if (!room) return [404, { error: 'no room' }];
  if (room.phones.size >= MAX_PHONES) {
    for (const [pid, p] of room.phones) if (!p.res) { room.phones.delete(pid); break; }   // make room: drop an offline phone
    if (room.phones.size >= MAX_PHONES) return [409, { error: 'room full' }];
  }
  const pid = token().slice(0, 8), p = { token: token(), name: '', seat: null, res: null };
  room.phones.set(pid, p); touch(room);
  return { pid, token: p.token, code: room.code };
}

export function phoneStream(req, res, q) {
  const found = phoneOf(q);
  if (!found) return false;
  const { room, p } = found;
  p.res?.end();
  openStream(req, res, () => { if (p.res === res) { p.res = null; tellHost(room, 'phones', roster(room)); } });
  p.res = res; touch(room);
  if (room.state) event(res, 'state', room.state);
  tellHost(room, 'phones', roster(room));
  return true;
}

export function phoneSend(body) {
  const found = phoneOf(body);
  if (!found) return [404, { error: 'no room' }];
  const { room, p } = found, type = str(body.type, 20);
  if (!PHONE_TYPES.includes(type)) return [400, { error: 'bad type' }];
  if (limited(`send ${body.pid}`, 12, 5000)) return [429, { error: 'slow down' }];
  touch(room);
  if (type === 'hello') {
    p.name = str(body.data?.name, 24);
    const seat = body.data?.seat;
    p.seat = Number.isInteger(seat) ? seat : typeof seat === 'string' ? str(seat, 24) || null : null;
    tellHost(room, 'phones', roster(room));
    return { ok: true };
  }
  const data = type === 'say' ? { text: str(body.data?.text, 200) } : { yes: Boolean(body.data?.yes) };
  if (type === 'say' && !data.text) return [400, { error: 'empty' }];
  if (!room.host) return [409, { error: 'host offline' }];
  tellHost(room, 'msg', { pid: body.pid, type, data });
  return { ok: true };
}

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms) {
    const live = room.host || [...room.phones.values()].some((p) => p.res);
    if (!live && now - room.touched > IDLE_MS) rooms.delete(code);
  }
}, 5 * 60 * 1000).unref();
