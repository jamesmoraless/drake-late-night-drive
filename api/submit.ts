/**
 * POST /api/submit  (Vercel serverless function)
 *
 * Validates one answer with Claude Haiku, counts it in Supabase, and returns
 * how rare it was and how far the car drives. Secrets come from env only.
 */
import { createHash } from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import promptData from '../data/prompts.json' with { type: 'json' };
import { handleSubmit, type Judge, type Store } from '../server/handler.js';
import { createJudge } from '../server/judge.js';
import { createSupabaseStore } from '../server/supabaseStore.js';
import type { PromptRecord, SubmitError } from '../shared/types.js';

const prompts = promptData as PromptRecord[];

// Reused across warm invocations.
let store: Store | null = null;
let judge: Judge | null = null;

function clientIp(req: VercelRequest): string {
  const forwarded = req.headers['x-forwarded-for'];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim();
  const real = req.headers['x-real-ip'];
  return first || (Array.isArray(real) ? real[0] : real) || req.socket?.remoteAddress || 'unknown';
}

/** IPs are only ever stored as a salted hash. */
function ipKey(req: VercelRequest): string {
  const salt = process.env.RATE_LIMIT_SALT ?? 'late-night-drive';
  return createHash('sha256').update(`${salt}:${clientIp(req)}`).digest('hex').slice(0, 32);
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ code: 'method', error: 'Use POST.' } satisfies SubmitError);
    return;
  }

  const { ANTHROPIC_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!ANTHROPIC_API_KEY || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error('Missing env: ANTHROPIC_API_KEY, SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are all required.');
    res.status(503).json({ code: 'unavailable', error: 'The server is not configured yet.' } satisfies SubmitError);
    return;
  }

  try {
    store ??= createSupabaseStore(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    judge ??= createJudge(ANTHROPIC_API_KEY);
    let body: unknown = req.body;
    if (typeof body === 'string') {
      try {
        body = JSON.parse(body);
      } catch {
        body = null;
      }
    }
    const result = await handleSubmit(body, ipKey(req), { prompts, store, judge });
    res.status(result.status).json(result.body);
  } catch (error) {
    console.error('submit failed', error);
    res
      .status(503)
      .json({ code: 'unavailable', error: 'The judge is off the air. Try again in a moment.' } satisfies SubmitError);
  }
}
