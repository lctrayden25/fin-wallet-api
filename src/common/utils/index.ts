import * as crypto from 'crypto';

export const generateRequestId = (): string => {
  return crypto.randomUUID();
};
