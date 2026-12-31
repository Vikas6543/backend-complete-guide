import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { AppError } from '../http/errors.ts';
import { route } from '../http/route.ts';
import { CreateProductSchema, IdParams, ListV1Schema, ListV2Schema, UpdateProductSchema, type Product } from './product.schema.ts';
import type { ProductService } from './product.service.ts';

interface Deps { service: ProductService; canWrite: RequestHandler[]; canDelete: RequestHandler[] }

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES, files: 1, fields: 0 } });

/** v1: page-based lists, price as an integer. */
export function productRoutesV1({ service, canWrite, canDelete }: Deps): Router {
  const router = Router();

  router.get('/', route({ query: ListV1Schema }, async ({ query }, _req, res) => {
    const { page, limit, sort, ...filter } = query;
    const { items, meta } = await service.listPage(filter, sort, page, limit);
    res.json({ data: items, meta });
  }));
  router.get('/:id', route({ params: IdParams }, async ({ params }, _req, res) => {
    res.json({ data: await service.get(params.id) });
  }));
  router.post('/', canWrite, route({ body: CreateProductSchema }, async ({ body }, req, res) => {
    const product = await service.create(body);
    res.status(201).location(`${req.baseUrl}/${product.id}`).json({ data: product });
  }));
  router.patch('/:id', canWrite, route({ params: IdParams, body: UpdateProductSchema }, async ({ params, body }, _req, res) => {
    res.json({ data: await service.update(params.id, body) });
  }));
  router.delete('/:id', canDelete, route({ params: IdParams }, async ({ params }, _req, res) => {
    await service.remove(params.id);
    res.status(204).end();
  }));
  // canWrite comes before upload: never buffer a file for a stranger.
  router.post('/:id/image', canWrite, upload.single('image'), route({ params: IdParams }, async ({ params }, req, res) => {
    if (!req.file) throw new AppError('VALIDATION', 'Attach a file in the "image" field');
    res.json({ data: await service.setImage(params.id, req.file.buffer) });
  }));
  return router;
}

const toV2 = ({ pricePaise, ...rest }: Product) => ({ ...rest, price: { amount: pricePaise, currency: 'INR' } });

/** v2: only what changed. Cursor-based lists, and price as an object. */
export function productRoutesV2({ service }: Pick<Deps, 'service'>): Router {
  const router = Router();
  router.get('/', route({ query: ListV2Schema }, async ({ query }, _req, res) => {
    const { cursor, limit, ...filter } = query;
    const { items, meta } = await service.listAfter(filter, cursor, limit);
    res.json({ data: items.map(toV2), meta });
  }));
  router.get('/:id', route({ params: IdParams }, async ({ params }, _req, res) => {
    res.json({ data: toV2(await service.get(params.id)) });
  }));
  return router;
}
