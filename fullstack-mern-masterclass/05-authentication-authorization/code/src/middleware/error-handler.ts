import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer from 'multer';
import type { Logger } from 'pino';
import { AppError } from '../http/errors.ts';

export const notFound: RequestHandler = (req) => {
  throw new AppError('ROUTE_NOT_FOUND', `No route for ${req.method} ${req.path}`);
};

/** Translate errors from Express and its libraries into ours. */
function normalise(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof multer.MulterError) {
    return error.code === 'LIMIT_FILE_SIZE'
      ? new AppError('PAYLOAD_TOO_LARGE', 'File is too large', { cause: error })
      : new AppError('BAD_REQUEST', 'Invalid file upload', { cause: error });
  }
  // Body parser and router errors carry a 4xx status. Their messages may echo
  // input, so send our own wording.
  const status = (error as { status?: unknown } | null)?.status;
  if (status === 413) return new AppError('PAYLOAD_TOO_LARGE', 'Request body is too large', { cause: error });
  if (status === 415) return new AppError('UNSUPPORTED_MEDIA_TYPE', 'Unsupported encoding or charset', { cause: error });
  if (typeof status === 'number' && status >= 400 && status < 500) {
    return new AppError('BAD_REQUEST', 'Request could not be read', { cause: error });
  }
  return new AppError('INTERNAL', 'Something went wrong', { cause: error });
}

// Express recognises error middleware by its FOUR parameters.
export const errorHandler = (logger: Logger): ErrorRequestHandler => (error, _req, res, next) => {
  const appError = normalise(error);
  if (appError.status >= 500) logger.error({ err: appError.cause ?? appError }, 'unhandled error');
  if (res.headersSent) return next(error); // too late to answer; Express closes the connection
  if (appError.status === 413) res.set('connection', 'close');
  res.status(appError.status).json({
    error: {
      code: appError.code,
      message: appError.message,
      ...(appError.details === undefined ? {} : { details: appError.details }),
      requestId: res.get('x-request-id'),
    },
  });
};
