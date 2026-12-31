# Module 6: exercises

## Exercise 1: architecture review (45 min)

Find at least eight problems and name the lesson for each.

```ts
export class OrderService {
  async create(req: Request, res: Response) {
    const user = await UserModel.findById(req.user.id);
    const product = await ProductModel.findById(req.body.productId);
    if (product.stock < 1) return res.status(409).send('No stock');
    await ProductModel.updateOne({ _id: product.id }, { $inc: { stock: -1 } });
    const order = await OrderModel.create({ userId: user.id, productId: product.id });
    if (req.body.method === 'razorpay') {
      const rzp = new Razorpay({ key_id: process.env.KEY, key_secret: process.env.SECRET });
      await rzp.orders.create({ amount: product.price * 100, currency: 'INR' });
    } else if (req.body.method === 'cod') {
      order.fee = 40;
    }
    EventBus.getInstance().emit('order.placed', order);
    sendEmail(user.email, 'Thank you');
    return res.json(order);
  }
}
```

<details><summary>Answers</summary>

1. The service depends on `req` and `res` (Lesson 15).
2. It reads the data of three modules directly (Lesson 4).
3. Checking stock and reducing it are two steps: two buyers can get the last item (Module 4).
4. No compensation when a later step fails: the stock is lost (Lesson 5).
5. The payment library is created inside the service, so it cannot be tested (Lessons 14 and 20).
6. `if` on the payment method (Lesson 19).
7. `product.price * 100` on decimal rupees gives rounding errors (Lesson 20).
8. `order.fee` is set but never saved.
9. A global event bus (Lesson 18).
10. The event can be lost, and it contains the whole database document (Lesson 8).
11. `sendEmail` is not awaited and not queued (Lesson 10).
12. No timeout for the provider (Lesson 6).
13. The order does not store the price at the time of purchase (Lesson 4).

</details>

## Exercise 2: which architecture? (40 min)

Give a recommendation, the biggest risk, and the signal that would make you change your mind.

1. Three developers, a new food-delivery product, launch in four months.
2. 60 developers in seven teams, one codebase, one release every three weeks because of merge conflicts and long tests.
3. An internal tool with 12 forms for 30 employees.
4. A stable shop, in which converting uploaded videos slows down everything else.

<details><summary>Possible answers</summary>

1. Modular monolith. Risk: borders decay under time pressure, so add the boundary test on day one. Signal: teams wait for each other.
2. Strengthen module borders and speed up the pipeline first. Then extract the area that changes most. Risk: a distributed monolith.
3. Layered or MVC. Risk: over-engineering. Signal: the same rule in several places.
4. Keep the monolith and move video conversion into a separate worker behind a queue. That is not "going microservices"; it is one extracted job.

</details>

## Exercise 3: name the pattern (15 min)

1. `passport.use(new GoogleStrategy(...))`
2. A class that makes the old SOAP warehouse look like your `StockReserver`
3. Redux `store.subscribe(listener)`
4. `mongoose.connection`, used everywhere
5. `express()`
6. Passing `props.onSave` to a React component

<details><summary>Answers</summary>1. Strategy. 2. Adapter. 3. Observer. 4. Singleton. 5. Factory. 6. Dependency injection.</details>

## Exercise 4: add UPI (45 min)

Add a `upi` payment method with no fee and a limit of ₹1,00,000. Orders above the limit are cancelled with a clear reason.

**Rule:** you may add code to `payments/methods.ts`, export it, and add it to the list in `compose.ts`. If you need to change `payments/index.ts` beyond the export, or anything in `orders`, stop and ask why.

<details><summary>Solution</summary>

```ts
const UPI_LIMIT_PAISE = 1_00_000_00;
export const createUpiPayments = (collect: (orderId: string, paise: number) => Promise<string>): PaymentMethod => ({
  name: 'upi',
  feePaise: () => 0,
  async charge(orderId, amountPaise) {
    if (amountPaise > UPI_LIMIT_PAISE) throw new PaymentDeclined('UPI allows up to ₹1,00,000');
    return { paymentId: await collect(orderId, amountPaise) };
  },
});
```

`PaymentDeclined` leads to `payment.failed`, which leads to `order.cancelled`. All of that already exists.

</details>

## Exercise 5: reservations that expire (90 min)

If the process stops between reserving stock and saving the order, the stock stays reserved forever. Give each reservation an expiry time.

- Inject the clock, so tests do not wait.
- A confirmed order's reservation must never expire. Which event does inventory need?
- What happens when a payment succeeds one second after the expiry? Write down your decision.

## Exercise 6: a loyalty module (60 min)

Customers get one point for each full ₹100 of a *confirmed* order. The new module must not require any change inside `orders` logic. You will notice that `order.confirmed` has no total. Compare three solutions: extend the event, ask the orders module, or remember the total from `order.placed`.

<details><summary>Discussion</summary>

Extending the event is usually best: adding a field is compatible, and the total is a fact of the confirmation. Asking orders also works, but adds a dependency and a call per event. Remembering `order.placed` needs storage and depends on the order of events. Whatever you choose, a repeated event must not give points twice.

</details>

## Exercise 7: reliable events (2 h)

Connect the shop to the outbox. Orders are saved with `MongoOrderRepository`, and `order.placed` goes into the outbox in the same transaction. A relay hands the messages to the `EventBus`.

Test: stop after the transaction, start a new shop on the same database, and show that the payment still happens, exactly once.

*Hint:* the port must change, because the repository and the outbox need the same session. How do you pass a session without letting MongoDB types into the application layer?

<details><summary>One approach</summary>

Give the repository a method that states the intention: `insertWithEvent(order, event)`. The MongoDB version opens the transaction itself. The application layer only knows that both are saved together. Also remember that `payments` keeps its list of started orders in memory. After a restart it is empty, so it needs a collection with a unique index.

</details>

## Exercise 8: write an ADR (30 min)

Use the template from [Lesson 12](theory.md#lesson-12-choosing-an-architecture). Topic: "Notifications stay in the monolith", or "Notifications become a service". Write at least two consequences that are *bad*.

---

## Mini project: refactor your own API (6–8 h)

Take the API from Module 4 or 5, or a real project of yours.

1. Draw the current dependencies between features.
2. Move the code into modules with one `index.ts` each.
3. Put the most complicated rule into a domain object without imports, and test it without a database.
4. Add the boundary check to your tests.
5. Replace one direct call with an event, and explain why this one.
6. Write one ADR.

**Done when:** all old tests still pass, the boundary test passes, and you can remove one module by deleting its folder and its lines in the composition root.

[Next: best practices](best-practices.md)
