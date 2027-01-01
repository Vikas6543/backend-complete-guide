import express, { type ErrorRequestHandler, type Express, type Request } from 'express';
import { jwtVerify } from 'jose';
import { z } from 'zod';
import { OrderError, type OrderErrorCode } from './orders/order.ts';
import type { OrderService } from './orders/order.service.ts';

const STATUS: Record<OrderErrorCode, number> = {
  NOT_FOUND: 404,
  UNKNOWN_PRODUCT: 422,
  COUPON_INVALID: 422,
  COUPON_USED: 409,
  PAYMENT_DECLINED: 402,
  TOO_LATE: 409,
};
const PlaceOrderBody = z.strictObject({
  lines: z
    .array(z.strictObject({ productId: z.string().min(1).max(40), quantity: z.int().min(1).max(20) }))
    .min(1)
    .max(50),
  couponCode: z.string().max(40).optional(),
});
class UnauthenticatedError extends Error {}

/** Receives everything it needs, so a test can start it without a network port or a real payment provider. */
export function createApp({ orders, jwtSecret, onError }: { orders: OrderService; jwtSecret: string; onError: (error: unknown) => void }): Express {
  const key = new TextEncoder().encode(jwtSecret);
  const userId = async (req: Request): Promise<string> => {
    try {
      const { payload } = await jwtVerify(/^Bearer (.+)$/.exec(req.get('authorization') ?? '')?.[1] ?? '', key, { algorithms: ['HS256'], requiredClaims: ['sub', 'exp'] });
      return payload.sub!;
    } catch {
      throw new UnauthenticatedError();
    }
  };

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '20kb' }));
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.post('/orders', async (req, res) => {
    const user = await userId(req);
    const order = await orders.place({ ...PlaceOrderBody.parse(req.body), userId: user });
    res.status(201).location(`/orders/${order.id}`).json({ data: order });
  });
  app.get('/orders/:id', async (req, res) => {
    res.json({ data: await orders.get(await userId(req), req.params.id) });
  });
  app.post('/orders/:id/cancel', async (req, res) => {
    await orders.cancel(await userId(req), req.params.id);
    res.status(204).end();
  });
  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND' } });
  });

  const errors: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
    const send = (status: number, code: string) => void res.status(status).json({ error: { code } });
    if (error instanceof UnauthenticatedError) return send(401, 'UNAUTHENTICATED');
    if (error instanceof z.ZodError) return send(400, 'INVALID');
    if (error instanceof OrderError) return send(STATUS[error.code], error.code);
    if (error instanceof SyntaxError) return send(400, 'INVALID_JSON');
    onError(error);
    return send(500, 'INTERNAL');
  };
  app.use(errors);
  return app;
}
