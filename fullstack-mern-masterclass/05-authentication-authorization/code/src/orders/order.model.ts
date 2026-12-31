import { Schema, type Connection, type Model } from 'mongoose';

export const ORDER_STATUSES = ['pending', 'paid', 'shipped', 'delivered', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export interface OrderItem {
  productId: string;
  // Copied at purchase time. Later price changes must not alter old orders.
  sku: string;
  name: string;
  pricePaise: number;
  quantity: number;
}
export interface OrderDoc {
  _id: string;
  customerId: string;
  status: OrderStatus;
  items: OrderItem[];
  totalPaise: number;
  createdAt: Date;
  updatedAt: Date;
}

const itemSchema = new Schema<OrderItem>({
  productId: { type: String, required: true },
  sku: { type: String, required: true },
  name: { type: String, required: true },
  pricePaise: { type: Number, required: true, min: 0 },
  quantity: { type: Number, required: true, min: 1 },
}, { _id: false });

export const orderSchema = new Schema<OrderDoc>({
  _id: { type: String, required: true },
  customerId: { type: String, required: true },
  status: { type: String, enum: [...ORDER_STATUSES], required: true },
  items: { type: [itemSchema], validate: (items: OrderItem[]) => items.length >= 1 && items.length <= 50 },
  totalPaise: { type: Number, required: true, min: 0 },
}, { timestamps: true, versionKey: false, strict: 'throw' });

orderSchema.index({ customerId: 1, createdAt: -1, _id: -1 });
// Partial: only open orders are in it, so it stays small as history grows.
orderSchema.index({ createdAt: 1 }, { name: 'open_orders', partialFilterExpression: { status: 'pending' } });

export const defineOrderModel = (db: Connection): Model<OrderDoc> => db.model<OrderDoc>('Order', orderSchema);
