import type { Logger } from 'pino';

export interface Mail { to: string; subject: string; text: string }
export interface Mailer { send(mail: Mail): Promise<void> }

/** Development only: prints emails, including secret codes. Module 9 sends real ones. */
export const createConsoleMailer = (logger: Logger): Mailer => ({
  async send(mail) { logger.info({ mail }, 'email (development)'); },
});
