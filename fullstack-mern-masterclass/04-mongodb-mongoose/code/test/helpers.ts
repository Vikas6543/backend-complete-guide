import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { TestContext } from 'node:test';
import { createApp, type AppDeps } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { createLogger } from '../src/logger.ts';
import { InMemoryProductRepository } from '../src/products/product.repository.ts';

export const KEY = 'k'.repeat(32);
export const keyboard = { sku: 'kb-100', name: 'Mechanical Keyboard', pricePaise: 499_900, category: 'keyboards', stock: 5 };

export async function testApp(t: TestContext, env: NodeJS.ProcessEnv = {}, deps: Partial<AppDeps> = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'mern-03-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const config = loadConfig({ NODE_ENV: 'test', ADMIN_API_KEY: KEY, MONGODB_URI: 'mongodb://unused', UPLOAD_DIR: dir, CORS_ORIGINS: 'https://shop.example', RATE_LIMIT_PER_MINUTE: '1000', ...env });
  return createApp({ config, logger: createLogger('silent'), products: new InMemoryProductRepository(), ...deps });
}
