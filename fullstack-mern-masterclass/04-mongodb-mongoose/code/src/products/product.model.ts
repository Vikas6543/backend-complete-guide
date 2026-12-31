import { Schema, type Connection, type Model } from 'mongoose';
import { CATEGORIES, type Product } from './product.schema.ts';

export interface ProductDoc extends Omit<Product, 'id' | 'createdAt' | 'updatedAt'> {
  _id: string;
  createdAt: Date; // real dates, so range queries and date operators work
  updatedAt: Date;
}

export const productSchema = new Schema<ProductDoc>({
  _id: { type: String, required: true },
  sku: { type: String, required: true },
  name: { type: String, required: true, maxlength: 200 },
  pricePaise: { type: Number, required: true, min: 0, validate: Number.isInteger },
  category: { type: String, required: true, enum: [...CATEGORIES] },
  stock: { type: Number, required: true, min: 0, validate: Number.isInteger },
  imageUrl: { type: String, default: null },
  createdAt: { type: Date, required: true, immutable: true },
  updatedAt: { type: Date, required: true },
}, { versionKey: false, strict: 'throw' });

// Each index serves a query in the repository. _id last makes the order unique.
productSchema.index({ sku: 1 }, { unique: true });
productSchema.index({ createdAt: -1, _id: -1 });
productSchema.index({ category: 1, createdAt: -1, _id: -1 });
productSchema.index({ pricePaise: 1, _id: 1 });
productSchema.index({ category: 1, pricePaise: 1, _id: 1 });
productSchema.index({ name: 1, _id: 1 });

export const defineProductModel = (db: Connection): Model<ProductDoc> => db.model<ProductDoc>('Product', productSchema);
