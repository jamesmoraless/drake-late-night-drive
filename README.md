# Drake: Late Night Drive

A daily Drake answer game. Everyone gets the same five open-ended prompts each day. Obvious answers barely move the car. Rare answers send it flying east down the Gardiner Expressway toward the CN Tower. A wrong answer stalls the engine. Your distance in km is your score.

An unofficial fan-made trivia game. Not affiliated with or endorsed by Drake or OVO. All art and music are original and generated in code.

![The CN Tower finish](screenshots/08-cn-tower-finish.png)

| Start at Humber Bay | Mid-drive speed burst | Results |
| --- | --- | --- |
| ![Start](screenshots/02-start-humber-bay.png) | ![Mid-drive](screenshots/04-mid-drive-speed-burst.png) | ![Results](screenshots/09-results-share-countdown.png) |

## How it plays

1. The car idles at Humber Bay. A prompt appears with a text box. You give one answer.
2. The answer is checked for validity, then the rarity is revealed ("12% of drivers said this"), then the car drives a distance based on that rarity. Rare answers get a speed burst.
3. After prompt 5 you see your final distance, where you ended up on the route, your percentile against today's drivers, a copyable share string and a countdown to tomorrow's prompts.
4. One play per day, tracked with localStorage and an anonymous device id. Archive mode replays past days without scoring.

## Stack

- Vite, TypeScript and Three.js for the game. Every texture is drawn on a canvas at runtime and the radio loop is synthesised with WebAudio. There are no image or audio assets.
- `api/submit.ts`, a Vercel serverless function that validates answers with Claude Haiku (`claude-haiku-5-5`) and counts them in Supabase.
- Supabase (Postgres) for answer counts, the validity cache, per-device runs and rate limiting.

```
api/submit.ts            Vercel function: env, IP hashing, wiring
server/handler.ts        The submit flow, with the judge and the store injected
server/judge.ts          Claude Haiku call (structured JSON output)
server/supabaseStore.ts  Supabase reads, writes and RPCs (service role)
server/memoryStore.ts    In-memory store and offline judge for local dev and tests
shared/daily.ts          Toronto date and the seeded daily picker
shared/rarity.ts         Rarity blend and the distance curve
shared/route.ts          The 8 km route and its landmarks
data/prompts.json        120 prompts
src/                     The game: world, car, traffic, HUD, audio, storage
supabase/migrations/     Schema, RLS and RPC functions
tests/                   Unit tests (Vitest)
e2e/                     Full playthrough in a headless browser (Playwright)
screenshots/             Saved by the Playwright run
```

## Local development

Requires Node 20 or newer.

```bash
npm install
npm run dev
```

`npm run dev` needs no keys. The Vite dev server answers `/api/submit` itself, running the real submit handler against an in-memory store and judging answers by matching each prompt's `example_valid_answers`. Counts reset when the dev server restarts.

To run the real function locally, with Claude and Supabase:

```bash
npm i -g vercel
cp .env.example .env.local   # then fill it in
vercel dev
```

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server with the mock API |
| `npm run build` | Typecheck (`tsc --noEmit`) and build the static site into `dist/` |
| `npm test` | Unit tests: daily picker, rarity blend, distance curve, submit handler, share string |
| `npm run e2e` | Builds, then plays a full day in headless Chromium with a mocked `/api/submit` and saves screenshots to `screenshots/`. Run `npx playwright install chromium` once first. |

## Environment variables

Set these in `.env.local` for `vercel dev` and in the Vercel project settings for deploys. They are only ever read by the serverless function. Nothing secret is bundled into the client, and `.env*` files are gitignored.

| Name | Required | Purpose |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | yes | Claude Haiku calls for answer validation |
| `SUPABASE_URL` | yes | Your Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Service role key. Bypasses RLS, so it must stay server-side. |
| `RATE_LIMIT_SALT` | no | Salt for the hashed IP used in rate limiting |

## Supabase setup

1. Create a Supabase project.
2. Apply the migration in `supabase/migrations/`. Either paste it into the SQL editor, or with the Supabase CLI:

   ```bash
   supabase link --project-ref <your-project-ref>
   supabase db push
   ```

3. Copy the project URL and the service role key into your env.

Row level security is enabled on every table and there are no policies, so the `anon` and `authenticated` roles can read and write nothing. Only the serverless function touches the data, using the service role key. The RPC functions are executable by `service_role` only.

## Deploying to Vercel

1. Push this repo to GitHub and import it in Vercel. `vercel.json` sets the build command (`npm run build`), the output directory (`dist`) and the function config. The framework preset is Vite.
2. Add `ANTHROPIC_API_KEY`, `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` under Project Settings, Environment Variables.
3. Deploy. The static site is served from `dist/` and `api/submit.ts` becomes `POST /api/submit`.

From the CLI: `vercel` for a preview, `vercel --prod` for production.

## How scoring works

- **Validation.** Claude Haiku returns JSON only: `{ valid, canonical_answer, baseline_obviousness }`. `canonical_answer` merges spellings, nicknames and typos into one name. Verdicts are cached per prompt and normalized answer, so repeat answers skip the model call. Answers the model does not recognise get a second Haiku call with web search before a verdict is given, so real deep cuts are not rejected.
- **Counting.** Each valid answer increments `answer_counts(date, prompt_id, canonical_answer, count)`. Every answer, valid or not, increments the prompt's daily total. One counted answer per device per prompt per day.
- **Rarity.** Popularity is a blend of the real share among the other drivers and the model's baseline. The real share's weight is `min(1, others / 30)`, so real counts take over completely once 30 other drivers have answered.
- **Garage.** Ten cars in `data/cars.json`, unlocked by streaks, total plays and distance milestones. Progress is stored in the browser. A car changes the look and feel of the drive, never the score.
- **Tiers.** Deep cut (under 3%, 2.00 to 2.50 km), rare (3 to 10%, 1.21 to 2.00 km), solid (10 to 30%, 0.36 to 1.21 km), obvious (30% or more, 0.15 to 0.36 km), stalled (0 km).
- **Distance.** `km = 0.15 + 2.35 * e^(-8 * popularity)`, capped at 2.5 km per prompt. About 0.17 km at 60% popularity, 1.05 km at 12%, 2.15 km at 2%. The route is 8 km.
- **Rate limit.** 30 requests per minute per IP, stored as a salted hash.

## Prompts

`data/prompts.json` holds 120 prompts with `id`, `category`, `prompt`, `validity_notes` and `example_valid_answers`. Prompts flagged `"needs_review": true` are left out of rotation. The daily five are seeded by the date in America/Toronto and no prompt repeats until the pool is used up. The browser bundle only contains each prompt's id, category and text. Example answers and judge notes stay on the server.

Design calls made along the way are logged in [DECISIONS.md](DECISIONS.md).
