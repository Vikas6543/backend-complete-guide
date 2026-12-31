// Run as a deployment step. Building an index at app startup on a large
// collection would slow every instance, and all of them would try at once.
import mongoose from 'mongoose';
import { defineAuthModels } from '../src/auth/auth.models.ts';
import { loadConfig } from '../src/config.ts';
import { connectDatabase } from '../src/lib/db.ts';
import { defineOrderModel } from '../src/orders/order.model.ts';
import { defineProductModel } from '../src/products/product.model.ts';

const config = loadConfig();
await connectDatabase(mongoose.connection, config);
try {
  for (const model of [defineProductModel(mongoose.connection), defineOrderModel(mongoose.connection), ...Object.values(defineAuthModels(mongoose.connection))]) {
    const changes = await model.diffIndexes();
    console.log(model.modelName, 'to create:', changes.toCreate, 'unknown in database:', changes.toDrop);
    await model.createIndexes(); // creates missing ones, never drops
  }
} finally {
  await mongoose.disconnect();
}
