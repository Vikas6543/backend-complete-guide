import { randomUUID } from 'node:crypto';
import { createServer, type Server, type ServerResponse } from 'node:http';

export interface GatewayOptions { products: string; reviews: string; timeoutMs: number; isValidToken: (token: string) => boolean }

const send = (res: ServerResponse, status: number, body: unknown) =>
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));

/**
 * One entry point for clients. It does the shared work (login check, request
 * id, time limits) and combines two services into one answer. No business rules.
 */
export function createGateway({ products, reviews, timeoutMs, isValidToken }: GatewayOptions): Server {
  return createServer((req, res) => {
    const requestId = randomUUID();
    res.setHeader('x-request-id', requestId);
    const call = async (base: string, path: string): Promise<{ status: number; body: unknown }> => {
      const response = await fetch(new URL(path, base), { headers: { 'x-request-id': requestId }, signal: AbortSignal.timeout(timeoutMs) });
      return { status: response.status, body: await response.json() };
    };
    const handle = async (): Promise<unknown> => {
      const token = /^Bearer (.+)$/i.exec(req.headers.authorization ?? '')?.[1];
      if (!token || !isValidToken(token)) return send(res, 401, { error: { code: 'UNAUTHENTICATED' } });
      const id = /^\/product-page\/([\w-]{1,64})$/.exec(req.url ?? '')?.[1];
      if (req.method !== 'GET' || !id) return send(res, 404, { error: { code: 'NOT_FOUND' } });

      // The product is essential. Reviews are not: without them the page still works.
      const [product, extra] = await Promise.allSettled([call(products, `/products/${id}`), call(reviews, `/reviews/${id}`)]);
      if (product.status === 'rejected') return send(res, 503, { error: { code: 'PRODUCTS_UNAVAILABLE' } });
      if (product.value.status === 404) return send(res, 404, { error: { code: 'NOT_FOUND' } });
      if (product.value.status !== 200) return send(res, 502, { error: { code: 'BAD_UPSTREAM' } });
      const hasReviews = extra.status === 'fulfilled' && extra.value.status === 200;
      return send(res, 200, { product: product.value.body, reviews: hasReviews ? extra.value.body : null, degraded: !hasReviews });
    };
    handle().catch(() => { if (!res.headersSent) send(res, 500, { error: { code: 'INTERNAL' } }); });
  });
}
