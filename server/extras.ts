/**
 * Cores of POST /api/event (anonymous funnel counts) and POST /api/answers
 * (what everyone said, shown after a finished day). Store injected for tests.
 */
import { LAUNCH_DATE, PROMPTS_PER_DAY, isDateString, pickDaily, torontoDate } from '../shared/daily.js';
import { EVENT_NAMES, type DayAnswers, type EventName, type PromptRecord, type SubmitError } from '../shared/types.js';
import type { Store } from './handler.js';

const DEVICE_ID = /^[A-Za-z0-9_-]{8,64}$/;
/** Answers shown per prompt. */
export const TOP_ANSWERS = 5;

interface Deps {
  prompts: readonly PromptRecord[];
  store: Store;
  now?: () => Date;
}

const fail = (status: number, code: SubmitError['code'], error: string) => ({ status, body: { code, error } satisfies SubmitError });

/**
 * Counts one step of the funnel, once per device per day. The date is the
 * server's, and only a fixed list of event names is accepted. Counting is a
 * nice-to-have: a storage failure is logged and still answered with ok.
 */
export async function handleEvent(rawBody: unknown, ipKey: string, deps: Deps): Promise<{ status: number; body: { ok: true } | SubmitError }> {
  const { store } = deps;
  if (!(await store.allowRequest(ipKey))) return fail(429, 'rate_limited', 'Too many requests.');
  if (typeof rawBody !== 'object' || rawBody === null) return fail(400, 'bad_request', 'Expected a JSON body.');
  const { event, deviceId } = rawBody as Record<string, unknown>;
  if (typeof deviceId !== 'string' || !DEVICE_ID.test(deviceId)) return fail(400, 'bad_request', 'Invalid deviceId.');
  if (typeof event !== 'string' || !(EVENT_NAMES as readonly string[]).includes(event)) return fail(400, 'bad_request', 'Unknown event.');
  try {
    await store.recordEvent?.(torontoDate(deps.now ? deps.now() : new Date()), deviceId, event as EventName);
  } catch (error) {
    console.error('event not recorded', error);
  }
  return { status: 200, body: { ok: true } };
}

/**
 * The most common valid answers to each of a day's prompts, plus the rarest.
 * Past days are open to everyone. Today's are only shown to a device that has
 * answered all five, so the list can't be used to pick answers.
 */
export async function handleAnswers(rawBody: unknown, ipKey: string, deps: Deps): Promise<{ status: number; body: DayAnswers | SubmitError }> {
  const { store, prompts } = deps;
  if (!(await store.allowRequest(ipKey))) return fail(429, 'rate_limited', 'Easy on the gas. Try again in a minute.');
  if (typeof rawBody !== 'object' || rawBody === null) return fail(400, 'bad_request', 'Expected a JSON body.');
  const { date, deviceId } = rawBody as Record<string, unknown>;
  if (!isDateString(date)) return fail(400, 'bad_request', 'Invalid date.');
  if (typeof deviceId !== 'string' || !DEVICE_ID.test(deviceId)) return fail(400, 'bad_request', 'Invalid deviceId.');
  const today = torontoDate(deps.now ? deps.now() : new Date());
  if (date < LAUNCH_DATE || date > today) return fail(400, 'not_today', 'That day has no answers yet.');
  if (!store.getDayAnswers) return fail(503, 'unavailable', 'Answers are not available right now.');
  if (date === today) {
    const run = await store.getRun(date, deviceId);
    if (!run || run.answered < PROMPTS_PER_DAY) return fail(403, 'not_today', 'Finish today’s drive to see what everyone said.');
  }

  const todays = pickDaily(date, prompts);
  const rows = await store.getDayAnswers(date, todays.map((p) => p.id));
  return {
    status: 200,
    body: {
      date,
      prompts: todays.map((prompt) => {
        const found = rows.find((row) => row.promptId === prompt.id);
        const total = found?.total ?? 0;
        // Most said first; ties in alphabetical order so the list is stable.
        const sorted = [...(found?.answers ?? [])]
          .filter((a) => a.count > 0)
          .sort((a, b) => b.count - a.count || a.answer.localeCompare(b.answer));
        const share = (count: number) => (total > 0 ? Math.round((count / total) * 100) : 0);
        const top = sorted.slice(0, TOP_ANSWERS).map((a) => ({ ...a, pct: share(a.count) }));
        const last = sorted.at(-1);
        // The rarest is only worth calling out when it is not already in the list above.
        const rarest = last && sorted.length > TOP_ANSWERS ? { ...last, pct: share(last.count) } : null;
        return { promptId: prompt.id, total, distinct: sorted.length, top, rarest };
      }),
    },
  };
}
