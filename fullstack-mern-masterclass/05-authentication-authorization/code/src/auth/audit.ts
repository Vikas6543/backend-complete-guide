import type { Logger } from 'pino';
import type { AuthModels } from './auth.models.ts';

export interface Client { ip: string; userAgent: string }
export type AuthEvent =
  | 'registered' | 'login' | 'login_failed' | 'mfa_failed' | 'refresh_token_reuse' | 'logout_all'
  | 'password_changed' | 'password_reset' | 'mfa_enabled' | 'mfa_disabled' | 'recovery_code_used'
  | 'google_linked' | 'role_changed';
export type Audit = (type: AuthEvent, userId: string | null, client: Client) => Promise<void>;

export const createAudit = (models: AuthModels, logger: Logger): Audit => async (type, userId, client) => {
  logger[type === 'refresh_token_reuse' ? 'warn' : 'info']({ event: type, userId }, 'auth event');
  await models.events.create({ type, userId, ip: client.ip, userAgent: client.userAgent, at: new Date() });
};
