import type { DayAnswers, EventName, SubmitError, SubmitRequest, SubmitResponse } from '../shared/types';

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

const sent = new Set<EventName>();

/** Anonymous funnel count: fire and forget, at most once per page load per event. Never throws. */
export function track(event: EventName, deviceId: string): void {
  if (sent.has(event)) return;
  sent.add(event);
  try {
    void fetch('/api/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event, deviceId }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* counting is optional */
  }
}

/** What everyone said for a day. Today's is only served once this device has finished. */
export async function fetchAnswers(date: string, deviceId: string): Promise<DayAnswers> {
  let response: Response;
  try {
    response = await fetch('/api/answers', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date, deviceId }),
    });
  } catch {
    throw new SubmitFailure('No signal. Check your connection and try again.', 'network');
  }
  const body = (await response.json().catch(() => null)) as DayAnswers | Partial<SubmitError> | null;
  if (!response.ok || !body || !('prompts' in body)) {
    const error = body as Partial<SubmitError> | null;
    throw new SubmitFailure(error?.error ?? 'Answers are not available right now.', error?.code ?? 'unavailable');
  }
  return body;
}
