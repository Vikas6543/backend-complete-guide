import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(0).max(65_535).default(3000),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().positive().default(10_000),
  // z.coerce.boolean() would turn the text "false" into true
  FEATURE_EXPORT: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  SESSION_SECRET: z.string().min(32),
});
export type Config = Readonly<z.infer<typeof EnvSchema>>;

/** Read the environment once, at startup, and fail with every problem listed. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    // Names and reasons only. Never print the values: some are secrets.
    const problems = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment:\n${problems.join('\n')}`);
  }
  return Object.freeze(parsed.data);
}
