import type { Model } from 'mongoose';
import type { ProductDoc } from './product.model.ts';
import type { Position, ProductRepository } from './product.repository.ts';
import type { Product, ProductFilter, ProductSort } from './product.schema.ts';

export const isDuplicateKey = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 11000;

const toProduct = ({ _id, createdAt, updatedAt, ...rest }: ProductDoc): Product => ({
  id: _id, ...rest, createdAt: createdAt.toISOString(), updatedAt: updatedAt.toISOString(),
});
const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function toQuery(filter: ProductFilter) {
  const price = {
    ...(filter.minPrice === undefined ? {} : { $gte: filter.minPrice }),
    ...(filter.maxPrice === undefined ? {} : { $lte: filter.maxPrice }),
  };
  return {
    ...(filter.category === undefined ? {} : { category: filter.category }),
    ...(Object.keys(price).length === 0 ? {} : { pricePaise: price }),
    // "Contains" cannot use an index efficiently. Fine for a small shop; see
    // Lesson 6 for text search and Atlas Search.
    ...(filter.search === undefined ? {} : { name: { $regex: escapeRegex(filter.search), $options: 'i' } }),
  };
}

export class MongoProductRepository implements ProductRepository {
  readonly #model: Model<ProductDoc>;
  constructor(model: Model<ProductDoc>) { this.#model = model; }

  async findById(id: string) {
    const doc = await this.#model.findById(id).lean<ProductDoc>();
    return doc && toProduct(doc);
  }
  async findBySku(sku: string) {
    const doc = await this.#model.findOne({ sku }).lean<ProductDoc>();
    return doc && toProduct(doc);
  }
  async findPage(filter: ProductFilter, sort: ProductSort, skip: number, limit: number) {
    const direction = sort.startsWith('-') ? -1 : 1;
    const query = toQuery(filter);
    const [docs, total] = await Promise.all([
      this.#model.find(query).sort({ [sort.replace('-', '')]: direction, _id: direction }).skip(skip).limit(limit).lean<ProductDoc[]>(),
      this.#model.countDocuments(query),
    ]);
    return { items: docs.map(toProduct), total };
  }
  async findAfter(filter: ProductFilter, after: Position | null, limit: number) {
    const query = toQuery(filter);
    const createdAt = after && new Date(after.createdAt);
    const docs = await this.#model.find(after && createdAt
      ? { ...query, createdAt: { $lte: createdAt }, $or: [{ createdAt: { $lt: createdAt } }, { _id: { $lt: after.id } }] }
      : query).sort({ createdAt: -1, _id: -1 }).limit(limit).lean<ProductDoc[]>();
    return docs.map(toProduct);
  }
  async insert({ id, ...product }: Product) {
    try {
      await this.#model.create({ _id: id, ...product });
      return true;
    } catch (error) {
      if (isDuplicateKey(error)) return false; // the unique index decided
      throw error;
    }
  }
  async update(id: string, changes: Partial<Omit<Product, 'id' | 'sku' | 'createdAt'>>) {
    const { updatedAt, ...rest } = changes;
    const doc = await this.#model.findOneAndUpdate(
      { _id: id },
      { $set: { ...rest, ...(updatedAt === undefined ? {} : { updatedAt: new Date(updatedAt) }) } },
      { returnDocument: 'after', runValidators: true },
    ).lean<ProductDoc>();
    return doc && toProduct(doc);
  }
  async delete(id: string) {
    return (await this.#model.deleteOne({ _id: id })).deletedCount === 1;
  }
}
