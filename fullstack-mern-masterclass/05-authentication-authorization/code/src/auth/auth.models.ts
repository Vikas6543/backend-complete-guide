import { Schema, type Connection, type Model } from 'mongoose';
import { ROLES, type Role } from './permissions.ts';

const strict = { versionKey: false, strict: 'throw' } as const;
const text = { type: String, required: true } as const;
const date = { type: Date, required: true } as const;

export interface UserDoc {
  _id: string;
  email: string;                 // normalised, and always proven to belong to the user
  name: string;
  role: Role;
  passwordHash: string | null;   // null for accounts that only use Google
  googleId?: string;
  /** Raising this number ends every session of the user at once. */
  authVersion: number;
  disabledAt: Date | null;
  mfa: { secret: string; enabled: boolean; lastStep: number; recoveryHashes: string[] } | null;
  createdAt: Date;
}
const userSchema = new Schema<UserDoc>({
  _id: text, email: text, name: text,
  role: { type: String, enum: [...ROLES], required: true },
  passwordHash: { type: String, default: null },
  googleId: String,
  authVersion: { type: Number, default: 0 },
  disabledAt: { type: Date, default: null },
  mfa: { type: new Schema({ secret: text, enabled: Boolean, lastStep: Number, recoveryHashes: [String] }, { _id: false }), default: null },
  createdAt: date,
}, strict);
userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ googleId: 1 }, { unique: true, partialFilterExpression: { googleId: { $type: 'string' } } });

/** One signed-in device. */
export interface SessionDoc {
  _id: string; userId: string; authVersion: number; userAgent: string; ip: string;
  createdAt: Date; lastUsedAt: Date; expiresAt: Date; revokedAt: Date | null;
}
const sessionSchema = new Schema<SessionDoc>({
  _id: text, userId: text, authVersion: { type: Number, required: true }, userAgent: { type: String, default: '' }, ip: { type: String, default: '' },
  createdAt: date, lastUsedAt: date, expiresAt: date, revokedAt: { type: Date, default: null },
}, strict);
sessionSchema.index({ userId: 1, lastUsedAt: -1 });
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

/** Used tokens are kept until they expire. That is how reuse is noticed. */
export interface RefreshTokenDoc { _id: string; sessionId: string; expiresAt: Date; usedAt: Date | null }
const refreshTokenSchema = new Schema<RefreshTokenDoc>({
  _id: text, sessionId: text, expiresAt: date, usedAt: { type: Date, default: null },
}, strict);
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export interface PendingDoc {
  _id: string;                   // registration id, or the hash of a link or challenge token
  purpose: 'register' | 'reset' | 'mfa';
  userId?: string;
  registration?: { email: string; name: string; passwordHash: string; codeHash: string };
  attemptsLeft: number;
  expiresAt: Date;
}
const pendingSchema = new Schema<PendingDoc>({
  _id: text, purpose: { type: String, enum: ['register', 'reset', 'mfa'], required: true }, userId: String,
  registration: new Schema({ email: text, name: text, passwordHash: text, codeHash: text }, { _id: false }),
  attemptsLeft: { type: Number, required: true }, expiresAt: date,
}, strict);
pendingSchema.index({ userId: 1, purpose: 1 });
pendingSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export interface ThrottleDoc { _id: string; count: number; expiresAt: Date }
const throttleSchema = new Schema<ThrottleDoc>({ _id: text, count: { type: Number, default: 0 }, expiresAt: date }, strict);
throttleSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export interface AuthEventDoc { type: string; userId: string | null; ip: string; userAgent: string; at: Date }
const eventSchema = new Schema<AuthEventDoc>({
  type: text, userId: { type: String, default: null }, ip: { type: String, default: '' }, userAgent: { type: String, default: '' }, at: date,
}, strict);
eventSchema.index({ userId: 1, at: -1 });
eventSchema.index({ at: 1 }, { expireAfterSeconds: 365 * 24 * 3600 });

export interface AuthModels {
  users: Model<UserDoc>; sessions: Model<SessionDoc>; refreshTokens: Model<RefreshTokenDoc>;
  pending: Model<PendingDoc>; throttles: Model<ThrottleDoc>; events: Model<AuthEventDoc>;
}
export const defineAuthModels = (db: Connection): AuthModels => ({
  users: db.model<UserDoc>('User', userSchema),
  sessions: db.model<SessionDoc>('Session', sessionSchema),
  refreshTokens: db.model<RefreshTokenDoc>('RefreshToken', refreshTokenSchema),
  pending: db.model<PendingDoc>('PendingAuth', pendingSchema),
  throttles: db.model<ThrottleDoc>('AuthThrottle', throttleSchema),
  events: db.model<AuthEventDoc>('AuthEvent', eventSchema),
});
