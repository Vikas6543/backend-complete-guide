import { Router } from 'express';
import type { Model } from 'mongoose';
import { z } from 'zod';
import { authOf } from '../auth/auth.middleware.ts';
import { canReadOrder } from '../auth/permissions.ts';
import { AppError } from '../http/errors.ts';
import { route } from '../http/route.ts';
import type { OrderDoc } from './order.model.ts';

/** Only the read endpoint, to show ownership checks. Add your own orders API from Module 4. */
export function orderRoutes(orders: Model<OrderDoc>): Router {
  const router = Router();
  router.get('/:id', route({ params: z.strictObject({ id: z.uuid() }) }, async ({ params }, req, res) => {
    const order = await orders.findById(params.id).lean<OrderDoc>();
    // The same 404 for "missing" and "not yours", so ids cannot be probed.
    if (!order || !canReadOrder(authOf(req), order)) throw new AppError('NOT_FOUND', 'Order does not exist');
    const { _id, ...rest } = order;
    res.json({ data: { id: _id, ...rest } });
  }));
  return router;
}
