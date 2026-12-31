import { jwtVerify, SignJWT } from 'jose';
import { z } from 'zod';
import { AppError } from '../http/errors.ts';
import { ROLES, type Role } from './permissions.ts';

const ISSUER = 'shop-api';
const AUDIENCE = 'shop-web';
export const ACCESS_TOKEN_SECONDS = 10 * 60;

const ClaimsSchema = z.object({ sub: z.string(), sid: z.string(), role: z.enum(ROLES) });
export interface Auth { userId: string; sessionId: string; role: Role }

export class AccessTokens {
  readonly #key: Uint8Array;
  constructor(secret: Buffer) { this.#key = new Uint8Array(secret); }

  sign({ userId, sessionId, role }: Auth): Promise<string> {
    return new SignJWT({ sid: sessionId, role })
      .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
      .setSubject(userId).setIssuer(ISSUER).setAudience(AUDIENCE)
      .setIssuedAt().setExpirationTime(`${ACCESS_TOKEN_SECONDS}s`)
      .sign(this.#key);
  }
  async verify(token: string): Promise<Auth> {
    try {
      // Fix the algorithm here. Never let the token choose how it is checked.
      const { payload } = await jwtVerify(token, this.#key, { algorithms: ['HS256'], typ: 'at+jwt', issuer: ISSUER, audience: AUDIENCE });
      const { sub, sid, role } = ClaimsSchema.parse(payload);
      return { userId: sub, sessionId: sid, role };
    } catch (cause) {
      throw new AppError('UNAUTHENTICATED', 'Access token is invalid or expired', { cause });
    }
  }
}
