// npm run ex src/08-config.ts
import { loadConfig } from './lib/config.ts';

try {
  loadConfig({ PORT: 'abc', SESSION_SECRET: 'short' });
} catch (error) {
  console.log((error as Error).message);
}
const config = loadConfig({ PORT: '8080', FEATURE_EXPORT: 'false', SESSION_SECRET: 'x'.repeat(32) });
console.log(config.PORT, config.FEATURE_EXPORT, config.NODE_ENV);
