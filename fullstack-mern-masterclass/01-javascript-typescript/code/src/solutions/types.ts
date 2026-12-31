/** '/users/:userId/orders/:orderId' -> { userId: string; orderId: string } */
export type PathParams<Path extends string> =
  Path extends `${infer Head}/${infer Tail}` ? PathParams<Head> & PathParams<Tail>
  : Path extends `:${infer Name}` ? { [K in Name]: string }
  : unknown;

export function buildPath<Path extends string>(path: Path, params: PathParams<Path>): string {
  const values = params as Record<string, string>;
  return path.replace(/:(\w+)/g, (_, name: string) => encodeURIComponent(values[name] ?? ''));
}

export type DeepReadonly<T> =
  T extends (...args: never[]) => unknown ? T
  : T extends object ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
  : T;

// Compile-time tests: these lines fail the type check if the types are wrong.
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
const check = <T extends true>(_?: T): void => {};
check<Equal<keyof PathParams<'/users/:userId/orders/:orderId'>, 'userId' | 'orderId'>>();
check<Equal<DeepReadonly<{ a: { b: number[] } }>, { readonly a: { readonly b: readonly number[] } }>>();
// @ts-expect-error orderId is missing
void (() => buildPath('/users/:userId/orders/:orderId', { userId: 'u1' }));
