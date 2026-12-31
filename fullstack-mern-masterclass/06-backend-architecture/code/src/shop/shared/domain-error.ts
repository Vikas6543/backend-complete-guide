export type DomainErrorCode = 'INVALID' | 'NOT_FOUND' | 'CONFLICT' | 'OUT_OF_STOCK';
/** Knows nothing about HTTP. The web layer translates codes into statuses. */
export class DomainError extends Error {
  readonly code: DomainErrorCode;
  constructor(code: DomainErrorCode, message: string) { super(message); this.code = code; }
}
