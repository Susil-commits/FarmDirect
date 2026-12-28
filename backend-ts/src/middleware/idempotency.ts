import { type Request, type Response, type NextFunction } from 'express';
import { createHash } from 'crypto';
import IdempotencyKey from '../models/IdempotencyKey.js';
import { sendError } from '../utils/apiResponse.js';

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return '[' + value.map(stableStringify).join(',') + ']';
  const entries = Object.keys(value as Record<string, unknown>)
    .sort()
    .map((k) => JSON.stringify(k) + ':' + stableStringify((value as Record<string, unknown>)[k]));
  return '{' + entries.join(',') + '}';
}

export const idempotency = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  const rawKey = req.headers['idempotency-key'];
  const key = typeof rawKey === 'string' ? rawKey.trim() : '';
  if (!key) {
    sendError(res, 'Idempotency-Key header is required', 400);
    return;
  }
  if (key.length > 128) {
    sendError(res, 'Idempotency-Key header must not exceed 128 characters', 400);
    return;
  }

  const userId = req.user?._id;
  if (!userId) {
    sendError(res, 'Authentication required for idempotent requests', 401);
    return;
  }

  const requestHash = createHash('sha256').update(stableStringify(req.body ?? {})).digest('hex');
  const now = new Date();
  
  try {
    const existingKey = await IdempotencyKey.findOneAndUpdate(
      { key, userId },
      {
        $setOnInsert: {
          key,
          userId,
          status: 'pending',
          requestHash,
          createdAt: now,
          expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000)
        }
      },
      { upsert: true, returnDocument: 'before' }
    );

    if (existingKey) {
      if (existingKey.requestHash !== requestHash) {
        sendError(res, 'Idempotency-Key reused with different request body', 422);
        return;
      }

      if (existingKey.status === 'completed') {
        res.setHeader('X-Idempotent-Replay', 'true');
        res.status(existingKey.responseStatus || 200).json(existingKey.responseBody);
        return;
      }

      if (existingKey.status === 'pending') {
        if (now.getTime() - existingKey.createdAt.getTime() > 2 * 60 * 1000) {
          // [FIX H-2] Atomic conditional update: only one racing request wins the CAS;
          // the losers see modifiedCount=0 and correctly get a 409.
          const resetResult = await IdempotencyKey.updateOne(
            { _id: existingKey._id, status: 'pending', createdAt: existingKey.createdAt },
            { $set: { createdAt: now } },
          );
          if (resetResult.modifiedCount === 0) {
            // Another concurrent request already reset it; treat as still-processing
            sendError(res, 'Request is currently processing', 409);
            return;
          }
          // Won the CAS — fall through to next()
        } else {
          sendError(res, 'Request is currently processing', 409);
          return;
        }
      }
    }

    const originalJson = res.json.bind(res);
    res.json = (body: any) => {
      const isSuccess = res.statusCode >= 200 && res.statusCode < 300;
      const orderId = isSuccess && (body?.order?._id || body?.data?._id || null)
        ? (body?.order?._id || body?.data?._id)
        : null;
      
      IdempotencyKey.updateOne(
        { key, userId },
        {
          $set: {
            status: isSuccess ? 'completed' : 'failed',
            responseStatus: res.statusCode,
            responseBody: body,
            orderId
          }
        }
      ).catch(err => console.error('Error saving idempotency key', err));

      return originalJson(body);
    };

    next();
  } catch (error: any) {
    if (error.code === 11000) {
      try {
        const racedKey = await IdempotencyKey.findOne({ key, userId });
        if (racedKey) {
          if (racedKey.requestHash !== requestHash) {
            sendError(res, 'Idempotency-Key reused with different request body', 422);
            return;
          }
          if (racedKey.status === 'completed') {
            res.setHeader('X-Idempotent-Replay', 'true');
            res.status(racedKey.responseStatus || 200).json(racedKey.responseBody);
            return;
          }
          sendError(res, 'Request is currently processing', 409);
          return;
        }
      } catch (raceErr) {
        console.error('Error handling idempotency race condition:', raceErr);
      }
    }
    console.error('Idempotency error:', error);
    sendError(res, 'Internal server error processing idempotency', 500);
  }
};
