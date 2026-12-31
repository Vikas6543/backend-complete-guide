import { Router } from 'express';
import { z } from 'zod';
import type { Audit } from '../auth/audit.ts';
import type { AuthModels } from '../auth/auth.models.ts';
import { authOf, requirePermission } from '../auth/auth.middleware.ts';
import { clientOf } from '../auth/auth.routes.ts';
import { ROLES } from '../auth/permissions.ts';
import { AppError } from '../http/errors.ts';
import { route } from '../http/route.ts';

export function userRoutes({ models, audit }: { models: AuthModels; audit: Audit }): Router {
  const router = Router();
  router.get('/me', async (req, res) => {
    const user = await models.users.findById(authOf(req).userId).lean();
    if (!user) throw new AppError('NOT_FOUND', 'User does not exist');
    res.json({ data: { id: user._id, email: user.email, name: user.name, role: user.role, mfaEnabled: user.mfa?.enabled ?? false } });
  });
  router.patch('/:id/role', requirePermission('users:manage-roles'), route(
    { params: z.strictObject({ id: z.uuid() }), body: z.strictObject({ role: z.enum(ROLES) }) },
    async ({ params, body }, req, res) => {
      // Prevents an admin removing the last admin by accident, and self-promotion.
      if (params.id === authOf(req).userId) throw new AppError('FORBIDDEN', 'You cannot change your own role');
      const { matchedCount } = await models.users.updateOne({ _id: params.id }, { $set: { role: body.role } });
      if (matchedCount === 0) throw new AppError('NOT_FOUND', 'User does not exist');
      await audit('role_changed', params.id, clientOf(req));
      res.status(204).end();
    },
  ));
  return router;
}
