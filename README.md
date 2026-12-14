# Drake: Late Night Drive

A daily Drake answer game. Everyone gets the same five open-ended prompts each day. Obvious answers barely move the car. Rare answers send it flying east down the Gardiner Expressway toward the CN Tower. A wrong answer stalls the engine. Your distance in km is your score.

An unofficial fan-made trivia game. Not affiliated with or endorsed by Drake, OVO or Spotify. The art and the lo-fi radio loop are original and generated in code. The optional Drake station is the official Spotify embed.

![The CN Tower finish: the driver seated on the tower, beside the results card with daily stats](screenshots/09-results-share-countdown.png)

## Screenshots

| Title, with the rarity tiers | First prompt at Humber Bay |
| --- | --- |
| ![Title screen](screenshots/01-start-title.png) | ![Start](screenshots/02-start-humber-bay.png) |

| Rarity reveal | Speed burst after a rare answer |
| --- | --- |
| ![Rarity reveal](screenshots/03-rarity-reveal-obvious.png) | ![Speed burst](screenshots/04-mid-drive-speed-burst.png) |

| A wrong answer stalls the engine | Seated on the tower |
| --- | --- |
| ![Stall](screenshots/06-invalid-answer-stall.png) | ![Tower finish](screenshots/08-cn-tower-finish.png) |

| Garage | Locked cars are silhouettes |
| --- | --- |
| ![Garage](screenshots/16-garage-upset-hyper.png) | ![Locked car](screenshots/15-garage-locked-silhouette.png) |

| Driving an unlocked car | Settings |
| --- | --- |
| ![Upset Hyper on the road](screenshots/17-driving-upset-hyper.png) | ![Settings](screenshots/18-settings.png) |

| Tower ending: the two-step | Tower ending: the leap |
| --- | --- |
| ![Dance](screenshots/19-tower-ceremony-dance.png) | ![Leap](screenshots/20-tower-ceremony-leap.png) |

| Walk of shame: kicking the tyre | Walk of shame: on the curb |
| --- | --- |
| ![Kick](screenshots/21-walk-of-shame-kick.png) | ![Curb](screenshots/22-walk-of-shame-curb.png) |

| Drake station (Spotify embed) | Archive |
| --- | --- |
| ![Drake station](screenshots/13-drake-station-spotify.png) | ![Archive](screenshots/10-archive.png) |

| Mobile, mid-drive | Mobile, prompt |
| --- | --- |
| ![Mobile mid-drive](screenshots/11-mobile-portrait-mid-drive.png) | ![Mobile prompt](screenshots/12-mobile-portrait-prompt.png) |

Every screenshot is saved by the Playwright run (`npm run e2e`).

## How it plays

1. The car idles at Humber Bay. A prompt appears with a text box. You give one answer.
2. The answer is checked for validity, then the rarity is revealed ("12% of drivers said this"), then the car drives a distance based on that rarity. Rare answers get a speed burst.
3. After prompt 5 you see your final distance, where you ended up on the route, how you did against today's drivers (see Daily stats), a share string (copy it, or on a phone send it through the system share sheet) and a countdown to tomorrow's prompts.
4. One play per day, tracked with localStorage and an anonymous device id. Archive mode replays past days without scoring.

### Rarity tiers

The tier ladder is shown on the title screen and after every answer.

| Tier | Share of drivers who said it | Distance |
| --- | --- | --- |
| Deep cut | Under 3% | 2.12 to 2.50 km |
| Rare | 3% to 10% | 1.46 to 2.12 km |
| Solid | 10% to 30% | 0.58 to 1.46 km |
| Obvious | 30% or more | 0.21 to 0.58 km |
| Stalled | Not valid | 0 km |

The CN Tower is at 7.4 km. Three rare answers and two solid ones get there. The road runs on to 8 km.

### Endings

- **CN Tower (7.4 km or more).** The driver gets out, does a two-step beside the car, then leaps to the top of the tower. The camera flies up with him and pulls back to a wide shot of the pod with a small figure sitting on its edge.
- **Walk of shame (under 1 km).** He gets out, kicks the rear tyre twice, hops about holding his foot, trudges to a curb and sits with his head in his hands.
- **Anything in between.** The camera drifts over the car where it stopped.

The driver is an original blocky figure in a red puffer jacket. Reopening a finished day shows him where he ended up.

### Daily stats

There is no named leaderboard: players are anonymous. Instead the results card compares you with everyone who finished that day:

- Your rank ("#38 of 1,284") and the share of drivers you beat.
- Today's average distance, today's best, and how many drivers reached the tower.
- A chart of where the finished drivers ended up, in half-kilometre steps from 0 to 8 km, with a bell curve drawn from the day's average and standard deviation and a marker for your drive ("2.0 standard deviations above today's average").

The bars are real counts. The bell curve is a summary laid over them and only appears once five drivers have finished. The stats are a snapshot from the moment you finish.

### What everyone said

After finishing, "See what everyone said" lists the five most common valid answers to each prompt with their share and count, marks yours, and calls out the rarest one. Today's list is only served to a device that has answered all five prompts, so it can't be used to pick answers. Past days are open to everyone.

### Sharing and challenge links

The share text ends with a link that carries your distance (`?beat=7.64&day=10`). A friend who opens it sees "A friend drove 7.64 km today. Beat it." on the title screen, and their results card says by how much they won or lost. A link from an earlier day says so instead, since the prompts are different. Pasted into a chat or a post, the link shows a preview image of the title screen (`public/og.png`).

### Visitor counts

The game counts six steps once per browser per day: visit, start, finish, share, arrived by a challenge link, and opened "what everyone said". Only the anonymous device id, the date and the step name are stored: no IP address, no personal data. To read the numbers, open the `daily_funnel` view in the Supabase table editor: one row per day.

### Garage

Ten original low-poly cars with invented names and no badges, defined in `data/cars.json`. A car changes how the drive looks and feels, never the score. Unlocks are worked out from the finished drives stored in the browser, so progress is per device.

| Car | Unlock |
| --- | --- |
| Bottom Sedan | Yours from the start |
| Ice Runner | Finish your first drive |
| Motto Classic | Play 3 days in a row |
| Continental Drop | Finish 5 drives |
| Starlight Phantom | Reach Rogers Centre in one day |
| Six Vision | Play 7 days in a row |
| Sticky Crawler | Get 3 rare answers in one day |
| Wedge 40 | Reach the CN Tower once |
| Upset Hyper | Play 14 days in a row |
| Degrassi Chair | Finish a day with under 1 km |

### Radio and settings

The radio plays an original lo-fi loop. The Drake button in the radio panel opens Spotify's official "This Is Drake" player instead: full songs for listeners logged in to Spotify, 30 second previews otherwise. "Hide player" folds it down to a thin bar while the music keeps playing. Settings (the gear in the radio panel, or the title screen) has music and effects volume, mute, scanlines, and speed lines and camera shake. They are saved in the browser.

## Stack

- Vite, TypeScript and Three.js for the game. Every texture is drawn on a canvas at runtime and the radio loop is synthesised with WebAudio. There are no image or audio assets in the repo.
- `api/submit.ts`, a Vercel serverless function that validates answers with Claude Haiku (`claude-haiku-5-5`) and counts them in Supabase.
- Supabase (Postgres) for answer counts, the validity cache, per-device runs and rate limiting.

```
api/submit.ts            Vercel function: env, IP hashing, wiring
server/handler.ts        The submit flow, with the judge and the store injected
server/judge.ts          Claude Haiku judge: first pass, then web search for unsure answers
server/supabaseStore.ts  Supabase reads, writes and RPCs (service role)
server/memoryStore.ts    In-memory store and offline judge for local dev and tests
shared/daily.ts          Toronto date and the seeded daily picker
shared/rarity.ts         Rarity blend and the distance curve
shared/route.ts          The 8 km route and its landmarks
shared/garage.ts         Cars and their unlock rules
data/prompts.json        120 prompts
data/cars.json           The ten garage cars
src/                     The game: world, cars, garage, traffic, HUD, audio, settings, storage
supabase/migrations/     Schema, RLS and RPC functions (three files, applied in order)
tests/                   Unit tests (Vitest)
e2e/                     Browser tests in headless Chromium (Playwright)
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
| `npm test` | Unit tests: daily picker and rotation, rarity blend, distance curve, submit handler and daily stats, judge requests, share string, garage unlock rules |
| `npm run e2e` | Builds, then plays a full day to the tower ending, the archive, mobile portrait, the garage, settings and the walk of shame in headless Chromium with a mocked `/api/submit`, and saves screenshots to `screenshots/`. Run `npx playwright install chromium` once first. |

## The secret level

Add `/drizzy-crib` to the URL to walk around a low-poly impression of the house: no score, no timer. Open the doors, the fridge, the watch drawer and the garage, try on the hat, miss some shots on the court, find the vault. Stairs in the front hall lead to an upstairs and a basement. Each room has its own song through the official Spotify player (off until you press "House music"). It is a parody set built from published photos and videos, not a floor plan. Code lives in `src/crib/`.

## Environment variables

Set these in `.env.local` for `vercel dev` and in the Vercel project settings for deploys. They are only ever read by the serverless function. Nothing secret is bundled into the client, and `.env*` files are gitignored.

| Name | Required | Purpose |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | yes | Claude Haiku calls for answer validation, including web search for answers it does not recognise |
| `SUPABASE_URL` | yes | Your Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | yes | Service role key. Bypasses RLS, so it must stay server-side. |
| `RATE_LIMIT_SALT` | no | Salt for the hashed IP used in rate limiting |

## Supabase setup

1. Create a Supabase project.
2. Apply both migrations in `supabase/migrations/`, in filename order: `20261210000000_late_night_drive.sql` (tables, RLS and scoring functions), then `20261211000000_daily_stats.sql` (the read-only daily stats function), then `20261212000000_visitor_counts.sql` (the visitor counts table and the `daily_funnel` view). The game works without the last two; it just shows no stats and counts no visitors. Either paste each file into the SQL editor, or with the Supabase CLI:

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
- **Distance.** `km = 0.2 + 2.3 * e^(-6 * popularity)`, capped at 2.5 km per prompt. About 0.26 km at 60% popularity, 1.32 km at 12%, 2.24 km at 2%. The route is 8 km and the CN Tower is at 7.4 km. The tier table is under How it plays.
- **Daily stats.** When a device's fifth answer is scored, the function also returns that day's field from `player_runs`: finished count, rank, average, standard deviation, best, tower count and a 16-bucket histogram. Distances are capped at 8 km. If the stats query fails the answer is still returned, without stats.
- **Rate limit.** 30 requests per minute per IP, stored as a salted hash.

## Prompts

`data/prompts.json` holds 120 prompts with `id`, `category`, `prompt`, `validity_notes` and `example_valid_answers`. Prompts flagged `"needs_review": true` are left out of rotation. The daily five are seeded by the date in America/Toronto. No prompt repeats until the pool is used up (22 days with the current 111 prompts), and a prompt never returns within 11 days when the pool reshuffles. The browser bundle only contains each prompt's id, category and text. Example answers and judge notes stay on the server.

Design calls made along the way are logged in [DECISIONS.md](DECISIONS.md).
