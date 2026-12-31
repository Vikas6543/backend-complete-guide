// The single source of truth. Server and client both import this file.
import { z } from 'zod';

export const OrderSchema = z.object({
  id: z.string(),
  sku: z.string(),
  quantity: z.number().int(),
  createdAt: z.iso.datetime(),
});
export const CreateOrderSchema = z.strictObject({
  sku: z.string().min(3).max(40),
  quantity: z.number().int().min(1).max(100),
});
export type Order = z.infer<typeof OrderSchema>;
export type CreateOrder = z.infer<typeof CreateOrderSchema>;

export interface Endpoint {
  method: 'GET' | 'POST';
  path: `/${string}`;
  body?: z.ZodType;
  response: z.ZodType;
}

export const contract = {
  listOrders: { method: 'GET', path: '/v1/orders', response: z.array(OrderSchema) },
  createOrder: { method: 'POST', path: '/v1/orders', body: CreateOrderSchema, response: OrderSchema },
} satisfies Record<string, Endpoint>;

export type Contract = typeof contract;
export type BodyOf<E> = E extends { body: infer B extends z.ZodType } ? z.infer<B> : undefined;
export type ResponseOf<E> = E extends { response: infer R extends z.ZodType } ? z.infer<R> : never;

/** One handler per endpoint, with inputs and outputs inferred from the contract. */
export type Handlers<C extends Record<string, Endpoint>> = {
  [K in keyof C]: (input: { body: BodyOf<C[K]> }) => Promise<ResponseOf<C[K]>>;
};
