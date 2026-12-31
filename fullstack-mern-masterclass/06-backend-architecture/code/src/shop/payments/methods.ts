/** Strategy pattern: one interface, several interchangeable ways to pay. */
export interface PaymentMethod {
  readonly name: string;
  feePaise(totalPaise: number): number;
  charge(orderId: string, amountPaise: number): Promise<{ paymentId: string }>;
}
export const cashOnDelivery: PaymentMethod = {
  name: 'cod',
  feePaise: (total) => (total < 50_000 ? 4_000 : 0),
  charge: async (orderId) => ({ paymentId: `cod_${orderId}` }),
};

/** What a payment provider's library might look like. Not ours to change. */
export interface ProviderSdk {
  createPayment(options: { amount: string; currency: 'INR'; idempotency_key: string }): Promise<{ id: string; state: 'captured' | 'declined'; error_description?: string }>;
}
/** Adapter pattern: the provider's words and types stop here. */
export const createCardPayments = (sdk: ProviderSdk): PaymentMethod => ({
  name: 'card',
  feePaise: () => 0,
  async charge(orderId, amountPaise) {
    const rupees = `${Math.floor(amountPaise / 100)}.${String(amountPaise % 100).padStart(2, '0')}`;
    const payment = await sdk.createPayment({ amount: rupees, currency: 'INR', idempotency_key: orderId });
    if (payment.state !== 'captured') throw new PaymentDeclined(payment.error_description ?? 'Payment was declined');
    return { paymentId: payment.id };
  },
});
export class PaymentDeclined extends Error {}
