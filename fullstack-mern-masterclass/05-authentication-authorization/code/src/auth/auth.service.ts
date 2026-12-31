import { randomUUID } from 'node:crypto';
import type { Logger } from 'pino';
import { AppError } from '../http/errors.ts';
import { isDuplicateKey } from '../products/mongo-product.repository.ts';
import type { Audit, Client } from './audit.ts';
import type { Auth } from './access-token.ts';
import type { AuthModels, UserDoc } from './auth.models.ts';
import { hashToken, newOtp, newToken, safeEqual, type DataProtector } from './crypto.ts';
import type { GoogleProfile } from './google.ts';
import type { Mail, Mailer } from './mailer.ts';
import { hashPassword, needsRehash, passwordProblem, verifyPassword } from './passwords.ts';
import type { SessionService, Tokens } from './session.service.ts';
import { matchTotp, newTotpSecret, totpUri } from './totp.ts';

const MINUTE = 60_000;
export type LoginResult = { kind: 'session'; user: UserDoc; tokens: Tokens } | { kind: 'mfa'; challenge: string };

export interface AuthDeps {
  models: AuthModels; sessions: SessionService; protector: DataProtector; mailer: Mailer; audit: Audit; logger: Logger; appUrl: string;
}
const inMinutes = (n: number) => new Date(Date.now() + n * MINUTE);
const badCode = () => new AppError('VALIDATION', 'The code is wrong or has expired');
const badLogin = () => new AppError('UNAUTHENTICATED', 'Email or password is incorrect');

export class AuthService {
  readonly #d: AuthDeps;
  constructor(deps: AuthDeps) { this.#d = deps; }

  // --- Registration ---

  /** Always gives the same answer, so nobody can test which emails have accounts. */
  async register(input: { email: string; name: string; password: string }): Promise<{ registrationId: string }> {
    this.#checkPassword(input.password, input.email);
    const { pending, users } = this.#d.models;
    const registrationId = randomUUID();
    const passwordHash = await hashPassword(input.password); // before the check, for equal timing
    if (!(await this.#allow('mail', input.email, 5, 60))) return { registrationId };

    if (await users.exists({ email: input.email })) {
      this.#mail({ to: input.email, subject: 'You already have an account', text: `Someone tried to register with this address. Log in or reset your password: ${this.#d.appUrl}/login` });
      return { registrationId };
    }
    const code = newOtp();
    // The code belongs to this registration only. If it were stored per email, an
    // attacker could register the same address with their own password, and the
    // real owner would then confirm it for them.
    await pending.create({
      _id: registrationId, purpose: 'register', attemptsLeft: 5, expiresAt: inMinutes(15),
      registration: { email: input.email, name: input.name, passwordHash, codeHash: this.#d.protector.hashCode(registrationId, code) },
    });
    this.#mail({ to: input.email, subject: 'Your confirmation code', text: `Your code is ${code}. It expires in 15 minutes.` });
    return { registrationId };
  }

  async confirmRegistration(registrationId: string, code: string, client: Client): Promise<LoginResult> {
    const { pending, users } = this.#d.models;
    const attempt = await this.#useAttempt(registrationId, 'register');
    const registration = attempt?.registration;
    if (!registration || !safeEqual(registration.codeHash, this.#d.protector.hashCode(registrationId, code))) throw badCode();
    if ((await pending.deleteOne({ _id: registrationId })).deletedCount !== 1) throw badCode(); // a second click
    const user: UserDoc = {
      _id: randomUUID(), email: registration.email, name: registration.name, role: 'customer', passwordHash: registration.passwordHash,
      authVersion: 0, disabledAt: null, mfa: null, createdAt: new Date(),
    };
    try {
      await users.create(user);
    } catch (error) {
      if (isDuplicateKey(error)) throw new AppError('CONFLICT', 'This email already has an account. Please log in.');
      throw error;
    }
    await this.#d.audit('registered', user._id, client);
    return { kind: 'session', user, tokens: await this.#d.sessions.start(user, client) };
  }

  // --- Login ---

  async login(input: { email: string; password: string }, client: Client): Promise<LoginResult> {
    const { users, throttles } = this.#d.models;
    // Counted per account and in the database, so many IP addresses or many
    // instances do not give an attacker more guesses.
    if (!(await this.#allow('login', input.email, 10, 15))) {
      throw new AppError('RATE_LIMITED', 'Too many attempts. Wait 15 minutes or reset your password.');
    }
    const user = await users.findOne({ email: input.email }).lean<UserDoc>();
    if (!(await verifyPassword(user?.passwordHash, input.password)) || !user || user.disabledAt) {
      await this.#d.audit('login_failed', user?._id ?? null, client);
      throw badLogin();
    }
    await throttles.deleteMany({ _id: { $regex: `^${this.#throttleKey('login', input.email)}:` } });
    if (user.passwordHash && needsRehash(user.passwordHash)) {
      await users.updateOne({ _id: user._id, passwordHash: user.passwordHash }, { $set: { passwordHash: await hashPassword(input.password) } });
    }
    return this.#afterFirstFactor(user, client);
  }

  async loginWithGoogle(profile: GoogleProfile, client: Client): Promise<LoginResult> {
    const { users } = this.#d.models;
    // `sub` is the identity. Emails can change or be given to someone else.
    let user = await users.findOne({ googleId: profile.sub }).lean<UserDoc>();
    if (!user) {
      if (!profile.emailVerified) throw new AppError('FORBIDDEN', 'Verify your email with Google first');
      const existing = await users.findOne({ email: profile.email }).lean<UserDoc>();
      if (existing) {
        // Link only when Google itself controls the address. Otherwise a stale
        // address in a Google account could open somebody else's account here.
        if (!profile.emailIsAuthoritative || existing.googleId) throw new AppError('CONFLICT', 'Log in with your password to connect Google');
        user = await users.findOneAndUpdate(
          { _id: existing._id, googleId: { $exists: false } }, { $set: { googleId: profile.sub } }, { returnDocument: 'after' },
        ).lean<UserDoc>();
        if (!user) throw new AppError('CONFLICT', 'Please try again');
        await this.#d.audit('google_linked', user._id, client);
        this.#mail({ to: user.email, subject: 'Google login connected', text: 'You can now log in with Google. If this was not you, reset your password.' });
      } else {
        user = {
          _id: randomUUID(), email: profile.email, name: profile.name, role: 'customer', passwordHash: null, googleId: profile.sub,
          authVersion: 0, disabledAt: null, mfa: null, createdAt: new Date(),
        };
        await users.create(user);
        await this.#d.audit('registered', user._id, client);
      }
    }
    if (user.disabledAt) throw badLogin();
    return this.#afterFirstFactor(user, client);
  }

  async #afterFirstFactor(user: UserDoc, client: Client): Promise<LoginResult> {
    if (!user.mfa?.enabled) return { kind: 'session', user, tokens: await this.#d.sessions.start(user, client) };
    const challenge = newToken();
    await this.#d.models.pending.create({ _id: hashToken(challenge), purpose: 'mfa', userId: user._id, attemptsLeft: 5, expiresAt: inMinutes(5) });
    return { kind: 'mfa', challenge };
  }

  async completeMfa(challenge: string, code: string, client: Client): Promise<LoginResult> {
    const { pending, users } = this.#d.models;
    const id = hashToken(challenge);
    const attempt = await this.#useAttempt(id, 'mfa');
    const user = attempt?.userId ? await users.findById(attempt.userId).lean<UserDoc>() : null;
    if (!user || user.disabledAt) throw new AppError('UNAUTHENTICATED', 'Please log in again');
    // Per account too: new challenges must not give unlimited guesses.
    if (!(await this.#allow('mfa', user._id, 10, 15))) throw new AppError('RATE_LIMITED', 'Too many attempts. Try again later.');
    if (!(await this.#checkSecondFactor(user, code, client))) {
      await this.#d.audit('mfa_failed', user._id, client);
      throw badCode();
    }
    if ((await pending.deleteOne({ _id: id })).deletedCount !== 1) throw badCode();
    return { kind: 'session', user, tokens: await this.#d.sessions.start(user, client) };
  }

  // --- Two-factor settings ---

  async setupMfa(auth: Auth, password: string): Promise<{ secret: string; uri: string }> {
    const user = await this.#confirmPassword(auth.userId, password);
    if (user.mfa?.enabled) throw new AppError('CONFLICT', 'Two-factor authentication is already on');
    const secret = newTotpSecret();
    await this.#d.models.users.updateOne({ _id: user._id, 'mfa.enabled': { $ne: true } }, {
      $set: { mfa: { secret: this.#d.protector.encrypt(secret, user._id), enabled: false, lastStep: 0, recoveryHashes: [] } },
    });
    return { secret, uri: totpUri(secret, user.email) };
  }
  /** Needs a working code first, or a failed setup would lock the user out. */
  async enableMfa(auth: Auth, code: string, client: Client): Promise<{ recoveryCodes: string[] }> {
    const { users } = this.#d.models;
    if (!(await this.#allow('mfa', auth.userId, 10, 15))) throw new AppError('RATE_LIMITED', 'Too many attempts. Try again later.');
    const user = await users.findById(auth.userId).lean<UserDoc>();
    if (!user?.mfa || user.mfa.enabled) throw new AppError('CONFLICT', 'Start the setup first');
    const step = matchTotp(this.#d.protector.decrypt(user.mfa.secret, user._id), code);
    if (step === null) throw badCode();
    const recoveryCodes = Array.from({ length: 10 }, () => newToken().slice(0, 16));
    const { modifiedCount } = await users.updateOne(
      { _id: user._id, 'mfa.enabled': false, 'mfa.secret': user.mfa.secret },
      { $set: { 'mfa.enabled': true, 'mfa.lastStep': step, 'mfa.recoveryHashes': recoveryCodes.map(hashToken) } },
    );
    if (modifiedCount !== 1) throw new AppError('CONFLICT', 'Start the setup again');
    await this.#d.audit('mfa_enabled', user._id, client);
    this.#mail({ to: user.email, subject: 'Two-factor authentication is on', text: 'If this was not you, reset your password now.' });
    return { recoveryCodes };
  }
  async disableMfa(auth: Auth, password: string, code: string, client: Client): Promise<void> {
    const user = await this.#confirmPassword(auth.userId, password);
    if (!(await this.#allow('mfa', user._id, 10, 15))) throw new AppError('RATE_LIMITED', 'Too many attempts. Try again later.');
    if (!user.mfa?.enabled || !(await this.#checkSecondFactor(user, code, client))) throw badCode();
    await this.#d.models.users.updateOne({ _id: user._id }, { $set: { mfa: null } });
    await this.#d.audit('mfa_disabled', user._id, client);
    this.#mail({ to: user.email, subject: 'Two-factor authentication is off', text: 'If this was not you, reset your password now.' });
  }

  async #checkSecondFactor(user: UserDoc, code: string, client: Client): Promise<boolean> {
    if (!user.mfa?.enabled) return false;
    const { users } = this.#d.models;
    if (/^\d{6}$/.test(code)) {
      const step = matchTotp(this.#d.protector.decrypt(user.mfa.secret, user._id), code);
      if (step === null) return false;
      // Accept each step once. Someone who watched you type cannot repeat it.
      return (await users.updateOne({ _id: user._id, 'mfa.lastStep': { $lt: step } }, { $set: { 'mfa.lastStep': step } })).modifiedCount === 1;
    }
    const { modifiedCount } = await users.updateOne({ _id: user._id, 'mfa.recoveryHashes': hashToken(code) }, { $pull: { 'mfa.recoveryHashes': hashToken(code) } });
    if (modifiedCount === 1) await this.#d.audit('recovery_code_used', user._id, client);
    return modifiedCount === 1;
  }

  // --- Passwords ---

  async forgotPassword(email: string): Promise<void> {
    const { users, pending } = this.#d.models;
    if (!(await this.#allow('mail', email, 5, 60))) return;
    const user = await users.findOne({ email, disabledAt: null }).lean<UserDoc>();
    if (!user) return;
    const token = newToken();
    await pending.create({ _id: hashToken(token), purpose: 'reset', userId: user._id, attemptsLeft: 1, expiresAt: inMinutes(30) });
    // After "#", the token is not sent to servers and does not appear in their logs.
    this.#mail({ to: email, subject: 'Reset your password', text: `Open within 30 minutes: ${this.#d.appUrl}/reset-password#token=${token}` });
  }
  async resetPassword(token: string, password: string, client: Client): Promise<void> {
    const { users, pending, throttles } = this.#d.models;
    const invalid = () => new AppError('VALIDATION', 'The link is invalid or has expired');
    const id = hashToken(token);
    const found = await pending.findOne({ _id: id, purpose: 'reset', expiresAt: { $gt: new Date() } }).lean();
    const user = found?.userId ? await users.findById(found.userId).lean<UserDoc>() : null;
    if (!user) throw invalid();
    this.#checkPassword(password, user.email); // a weak choice must not use up the link
    const passwordHash = await hashPassword(password);
    if ((await pending.deleteOne({ _id: id })).deletedCount !== 1) throw invalid();
    // One update changes the password and ends every session, with no gap between.
    await users.updateOne({ _id: user._id }, { $set: { passwordHash }, $inc: { authVersion: 1 } });
    await pending.deleteMany({ userId: user._id });
    await throttles.deleteMany({ _id: { $regex: `^${this.#throttleKey('login', user.email)}:` } });
    await this.#d.audit('password_reset', user._id, client);
    this.#mail({ to: user.email, subject: 'Your password was changed', text: 'All devices were logged out. If this was not you, contact support.' });
  }
  /** Other devices are logged out. This one stays. */
  async changePassword(auth: Auth, current: string, next: string, client: Client): Promise<void> {
    const { users, sessions, pending } = this.#d.models;
    const user = await this.#confirmPassword(auth.userId, current);
    this.#checkPassword(next, user.email);
    const updated = await users.findOneAndUpdate(
      { _id: user._id, authVersion: user.authVersion }, { $set: { passwordHash: await hashPassword(next) }, $inc: { authVersion: 1 } }, { returnDocument: 'after' },
    ).lean<UserDoc>();
    if (!updated) throw new AppError('CONFLICT', 'Your account changed. Please try again.');
    await sessions.updateOne({ _id: auth.sessionId, revokedAt: null }, { $set: { authVersion: updated.authVersion } });
    await pending.deleteMany({ userId: user._id });
    await this.#d.audit('password_changed', user._id, client);
    this.#mail({ to: user.email, subject: 'Your password was changed', text: 'If this was not you, reset your password now.' });
  }

  // --- Helpers ---

  #checkPassword(password: string, email: string): void {
    const message = passwordProblem(password, email);
    if (message) throw new AppError('VALIDATION', message);
  }
  async #confirmPassword(userId: string, password: string): Promise<UserDoc> {
    if (!(await this.#allow('confirm', userId, 10, 15))) throw new AppError('RATE_LIMITED', 'Too many attempts. Try again later.');
    const user = await this.#d.models.users.findById(userId).lean<UserDoc>();
    if (user && !user.passwordHash) throw new AppError('CONFLICT', 'Set a password first, using "forgot password"');
    if (!(await verifyPassword(user?.passwordHash, password)) || !user) throw new AppError('FORBIDDEN', 'Password is incorrect');
    return user;
  }
  /** Uses up one attempt BEFORE checking, so parallel guesses cannot exceed the limit. */
  #useAttempt(id: string, purpose: 'register' | 'mfa') {
    return this.#d.models.pending.findOneAndUpdate(
      { _id: id, purpose, attemptsLeft: { $gt: 0 }, expiresAt: { $gt: new Date() } }, { $inc: { attemptsLeft: -1 } },
    ).lean();
  }
  #throttleKey(action: string, subject: string): string { return `${action}:${hashToken(subject)}`; }
  async #allow(action: string, subject: string, limit: number, minutes: number): Promise<boolean> {
    const window = Math.floor(Date.now() / (minutes * MINUTE));
    const update = () => this.#d.models.throttles.findOneAndUpdate(
      { _id: `${this.#throttleKey(action, subject)}:${window}` },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt: inMinutes(2 * minutes) } },
      { upsert: true, returnDocument: 'after' },
    ).lean();
    const doc = await update().catch((error: unknown) => {
      if (isDuplicateKey(error)) return update(); // two first attempts at once
      throw error;
    });
    return (doc?.count ?? 1) <= limit;
  }
  /** Not awaited: waiting would reveal, by timing, whether an email was sent. */
  #mail(mail: Mail): void {
    this.#d.mailer.send(mail).catch((err: unknown) => this.#d.logger.error({ err, subject: mail.subject }, 'email failed'));
  }
}
