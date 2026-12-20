import { randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import argon2 from 'argon2';
import express from 'express';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { sendError } from '../http.js';

const cookieName = 'meditrack.sid';
const loginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(254),
  password: z.string().min(1).max(128),
});

export function requireUser(req, res, next) {
  if (req.session.user) return next();
  return sendError(res, 401, 'SIGN_IN_REQUIRED', 'Sign in to access your documents.');
}

export function requireSameOriginRequest(req, res, next) {
  if (req.get('X-MediTrack-Request') === '1') return next();
  return sendError(res, 403, 'REQUEST_FORBIDDEN', 'Open the app and try again.');
}

export async function createAuth(db, client, { secret, secure }) {
  const router = express.Router();
  const cookie = { httpOnly: true, secure, sameSite: 'lax', path: '/api/v1' };
  const unknownUserHash = await argon2.hash(randomBytes(32));
  const sessions = session({
    name: cookieName,
    secret,
    store: MongoStore.create({ client, dbName: db.databaseName }),
    resave: false,
    saveUninitialized: false,
    cookie: { ...cookie, maxAge: 8 * 60 * 60 * 1000 },
  });
  const loginLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 12,
    skipSuccessfulRequests: true,
    handler: (_req, res) => sendError(res, 429, 'LOGIN_LIMIT', 'Too many sign-in attempts. Try again later.'),
  });

  router.post('/login', requireSameOriginRequest, loginLimit, express.json({ limit: '4kb' }), async (req, res) => {
    const input = loginSchema.safeParse(req.body);
    if (!input.success) return sendError(res, 400, 'INVALID_LOGIN', 'Enter a username and password.');

    const { username, password } = input.data;
    const account = await db.collection('users').findOne({ $or: [{ username }, { email: username }] });
    const validPassword = await argon2.verify(account?.passwordHash ?? unknownUserHash, password);
    if (!account || !validPassword) return sendError(res, 401, 'INVALID_LOGIN', 'Incorrect username or password.');

    await promisify(req.session.regenerate.bind(req.session))();
    const user = { id: account._id.toString(), username: account.username };
    req.session.user = user;
    await promisify(req.session.save.bind(req.session))();
    res.json({ success: true, data: { user } });
  });

  router.get('/me', requireUser, (req, res) => {
    res.json({ success: true, data: { user: req.session.user } });
  });

  router.post('/logout', requireSameOriginRequest, async (req, res) => {
    await promisify(req.session.destroy.bind(req.session))();
    res.clearCookie(cookieName, cookie).status(204).end();
  });

  return { sessions, auth: router };
}
