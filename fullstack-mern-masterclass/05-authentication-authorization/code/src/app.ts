import path from 'node:path';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Connection } from 'mongoose';
import type { Logger } from 'pino';
import swaggerUi from 'swagger-ui-express';
import { AccessTokens } from './auth/access-token.ts';
import { createAudit } from './auth/audit.ts';
import { authenticate, requirePermission, requireTrustedOrigin } from './auth/auth.middleware.ts';
import { defineAuthModels } from './auth/auth.models.ts';
import { authRoutes } from './auth/auth.routes.ts';
import { AuthService } from './auth/auth.service.ts';
import { DataProtector } from './auth/crypto.ts';
import { GOOGLE_ENDPOINTS, GoogleLogin, type GoogleConfig } from './auth/google.ts';
import type { Mailer } from './auth/mailer.ts';
import { SessionService } from './auth/session.service.ts';
import type { Config } from './config.ts';
import { openApiDocument } from './docs/openapi.ts';
import { errorHandler, notFound } from './middleware/error-handler.ts';
import { requestLogger } from './middleware/request-context.ts';
import { corsPolicy, limiter } from './middleware/security.ts';
import { defineOrderModel } from './orders/order.model.ts';
import { orderRoutes } from './orders/order.routes.ts';
import { createDiskImageStore } from './products/image-store.ts';
import { MongoProductRepository } from './products/mongo-product.repository.ts';
import { defineProductModel } from './products/product.model.ts';
import { productRoutesV1, productRoutesV2 } from './products/product.routes.ts';
import { ProductService } from './products/product.service.ts';
import { userRoutes } from './users/user.routes.ts';

export interface AppDeps {
  config: Config; logger: Logger; db: Connection; mailer: Mailer;
  isStopping?: () => boolean;
  /** Replaces Google's addresses in tests. */
  googleEndpoints?: Partial<GoogleConfig>;
}

/** Builds the app without opening a port, so tests can create as many as they like. */
export function createApp({ config, logger, db, mailer, isStopping = () => false, googleEndpoints = {} }: AppDeps): Express {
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
    const status = isStopping() ? 'stopping' : db.readyState === 1 ? 'ok' : 'database unavailable';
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
  app.use('/v1/auth', limiter(config.AUTH_RATE_LIMIT_PER_MINUTE)); // tighter: hashing is expensive
  app.use(express.json({ limit: '100kb' }));
  app.use('/v1/auth', cookieParser());

  const models = defineAuthModels(db);
  const audit = createAudit(models, logger);
  const tokens = new AccessTokens(config.JWT_SECRET);
  const sessions = new SessionService(models, tokens, audit);
  const auth = new AuthService({ models, sessions, protector: new DataProtector(config.DATA_KEY), mailer, audit, logger, appUrl: config.APP_URL });
  const requireAuth = authenticate(tokens, sessions);
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret, GOOGLE_REDIRECT_URI: redirectUri } = config;
  const google = clientId && clientSecret && redirectUri
    ? new GoogleLogin({ clientId, clientSecret, redirectUri, ...GOOGLE_ENDPOINTS, ...googleEndpoints })
    : null;

  app.use('/v1/auth', authRoutes({ config, auth, sessions, google, requireAuth, trustedOrigin: requireTrustedOrigin(config.CORS_ORIGINS) }));
  app.use('/v1/users', requireAuth, userRoutes({ models, audit }));
  app.use('/v1/orders', requireAuth, orderRoutes(defineOrderModel(db)));

  const service = new ProductService(new MongoProductRepository(defineProductModel(db)), createDiskImageStore(config.UPLOAD_DIR));
  app.use('/v1/products', productRoutesV1({
    service,
    canWrite: [requireAuth, requirePermission('products:write')],
    canDelete: [requireAuth, requirePermission('products:delete')],
  }));
  app.use('/v2/products', productRoutesV2({ service }));

  app.use(notFound);
  app.use(errorHandler(logger));           // last, so it catches everything above
  return app;
}
