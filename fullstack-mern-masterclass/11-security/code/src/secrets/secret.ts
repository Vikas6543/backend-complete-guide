import { readFileSync } from 'node:fs';
import { inspect } from 'node:util';

/** Holds a secret that does not appear in logs by accident. Reading it must be written out: secret.reveal(). */
export class Secret {
  readonly #value: string;
  constructor(value: string) { this.#value = value; }
  reveal(): string { return this.#value; }
  toString(): string { return '[secret]'; }
  toJSON(): string { return '[secret]'; }
  [inspect.custom](): string { return '[secret]'; }
}

/**
 * Reads NAME_FILE (Docker and Kubernetes put secrets into files) or NAME.
 * Ends the start with a clear message, instead of running with a weak value.
 */
export function readSecret(name: string, { minLength = 32, env = process.env }: { minLength?: number; env?: NodeJS.ProcessEnv } = {}): Secret {
  const file = env[`${name}_FILE`];
  const value = (file ? readFileSync(file, 'utf8') : env[name] ?? '').trim();
  if (value.length < minLength) throw new Error(`${name} is missing or shorter than ${minLength} characters`);
  if (/change.?me|example|secret123|password/i.test(value)) throw new Error(`${name} still has a sample value`);
  return new Secret(value);
}
