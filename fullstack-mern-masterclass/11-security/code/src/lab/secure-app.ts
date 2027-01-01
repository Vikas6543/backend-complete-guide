import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import express, { type ErrorRequestHandler, type Express, type Request, type RequestHandler } from 'express';
import helmet from 'helmet';
import type { Db } from 'mongodb';
import { z } from 'zod';
import type { AuditLog } from '../audit/audit-log.ts';
import { html, safeLink } from '../input/html.ts';
import { resolveInside, safeReturnPath } from '../input/paths.ts';
import { redact } from '../logging/redact.ts';
import { BlockedUrlError, safeFetch } from '../network/safe-fetch.ts';
import { hash, matches, type Order, type Review, type User } from './data.ts';

class HttpProblem extends Error { readonly status: number; constructor(status: number) { super(`HTTP ${status}`); this.status = status; } }
const Id = z.string().regex(/^[\w-]{1,40}$/);
const Login = z.strictObject({ email: z.string().max(254), password: z.string().max(128) }); // a string, not { $ne: null }
const Profile = z.strictObject({ name: z.string().trim().min(1).max(100) });                  // no role, no email
const NewReview = z.strictObject({ productId: Id, text: z.string().trim().min(1).max(2_000), link: z.string().max(500) });
const UNKNOWN_USER = hash(randomBytes(16).toString('hex'));

export interface SecureOptions { db: Db; folder: string; ownOrigin: () => string; audit: AuditLog; log: (entry: unknown) => void }

export function createSecureApp({ db, folder, ownOrigin, audit, log }: SecureOptions): Express {
  const app = express();
  const users = db.collection<User>('users');
  const sessions = new Map<string, { userId: string; until: number }>(); // in production: Modules 5 and 7
  const attempts = new Map<string, { count: number; until: number }>();

  app.disable('x-powered-by');
  app.use((_req, res, next) => { res.locals['nonce'] = randomBytes(16).toString('base64'); next(); });
  app.use(helmet({
    contentSecurityPolicy: { useDefaults: false, directives: {
      defaultSrc: ["'none'"], // nothing is allowed unless it is listed
      scriptSrc: [(_req, res) => `'nonce-${(res as express.Response).locals['nonce']}'`],
      styleSrc: ["'self'"], imgSrc: ["'self'"], connectSrc: ["'self'"],
      formAction: ["'self'"], baseUri: ["'none'"], frameAncestors: ["'none'"],
    } },
  }));
  app.use(express.json({ limit: '20kb' })); // no forms: other websites cannot send JSON without asking first

  // CSRF: a browser always says where a changing request comes from.
  const sameOrigin: RequestHandler = (req, _res, next) => next(['GET', 'HEAD'].includes(req.method) || req.get('origin') === ownOrigin() ? undefined : new HttpProblem(403));
  app.use(sameOrigin);

  const note = (req: Request, who: string, action: string, target: string, result: 'ok' | 'denied') => audit.add({ at: new Date().toISOString(), who, action, target, result, ip: req.ip ?? '' });
  const userId = (req: Request): string => {
    const session = sessions.get(/(?:^|; )__Host-sid=([\w-]{43})(?:;|$)/.exec(req.headers.cookie ?? '')?.[1] ?? '');
    if (!session || session.until < Date.now()) throw new HttpProblem(401);
    return session.userId;
  };

  app.post('/login', async (req, res) => {
    const { email, password } = Login.parse(req.body);
    const now = Date.now();
    const entry = attempts.get(email);
    const attempt = entry && entry.until > now ? entry : { count: 0, until: now + 15 * 60_000 };
    attempts.set(email, attempt);
    if (++attempt.count > 10) throw new HttpProblem(429); // counted before checking
    const user = await users.findOne({ email });
    const ok = matches(password, user?.password ?? UNKNOWN_USER); // the same work for unknown addresses
    note(req, user?._id ?? 'unknown', 'login', 'session', user && ok ? 'ok' : 'denied');
    if (!user || !ok) throw new HttpProblem(401);
    attempts.delete(email);
    const sid = randomBytes(32).toString('base64url');
    sessions.set(sid, { userId: user._id, until: now + 3600_000 });
    res.setHeader('set-cookie', `__Host-sid=${sid}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=3600`);
    res.json({ id: user._id, name: user.name }); // chosen fields only
  });
  app.get('/orders/:id', async (req, res) => {
    const who = userId(req);
    const order = await db.collection<Order>('orders').findOne({ _id: Id.parse(req.params.id), userId: who }); // the owner is part of the query
    if (!order) { note(req, who, 'read', `order/${req.params.id}`, 'denied'); throw new HttpProblem(404); }
    res.json(order);
  });
  app.patch('/me', async (req, res) => {
    const who = userId(req);
    const user = await users.findOneAndUpdate({ _id: who }, { $set: Profile.parse(req.body) }, { returnDocument: 'after', projection: { name: 1 } });
    res.json(user);
  });
  app.post('/me/email', async (req, res) => {
    const who = userId(req);
    const { email, password } = Login.parse(req.body); // important changes need the password again
    const user = await users.findOne({ _id: who });
    if (!user || !matches(password, user.password)) { note(req, who, 'change-email', who, 'denied'); throw new HttpProblem(403); }
    await users.updateOne({ _id: who }, { $set: { email } }); // really: confirm the new address first (Module 5)
    note(req, who, 'change-email', who, 'ok');
    res.status(204).end();
  });
  app.post('/reviews', async (req, res) => {
    const author = (await users.findOne({ _id: userId(req) }))!.name;
    await db.collection<Review>('reviews').insertOne({ ...NewReview.parse(req.body), author });
    res.status(201).end();
  });
  app.get('/products/:id', async (req, res) => {
    const reviews = await db.collection<Review>('reviews').find({ productId: Id.parse(req.params.id) }).limit(50).toArray();
    res.type('html').send(html`<h1>Keyboard</h1>${reviews.map((r) => html`<p>${r.text} <a rel="nofollow ugc" href="${safeLink(r.link)}">${r.author}</a></p>`)}`.text);
  });
  app.get('/invoices/:name', async (req, res) => {
    userId(req);
    const file = await resolveInside(path.join(folder, 'invoices'), req.params.name);
    if (!file) throw new HttpProblem(404);
    res.type('text/plain').attachment('invoice.txt').send(await readFile(file, 'utf8'));
  });
  app.post('/import-image', async (req, res) => {
    userId(req);
    const image = await safeFetch(z.strictObject({ url: z.string().max(2_000) }).parse(req.body).url, { maxBytes: 2_000_000 });
    if (image.status !== 200 || !/^image\/(png|jpeg|webp)$/.test(image.type)) throw new HttpProblem(422);
    res.status(201).json({ bytes: image.body.length }); // the content itself is not returned
  });
  app.get('/continue', (req, res) => { res.redirect(safeReturnPath(req.query['to'])); });

  const errors: ErrorRequestHandler = (error: unknown, req, res, _next) => {
    const status = error instanceof HttpProblem ? error.status : error instanceof z.ZodError || error instanceof BlockedUrlError || error instanceof SyntaxError ? 400 : 500;
    if (status === 500) log(redact({ path: req.path, error })); // details for us, not for the visitor
    res.status(status).json({ error: { code: status } });
  };
  app.use(errors);
  return app;
}
