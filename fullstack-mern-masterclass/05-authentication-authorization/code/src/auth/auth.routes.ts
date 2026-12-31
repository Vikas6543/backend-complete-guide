import { Router, type CookieOptions, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import type { Config } from '../config.ts';
import { AppError } from '../http/errors.ts';
import { route } from '../http/route.ts';
import { ACCESS_TOKEN_SECONDS } from './access-token.ts';
import type { Client } from './audit.ts';
import { authOf } from './auth.middleware.ts';
import type { AuthService, LoginResult } from './auth.service.ts';
import type { UserDoc } from './auth.models.ts';
import { safeEqual } from './crypto.ts';
import { FlowSchema, type GoogleLogin } from './google.ts';
import type { SessionService, Tokens } from './session.service.ts';

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
const newPassword = z.string().min(12).max(128); // the maximum limits hashing work
const password = z.string().min(1).max(128);
const code = z.string().trim().regex(/^(\d{6}|[\w-]{16})$/);
const Register = z.strictObject({ email, name: z.string().trim().min(1).max(100), password: newPassword });
const Confirm = z.strictObject({ registrationId: z.uuid(), code: z.string().trim().regex(/^\d{6}$/) });
const token = z.string().min(20).max(100);

const publicUser = (u: UserDoc) => ({ id: u._id, email: u.email, name: u.name, role: u.role, mfaEnabled: u.mfa?.enabled ?? false });
export const clientOf = (req: Request): Client => ({ ip: req.ip ?? '', userAgent: (req.get('user-agent') ?? '').slice(0, 300) });

export interface AuthRouteDeps {
  config: Config; auth: AuthService; sessions: SessionService; google: GoogleLogin | null;
  requireAuth: RequestHandler; trustedOrigin: RequestHandler;
}
export function authRoutes({ config, auth, sessions, google, requireAuth, trustedOrigin }: AuthRouteDeps): Router {
  const router = Router();
  const secure = new URL(config.APP_URL).protocol === 'https:';
  const REFRESH = secure ? '__Secure-refresh' : 'refresh'; // the prefix makes browsers insist on Secure
  const FLOW = secure ? '__Secure-oauth' : 'oauth';
  const cookie: CookieOptions = { httpOnly: true, secure, sameSite: 'strict', path: '/v1/auth' };
  // Google sends the browser back from another site, so this one must be Lax.
  const flowCookie: CookieOptions = { httpOnly: true, secure, sameSite: 'lax', path: '/v1/auth/google' };

  const setRefresh = (res: Response, t: Tokens) => res.cookie(REFRESH, t.refreshToken, { ...cookie, expires: t.refreshExpiresAt });
  const reply = (res: Response, result: LoginResult) => {
    if (result.kind === 'mfa') return void res.json({ data: { mfaRequired: true, challenge: result.challenge } });
    setRefresh(res, result.tokens);
    res.json({ data: { accessToken: result.tokens.accessToken, expiresIn: ACCESS_TOKEN_SECONDS, user: publicUser(result.user) } });
  };
  const refreshCookie = (req: Request): string | undefined => {
    const value: unknown = (req.cookies as Record<string, unknown>)[REFRESH];
    return typeof value === 'string' ? value : undefined;
  };
  router.use((_req, res, next) => { res.set('cache-control', 'no-store'); next(); });

  router.post('/register', route({ body: Register }, async ({ body }, _req, res) => {
    res.status(202).json({ data: await auth.register(body) });
  }));
  router.post('/register/confirm', trustedOrigin, route({ body: Confirm }, async ({ body }, req, res) => {
    reply(res, await auth.confirmRegistration(body.registrationId, body.code, clientOf(req)));
  }));
  router.post('/login', trustedOrigin, route({ body: z.strictObject({ email, password }) }, async ({ body }, req, res) => {
    reply(res, await auth.login(body, clientOf(req)));
  }));
  router.post('/login/mfa', trustedOrigin, route({ body: z.strictObject({ challenge: token, code }) }, async ({ body }, req, res) => {
    reply(res, await auth.completeMfa(body.challenge, body.code, clientOf(req)));
  }));
  router.post('/refresh', trustedOrigin, async (req, res) => {
    const current = refreshCookie(req);
    if (!current) throw new AppError('UNAUTHENTICATED', 'Please log in');
    const tokens = await sessions.refresh(current, clientOf(req));
    setRefresh(res, tokens);
    res.json({ data: { accessToken: tokens.accessToken, expiresIn: ACCESS_TOKEN_SECONDS } });
  });
  router.post('/logout', trustedOrigin, async (req, res) => {
    const current = refreshCookie(req);
    if (current) await sessions.endByRefreshToken(current);
    res.clearCookie(REFRESH, cookie).status(204).end();
  });

  router.post('/password/forgot', route({ body: z.strictObject({ email }) }, async ({ body }, _req, res) => {
    await auth.forgotPassword(body.email);
    res.status(202).json({ data: { message: 'If this email has an account, a link is on its way' } });
  }));
  router.post('/password/reset', route({ body: z.strictObject({ token, password: newPassword }) }, async ({ body }, req, res) => {
    await auth.resetPassword(body.token, body.password, clientOf(req));
    res.status(204).end();
  }));

  if (google) {
    router.get('/google', (_req, res) => {
      const { url, flow } = google.start();
      res.cookie(FLOW, JSON.stringify(flow), { ...flowCookie, maxAge: 10 * 60_000 }).redirect(url);
    });
    router.get('/google/callback', route({ query: z.object({ code: z.string().max(2_000), state: z.string().max(200) }) }, async ({ query }, req, res) => {
      res.clearCookie(FLOW, flowCookie);
      const flow = FlowSchema.safeParse(parseJson((req.cookies as Record<string, unknown>)[FLOW]));
      if (!flow.success || !safeEqual(flow.data.state, query.state)) throw new AppError('UNAUTHENTICATED', 'Google login expired. Please try again.');
      const result = await auth.loginWithGoogle(await google.finish(query.code, flow.data), clientOf(req));
      if (result.kind === 'mfa') return res.redirect(`${config.APP_URL}/login/mfa#challenge=${result.challenge}`);
      setRefresh(res, result.tokens);
      res.redirect(`${config.APP_URL}/`); // the app then calls /refresh; no token goes in a URL
    }));
  }

  // Everything below needs a signed-in user.
  router.use(requireAuth);
  router.get('/sessions', async (req, res) => { res.json({ data: await sessions.list(authOf(req)) }); });
  router.delete('/sessions/:id', route({ params: z.strictObject({ id: z.uuid() }) }, async ({ params }, req, res) => {
    await sessions.revoke(authOf(req).userId, params.id);
    res.status(204).end();
  }));
  router.post('/logout-all', async (req, res) => {
    await sessions.revokeAll(authOf(req).userId);
    res.clearCookie(REFRESH, cookie).status(204).end();
  });
  router.post('/password/change', route({ body: z.strictObject({ currentPassword: password, newPassword }) }, async ({ body }, req, res) => {
    await auth.changePassword(authOf(req), body.currentPassword, body.newPassword, clientOf(req));
    res.status(204).end();
  }));
  router.post('/mfa/setup', route({ body: z.strictObject({ password }) }, async ({ body }, req, res) => {
    res.json({ data: await auth.setupMfa(authOf(req), body.password) });
  }));
  router.post('/mfa/enable', route({ body: z.strictObject({ code }) }, async ({ body }, req, res) => {
    res.json({ data: await auth.enableMfa(authOf(req), body.code, clientOf(req)) });
  }));
  router.post('/mfa/disable', route({ body: z.strictObject({ password, code }) }, async ({ body }, req, res) => {
    await auth.disableMfa(authOf(req), body.password, body.code, clientOf(req));
    res.status(204).end();
  }));
  return router;
}

function parseJson(value: unknown): unknown {
  try { return typeof value === 'string' ? JSON.parse(value) : undefined; } catch { return undefined; }
}
