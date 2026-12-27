'use strict';

/**
 * Who gets into a class, checked against this server with a stand-in LMS:
 *   node app/tests/class-room.check.js        (Node 22 or newer)
 * Starts its own copy on ports 3912 (class server) and 3913 (LMS), then stops it.
 */
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const jwt = require('jsonwebtoken');

const PORT = 3912,
    LMS = 3913,
    BASE = `http://localhost:${PORT}`,
    SECRET = crypto.randomBytes(32).toString('hex');
const key = (secret) => crypto.createHmac('sha256', secret).update('qalms-class-token-v1').digest('hex');
const token = (claims = {}, secret = SECRET) =>
    jwt.sign({ purpose: 'class', sid: 42, cid: 7, room: 'lms-v2-42-aaaa', uid: 1, utype: 'STUDENT', tv: 0, name: 'Student One', image: '', presenter: false, transcribe: true, exp: Math.floor(Date.now() / 1000) + 600, ...claims }, key(secret), { algorithm: 'HS256' });

let failed = 0,
    n = 0;
const check = (label, ok, got) => {
    n++;
    if (!ok) failed++;
    console.log(ok ? 'ok  ' : 'FAIL', label, ok ? '' : JSON.stringify(got ?? null).slice(0, 300));
};

/** The little of the socket.io protocol this check needs: connect, send an event, read its answer. */
function connect(auth, query = '') {
    return new Promise((done, fail) => {
        const ws = new WebSocket(`${BASE.replace('http', 'ws')}/socket.io/?EIO=4&transport=websocket${query}`);
        const waiting = new Map();
        let id = 0;
        const client = {
            ask: (event, data) =>
                new Promise((answer) => {
                    waiting.set(String(id), answer);
                    setTimeout(() => answer('no answer'), 8000).unref();
                    ws.send(`42${id++}${JSON.stringify([event, data])}`);
                }),
            close: () => ws.close(),
        };
        ws.onerror = () => fail(new Error('The connection failed.'));
        ws.onmessage = ({ data }) => {
            if (data.startsWith('0')) ws.send(`40${auth === undefined ? '' : JSON.stringify(auth)}`);
            else if (data === '2') ws.send('3');
            else if (data.startsWith('40') || data.startsWith('44')) done(Object.assign(client, { in: data.startsWith('40'), hello: data }));
            const ack = data.match(/^43(\d+)([^]*)$/);
            if (ack) waiting.get(ack[1])?.(JSON.parse(ack[2])[0]);
        };
    });
}

(async () => {
    const saved = [];
    const lms = http
        .createServer((req, res) => {
            let body = '';
            req.on('data', (c) => (body += c));
            req.on('end', () => {
                saved.push({ url: req.url, headers: req.headers, body });
                res.setHeader('Content-Type', 'application/json');
                res.end('{}');
            });
        })
        .listen(LMS);
    const env = { ...process.env, PORT, BEHIND_PROXY: 'true', CALLING_APP_API_SECRET: SECRET, LMS_API_URL: `http://localhost:${LMS}`, DASHBOARD_ORIGINS: 'https://dashboard.example', MEDIASOUP_ANNOUNCED_IP: '127.0.0.1', RTC_MIN_PORT: 41300, RTC_MAX_PORT: 41320 };
    const start = (more) => spawn(process.execPath, [path.join(__dirname, '../src/Server.js')], { env: { ...env, ...more } });
    const refuses = (label, more) =>
        new Promise((done) => {
            const p = start(more);
            const t = setTimeout(() => p.kill('SIGKILL'), 15000);
            p.on('exit', (code) => (clearTimeout(t), check(label, code > 0, code), done()));
        });
    let server;
    try {
        await Promise.all([
            refuses('no secret: does not start', { CALLING_APP_API_SECRET: '' }),
            refuses('a short secret: does not start', { CALLING_APP_API_SECRET: 'short-secret' }),
            refuses('an LMS address without https: does not start', { LMS_API_URL: 'http://lms.example' }),
            refuses('no dashboard address: does not start', { DASHBOARD_ORIGINS: '' }),
        ]);
        server = start();
        for (let i = 0; i < 60; i++) {
            if (await fetch(`${BASE}/join`).catch(() => null)) break;
            await new Promise((r) => setTimeout(r, 500));
        }
        const get = (url, options) => fetch(BASE + url, { redirect: 'manual', ...options });
        const past = Math.floor(Date.now() / 1000) - 60;

        // The page.
        check('no token', (await get('/join?room=lms-v2-42-aaaa&name=x&isPresenter=1')).status === 401);
        check('expired token', (await get(`/join?token=${token({ exp: past })}`)).status === 401);
        check('token signed with another secret', (await get(`/join?token=${token({}, 'x'.repeat(40))}`)).status === 401);
        check('a sign-in token is not a class token', (await get(`/join?token=${token({ purpose: undefined })}`)).status === 401);
        const page = await get(`/join?token=${token()}`), html = await page.text();
        check('a class token opens the page', page.status === 200 && html.includes('window.CLASS_APP='), page.status);
        check('only the dashboard may frame it', page.headers.get('content-security-policy') === 'frame-ancestors https://dashboard.example' && !page.headers.get('x-frame-options'), [...page.headers]);
        check('the address is not passed on', page.headers.get('referrer-policy') === 'no-referrer');
        check('the page is not stored', page.headers.get('cache-control') === 'no-store');
        for (const p of ['/login', '/newroom', '/lms-42', '/api/v1/docs', '/activeRooms', '/views/Room.html', '/privacy']) check(`closed: ${p}`, (await get(p)).status === 404);
        for (const p of ['/api/v1/meeting', '/api/v1/join', '/api/v1/token']) check(`closed: POST ${p}`, (await get(p, { method: 'POST' })).status === 404);
        check('the list of rooms needs the secret', [401, 403].includes((await get('/api/v1/meetings')).status));
        const config = await (await get('/config')).text();
        check('settings sent to the browser hold no secret', !config.includes(SECRET));

        // The connection.
        const bad = [await connect(), await connect({ token: 'x' }), await connect({ token: token({ exp: past }) }), await connect(undefined, `&token=${token()}`)];
        check('no connection without a class token', bad.every((c) => !c.in), bad.map((c) => c.hello));
        const teacher = await connect({ token: token({ uid: 9, utype: 'TEACHER', name: 'Teacher', presenter: true }) });
        const student = await connect({ token: token() });
        const other = await connect({ token: token({ sid: 43, room: 'lms-v2-43-bbbb', name: 'Other class' }) });
        check('class tokens connect', teacher.in && student.in && other.in);
        const me = (name, more) => ({ room_id: 'lms-v2-42-aaaa', peer_info: { peer_uuid: crypto.randomUUID(), peer_name: name, peer_presenter: true, peer_token: 'secret-token', peer_audio: true, peer_video: true, os_name: 'x', os_version: '1', browser_name: 'x', browser_version: '1', ...more } });
        check('the room is the token\'s room', (await teacher.ask('createRoom', { room_id: 'something-else' })).room_id === 'lms-v2-42-aaaa');
        await teacher.ask('join', me('Teacher'));
        const joined = await student.ask('join', me('Teacher'));
        const peers = new Map(JSON.parse(joined.peers || '[]')), infos = [...peers.values()].map((p) => p.peer_info);
        check('both are in the room', infos.length === 2, joined);
        const mine = infos.find((p) => p.peer_name === 'Student One');
        check('a student who claims to present does not', mine && mine.peer_presenter === false && infos.filter((p) => p.peer_presenter).length === 1, infos);
        check('a student cannot take the teacher\'s name', infos.filter((p) => p.peer_name === 'Teacher').length === 1, infos.map((p) => p.peer_name));
        check('no token is shared with the room', !joined.peers.includes('secret-token') && !joined.peers.includes('eyJ'));
        check('another class cannot enter this room', (await other.ask('join', me('Other'))).error === 'Room does not exist');
        await other.ask('createRoom', { room_id: 'lms-v2-42-aaaa' });
        const apart = await other.ask('join', me('Other'));
        check('and sees only its own', new Map(JSON.parse(apart.peers || '[]')).size === 1, apart);

        // Transcripts.
        const send = (t, body) => get('/api/v1/save-transcript', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(t ? { 'X-Class-Token': t } : {}) }, body: JSON.stringify(body) });
        const teach = token({ presenter: true, utype: 'TEACHER' }), text = { transcriptText: 'hello', lmsSessionId: 99, lmsApiUrl: 'http://localhost:1/steal', lmsToken: 'x'.repeat(40) };
        check('no transcript without a class token', (await send(null, text)).status === 401);
        check('nor from a student', (await send(token(), text)).status === 401);
        check('nor when transcription is off', (await send(token({ presenter: true, transcribe: false }), text)).status === 401);
        check('nothing was sent for those', saved.length === 0, saved.map((s) => s.url));
        check('the teacher\'s is saved', (await send(teach, text)).status === 200);
        const beacon = await get('/api/v1/save-transcript-beacon', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...text, token: teach }) });
        check('also when the page closes', beacon.status === 204, beacon.status);
        check('only to our LMS, for the token\'s class', saved.length === 2 && saved.every((s) => s.url === '/api/class-schedule/sessions/42/transcript' && s.headers['x-calling-secret'] === SECRET && s.headers['x-class-token'] === teach), saved.map((s) => s.url));
        check('a long lesson fits', (await send(teach, { transcriptText: 'ب'.repeat(390000) })).status === 200);
        await Promise.all([teacher.close(), student.close(), other.close()]);
    } catch (e) {
        failed++;
        console.error('FAIL', e);
    } finally {
        if (server) server.kill('SIGKILL');
        lms.close();
        lms.closeAllConnections();
        console.log(failed ? `${failed} of ${n} failed` : `all ${n} passed`);
        process.exit(failed ? 1 : 0);
    }
})();
