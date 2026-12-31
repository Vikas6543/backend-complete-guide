import { z } from 'zod';

export const CATEGORIES = ['keyboards', 'mice', 'monitors', 'audio'] as const;

export const ProductSchema = z.object({
  id: z.uuid(),
  sku: z.string(),
  name: z.string(),
  pricePaise: z.number().int(),
  category: z.enum(CATEGORIES),
  stock: z.number().int(),
  imageUrl: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Product = z.infer<typeof ProductSchema>;

export const CreateProductSchema = z.strictObject({
  sku: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,40}$/, 'use 3 to 40 letters, digits or hyphens'),
  name: z.string().trim().min(1).max(200),
  // Money as an integer number of paise. Never use floating point for money.
  pricePaise: z.number().int().min(0).max(1_000_000_000),
  category: z.enum(CATEGORIES),
  stock: z.number().int().min(0).max(1_000_000).default(0),
});
export type CreateProduct = z.infer<typeof CreateProductSchema>;

export const UpdateProductSchema = z.strictObject({
  name: CreateProductSchema.shape.name.optional(),
  pricePaise: CreateProductSchema.shape.pricePaise.optional(),
  category: CreateProductSchema.shape.category.optional(),
  // Rebuilt without the default, or every PATCH would silently reset stock to 0.
  stock: z.number().int().min(0).max(1_000_000).optional(),
}).refine((body) => Object.values(body).some((v) => v !== undefined), 'provide at least one field');
export type UpdateProduct = z.infer<typeof UpdateProductSchema>;

const Filters = {
  category: z.enum(CATEGORIES).optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  search: z.string().trim().min(1).max(100).optional(),
};
const limit = z.coerce.number().int().min(1).max(100).default(20);

// Only listed fields can be sorted. "-pricePaise" means descending.
const SORTS = ['createdAt', '-createdAt', 'pricePaise', '-pricePaise', 'name', '-name'] as const;

export const ListV1Schema = z.strictObject({
  ...Filters,
  sort: z.enum(SORTS).default('-createdAt'),
  page: z.coerce.number().int().min(1).max(1_000).default(1),
  limit,
});
export const ListV2Schema = z.strictObject({ ...Filters, cursor: z.string().max(200).optional(), limit });

export type ProductFilter = Pick<z.infer<typeof ListV1Schema>, keyof typeof Filters>;
export type ProductSort = (typeof SORTS)[number];
export const IdParams = z.strictObject({ id: z.uuid() });
