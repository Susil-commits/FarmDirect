import type { Request, Response, NextFunction, RequestHandler } from 'express';

const MAX_SANITIZE_DEPTH = 15;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function trimObject(obj: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (typeof obj === 'string') return obj.trim();
  if (depth >= MAX_SANITIZE_DEPTH) return obj;
  if (obj === null || typeof obj !== 'object') return obj;
  if (seen.has(obj)) return obj;
  seen.add(obj);

  if (Array.isArray(obj)) {
    return obj.map((item) => trimObject(item, depth + 1, seen));
  }

  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    result[key] = trimObject(value, depth + 1, seen);
  }
  return result;
}

export const trimStrings: RequestHandler = (req: Request, _res: Response, next: NextFunction) => {
  if (req.body && typeof req.body === 'object') {
    req.body = trimObject(req.body);
  }
  next();
};

export const normalizeEmail: RequestHandler = (req: Request, _res: Response, next: NextFunction) => {
  if (req.body?.email && typeof req.body.email === 'string') {
    req.body.email = req.body.email.trim().toLowerCase();
  }
  next();
};

export function sanitizeField(...fields: string[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    for (const field of fields) {
      if (req.body?.[field] && typeof req.body[field] === 'string') {
        req.body[field] = (req.body[field] as string)
          .replace(/[&<>"']/g, (match) => {
            switch (match) {
              case '&': return '&amp;';
              case '<': return '&lt;';
              case '>': return '&gt;';
              case '"': return '&quot;';
              case "'": return '&#39;';
              default: return match;
            }
          })
          .trim();
      }
    }
    next();
  };
}
