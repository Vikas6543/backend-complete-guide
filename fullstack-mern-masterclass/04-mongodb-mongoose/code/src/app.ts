import path from 'node:path';
import compression from 'compression';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import swaggerUi from 'swagger-ui-express';
import type { Config } from './config.ts';
import { openApiDocument } from './docs/openapi.ts';
import { errorHandler, notFound } from './middleware/error-handler.ts';
import { requestLogger } from './middleware/request-context.ts';
import { corsPolicy, limiter, requireApiKey } from './middleware/security.ts';
import { createDiskImageStore } from './products/image-store.ts';
import type { ProductRepository } from './products/product.repository.ts';
import { productRoutesV1, productRoutesV2 } from './products/product.routes.ts';
import { ProductService } from './products/product.service.ts';

export interface AppDeps { config: Config; logger: Logger; products: ProductRepository; isStopping?: () => boolean; isDatabaseUp?: () => boolean }

/** Builds the app without opening a port, so tests can create as many as they like. */
export function createApp({ config, logger, products, isStopping = () => false, isDatabaseUp = () => true }: AppDeps): Express {
  const app = express();
  app.set('trust proxy', config.TRUST_PROXY_HOPS);

  // Order matters. Each line sees only the requests the lines above let through.
  app.use(requestLogger(logger));          // first, so even rejected requests are logged
  app.use((_req, res, next) => {
    if (isStopping()) res.set('connection', 'close');
    next();
  });
  app.get('/livez', (_req, res) => { res.json({ status: 'ok' }); });
  app.get('/readyz', (_req, res) => {
    const status = isStopping() ? 'stopping' : isDatabaseUp() ? 'ok' : 'database unavailable';
    res.status(status === 'ok' ? 200 : 503).json({ status });
  });
  app.use(helmet());
  app.use(corsPolicy(config.CORS_ORIGINS));
  app.use(compression());

  // Images may be shown by a frontend on another origin.
  app.use('/images', helmet.crossOriginResourcePolicy({ policy: 'cross-origin' }),
    express.static(path.resolve(config.UPLOAD_DIR), { index: false, immutable: true, maxAge: '1y' }));

  if (config.NODE_ENV !== 'production') {
    app.get('/openapi.json', (_req, res) => { res.json(openApiDocument); });
    app.use('/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument));
  }

  app.use(['/v1', '/v2'], limiter(config.RATE_LIMIT_PER_MINUTE)); // before parsing: cheap rejection
  app.use(express.json({ limit: '100kb' }));

  const service = new ProductService(products, createDiskImageStore(config.UPLOAD_DIR));
  app.use('/v1/products', productRoutesV1({ service, requireAdmin: requireApiKey(config.ADMIN_API_KEY) }));
  app.use('/v2/products', productRoutesV2({ service }));

  app.use(notFound);
  app.use(errorHandler(logger));           // last, so it catches everything above
  return app;
}
