declare global {
  namespace Express {
    interface Request {
      requestId: string;
      user?: {
        id: string;
        email?: string;
        created_at?: Date;
      } | null;
    }
  }
}

export {};
