# Module 1 theory, part 2: TypeScript for backend code

Lessons 10 to 16. [Part 1](theory.md) covers the runtime.

One idea runs through all of these: **types are erased**. They do not exist when the program runs. TypeScript checks what *your code* does, but it cannot check a request body, a database document or an environment variable. A backend is full of those, so you need runtime validation at every edge and types on the inside.

```mermaid
flowchart LR
  R["Request, env, database<br/>unknown"] --> V["Validation<br/>runtime check"] --> C["Core code<br/>trusted types"] --> S["Response schema<br/>strips private fields"] --> O["Client"]
```

---

## Lesson 10: Interfaces vs types

**In simple terms.** Both can describe an object. `interface` is for object shapes that may be extended. `type` can name anything.

| | `interface` | `type` |
| --- | --- | --- |
| Object shapes, `implements` | Yes | Yes |
| Unions, tuples, mapped and conditional types | No | Yes |
| Declaration merging | Yes | No |
| Combining | `extends`, reports conflicts | `&`, may silently produce `never` |

```ts
interface A { id: string }
interface B extends A { id: number }  // error, right here
type C = A & { id: number };          // no error; C['id'] is never
```

**Where merging is useful.** It lets you extend a library's types. In Module 3 you will add the logged-in user to Express's request:

```ts
declare global {
  namespace Express {
    interface Request { user?: { id: string; role: 'admin' | 'customer' } }
  }
}
```

Two unrelated interfaces with the same global name also merge, which is confusing when accidental.

**How checking works.** TypeScript is *structural*: a value fits if it has the right shape, whatever its name. Extra properties are rejected only for fresh object literals, so a variable with extra fields passes. That is one way `passwordHash` ends up in responses.

**Branded types.** Structural typing treats all string IDs as the same. A brand separates them at compile time with no runtime cost:

```ts
type UserId = Brand<string, 'UserId'>;
type OrderId = Brand<string, 'OrderId'>;
ordersFor(orderId); // compile error: that is not a UserId
```

Brands are optional. They pay off when functions take several IDs.

**Recommendation.** `interface` for object shapes and service contracts, `type` for everything else. Consistency matters more than the choice.

**Common mistake.** `any` for a value you do not know. Use `unknown`, which forces a check. `any` turns checking off for everything it touches.

**Try it.** Brand `CustomerEmail` so it can only be created by a function that validates it.

**Interview check.** Give one thing only `interface` can do and one thing only `type` can do.

---

## Lesson 11: Narrowing and type guards

**In simple terms.** You begin with a broad type and use ordinary checks to make it specific. TypeScript follows your `if` statements.

**How it works.** The compiler performs *control flow analysis*. It understands `typeof`, `instanceof`, `in`, equality, truthiness and discriminant fields.

**Discriminated unions** are the most valuable pattern here. Compare:

```ts
// Allows nonsense: paid with no transaction, or both paid and failed
interface LoosePayment { status: string; transactionId?: string; reason?: string }

// Allows only real states
type Payment =
  | { status: 'pending' }
  | { status: 'paid'; transactionId: string; paidAt: Date }
  | { status: 'failed'; reason: string };
```

Finish the `switch` with `assertNever` so a new status fails compilation everywhere it is not handled:

```ts
default: return assertNever(payment);
```

```mermaid
stateDiagram-v2
  [*] --> pending
  pending --> paid: bank confirms
  pending --> failed: bank declines
  failed --> pending: customer retries
```

**Custom guards**

```ts
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
```

The compiler **trusts** the `value is ...` claim. A wrong guard is as unsafe as a cast, so keep guards small and tested, or let a schema library do it.

**Common mistakes**

- `as Order` on parsed JSON. That checks nothing.
- `if (quantity)` when 0 is valid. Use `quantity !== undefined`.
- Forgetting that narrowing of a mutable variable is lost inside a callback.

**In production.** `catch (error)` gives you `unknown` in strict mode. Narrow with `instanceof` before reading `.message`, because anything can be thrown.

**Try it.** Add a `refunded` state to `Payment` in [10-type-system.ts](code/src/10-type-system.ts). Run the type check and follow the errors.

**Interview check.** How do you make the compiler tell you about an unhandled enum or union case?

---

## Lesson 12: Generics

**In simple terms.** A generic is a parameter for types. It links input to output: "whatever type you give me, I return that type."

**Why not `any`?** `any` forgets the connection. A generic keeps it.

```ts
function pluck<T, K extends keyof T>(items: readonly T[], key: K): T[K][] {
  return items.map((item) => item[key]);
}
pluck(users, 'role'); // ('admin' | 'customer')[]
pluck(users, 'rol');  // compile error
```

- `T` is inferred from the argument.
- `K extends keyof T` is a *constraint*: only real keys are allowed.
- `T[K]` is an *indexed access*: the type of that property.

**Real-world use: a repository contract**

```ts
interface Repository<T extends { id: string }> {
  findById(id: T['id']): Promise<T | null>;
  create(data: Omit<T, 'id'>): Promise<T>;
}
```

**When not to use one.** If a type parameter appears only once in the signature, it links nothing and can go. `function log<T>(value: T): void` is just `log(value: unknown)`.

**Common mistakes**

- `function parse<T>(json: string): T`. This looks safe but is a hidden cast, since the caller picks any `T`. Return `unknown`, or accept a schema.
- Adding generics before there is a second use.

**Try it.** Give `groupBy` a second version returning `Partial<Record<K, T[]>>`. When is `Map` the better return type? *(Any key type, reliable order, and no prototype issues.)*

**Interview check.** Why is a function that returns `T` without receiving anything related to `T` suspicious?

---

## Lesson 13: Utility, mapped and conditional types

**In simple terms.** These build new types from existing ones, so one source of truth feeds every variation.

```mermaid
flowchart TD
  U["User"] -->|"Omit passwordHash"| P["PublicUser"]
  U -->|"Pick + password"| C["CreateUserInput"]
  U -->|"Partial of Pick"| D["UpdateUserInput"]
  P -->|"Serialized"| R["UserResponse<br/>dates become strings"]
```

| Utility | Typical backend use |
| --- | --- |
| `Pick`, `Omit` | Public views of an entity |
| `Partial`, `Required` | PATCH bodies, resolved options |
| `Record<K, V>` | Lookup tables that must cover every key |
| `Readonly` | Configuration |
| `Extract`, `Exclude` | Selecting union members |
| `Awaited`, `ReturnType`, `Parameters` | Deriving types from functions |

**Safety note.** `Omit<User, 'passwordHash'>` removes a field from the *type*. The value still has it, and `res.json(user)` still sends it. You must remove it at runtime too. For API output, prefer `Pick`: a sensitive field added later stays private by default.

**How mapped types work.** They loop over keys:

```ts
type ChangeHandlers<T> = {
  [K in keyof T & string as `on${Capitalize<K>}Change`]?: (value: T[K]) => void;
};
```

**How conditional types work.** `T extends U ? X : Y` is an `if` for types. `infer` captures a part. A bare type parameter *distributes* over unions, so each member is processed on its own.

```ts
type Serialized<T> = T extends Date ? string
  : T extends string | number | boolean | null | undefined ? T
  : T extends readonly (infer Item)[] ? Serialized<Item>[]
  : { [K in keyof T]: Serialized<T[K]> };
```

You have probably met the bug this prevents: `order.createdAt.getTime()` crashes in React because JSON turned the date into a string.

**`satisfies`** checks a value against a type while keeping its precise inferred type. It is ideal for route tables and configuration.

**Common mistake.** Type puzzles nobody can maintain. If a colleague needs ten minutes to read a type, write the shape out.

**Try it.** Write `RequireAtLeastOne<T>` for a PATCH body that must not be empty. Then do it with a schema refinement and compare readability.

**Interview check.** Implement `Pick` from memory.

---

## Lesson 14: Decorators

**Status: optional.** You need them for NestJS and TypeORM. An Express codebase can live happily without them.

**In simple terms.** A decorator wraps a class or method to add behaviour such as timing or access checks, without editing the method body.

**Two incompatible kinds**

| | Standard decorators | Legacy decorators |
| --- | --- | --- |
| Configuration | None | `experimentalDecorators: true` |
| Method signature | `(method, context)` | `(target, key, descriptor)` |
| Parameter decorators | No | Yes |
| Used by | New code | NestJS and similar frameworks |

Check which kind a tutorial uses before copying from it.

**How it works internally.** A decorator is a function that runs **once, when the class is defined**. It may return a replacement method. Stacked decorators apply from the bottom up, so the top one is outermost.

```mermaid
flowchart LR
  Call["refund('o1')"] --> T["@timed"] --> R["@requireRole('admin')"] --> M["original refund()"]
```

[11-decorators.ts](code/src/11-decorators.ts) contains both. In simplified form:

```ts
function timed(method, context) {
  return async function (...args) {
    const start = performance.now();
    try {
      return await method.apply(this, args);
    } finally {
      console.log(context.name, performance.now() - start);
    }
  };
}
```

**Trade-offs.** Decorators remove repetition for cross-cutting concerns, but they hide control flow. A plain higher-order function (`withTiming(refund)`) does the same with no special syntax.

**Runtime support.** Node.js 24 can run simple TypeScript files directly by removing types, but it rejects decorator syntax. Use `tsx` or compile first.

**Common mistakes.** Forgetting `method.apply(this, args)`, which loses `this`. Dropping the return value. Relying on a decorator as the only authorization check when the method can also be reached another way.

**Try it.** Write `@retryable({ attempts: 3 })` using the `retry` helper from Lesson 3.

**Interview check.** When does decorator code run, and in what order do two decorators apply?

---

## Lesson 15: Type-safe API development

**In simple terms.** Describe each endpoint once. Let the server, the client and the validation all come from that description.

**The problem.** You know it from the frontend: someone renames a field in the API, your hand-written `interface` still compiles, and the page breaks in production.

```mermaid
flowchart TD
  C["contract.ts<br/>Zod schemas"] -->|"infers handler types"| S["Server<br/>validates requests"]
  C -->|"infers method types"| K["Client<br/>validates responses"]
  S <-->|"HTTP + JSON"| K
```

**Implementation.** Read these in order:

1. [contract.ts](code/src/api/contract.ts): schemas and the inferred types.
2. [server.ts](code/src/api/server.ts): routing, body limits, validation and errors on plain `node:http`.
3. [client.ts](code/src/api/client.ts): a typed client from the same contract.
4. [api.test.ts](code/test/api.test.ts): proof of the behaviour.

```ts
export const CreateOrderSchema = z.strictObject({
  sku: z.string().min(3).max(40),
  quantity: z.number().int().min(1).max(100),
});
export type CreateOrder = z.infer<typeof CreateOrderSchema>;
```

The type comes *from* the schema, so they cannot disagree. `strictObject` rejects unknown keys, which blocks *mass assignment*: a client adding `"price": 1` or `"role": "admin"` and hoping you save it.

**Why validate responses too?** Parsing the output removes fields that are not in the contract. In the tests, a handler returns `passwordHash` and it never reaches the client.

**Choosing an approach**

| Approach | Good when | Cost |
| --- | --- | --- |
| Shared Zod contract | One TypeScript monorepo | Client and server share a package |
| OpenAPI with generated clients | Public API, several languages | Generation step |
| tRPC | TypeScript on both ends, internal | Not a conventional REST API |
| GraphQL | Many clients needing different data | Server complexity, caching |

Module 3 uses Zod with OpenAPI output, because it works for clients in any language.

**Common mistakes**

- Trusting `req.body as CreateOrder`.
- Using database models as response types.
- Assuming old clients vanish on deploy. Adding an optional field is safe; removing or renaming one is a breaking change.

**In production.** Response validation costs CPU. Measure before removing it from large list endpoints, and keep it in tests regardless.

**Try it.** Add `cancelOrder` to the contract. Note which files fail to compile before you write a handler.

**Interview check.** If TypeScript is strict everywhere, why validate at runtime?

---

## Lesson 16: Project configuration

**In simple terms.** `tsconfig.json` decides how strict the checker is, and what JavaScript comes out. Frontend tools usually hide this. On a backend you own it.

The course configuration is [tsconfig.json](code/tsconfig.json). The options worth understanding:

| Option | Why |
| --- | --- |
| `strict` | **Essential.** Turns on the core checks |
| `noUncheckedIndexedAccess` | `list[0]` may be `undefined`, and now the type says so |
| `exactOptionalPropertyTypes` | "Missing" and "set to undefined" differ, which matters in database updates |
| `module: NodeNext` | Follows Node.js's real module rules |
| `verbatimModuleSyntax` | You write `import type` explicitly; nothing is removed by surprise |
| `rewriteRelativeImportExtensions` | Import `./x.ts` in source, get `./x.js` in output |
| `sourceMap` | Stack traces can point to TypeScript |
| `skipLibCheck` | Skips checking dependency declaration files; faster |

**Checking and running are separate jobs**

```mermaid
flowchart LR
  S["src/*.ts"] --> T["tsc --noEmit<br/>checks types"]
  S --> X["tsx<br/>runs in development"]
  S --> B["tsc build"] --> D["dist/*.js"] --> N["node in production"]
```

`tsx` and Node.js's built-in type stripping will run code that has type errors. CI must run `tsc --noEmit`.

**Ship compiled JavaScript.** Then the production image needs neither TypeScript nor a runtime transpiler, and starts faster:

```bash
npm run build
node --enable-source-maps dist/12-type-safe-api.js
```

**Path aliases.** `@/services/x` resolves in the checker but not in Node.js. Use `imports` in `package.json` (`"#services/*"`), which Node.js understands natively, or keep relative paths.

**Common mistakes**

- `module: ESNext` with bundler resolution for a Node.js server. It compiles, then fails at runtime.
- Putting `typescript` in `dependencies`.
- Adopting a major TypeScript version before checking that your linter and framework support it.

**Adopting strict mode in an old codebase.** Turn on one flag at a time, fix a folder at a time, and stop new `any` with a lint rule.

**Try it.** Turn off `noUncheckedIndexedAccess`, write code that crashes on an empty array, and see that it compiles.

**Interview check.** The app runs with `tsx` but CI fails. What is the most likely explanation?

---

## Official documentation

- [TypeScript Handbook](https://www.typescriptlang.org/docs/handbook/intro.html): [narrowing](https://www.typescriptlang.org/docs/handbook/2/narrowing.html), [generics](https://www.typescriptlang.org/docs/handbook/2/generics.html), [utility types](https://www.typescriptlang.org/docs/handbook/utility-types.html), [decorators](https://www.typescriptlang.org/docs/handbook/decorators.html)
- [TSConfig reference](https://www.typescriptlang.org/tsconfig/)
- [Running TypeScript in Node.js](https://nodejs.org/api/typescript.html)
- [Zod](https://zod.dev/)

[Next: practical examples](practical-examples.md)
