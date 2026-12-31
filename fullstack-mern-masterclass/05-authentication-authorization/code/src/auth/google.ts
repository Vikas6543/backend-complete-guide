import { createHash } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { z } from 'zod';
import { AppError } from '../http/errors.ts';
import { newToken } from './crypto.ts';

export interface GoogleConfig { clientId: string; clientSecret: string; redirectUri: string; issuer: string; authUrl: string; tokenUrl: string; jwksUrl: string }
export const GOOGLE_ENDPOINTS = {
  issuer: 'https://accounts.google.com',
  authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenUrl: 'https://oauth2.googleapis.com/token',
  jwksUrl: 'https://www.googleapis.com/oauth2/v3/certs',
};
export const FlowSchema = z.strictObject({ state: z.string(), nonce: z.string(), verifier: z.string() });
export type Flow = z.infer<typeof FlowSchema>;

export interface GoogleProfile { sub: string; email: string; emailVerified: boolean; emailIsAuthoritative: boolean; name: string }
const IdTokenSchema = z.object({
  sub: z.string(), email: z.email().transform((e) => e.toLowerCase()), email_verified: z.boolean(), nonce: z.string(),
  name: z.string().optional(), hd: z.string().optional(),
});

/** Authorization code flow with PKCE. In your own projects, consider the openid-client library. */
export class GoogleLogin {
  readonly #config: GoogleConfig;
  readonly #keys: ReturnType<typeof createRemoteJWKSet>;
  constructor(config: GoogleConfig) {
    this.#config = config;
    this.#keys = createRemoteJWKSet(new URL(config.jwksUrl));
  }

  start(): { url: string; flow: Flow } {
    const flow = { state: newToken(), nonce: newToken(), verifier: newToken() };
    const url = new URL(this.#config.authUrl);
    url.search = new URLSearchParams({
      client_id: this.#config.clientId, redirect_uri: this.#config.redirectUri, response_type: 'code', scope: 'openid email profile',
      state: flow.state,                                                       // ties the reply to this browser
      nonce: flow.nonce,                                                       // ties the ID token to this attempt
      code_challenge: createHash('sha256').update(flow.verifier).digest('base64url'), // makes a stolen code useless
      code_challenge_method: 'S256',
    }).toString();
    return { url: url.toString(), flow };
  }

  async finish(code: string, flow: Flow): Promise<GoogleProfile> {
    try {
      const res = await fetch(this.#config.tokenUrl, {
        method: 'POST', signal: AbortSignal.timeout(5_000),
        body: new URLSearchParams({
          grant_type: 'authorization_code', code, code_verifier: flow.verifier, redirect_uri: this.#config.redirectUri,
          client_id: this.#config.clientId, client_secret: this.#config.clientSecret,
        }),
      });
      if (!res.ok) throw new Error(`Token endpoint answered ${res.status}`);
      const { id_token } = z.object({ id_token: z.string() }).parse(await res.json());
      const { payload } = await jwtVerify(id_token, this.#keys, { algorithms: ['RS256'], issuer: this.#config.issuer, audience: this.#config.clientId });
      const claims = IdTokenSchema.parse(payload);
      if (claims.nonce !== flow.nonce) throw new Error('Nonce does not match');
      return {
        sub: claims.sub, email: claims.email, emailVerified: claims.email_verified, name: claims.name ?? claims.email.split('@')[0] ?? 'User',
        // Google controls Gmail addresses and those of Workspace domains (hd).
        emailIsAuthoritative: claims.email_verified && (claims.email.endsWith('@gmail.com') || claims.hd !== undefined),
      };
    } catch (cause) {
      throw new AppError('UNAUTHENTICATED', 'Google login failed. Please try again.', { cause });
    }
  }
}
