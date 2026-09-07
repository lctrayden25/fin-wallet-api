export const jwtSecret = process.env.JWT_SECRET || 'your-secret-key';

export const REQUEST_ID_HEADER = 'x-request-id';
export const IDEMPOTENCY_KEY_HEADER = 'x-idempotency-key';
