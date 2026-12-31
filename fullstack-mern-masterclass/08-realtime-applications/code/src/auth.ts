import { jwtVerify, SignJWT } from 'jose';

export interface Identity { userId: string; expiresAt: number }

/** A short form of the access tokens from Module 5. */
export class Tokens {
  readonly #key: Uint8Array;
  constructor(secret: string) { this.#key = new TextEncoder().encode(secret); }
  sign(userId: string, lifetimeMs = 10 * 60_000): Promise<string> {
    return new SignJWT().setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setAudience('chat')
      .setExpirationTime(Math.ceil((Date.now() + lifetimeMs) / 1000)).sign(this.#key);
  }
  /** Throws if the token is invalid or expired. */
  async verify(token: unknown): Promise<Identity> {
    if (typeof token !== 'string') throw new Error('No token');
    const { payload } = await jwtVerify(token, this.#key, { algorithms: ['HS256'], audience: 'chat', requiredClaims: ['sub', 'exp'] });
    return { userId: payload.sub!, expiresAt: payload.exp! * 1000 };
  }
}
