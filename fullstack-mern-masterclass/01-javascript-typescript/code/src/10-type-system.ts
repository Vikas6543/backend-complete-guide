// npm run ex src/10-type-system.ts   (the interesting part is npm run typecheck)

// --- Discriminated unions: make invalid states unrepresentable ---
type Payment =
  | { status: 'pending' }
  | { status: 'paid'; transactionId: string; paidAt: Date }
  | { status: 'failed'; reason: string };

const assertNever = (value: never): never => {
  throw new Error(`Unhandled case: ${JSON.stringify(value)}`);
};

function describePayment(payment: Payment): string {
  switch (payment.status) {
    case 'pending': return 'Waiting for the bank';
    case 'paid': return `Paid: ${payment.transactionId}`;
    case 'failed': return `Failed: ${payment.reason}`;
    default: return assertNever(payment); // compile error if a case is missing
  }
}
console.log(describePayment({ status: 'paid', transactionId: 'txn_1', paidAt: new Date(0) }));

// --- Branded types: stop two string ids being swapped ---
declare const brand: unique symbol;
type Brand<T, Name extends string> = T & { readonly [brand]: Name };
type UserId = Brand<string, 'UserId'>;
type OrderId = Brand<string, 'OrderId'>;
const userId = (raw: string): UserId => {
  if (!/^u_\w+$/.test(raw)) throw new Error(`Invalid user id: ${raw}`);
  return raw as UserId;
};
const ordersFor = (id: UserId) => `orders for ${id}`;
console.log(ordersFor(userId('u_42')));
// @ts-expect-error an OrderId is not a UserId, although both are strings
void (() => ordersFor('o_1' as OrderId));

// --- Generic constraints: the key decides the return type ---
function groupBy<T, K extends PropertyKey>(items: readonly T[], keyOf: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}
const pluck = <T, K extends keyof T>(items: readonly T[], key: K): T[K][] => items.map((i) => i[key]);

// --- Utility and mapped types: derive DTOs from one source ---
interface User {
  id: UserId;
  email: string;
  passwordHash: string;
  role: 'admin' | 'customer';
  createdAt: Date;
}
type PublicUser = Omit<User, 'passwordHash'>;
type CreateUserInput = Pick<User, 'email'> & { password: string };
type UpdateUserInput = Partial<Pick<User, 'email' | 'role'>>;

// What a client really receives: JSON turns Date into string.
type Serialized<T> = T extends Date ? string
  : T extends string | number | boolean | null | undefined ? T
  : T extends readonly (infer Item)[] ? Serialized<Item>[]
  : { [K in keyof T]: Serialized<T[K]> };
type UserResponse = Serialized<PublicUser>;

// Key remapping with a template literal type.
type ChangeHandlers<T> = { [K in keyof T & string as `on${Capitalize<K>}Change`]?: (value: T[K]) => void };
const handlers: ChangeHandlers<UpdateUserInput> = { onEmailChange: (v) => console.log('email is now', v) };
handlers.onEmailChange?.('asha@example.com');

const toPublic = ({ passwordHash: _omit, ...rest }: User): PublicUser => rest;
const user: User = { id: userId('u_1'), email: 'a@example.com', passwordHash: 'secret', role: 'admin', createdAt: new Date(0) };
const response: UserResponse = JSON.parse(JSON.stringify(toPublic(user)));
console.log(response);
const input: CreateUserInput = { email: 'b@example.com', password: 'long passphrase' };
console.log(Object.keys(input), pluck([user], 'role'), groupBy([user], (u) => u.role).size);

// --- satisfies: check a value without widening it ---
const routes = {
  listOrders: { method: 'GET', path: '/orders' },
  createOrder: { method: 'POST', path: '/orders' },
} satisfies Record<string, { method: 'GET' | 'POST'; path: `/${string}` }>;
const method: 'POST' = routes.createOrder.method; // literal type kept
console.log(method);

// --- Type guards at the boundary ---
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
function parsePort(value: unknown): number {
  if (!isRecord(value) || typeof value['port'] !== 'number') throw new TypeError('port must be a number');
  return value['port'];
}
console.log(parsePort(JSON.parse('{"port":3000}')));
