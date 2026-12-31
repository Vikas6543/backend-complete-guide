import type { Product, ProductFilter, ProductSort } from './product.schema.ts';

export interface Position { createdAt: string; id: string }

/** What the service needs from storage. See mongo-product.repository.ts. */
export interface ProductRepository {
  findById(id: string): Promise<Product | null>;
  findBySku(sku: string): Promise<Product | null>;
  findPage(filter: ProductFilter, sort: ProductSort, skip: number, limit: number): Promise<{ items: Product[]; total: number }>;
  /** Newest first, starting after the given position. */
  findAfter(filter: ProductFilter, after: Position | null, limit: number): Promise<Product[]>;
  /** Returns false when the SKU is already taken. */
  insert(product: Product): Promise<boolean>;
  update(id: string, changes: Partial<Omit<Product, 'id' | 'sku' | 'createdAt'>>): Promise<Product | null>;
  delete(id: string): Promise<boolean>;
}

const matches = (f: ProductFilter) => (p: Product) =>
  (f.category === undefined || p.category === f.category) &&
  (f.minPrice === undefined || p.pricePaise >= f.minPrice) &&
  (f.maxPrice === undefined || p.pricePaise <= f.maxPrice) &&
  (f.search === undefined || p.name.toLowerCase().includes(f.search.toLowerCase()));

const compare = (a: string | number, b: string | number) => (a < b ? -1 : a > b ? 1 : 0);

export class InMemoryProductRepository implements ProductRepository {
  readonly #items = new Map<string, Product>();

  async findById(id: string) { return this.#items.get(id) ?? null; }
  async findBySku(sku: string) { return [...this.#items.values()].find((p) => p.sku === sku) ?? null; }

  async findPage(filter: ProductFilter, sort: ProductSort, skip: number, limit: number) {
    const direction = sort.startsWith('-') ? -1 : 1;
    const field = sort.replace('-', '') as 'createdAt' | 'pricePaise' | 'name';
    const all = [...this.#items.values()].filter(matches(filter))
      // The id breaks ties. Without it, equal values can repeat or vanish between pages.
      .sort((a, b) => direction * (compare(a[field], b[field]) || compare(a.id, b.id)));
    return { items: all.slice(skip, skip + limit), total: all.length };
  }
  async findAfter(filter: ProductFilter, after: Position | null, limit: number) {
    const newestFirst = (a: Position, b: Position) => compare(b.createdAt, a.createdAt) || compare(b.id, a.id);
    return [...this.#items.values()].filter(matches(filter)).sort(newestFirst)
      .filter((p) => !after || newestFirst(after, p) < 0).slice(0, limit);
  }
  async insert(product: Product) {
    if (await this.findBySku(product.sku)) return false;
    this.#items.set(product.id, product);
    return true;
  }
  async update(id: string, changes: Partial<Product>) {
    const current = this.#items.get(id);
    if (!current) return null;
    const next = { ...current, ...changes };
    this.#items.set(id, next);
    return next;
  }
  async delete(id: string) { return this.#items.delete(id); }
}
