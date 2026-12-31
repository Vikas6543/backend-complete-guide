import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../http/errors.ts';
import type { ImageStore } from './image-store.ts';
import type { Position, ProductRepository } from './product.repository.ts';
import type { CreateProduct, Product, ProductFilter, ProductSort, UpdateProduct } from './product.schema.ts';

const PositionSchema = z.strictObject({ createdAt: z.iso.datetime(), id: z.uuid() });
const encodeCursor = (p: Position) => Buffer.from(JSON.stringify({ createdAt: p.createdAt, id: p.id })).toString('base64url');
function decodeCursor(cursor: string): Position {
  try {
    return PositionSchema.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')));
  } catch (cause) {
    throw new AppError('VALIDATION', 'Cursor is invalid', { cause });
  }
}
/** Drop keys whose value is undefined, so they cannot overwrite stored data. */
const defined = <T extends object>(value: T) =>
  Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as { [K in keyof T]: Exclude<T[K], undefined> };

/** Business rules. Knows nothing about HTTP requests or responses. */
export class ProductService {
  readonly #products: ProductRepository;
  readonly #images: ImageStore;
  constructor(products: ProductRepository, images: ImageStore) {
    this.#products = products;
    this.#images = images;
  }

  async get(id: string): Promise<Product> {
    return (await this.#products.findById(id)) ?? this.#missing(id);
  }
  async listPage(filter: ProductFilter, sort: ProductSort, page: number, limit: number) {
    const { items, total } = await this.#products.findPage(filter, sort, (page - 1) * limit, limit);
    return { items, meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  }
  async listAfter(filter: ProductFilter, cursor: string | undefined, limit: number) {
    // Ask for one extra row to learn whether another page exists, without counting.
    const rows = await this.#products.findAfter(filter, cursor ? decodeCursor(cursor) : null, limit + 1);
    const items = rows.slice(0, limit);
    const last = items.at(-1);
    return { items, meta: { limit, nextCursor: rows.length > limit && last ? encodeCursor(last) : null } };
  }
  async create(input: CreateProduct): Promise<Product> {
    const now = new Date().toISOString();
    const product: Product = { id: randomUUID(), ...input, imageUrl: null, createdAt: now, updatedAt: now };
    // Let storage decide. "Check, then insert" would race with another request.
    if (!(await this.#products.insert(product))) throw new AppError('CONFLICT', `SKU ${input.sku} already exists`);
    return product;
  }
  async update(id: string, input: UpdateProduct): Promise<Product> {
    const changes = { ...defined(input), updatedAt: new Date().toISOString() };
    return (await this.#products.update(id, changes)) ?? this.#missing(id);
  }
  async remove(id: string): Promise<void> {
    if (!(await this.#products.delete(id))) this.#missing(id);
  }
  async setImage(id: string, data: Buffer): Promise<Product> {
    await this.get(id); // do not store a file for a product that does not exist
    const imageUrl = await this.#images.save(data);
    if (!imageUrl) throw new AppError('UNSUPPORTED_MEDIA_TYPE', 'Upload a PNG, JPEG or WebP image');
    return (await this.#products.update(id, { imageUrl, updatedAt: new Date().toISOString() })) ?? this.#missing(id);
  }
  #missing(id: string): never { throw new AppError('NOT_FOUND', `Product ${id} does not exist`); }
}
