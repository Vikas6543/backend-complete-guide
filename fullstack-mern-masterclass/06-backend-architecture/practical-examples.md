# Module 6: practical examples

Run from the `code` folder.

| Command | Shows |
| --- | --- |
| `npm run ex src/patterns/01-solid.ts` | SOLID, including a broken substitute |
| `npm run ex src/patterns/02-singleton-factory.ts` | Why global state hurts, and a factory |
| `npm run ex src/shop/demo.ts` | One paid and one declined order |

## The shop

```text
src/shop/
├── compose.ts            creates and connects everything
├── shared/               events and errors; depends on no module
├── catalog/index.ts      simple data, one file
├── inventory/index.ts    reservations
├── payments/             strategies and an adapter
├── notifications/        only listens
└── orders/
    ├── index.ts          the only public file
    ├── domain/           rules
    ├── application/      steps and ports
    └── infrastructure/   in memory, MongoDB
```

The demo prints:

```text
  message to asha: Order o1 is confirmed
1 keyboard(s): confirmed, stock left: 4
  message to asha: Order o2 was cancelled: Limit exceeded
3 keyboard(s): cancelled, stock left: 4
```

Follow the second order. Three keyboards were reserved, so for a moment only one was left. The payment was declined, `order.cancelled` was published, and inventory put them back. Orders did not call inventory for that. It does not even know who listened.

## Reading guide

1. [order.ts](code/src/shop/orders/domain/order.ts). What can never happen to an order?
2. [ports.ts](code/src/shop/orders/application/ports.ts), then [order.service.ts](code/src/shop/orders/application/order.service.ts). Which imports are missing that you would expect?
3. [orders/index.ts](code/src/shop/orders/index.ts). How small is the public part?
4. [compose.ts](code/src/shop/compose.ts). The only file that knows everything.
5. [shop.test.ts](code/test/shop.test.ts). Eight tests without a server or database, because everything is passed in.
6. [repository.test.ts](code/test/repository.test.ts). One contract, two implementations.

## Swapping the database

```ts
createShop({ ...options, orders: new MongoOrderRepository(db) });
```

Nothing else changes. The last test in [repository.test.ts](code/test/repository.test.ts) runs the complete shop this way.

## Using it from Express

The web layer translates and does nothing else. This sketch is not covered by the tests:

```ts
const STATUS = { INVALID: 400, NOT_FOUND: 404, CONFLICT: 409, OUT_OF_STOCK: 409 } as const;

export const createOrderRoutes = (orders: OrdersModule) => express.Router()
  .post('/orders', async (req, res) => {
    const body = placeOrderSchema.parse(req.body);                          // format
    const result = await orders.place({ ...body, customerId: req.user.id }); // identity from the token
    res.status(201).json({ data: result });
  });

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (!(error instanceof DomainError)) return next(error);
  res.status(STATUS[error.code]).json({ error: { code: error.code, message: error.message } });
};
```

## A webhook route in Express

Also a sketch. The order of the lines matters: the raw route comes *before* the global `express.json()`.

```ts
const receive = createWebhookReceiver(secret, (id, event) => queue.add(id, event));

app.post('/webhooks/payments', express.raw({ type: 'application/json', limit: '100kb' }), (req, res) => {
  const result = receive(req.body.toString('utf8'), req.get('x-signature') ?? '');
  res.sendStatus(result === 'invalid' ? 400 : 200);   // a repeat is also a success
});
app.use(express.json());
```

[Next: exercises](exercises.md)
