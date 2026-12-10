import type { SubmitError, SubmitRequest, SubmitResponse } from '../shared/types';

export class SubmitFailure extends Error {
  constructor(
    message: string,
    readonly code: SubmitError['code'] | 'network',
  ) {
    super(message);
  }
}

export async function submitAnswer(request: SubmitRequest): Promise<SubmitResponse> {
  let response: Response;
  try {
    response = await fetch('/api/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
  } catch {
    throw new SubmitFailure('No signal. Check your connection and try again.', 'network');
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    /* handled below */
  }
  if (!response.ok || !body || typeof body !== 'object') {
    const error = body as Partial<SubmitError> | null;
    throw new SubmitFailure(error?.error ?? 'The judge is off the air. Try again in a moment.', error?.code ?? 'unavailable');
  }
  return body as SubmitResponse;
}
