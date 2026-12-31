// npm run ex src/shop/demo.ts
import { createShop } from './compose.ts';

let n = 0;
const shop = createShop({
  products: [{ id: 'kb', name: 'Keyboard', pricePaise: 499_900 }],
  stock: { kb: 5 },
  sdk: { createPayment: async ({ amount }) => (Number(amount) > 10_000 ? { id: 'p', state: 'declined', error_description: 'Limit exceeded' } : { id: 'pay_1', state: 'captured' }) },
  notify: async (customer, message) => console.log(`  message to ${customer}: ${message}`),
  newId: () => `o${++n}`,
  onHandlerError: (event, subscriber, error) => console.error(event, subscriber, error),
});
for (const quantity of [1, 3]) {
  const { orderId } = await shop.orders.place({ customerId: 'asha', method: 'card', lines: [{ productId: 'kb', quantity }] });
  console.log(`${quantity} keyboard(s): ${(await shop.orders.get(orderId)).status}, stock left: ${await shop.inventory.available('kb')}`);
}
