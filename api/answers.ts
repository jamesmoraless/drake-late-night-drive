/**
 * POST /api/answers  (Vercel serverless function)
 *
 * Returns the most common answers to a day's prompts. Today's only after the device has finished.
 */
import type { VercelRequest, VercelResponse } from '@vercel/node';
import promptData from '../data/prompts.json' with { type: 'json' };
import { handleAnswers } from '../server/extras.js';
import type { Store } from '../server/handler.js';
import { ipKey, jsonBody } from '../server/http.js';
import { createSupabaseStore } from '../server/supabaseStore.js';
import type { PromptRecord, SubmitError } from '../shared/types.js';

const prompts = promptData as PromptRecord[];
let store: Store | null = null;

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ code: 'method', error: 'Use POST.' } satisfies SubmitError);
    return;
  }
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    res.status(503).json({ code: 'unavailable', error: 'The server is not configured yet.' } satisfies SubmitError);
    return;
  }
  try {
    store ??= createSupabaseStore(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const result = await handleAnswers(jsonBody(req), ipKey(req), { prompts, store });
    res.status(result.status).json(result.body);
  } catch (error) {
    console.error('answers failed', error);
    res.status(503).json({ code: 'unavailable', error: 'Not available right now.' } satisfies SubmitError);
  }
}
