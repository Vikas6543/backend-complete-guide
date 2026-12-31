// npm run ex src/examples/03-server-sessions.ts
// Classic session login, small enough to read in one go. Use a maintained
// library and a shared store (Redis, Module 7) in a real application.
import { randomBytes } from 'node:crypto';
import cookieParser from 'cookie-parser';
import express, { type Request } from 'express';
import request from 'supertest';

const sessions = new Map<string, { user: string | null; expires: number }>();
const app = express().use(express.json(), cookieParser());
const create = (user: string | null) => {
  const id = randomBytes(32).toString('base64url');
  sessions.set(id, { user, expires: Date.now() + 3600_000 });
  return id;
};
const sid = (req: Request) => (req.cookies as Record<string, string | undefined>)['sid'] ?? '';
const options = { httpOnly: true, sameSite: 'lax', secure: true, path: '/' } as const;

app.get('/', (_req, res) => { res.cookie('sid', create(null), options).send('visitor session'); });
app.post('/login', (req, res) => {
  // Always a NEW id. Keeping the old one allows session fixation: an attacker
  // plants an id in your browser and waits until you log in with it.
  sessions.delete(sid(req));
  res.cookie('sid', create('asha'), options).send('logged in');
});
app.get('/me', (req, res) => {
  const s = sessions.get(sid(req));
  if (!s?.user || s.expires < Date.now()) return void res.status(401).send('log in');
  res.send(s.user);
});
app.post('/logout', (req, res) => { sessions.delete(sid(req)); res.clearCookie('sid', options).send('bye'); });

const cookie = (r: request.Response) => String(r.headers['set-cookie']).split(';')[0] as string;
const visitor = cookie(await request(app).get('/'));
const user = cookie(await request(app).post('/login').set('cookie', visitor));
const me = async (c: string) => (await request(app).get('/me').set('cookie', c)).status;
console.log('new id after login:', visitor !== user);
console.log('old id:', await me(visitor), '| new id:', await me(user));
await request(app).post('/logout').set('cookie', user);
console.log('after logout, the same cookie:', await me(user));
