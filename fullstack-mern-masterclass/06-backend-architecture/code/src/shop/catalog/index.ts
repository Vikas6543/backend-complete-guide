import { DomainError } from '../shared/domain-error.ts';

export interface CatalogProduct { id: string; name: string; pricePaise: number }
export interface CatalogModule { getProducts(ids: readonly string[]): Promise<CatalogProduct[]> }

/** Simple data with no rules, so it gets one file. Not every module needs layers. */
export function createCatalogModule(products: readonly CatalogProduct[]): CatalogModule {
  const byId = new Map(products.map((p) => [p.id, p]));
  return {
    async getProducts(ids) {
      return ids.map((id) => {
        const product = byId.get(id);
        if (!product) throw new DomainError('NOT_FOUND', `Product ${id} does not exist`);
        return { ...product };
      });
    },
  };
}
