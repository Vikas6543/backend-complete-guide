import type { BodyOf, Endpoint, ResponseOf } from './contract.ts';

export class ApiClientError extends Error {
  readonly status: number;
  readonly body: unknown;
  constructor(status: number, body: unknown) {
    super(`Request failed with status ${status}`);
    this.status = status;
    this.body = body;
  }
}

type Client<C extends Record<string, Endpoint>> = {
  [K in keyof C]: BodyOf<C[K]> extends undefined
    ? () => Promise<ResponseOf<C[K]>>
    : (body: BodyOf<C[K]>) => Promise<ResponseOf<C[K]>>;
};

export function createClient<C extends Record<string, Endpoint>>(contract: C, baseUrl: string): Client<C> {
  const call = (endpoint: Endpoint) => async (body?: unknown) => {
    const res = await fetch(new URL(endpoint.path, baseUrl), {
      method: endpoint.method,
      signal: AbortSignal.timeout(5_000),
      ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
    });
    const json: unknown = await res.json();
    if (!res.ok) throw new ApiClientError(res.status, json);
    return endpoint.response.parse(json);
  };
  return Object.fromEntries(Object.entries(contract).map(([name, e]) => [name, call(e)])) as Client<C>;
}
