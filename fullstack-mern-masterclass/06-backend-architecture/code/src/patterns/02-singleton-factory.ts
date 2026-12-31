// npm run ex src/patterns/02-singleton-factory.ts

// SINGLETON. In Node.js a module is evaluated once, so an exported instance is
// already a singleton. The classic getInstance() class adds nothing but a
// hidden dependency that tests cannot replace.
class Counter { value = 0; next() { return ++this.value; } }
class GlobalCounter extends Counter {
  static #instance: GlobalCounter | undefined;
  static getInstance() { return (this.#instance ??= new GlobalCounter()); }
}
const createInvoiceHidden = () => `INV-${GlobalCounter.getInstance().next()}`;
console.log('hidden state leaks between tests:', createInvoiceHidden(), createInvoiceHidden());

// Better: create ONE in the composition root and pass it in.
const invoiceService = (counter: Counter) => ({ create: () => `INV-${counter.next()}` });
console.log('each test starts fresh:', invoiceService(new Counter()).create(), invoiceService(new Counter()).create());

// FACTORY. One place decides which implementation to build.
interface Mailer { send(to: string): string }
type MailConfig = { provider: 'console' } | { provider: 'smtp'; host: string };
function createMailer(config: MailConfig): Mailer {
  switch (config.provider) {
    case 'console': return { send: (to) => `printed mail to ${to}` };
    case 'smtp': return { send: (to) => `sent to ${to} through ${config.host}` };
  }
}
console.log(createMailer({ provider: 'console' }).send('a@example.com'));
console.log(createMailer({ provider: 'smtp', host: 'mail.example.com' }).send('a@example.com'));
