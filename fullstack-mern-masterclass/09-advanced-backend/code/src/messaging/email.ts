import type { HttpClient } from '../resilience/http-client.ts';

export interface Email { to: string; subject: string; html: string; text: string; /** The same for every attempt of the same email. */ key: string }
export interface Mailer { send(email: Email): Promise<void> }

/** Resend remembers the key for 24 hours, so repeating within that time is safe. */
export const createResendMailer = (http: HttpClient, from: string): Mailer => ({
  async send({ key, to, ...content }) {
    await http.request({ method: 'POST', path: '/emails', repeatable: true, headers: { 'idempotency-key': key }, body: { from, to: [to], ...content } });
  },
});

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });

export function orderPaidEmail(order: { id: string; customerName: string; totalPaise: number }, to: string): Email {
  const total = rupees.format(order.totalPaise / 100);
  return {
    to, key: `order-paid/${order.id}`, subject: `Order ${order.id} is paid`,
    text: `Hello ${order.customerName},\n\nwe have received ${total}. Your order ${order.id} is being packed.`,
    html: `<p>Hello ${escapeHtml(order.customerName)},</p><p>we have received <strong>${total}</strong>. Your order ${escapeHtml(order.id)} is being packed.</p>`, // names are user input
  };
}
