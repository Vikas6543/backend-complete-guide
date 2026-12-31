import express, { type ErrorRequestHandler, type Express, type Request } from 'express';
import { z } from 'zod';
import { FILE_TYPES, MAX_BYTES, UploadError, type UploadService } from './files/upload.service.ts';
import { idempotent, type IdempotencyStore } from './idempotency/idempotency.ts';
import { PaymentError, type PaymentService } from './payments/payment.service.ts';
import { CircuitOpenError } from './resilience/circuit-breaker.ts';
import { HttpError, NoAnswerError } from './resilience/http-client.ts';

export interface AppDeps {
  payments: PaymentService; uploads: UploadService; idempotency: IdempotencyStore;
  /** From Module 5. Throws UnauthenticatedError. */
  userId: (req: Request) => string;
  onError: (error: unknown) => void;
}
export class UnauthenticatedError extends Error {}
const OrderId = z.string().regex(/^[\w-]{1,40}$/);
const Checkout = z.strictObject({ orderId: OrderId });
const Confirm = z.strictObject({ orderId: OrderId, razorpay_payment_id: z.string().regex(/^pay_\w{1,40}$/), razorpay_signature: z.string().max(128) });
const Begin = z.strictObject({ type: z.enum(FILE_TYPES), size: z.int().min(1).max(MAX_BYTES) });
const STATUS = { NOT_FOUND: 404, CONFLICT: 409, INVALID_SIGNATURE: 400, NOT_UPLOADED: 409, REJECTED: 422, TOO_MANY: 429 } as const;

export function createApp({ payments, uploads, idempotency, userId, onError }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');

  // BEFORE express.json(): the signature covers the exact bytes.
  app.post('/webhooks/razorpay', express.raw({ type: 'application/json', limit: '256kb' }), async (req, res) => {
    const eventId = req.get('x-razorpay-event-id');
    if (!Buffer.isBuffer(req.body) || !eventId || eventId.length > 100) { res.sendStatus(400); return; }
    await payments.receiveWebhook(req.body.toString('utf8'), req.get('x-razorpay-signature') ?? '', eventId);
    res.sendStatus(200); // a repeated event is a success too
  });

  app.use(express.json({ limit: '20kb' }));
  app.post('/payments/checkout', idempotent(idempotency, userId, async (req) =>
    ({ status: 201, body: { data: await payments.checkout(userId(req), Checkout.parse(req.body).orderId) } })));
  app.post('/payments/confirm', async (req, res) => {
    const body = Confirm.parse(req.body);
    const status = await payments.confirm(userId(req), body.orderId, { paymentId: body.razorpay_payment_id, signature: body.razorpay_signature });
    res.status(status === 'paid' ? 200 : 202).json({ data: { status } });
  });
  app.post('/uploads', async (req, res) => {
    const { type, size } = Begin.parse(req.body);
    res.status(201).json({ data: await uploads.begin(userId(req), type, size) });
  });
  app.post('/uploads/:id/finish', async (req, res) => { res.json({ data: await uploads.finish(userId(req), z.uuid().parse(req.params.id)) }); });

  const errors: ErrorRequestHandler = (error, _req, res, _next) => {
    const send = (status: number, code: string) => res.status(status).json({ error: { code } });
    if (error instanceof z.ZodError) return void send(400, 'INVALID');
    if (error instanceof UnauthenticatedError) return void send(401, 'UNAUTHENTICATED');
    if (error instanceof PaymentError || error instanceof UploadError) return void send(STATUS[error.code], error.code);
    onError(error);
    // Someone else's failure is not "500, our bug". And never pass their message on.
    if (error instanceof CircuitOpenError || error instanceof NoAnswerError || error instanceof HttpError) return void send(503, 'TRY_LATER');
    send(500, 'INTERNAL');
  };
  app.use(errors);
  return app;
}
