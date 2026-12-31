import { randomUUID } from 'node:crypto';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { type Connection, type Model } from 'mongoose';
import { defineOrderModel, type OrderDoc } from '../src/orders/order.model.ts';
import { defineProductModel, type ProductDoc } from '../src/products/product.model.ts';

export interface TestDb { db: Connection; products: Model<ProductDoc>; orders: Model<OrderDoc> }
export interface TestMongo { fresh(): Promise<TestDb>; stop(): Promise<void> }

/** One real server per test file, and a new empty database per test. */
export async function startMongo(): Promise<TestMongo> {
  const server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  const open: Connection[] = [];
  return {
    async fresh() {
      const db = await mongoose.createConnection(server.getUri(), { dbName: `t_${randomUUID().slice(0, 8)}`, autoIndex: false }).asPromise();
      open.push(db);
      const products = defineProductModel(db);
      const orders = defineOrderModel(db);
      await Promise.all([products.createIndexes(), orders.createIndexes()]);
      return { db, products, orders };
    },
    async stop() {
      await Promise.all(open.map((db) => db.close()));
      await server.stop();
    },
  };
}
