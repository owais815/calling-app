'use strict';

/**
 * Class tokens, issued by the LMS backend (utils/classToken.js there). One token
 * is for one person in one class and is the only way into a room: it names the
 * room, the person, their photo and whether they present. Nothing of that is
 * ever taken from the URL or from the browser.
 *
 * The key is derived from the secret both servers share: change both together.
 */
const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const key = () =>
    crypto.createHmac('sha256', String(process.env.CALLING_APP_API_SECRET)).update('qalms-class-token-v1').digest('hex');

/** The claims, or null for anything that is not a valid class token. */
function read(token) {
    try {
        const c = jwt.verify(String(token || ''), key(), { algorithms: ['HS256'] });
        return c.purpose === 'class' && c.room && c.sid && c.uid ? c : null;
    } catch {
        return null;
    }
}

module.exports = { read };
