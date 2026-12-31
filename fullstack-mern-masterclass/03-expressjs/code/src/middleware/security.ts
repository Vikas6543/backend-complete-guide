import { createHash, timingSafeEqual } from 'node:crypto';
import cors from 'cors';
import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AppError } from '../http/errors.ts';

export const corsPolicy = (origins: readonly string[]): RequestHandler => cors({
  origin: [...origins], // exact matches only
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
  allowedHeaders: ['content-type', 'x-api-key', 'x-request-id'],
  exposedHeaders: ['x-request-id', 'location', 'ratelimit', 'ratelimit-policy', 'retry-after'],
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

const digest = (value: string) => createHash('sha256').update(value).digest();

/** A stand-in for real authentication, which is Module 5. */
export const requireApiKey = (expected: string): RequestHandler => {
  const expectedDigest = digest(expected);
  return (req, _res, next) => {
    const given = req.get('x-api-key');
    if (!given || !timingSafeEqual(digest(given), expectedDigest)) {
      throw new AppError('UNAUTHENTICATED', 'A valid API key is required');
    }
    next();
  };
};
