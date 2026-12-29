import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export const REQUEST_ID_HEADER = 'X-Request-Id';

// Accept an id from the caller (gateway, mobile app) only if it looks safe to log.
const SAFE_ID = /^[A-Za-z0-9._-]{8,128}$/;

/** Gives every request an id, echoes it in X-Request-Id, and pino-http logs it (NFR-60). */
const requestId = (req: Request, res: Response, next: NextFunction) => {
  const incoming = req.get(REQUEST_ID_HEADER);
  req.id = incoming && SAFE_ID.test(incoming) ? incoming : randomUUID();
  res.setHeader(REQUEST_ID_HEADER, String(req.id));
  next();
};

export default requestId;
