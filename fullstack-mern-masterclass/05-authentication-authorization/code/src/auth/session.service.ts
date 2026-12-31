import { randomUUID } from 'node:crypto';
import { AppError } from '../http/errors.ts';
import type { Audit, Client } from './audit.ts';
import { type AccessTokens, type Auth } from './access-token.ts';
import type { AuthModels, SessionDoc, UserDoc } from './auth.models.ts';
import { hashToken, newToken } from './crypto.ts';

const DAY = 24 * 3600 * 1000;
const SESSION_MS = 30 * DAY;        // log in again after this, whatever happens
const REFRESH_IDLE_MS = 7 * DAY;    // or after this long without use
const RACE_MS = 10_000;

export interface Tokens { accessToken: string; refreshToken: string; refreshExpiresAt: Date }
const unauthenticated = () => new AppError('UNAUTHENTICATED', 'Please log in again');

export class SessionService {
  readonly #m: AuthModels;
  readonly #access: AccessTokens;
  readonly #audit: Audit;
  constructor(models: AuthModels, access: AccessTokens, audit: Audit) {
    this.#m = models;
    this.#access = access;
    this.#audit = audit;
  }

  async start(user: UserDoc, client: Client): Promise<Tokens> {
    const now = new Date();
    const session: SessionDoc = {
      _id: randomUUID(), userId: user._id, authVersion: user.authVersion, ip: client.ip, userAgent: client.userAgent,
      createdAt: now, lastUsedAt: now, expiresAt: new Date(now.getTime() + SESSION_MS), revokedAt: null,
    };
    await this.#m.sessions.create(session);
    await this.#audit('login', user._id, client);
    return this.#issue(user, session);
  }

  /** Each refresh token works once. Seeing one again means that somebody copied it. */
  async refresh(token: string, client: Client): Promise<Tokens> {
    const now = new Date();
    const _id = hashToken(token);
    const claimed = await this.#m.refreshTokens.findOneAndUpdate(
      { _id, usedAt: null, expiresAt: { $gt: now } }, { $set: { usedAt: now } },
    ).lean();
    if (!claimed) {
      const old = await this.#m.refreshTokens.findById(_id).lean();
      if (!old?.usedAt) throw unauthenticated(); // unknown or expired
      // Two browser tabs can refresh at the same moment. The other one has
      // already received the new cookie, so ask this one to try again. No
      // token is given out, so a thief gains nothing from this window.
      if (now.getTime() - old.usedAt.getTime() < RACE_MS) throw new AppError('CONFLICT', 'Already refreshed, try again');
      const session = await this.#m.sessions.findOneAndUpdate({ _id: old.sessionId, revokedAt: null }, { $set: { revokedAt: now } }).lean();
      if (session) await this.#audit('refresh_token_reuse', session.userId, client);
      throw unauthenticated();
    }
    const { user, session } = await this.validate(claimed.sessionId);
    await this.#m.sessions.updateOne({ _id: session._id }, { $set: { lastUsedAt: now, ip: client.ip, userAgent: client.userAgent } });
    return this.#issue(user, session);
  }

  /** Checks the database, so revoked sessions and changed roles take effect now. */
  async validate(sessionId: string): Promise<{ user: UserDoc; session: SessionDoc }> {
    const session = await this.#m.sessions.findById(sessionId).lean();
    if (!session || session.revokedAt || session.expiresAt <= new Date()) throw unauthenticated();
    const user = await this.#m.users.findById(session.userId).lean();
    if (!user || user.disabledAt || user.authVersion !== session.authVersion) throw unauthenticated();
    return { user, session };
  }

  async endByRefreshToken(token: string): Promise<void> {
    const found = await this.#m.refreshTokens.findById(hashToken(token)).lean();
    if (found) await this.#m.sessions.updateOne({ _id: found.sessionId, revokedAt: null }, { $set: { revokedAt: new Date() } });
  }
  async list(auth: Auth) {
    const user = await this.#m.users.findById(auth.userId).lean();
    const sessions = await this.#m.sessions.find({ userId: auth.userId, authVersion: user?.authVersion ?? -1, revokedAt: null, expiresAt: { $gt: new Date() } })
      .sort({ lastUsedAt: -1 }).limit(100).lean();
    return sessions.map((s) => ({ id: s._id, current: s._id === auth.sessionId, userAgent: s.userAgent, ip: s.ip, createdAt: s.createdAt, lastUsedAt: s.lastUsedAt }));
  }
  async revoke(userId: string, sessionId: string): Promise<void> {
    // userId is in the filter, so nobody can end another person's session.
    const { matchedCount } = await this.#m.sessions.updateOne({ _id: sessionId, userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
    if (matchedCount === 0) throw new AppError('NOT_FOUND', 'Session does not exist');
  }
  async revokeAll(userId: string): Promise<void> {
    await this.#m.users.updateOne({ _id: userId }, { $inc: { authVersion: 1 } });
  }

  async #issue(user: UserDoc, session: SessionDoc): Promise<Tokens> {
    const refreshToken = newToken();
    const refreshExpiresAt = new Date(Math.min(Date.now() + REFRESH_IDLE_MS, session.expiresAt.getTime()));
    await this.#m.refreshTokens.create({ _id: hashToken(refreshToken), sessionId: session._id, expiresAt: refreshExpiresAt, usedAt: null });
    return { accessToken: await this.#access.sign({ userId: user._id, sessionId: session._id, role: user.role }), refreshToken, refreshExpiresAt };
  }
}
