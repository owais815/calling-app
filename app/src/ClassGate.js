'use strict';

/**
 * The only pages and endpoints this server answers. MiroTalk brings many more
 * (landing page, open rooms, login, API docs, RTMP): the LMS uses none of them,
 * and each would be another way into a children's class.
 */
const fs = require('fs');
const path = require('path');
const classToken = require('./ClassToken');

const ROOM_PAGE = path.join(__dirname, '../../', 'public/views/Room.html');
const OPEN = new Set(['GET /config', 'GET /brand', 'GET /api/v1/meetings', 'POST /api/v1/save-transcript', 'POST /api/v1/save-transcript-beacon']);
const ASSETS = /^\/(css|js|sfu|images|svg|sounds|fonts|vendor)\/|^\/(favicon\.ico|robots\.txt)$/;

const list = (value) => String(value || '').split(',').map((v) => v.trim()).filter(Boolean);
const origin = (value) => {
    const url = new URL(value);
    if (url.protocol !== 'https:' && url.hostname !== 'localhost') throw new Error('not https');
    return url.origin;
};

/** Refuses to start with a missing, short or published secret, or without its own addresses. */
function settings(env = process.env) {
    const secret = env.CALLING_APP_API_SECRET || '';
    const problems = [];
    if (secret.length < 32) problems.push('CALLING_APP_API_SECRET must be set, with at least 32 characters');
    let lms = '',
        frames = [];
    try {
        lms = origin(env.LMS_API_URL);
    } catch {
        problems.push('LMS_API_URL must be the https address of the LMS backend');
    }
    try {
        frames = list(env.DASHBOARD_ORIGINS).map(origin);
    } catch {
        frames = [];
    }
    if (!frames.length) problems.push('DASHBOARD_ORIGINS must list the dashboard addresses that may show a class');
    if (problems.length) throw new Error(`Calling app settings: ${problems.join('; ')}.`);
    return { lms, frames };
}

const message = (title, text) =>
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><body style="font:16px system-ui;display:grid;place-content:center;min-height:90vh;text-align:center"><h1 style="font-size:22px">${title}</h1><p>${text}</p></body></html>`;

function gate({ lms, frames }) {
    // Known to the page before its scripts run; "<" is escaped so it cannot end the script element.
    const setup = `<script>window.CLASS_APP=${JSON.stringify({ lmsApiUrl: lms, frames }).replace(/</g, '\\u003c')}</script>`;
    return (req, res, next) => {
        res.set({
            // Scripts come from this server only (public/vendor); the page still has inline handlers of its own.
            'Content-Security-Policy': `frame-ancestors ${frames.join(' ')}; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'`,
            'Referrer-Policy': 'no-referrer', // the address holds the class token
            'X-Content-Type-Options': 'nosniff',
        });
        const route = req.path.length > 1 ? req.path.replace(/\/+$/, '') : req.path;
        if (req.method === 'GET' && route === '/join') {
            res.set('Cache-Control', 'no-store');
            if (!classToken.read(req.query.token)) {
                return res.status(401).send(message('This class link is not valid', 'Please open the class again from your QALMS portal.'));
            }
            return res.type('html').send(fs.readFileSync(ROOM_PAGE, 'utf8').replace('<head>', `<head>${setup}`));
        }
        if (req.method === 'GET' && route === '/') {
            return res.send(message('You have left the class', 'You can close this window.'));
        }
        if (OPEN.has(`${req.method} ${route}`) || (req.method === 'GET' && ASSETS.test(req.path))) return next();
        return res.status(404).send(message('Page not found', ''));
    };
}

/** Every connection carries a class token; the room is the token's room. */
function socketGate(socket, next) {
    const claims = classToken.read(socket.handshake.auth && socket.handshake.auth.token);
    if (!claims) return next(new Error('unauthorized'));
    socket.claims = claims;
    socket.room_id = claims.room;
    next();
}

module.exports = { settings, gate, socketGate };
