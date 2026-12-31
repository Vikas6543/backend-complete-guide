import cors from 'cors';
import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AppError } from '../http/errors.ts';

export const corsPolicy = (origins: readonly string[]): RequestHandler => cors({
  origin: [...origins], // exact matches only
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  allowedHeaders: ['content-type', 'authorization', 'x-request-id'],
  exposedHeaders: ['x-request-id', 'location', 'ratelimit', 'ratelimit-policy', 'retry-after'],
  credentials: true, // lets the listed origins send the refresh cookie
  maxAge: 600,
});

/** Counts live in this process. Several instances need a shared store (Module 7). */
export const limiter = (perMinute: number): RequestHandler => rateLimit({
  windowMs: 60_000,
  limit: perMinute,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, _res, next) => next(new AppError('RATE_LIMITED', 'Too many requests, try again later')),
});
