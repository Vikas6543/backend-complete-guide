import type { Request, RequestHandler } from 'express';
import { AppError } from '../http/errors.ts';
import type { AccessTokens, Auth } from './access-token.ts';
import { can, type Permission } from './permissions.ts';
import type { SessionService } from './session.service.ts';

declare global {
  // Express publishes its types this way so that applications can extend them.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express { interface Request { auth?: Auth } }
}

/** The signed-in user. Throws if the route forgot to authenticate. */
export function authOf(req: Request): Auth {
  if (!req.auth) throw new AppError('UNAUTHENTICATED', 'Please log in');
  return req.auth;
}

/**
 * Verifies the token and then the session. The session check costs a database
 * read, but logouts and role changes work at once. See Lesson 3 for the option
 * of checking the token only.
 */
export const authenticate = (tokens: AccessTokens, sessions: SessionService): RequestHandler => async (req, _res, next) => {
  const [scheme, token] = (req.get('authorization') ?? '').split(' ');
  if (scheme?.toLowerCase() !== 'bearer' || !token) throw new AppError('UNAUTHENTICATED', 'Please log in');
  const claims = await tokens.verify(token);
  const { user } = await sessions.validate(claims.sessionId);
  req.auth = { ...claims, role: user.role }; // the current role, not the one in the token
  next();
};

export const requirePermission = (permission: Permission): RequestHandler => (req, _res, next) => {
  if (!can(authOf(req).role, permission)) throw new AppError('FORBIDDEN', 'You are not allowed to do this');
  next();
};

/**
 * CSRF defence for routes that rely on a cookie. Browsers attach cookies
 * automatically, but they also state where a request came from.
 */
export const requireTrustedOrigin = (origins: readonly string[]): RequestHandler => (req, _res, next) => {
  const origin = req.get('origin');
  const site = req.get('sec-fetch-site');
  const trusted = origin === undefined ? site === undefined || site === 'same-origin' || site === 'none' : origins.includes(origin);
  if (!trusted) throw new AppError('FORBIDDEN', 'Request origin is not allowed');
  next();
};
