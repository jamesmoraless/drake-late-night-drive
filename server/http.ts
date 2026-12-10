/** Bits shared by the Vercel functions in api/. */
import { createHash } from 'node:crypto';
import type { VercelRequest } from '@vercel/node';

function clientIp(req: VercelRequest): string {
  const forwarded = req.headers['x-forwarded-for'];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim();
  const real = req.headers['x-real-ip'];
  return first || (Array.isArray(real) ? real[0] : real) || req.socket?.remoteAddress || 'unknown';
}

/** IPs are only ever stored as a salted hash. */
export function ipKey(req: VercelRequest): string {
  const salt = process.env.RATE_LIMIT_SALT ?? 'late-night-drive';
  return createHash('sha256').update(`${salt}:${clientIp(req)}`).digest('hex').slice(0, 32);
}

export function jsonBody(req: VercelRequest): unknown {
  const body: unknown = req.body;
  if (typeof body !== 'string') return body;
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}
