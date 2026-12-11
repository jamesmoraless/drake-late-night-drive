/**
 * Plays a full day end to end in a headless browser against a mocked
 * /api/submit that returns a mix of obvious, rare and invalid answers, and
 * saves screenshots of the start, the drive and the CN Tower finish.
 */
import { expect, test, type Page, type Route } from '@playwright/test';
import promptData from '../data/prompts.json' with { type: 'json' };
import { dayNumber, pickDaily, rotationPool, torontoDate } from '../shared/daily';
import { distanceForPopularity, popularityPercent } from '../shared/rarity';
import type { DayAnswers, PromptRecord, SubmitRequest, SubmitResponse } from '../shared/types';

const prompts = promptData as PromptRecord[];
const SHOTS = 'screenshots';

interface Scripted {
  kind: 'obvious' | 'rare' | 'invalid';
  popularity: number;
}

/** Obvious, rare, invalid, rare, rare: enough to reach the tower with one stall on the way. */
const SCRIPT: Scripted[] = [
  { kind: 'obvious', popularity: 0.62 },
  { kind: 'rare', popularity: 0.005 },
  { kind: 'invalid', popularity: 0 },
  { kind: 'rare', popularity: 0.004 },
  { kind: 'rare', popularity: 0 },
];

declare global {
  interface Window {
    __lnd: { phase: string; km: number; routeKm: number };
  }
}

const phase = (page: Page) => page.evaluate(() => window.__lnd.phase);
const km = (page: Page) => page.evaluate(() => window.__lnd.km);
const waitForPhase = (page: Page, name: string) =>
  page.waitForFunction((n) => window.__lnd.phase === n, name, { timeout: 60_000 });

/** Stands in for /api/event and /api/answers, recording the events the page sends. */
async function mockExtras(page: Page, events: { event: string; deviceId: string }[], mine: string[]) {
  await page.route('**/api/event', async (route: Route) => {
    events.push(route.request().postDataJSON() as { event: string; deviceId: string });
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
  });
  await page.route('**/api/answers', async (route: Route) => {
    const date = torontoDate();
    const answers: DayAnswers = {
      date,
      prompts: pickDaily(date, prompts).map((p, i) => ({
        promptId: p.id,
        total: 1284,
        distinct: 41,
        top: [
          { answer: 'One Dance', count: 520, pct: 40 },
          { answer: 'Hotline Bling', count: 310, pct: 24 },
          { answer: mine[i] ?? 'x', count: 14, pct: 1 },
        ],
        rarest: { answer: 'Deep Cut Nobody Knows', count: 1, pct: 0 },
      })),
    };
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answers) });
  });
}

async function mockSubmit(page: Page, requests: SubmitRequest[]) {
  let totalKm = 0;
  await page.route('**/api/submit', async (route: Route) => {
    const body = route.request().postDataJSON() as SubmitRequest;
    const step = SCRIPT[requests.length % SCRIPT.length]!;
    requests.push(body);
    const valid = step.kind !== 'invalid';
    const distanceKm = valid ? distanceForPopularity(step.popularity) : 0;
    totalKm += distanceKm;
    const answered = requests.length;
    const response: SubmitResponse = {
      valid,
      canonicalAnswer: body.answer,
      popularity: step.popularity,
      popularityPct: valid ? popularityPercent(step.popularity) : 0,
      distanceKm,
      totalAnswers: 1284,
      run: body.archive
        ? null
        : {
            totalKm,
            answered,
            percentile: answered >= 5 ? 97 : null,
            finishedPlayers: answered >= 5 ? 1284 : 1283,
            stats:
              answered >= 5
                ? {
                    finished: 1284,
                    rank: 38,
                    averageKm: 4.12,
                    sdKm: 1.74,
                    bestKm: 8,
                    reachedTower: 61,
                    histogram: [9, 22, 41, 67, 96, 121, 139, 148, 142, 127, 104, 82, 61, 49, 38, 38],
                  }
                : null,
          },
    };
    await new Promise((r) => setTimeout(r, 350));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(response) });
  });
}

async function answer(page: Page, text: string) {
  await waitForPhase(page, 'prompt');
  await page.getByLabel('Your answer').fill(text);
  await page.getByRole('button', { name: 'Send it' }).click();
}

test('plays a full day from Humber Bay to the CN Tower', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const requests: SubmitRequest[] = [];
  await mockSubmit(page, requests);
  const events: { event: string; deviceId: string }[] = [];
  const mine: string[] = [];
  await mockExtras(page, events, mine);

  const date = torontoDate();
  const today = pickDaily(date, prompts);
  // Real answers for today's prompts: the most obvious example, a deep cut, and a wrong one.
  const typed = today.map((p, i) =>
    SCRIPT[i]!.kind === 'obvious'
      ? p.example_valid_answers[0]!
      : SCRIPT[i]!.kind === 'invalid'
        ? 'idk, the 6ix?'
        : p.example_valid_answers.at(-1)!,
  );
  mine.push(...typed);
  const distances = SCRIPT.map((s) => (s.kind === 'invalid' ? 0 : distanceForPopularity(s.popularity)));
  const expectedTotal = distances.reduce((a, b) => a + b, 0);

  // --- Start: idling at Humber Bay --------------------------------------
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Late Night Drive' })).toBeVisible();
  await expect(page.getByText(`Day #${dayNumber(date)}`)).toBeVisible();
  // The tier ladder is on the title screen.
  await expect(page.locator('.title-screen .ladder .rung')).toHaveCount(5);
  await expect(page.locator('.title-screen .ladder')).toContainText('Under 3%');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/01-start-title.png` });

  await page.getByRole('button', { name: 'Start the drive' }).click();
  await waitForPhase(page, 'prompt');
  await expect(page.getByText(today[0]!.prompt)).toBeVisible();
  await expect(page.getByText('Prompt 1/5')).toBeVisible();
  await page.waitForTimeout(1200);
  expect(await km(page)).toBe(0);
  await page.screenshot({ path: `${SHOTS}/02-start-humber-bay.png` });

  // --- Prompt 1: obvious answer barely moves the car ---------------------
  await answer(page, typed[0]!);
  await expect(page.locator('.reveal .stamp')).toHaveText('Valid');
  await expect(page.getByText('of drivers said this')).toBeVisible();
  await expect(page.getByText(`+${distances[0]!.toFixed(2)} km`)).toBeVisible();
  await expect(page.locator('.reveal .ladder .rung.active')).toContainText('Obvious');
  await page.screenshot({ path: `${SHOTS}/03-rarity-reveal-obvious.png` });
  await waitForPhase(page, 'prompt');
  const afterObvious = await km(page);
  expect(afterObvious).toBeCloseTo(distances[0]!, 2);
  expect(afterObvious).toBeLessThan(0.3);

  // --- Prompt 2: rare answer, speed burst --------------------------------
  await answer(page, typed[1]!);
  await waitForPhase(page, 'driving');
  await page.waitForFunction((from) => window.__lnd.km > from + 1.1, afterObvious, { timeout: 60_000 });
  await page.screenshot({ path: `${SHOTS}/04-mid-drive-speed-burst.png` });
  await waitForPhase(page, 'prompt');
  const afterRare = await km(page);
  expect(afterRare).toBeCloseTo(afterObvious + distances[1]!, 2);
  expect(afterRare - afterObvious).toBeGreaterThan(2);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/05-mid-route-after-rare-answer.png` });

  // --- Prompt 3: invalid answer stalls the car ---------------------------
  await answer(page, typed[2]!);
  await expect(page.locator('.reveal .stamp')).toHaveText('Not valid');
  await expect(page.getByText('Engine stalled')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/06-invalid-answer-stall.png` });
  await waitForPhase(page, 'prompt');
  expect(await km(page)).toBeCloseTo(afterRare, 5);

  // --- Prompt 4: another rare one ----------------------------------------
  await answer(page, typed[3]!);
  await waitForPhase(page, 'driving');
  await waitForPhase(page, 'prompt');
  const afterFour = await km(page);
  expect(afterFour).toBeCloseTo(afterRare + distances[3]!, 2);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/07-fort-york-after-prompt-4.png` });

  // --- Prompt 5: the run to the tower ------------------------------------
  await answer(page, typed[4]!);
  await waitForPhase(page, 'finish');
  const finalKm = await km(page);
  expect(finalKm).toBeCloseTo(expectedTotal, 2);
  expect(finalKm).toBeGreaterThan(7.4);
  // The tower ceremony: he gets out and dances, leaps, and ends up seated on top.
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${SHOTS}/19-tower-ceremony-dance.png` });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/20-tower-ceremony-leap.png` });
  await page.waitForTimeout(4200);
  await page.screenshot({ path: `${SHOTS}/08-cn-tower-finish.png` });

  // --- Results ------------------------------------------------------------
  await waitForPhase(page, 'results');
  await expect(page.getByTestId('final-distance')).toContainText(expectedTotal.toFixed(2));
  await expect(page.getByText('CN Tower. You made it.')).toBeVisible();
  await expect(page.getByTestId('percentile')).toContainText('further than 97% of today’s 1,284 drivers');
  const share = await page.getByTestId('share-text').innerText();
  expect(share).toContain(`Drake: Late Night Drive #${dayNumber(date)}`);
  expect(share).toContain(`${expectedTotal.toFixed(2)} km → CN Tower`);
  expect(share).toContain('⬜🟪🟥🟪🟪');
  expect(share).toContain('Views from the top');
  expect(share).toContain(`?beat=${expectedTotal.toFixed(2)}&day=${dayNumber(date)}`);
  await expect(page.getByTestId('field-stats')).toContainText('#38');
  await expect(page.getByTestId('field-stats')).toContainText('standard deviations above');
  await expect(page.getByTestId('countdown')).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
  await page.getByRole('button', { name: 'Copy result' }).click();
  await expect(page.getByText('Copied. Go flex.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(share);
  await page.waitForTimeout(2800);
  await page.screenshot({ path: `${SHOTS}/09-results-share-countdown.png` });

  // --- What everyone said, and the anonymous funnel counts ------------------
  await page.getByRole('button', { name: 'See what everyone said' }).click();
  const said = page.getByRole('dialog', { name: 'What everyone said' });
  await expect(said).toContainText('One Dance');
  await expect(said).toContainText(`${typed[1]} (you)`);
  await expect(said).toContainText('Rarest: Deep Cut Nobody Knows');
  await page.screenshot({ path: `${SHOTS}/24-what-everyone-said.png` });
  await said.getByRole('button', { name: 'Done' }).click();
  await expect(said).toHaveCount(0);
  expect(events.map((e) => e.event)).toEqual(['visit', 'start', 'finish', 'share', 'answers']);
  for (const e of events) expect(Object.keys(e).sort()).toEqual(['deviceId', 'event']);

  // The mocked API saw one request per prompt, with the right shape, and no key material.
  expect(requests).toHaveLength(5);
  requests.forEach((request, i) => {
    expect(request.date).toBe(date);
    expect(request.promptId).toBe(today[i]!.id);
    expect(request.answer).toBe(typed[i]);
    expect(request.deviceId).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(Object.keys(request).sort()).toEqual(['answer', 'date', 'deviceId', 'promptId']);
  });
  expect(new Set(requests.map((r) => r.deviceId)).size).toBe(1);

  // --- Drake station: the Spotify player only loads when asked for ---------
  await expect(page.locator('.spotify iframe')).toHaveCount(0);
  await page.getByRole('button', { name: 'Play Drake on Spotify' }).click();
  await expect(page.locator('.spotify iframe')).toHaveAttribute('src', /^https:\/\/open\.spotify\.com\/embed\/playlist\//);
  await expect(page.locator('.radio .station')).toHaveText('SPOTIFY');
  await page.screenshot({ path: `${SHOTS}/13-drake-station-spotify.png` });
  // Minimise keeps the player in the page (so it keeps playing) but folds it away.
  await page.getByRole('button', { name: 'Hide player' }).click();
  await expect(page.locator('.spotify iframe')).toHaveCSS('height', '0px');
  await page.getByRole('button', { name: 'Show player' }).click();
  await expect(page.locator('.spotify iframe')).toHaveCSS('height', '152px');
  await page.getByRole('button', { name: 'Back to the lo-fi station' }).click();
  await expect(page.locator('.spotify iframe')).toHaveCount(0);

  // --- Home goes back to the title screen, and the result is still there --
  await page.getByRole('button', { name: 'Home' }).click();
  await waitForPhase(page, 'title');
  await expect(page.getByRole('heading', { name: 'Late Night Drive' })).toBeVisible();
  await page.getByRole('button', { name: 'See your drive' }).click();
  await waitForPhase(page, 'results');

  // --- One play per day: a reload goes straight back to the result -------
  await page.reload();
  await expect(page.getByRole('button', { name: 'See your drive' })).toBeVisible();
  await page.getByRole('button', { name: 'See your drive' }).click();
  await waitForPhase(page, 'results');
  await expect(page.getByTestId('final-distance')).toContainText(expectedTotal.toFixed(2));
  expect(requests).toHaveLength(5);
  expect(await phase(page)).toBe('results');
  expect(errors).toEqual([]);
});

test('archive mode replays a past day without scoring', async ({ page }) => {
  const requests: SubmitRequest[] = [];
  await mockSubmit(page, requests);
  const date = torontoDate();
  test.skip(dayNumber(date) < 2, 'no past days yet');

  await page.goto('/');
  await page.getByRole('button', { name: 'Archive' }).click();
  await expect(page.getByRole('heading', { name: 'Archive' })).toBeVisible();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/10-archive.png` });
  const firstDay = page.locator('.archive .days button').last();
  const archiveDate = (await firstDay.getAttribute('data-date'))!;
  await firstDay.click();
  await waitForPhase(page, 'prompt');
  const past = pickDaily(archiveDate, prompts);
  await expect(page.getByText(past[0]!.prompt)).toBeVisible();
  await expect(page.getByText(/archive/i).first()).toBeVisible();
  for (const prompt of past) await answer(page, prompt.example_valid_answers[0]!);
  await waitForPhase(page, 'results');
  await expect(page.getByRole('heading', { name: /not scored/ })).toBeVisible();
  await expect(page.getByTestId('share-text')).toHaveCount(0);
  expect(requests).toHaveLength(5);
  for (const request of requests) {
    expect(request.archive).toBe(true);
    expect(request.date).toBe(archiveDate);
  }
  // Nothing was saved for today: the daily run is still available.
  await page.getByRole('button', { name: 'Back to today' }).click();
  await waitForPhase(page, 'prompt');
  await expect(page.getByText('Prompt 1/5')).toBeVisible();
});

test.describe('mobile portrait', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('is playable in portrait', async ({ page }) => {
    const requests: SubmitRequest[] = [];
    await mockSubmit(page, requests);
    const today = pickDaily(torontoDate(), prompts);
    await page.goto('/');
    await page.getByRole('button', { name: 'Start the drive' }).tap();
    await waitForPhase(page, 'prompt');
    const input = page.getByLabel('Your answer');
    const send = page.getByRole('button', { name: 'Send it' });
    // The whole prompt panel sits inside the viewport.
    for (const locator of [input, send]) {
      const box = (await locator.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
      expect(box.y + box.height).toBeLessThanOrEqual(844);
    }
    await answer(page, today[0]!.example_valid_answers[0]!);
    await answer(page, today[1]!.example_valid_answers.at(-1)!);
    await waitForPhase(page, 'driving');
    await page.waitForFunction(() => window.__lnd.km > 1.4, undefined, { timeout: 60_000 });
    await page.screenshot({ path: `${SHOTS}/11-mobile-portrait-mid-drive.png` });
    await waitForPhase(page, 'prompt');
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/12-mobile-portrait-prompt.png` });
  });

  test('shares the result through the system share sheet', async ({ page }) => {
    const date = torontoDate();
    await page.addInitScript((day) => {
      const a = { promptId: 'p', answer: 'a', canonical: 'a', valid: true, popularityPct: 12, distanceKm: 1.3, tier: 'solid' };
      localStorage.setItem(`lnd:day:${day}`, JSON.stringify({ date: day, answers: [a, a, a, a, a], done: true, percentile: null, finishedPlayers: 0 }));
      (window as unknown as { __shared: unknown[] }).__shared = [];
      navigator.share = async (data) => {
        (window as unknown as { __shared: unknown[] }).__shared.push(data);
      };
    }, date);
    await page.goto('/');
    await page.getByRole('button', { name: /results|drive/i }).first().tap();
    const share = page.getByRole('button', { name: 'Share', exact: true });
    await expect(share).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Copy', exact: true })).toBeVisible();
    const text = await page.getByTestId('share-text').innerText();
    await share.tap();
    expect(await page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared)).toEqual([{ text }]);
    for (const name of ['Share', 'Copy', 'Archive', 'Home']) {
      const box = (await page.getByRole('button', { name, exact: true }).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    await page.screenshot({ path: `${SHOTS}/23-mobile-share-button.png` });
  });
});

test('a shared link challenges a friend to beat the distance', async ({ page }) => {
  const day = dayNumber(torontoDate());
  await page.goto(`/?beat=6.4&day=${day}`);
  await expect(page.getByTestId('challenge')).toHaveText('A friend drove 6.40 km today. Beat it.');
  // The address bar is tidied, and the challenge survives a reload.
  expect(new URL(page.url()).search).toBe('');
  await page.screenshot({ path: `${SHOTS}/25-challenge-link.png` });
  await page.reload();
  await expect(page.getByTestId('challenge')).toBeVisible();

  // A link from another day says so instead of comparing different prompts.
  await page.goto(`/?beat=3.2&day=${day + 3}`);
  await expect(page.getByTestId('challenge')).toContainText('on an earlier day');
  // Junk in the link is ignored.
  await page.evaluate(() => localStorage.clear());
  await page.goto('/?beat=%3Cscript%3E&day=1');
  await expect(page.getByRole('button', { name: 'Start the drive' })).toBeVisible();
  await expect(page.getByTestId('challenge')).toHaveCount(0);
});

test('garage shows locked silhouettes and lets you pick an unlocked car', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Garage' }).click();
  await waitForPhase(page, 'garage');
  await expect(page.locator('.garage-head .count')).toHaveText('1 of 10 unlocked');
  // The selector strip shows all ten cars, side by side, none overlapping.
  const squares = page.locator('.garage .strip .dot');
  await expect(squares).toHaveCount(10);
  const xs = await squares.evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().x));
  xs.slice(1).forEach((x, i) => expect(x - xs[i]!).toBeGreaterThan(18));
  await expect(page.locator('.garage .position')).toHaveText('Car 1 of 10 · 1 unlocked');
  await expect(page.locator('.garage h3')).toHaveText('Bottom Sedan');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${SHOTS}/14-garage-starter-car.png` });

  // The next car is locked: a silhouette plus its unlock rule.
  await page.getByRole('button', { name: 'Next car' }).click();
  await expect(page.locator('.garage h3')).toContainText('Ice Runner');
  await expect(page.locator('.garage .lock')).toContainText('Finish your first drive');
  await expect(page.locator('[data-action=choose-car]')).toBeDisabled();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${SHOTS}/15-garage-locked-silhouette.png` });
});

test('an unlocked car can be chosen and is remembered', async ({ page }) => {
  // Fourteen finished days in a row, with one tower run and three rare answers a day.
  await page.addInitScript(() => {
    const a = (tier: string, km: number) => ({ promptId: 'p', answer: 'a', canonical: 'a', valid: true, popularityPct: 1, distanceKm: km, tier });
    for (let i = 0; i < 14; i++) {
      const date = new Date(Date.UTC(2026, 10, 10 + i)).toISOString().slice(0, 10);
      const answers = i === 0 ? [a('obvious', 0.3)] : [a('rare', 2.5), a('rare', 2.5), a('legendary', 2.5)];
      localStorage.setItem(`lnd:day:${date}`, JSON.stringify({ date, answers, done: true, percentile: null, finishedPlayers: 0 }));
    }
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Garage' }).click();
  await expect(page.locator('.garage-head .count')).toHaveText('10 of 10 unlocked');
  for (let i = 0; i < 8; i++) await page.getByRole('button', { name: 'Next car' }).click();
  await expect(page.locator('.garage h3')).toHaveText('Upset Hyper');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/16-garage-upset-hyper.png` });
  await page.locator('[data-action=choose-car]').click();
  await expect(page.locator('[data-action=choose-car]')).toHaveText('Your car');
  await page.locator('[data-action=garage-back]').click();
  await waitForPhase(page, 'title');
  await expect(page.getByText("Tonight's car: Upset Hyper")).toBeVisible();

  await page.reload();
  await waitForPhase(page, 'title');
  await expect(page.getByText("Tonight's car: Upset Hyper")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __lnd: { car: string } }).__lnd.car)).toBe('upset-hyper');
  await page.getByRole('button', { name: /Start the drive|Keep driving/ }).click();
  await waitForPhase(page, 'prompt');
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${SHOTS}/17-driving-upset-hyper.png` });
});

test('settings change the volume and picture, and are remembered', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await expect(dialog).toBeVisible();
  await dialog.locator('input[name=music]').fill('35');
  await dialog.locator('input[name=scanlines]').uncheck();
  await expect(page.locator('#fx')).toHaveClass(/plain/);
  await page.screenshot({ path: `${SHOTS}/18-settings.png` });
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toBeHidden();

  await page.reload();
  await expect(page.locator('#fx')).toHaveClass(/plain/);
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.locator('input[name=music]')).toHaveValue('35');
  await expect(page.locator('input[name=scanlines]')).not.toBeChecked();
});

test('a day under 1 km ends with the walk of shame', async ({ page }) => {
  // Four prompts already answered badly; the fifth is answered here, and is not valid either.
  const date = torontoDate();
  const prompts = pickDaily(date, rotationPool(promptData as PromptRecord[]));
  await page.addInitScript(
    ({ date, ids }) => {
      const answers = ids.map((promptId: string, i: number) => ({
        promptId,
        answer: 'x',
        canonical: 'x',
        valid: i === 0,
        popularityPct: 70,
        distanceKm: i === 0 ? 0.24 : 0,
        tier: i === 0 ? 'obvious' : 'stall',
      }));
      if (!localStorage.getItem(`lnd:day:${date}`)) {
        localStorage.setItem(`lnd:day:${date}`, JSON.stringify({ date, answers, done: false, percentile: null, finishedPlayers: 0 }));
      }
    },
    { date, ids: prompts.slice(0, 4).map((p) => p.id) },
  );
  await page.route('**/api/submit', (route: Route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ valid: false, canonicalAnswer: 'nope', popularity: 0, popularityPct: 0, distanceKm: 0, totalAnswers: 9, run: { totalKm: 0.24, answered: 5, percentile: 2, finishedPlayers: 40 } }),
    }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Keep driving' }).click();
  await waitForPhase(page, 'prompt');
  await answer(page, 'no idea');
  await waitForPhase(page, 'finish');
  await page.waitForTimeout(2400);
  await page.screenshot({ path: `${SHOTS}/21-walk-of-shame-kick.png` });
  await waitForPhase(page, 'results');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${SHOTS}/22-walk-of-shame-curb.png` });

  // The same day unlocks the joke car.
  await page.getByRole('button', { name: 'Home' }).click();
  await page.getByRole('button', { name: 'Garage' }).click();
  await page.getByRole('button', { name: 'Previous car' }).click();
  await expect(page.locator('.garage h3')).toHaveText('Degrassi Chair');
});
