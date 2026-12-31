import { z } from 'zod';
import { CreateProductSchema, ListV1Schema, ListV2Schema, ProductSchema, UpdateProductSchema } from '../products/product.schema.ts';

// OpenAPI 3.1 uses standard JSON Schema, which Zod can produce. The documented
// schemas are therefore the ones that really validate requests.
const schema = (type: z.ZodType, io: 'input' | 'output' = 'output') => {
  const { $schema: _omit, ...rest } = z.toJSONSchema(type, { io });
  return rest;
};
const queryParams = (type: z.ZodObject) => {
  const json = schema(type, 'input') as { properties?: Record<string, object>; required?: string[] };
  return Object.entries(json.properties ?? {}).map(([name, s]) => ({
    name, in: 'query', required: json.required?.includes(name) ?? false, schema: s,
  }));
};
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const jsonContent = (s: object) => ({ content: { 'application/json': { schema: s } } });
const data = (s: object) => ({ type: 'object', required: ['data'], properties: { data: s, meta: { type: 'object' } } });
const ok = (description: string, s: object) => ({ description, ...jsonContent(data(s)) });
const errors = (...codes: number[]) => Object.fromEntries(codes.map((c) => [c, { description: 'Error', ...jsonContent(ref('Error')) }]));

const id = { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } };
const admin = [{ accessToken: [] }];
const tags = ['products'];

export const openApiDocument = {
  openapi: '3.1.0',
  info: { title: 'Shop API', version: '1.0.0', description: 'Module 5 example API. Authentication routes are listed in the module README.' },
  paths: {
    '/v1/products': {
      get: { tags, summary: 'List products by page', parameters: queryParams(ListV1Schema), responses: { 200: ok('A page', { type: 'array', items: ref('Product') }), ...errors(400, 429) } },
      post: { tags, summary: 'Create a product', security: admin, requestBody: { required: true, ...jsonContent(ref('CreateProduct')) }, responses: { 201: ok('Created', ref('Product')), ...errors(400, 401, 409) } },
    },
    '/v1/products/{id}': {
      get: { tags, summary: 'Get a product', parameters: [id], responses: { 200: ok('The product', ref('Product')), ...errors(400, 404) } },
      patch: { tags, summary: 'Update some fields', security: admin, parameters: [id], requestBody: { required: true, ...jsonContent(ref('UpdateProduct')) }, responses: { 200: ok('Updated', ref('Product')), ...errors(400, 401, 404) } },
      delete: { tags, summary: 'Delete a product', security: admin, parameters: [id], responses: { 204: { description: 'Deleted' }, ...errors(401, 404) } },
    },
    '/v1/products/{id}/image': {
      post: {
        tags, summary: 'Upload an image', security: admin, parameters: [id],
        requestBody: { required: true, content: { 'multipart/form-data': { schema: { type: 'object', required: ['image'], properties: { image: { type: 'string', format: 'binary' } } } } } },
        responses: { 200: ok('Updated', ref('Product')), ...errors(400, 401, 404, 413, 415) },
      },
    },
    '/v2/products': {
      get: { tags, summary: 'List products by cursor', parameters: queryParams(ListV2Schema), responses: { 200: ok('A page', { type: 'array', items: ref('ProductV2') }), ...errors(400, 429) } },
    },
    '/v2/products/{id}': {
      get: { tags, summary: 'Get a product', parameters: [id], responses: { 200: ok('The product', ref('ProductV2')), ...errors(400, 404) } },
    },
  },
  components: {
    securitySchemes: { accessToken: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      Product: schema(ProductSchema),
      ProductV2: schema(ProductSchema.omit({ pricePaise: true }).extend({ price: z.object({ amount: z.number().int(), currency: z.literal('INR') }) })),
      CreateProduct: schema(CreateProductSchema, 'input'),
      UpdateProduct: schema(UpdateProductSchema, 'input'),
      Error: {
        type: 'object', required: ['error'],
        properties: { error: { type: 'object', required: ['code', 'message'], properties: { code: { type: 'string' }, message: { type: 'string' }, details: {}, requestId: { type: 'string' } } } },
      },
    },
  },
};
