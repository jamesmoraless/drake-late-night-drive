# Decisions

Calls made while building from SPEC.md, where the spec left room or two parts pulled against each other.

## Game rules

- **Route landmarks.** The spec names four end points (Ontario Place, Fort York, Rogers Centre, CN Tower). A weak run can stop short of Ontario Place, so the route has seven stretches: Humber Bay (0 km), Sunnyside (1.2), Ontario Place (2.6), Exhibition Place (3.8), Fort York (5.0), Rogers Centre (6.4), CN Tower (7.4). The route is 8 km.
- **The CN Tower stretch starts at 7.4 km.** Five answers cap out at 12.5 km, but a day with one stall and one obvious answer tops out near 7.7 km. Starting the tower stretch at 7.4 km keeps the finish reachable without a perfect run.
- **Score is capped at the route length.** Total distance is clamped to 8.00 km. Reaching the tower is the win, and the percentile compares clamped totals.
- **Distance curve.** `km = 0.15 + 2.35 * e^(-8p)` where `p` is popularity. It gives about 0.17 km for an obvious answer (60%), 2.15 km for a very rare one (2%) and exactly 2.5 km at the cap.
- **Rarity blend.** The real share is measured against the *other* drivers: `(count - 1) / (total - 1)`, weighted `min(1, others / 30)`, with the rest on the model's baseline. Counting your own answer (the first version) put the first driver of the day at 100% and capped even a one-of-a-kind answer near 1.7 km on a quiet day, which made the tower unreachable in early play-testing.
- **Invalid answers count as drivers.** The prompt's daily total includes players who stalled, so "12% of drivers said this" is a share of everyone who answered.
- **Percentile.** The share of today's other finished drivers you went further than. The first finisher of the day sees a "check back later" line instead of a number.
- **Tiers.** Stall, obvious (30%+), solid (10 to 30%), rare (3 to 10%) and deep cut (under 3%). Rare and deep cut get the speed burst. The share string uses 🟥 ⬜ 🟨 🟩 🟪. The tier ladder, with the distance each tier is worth, is shown on the title screen and after every answer, and the distance meter shows how far the tower still is.
- **Launch date is 2026-12-01** (day #1), so the archive has past days from the start.
- **Daily picker.** The pool is shuffled once per cycle with a PRNG seeded by the cycle number, then dealt five a day. With 111 prompts in rotation a cycle is 22 days. The one leftover prompt sits out that cycle.
- **Archive runs** are validated by the same function but never write counts, submissions or runs, and get no percentile or share string.

## Prompts

- **111 of 120 prompts are in rotation.** Nine are flagged `needs_review` and left out: p053, p054, p055, p056, p060, p090, p091, p098 and p101.
- **The spec's own example "Name a Drake song that mentions a Toronto neighbourhood or street" (p101) is flagged out.** Only four answers could be verified with confidence, which is too few for an open-ended prompt. The other three spec examples are in rotation (p001, p041, p081).
- **Beef prompts** only ask for publicly released names, track titles or dates. Every one tells the judge never to treat a diss-track allegation as fact, and a unit test enforces that wording. The judge's system prompt repeats the rule.
- **About half of the Toronto category is general Toronto knowledge** (streets, stations, teams, the Gardiner itself) to keep answer pools large and verifiable.
- **Worth a human pass before launch:** p032, p064 and p106 lean on 2025 facts. p018, p039 and p092 have small answer pools.
- **Example answers never ship to the browser.** A Vite virtual module (`virtual:prompts`) exposes only id, category and prompt text for prompts in rotation.

## Server

- **Validity cache key.** The spec says to cache per (prompt_id, canonical_answer), but the canonical name is only known after the model call. The cache is keyed on the normalized text the player typed, and a valid verdict is also stored under the normalized canonical name.
- **Model.** `claude-haiku-5-5`, the newest Haiku. A refusal or unparseable output is treated as an invalid answer rather than a server error.
- **Two-pass judging.** The first pass answers from the model's own knowledge and reports whether it is confident. The first version told it to reject anything it was unsure of, which stalled genuine deep cuts (found in play-testing with an obscure pre-fame Toronto feud). Now any answer it is unsure about goes to a second Haiku call with web search (up to 3 searches), which originally accepted the answer only if the search clearly supported it (loosened since, see below). Confident verdicts stay one fast call. If the web check fails, the verdict is not cached, so the next attempt is checked again.
- **Easy-going judge (owner request after launch play-testing: right answers were being marked wrong).** Both passes now lean towards valid. Typos, initials, partial titles, deluxe tracks, features and near-miss details count unless the prompt's notes rule them out. The first pass may only reject outright when it can say what is wrong; "I don't remember that" sends the answer to the web check. The web check accepts on one credible source, gives the benefit of the doubt to real things that plausibly fit, and rejects only what is contradicted or untraceable. If the web check fails, the first pass's leaning stands (uncached). The diss-track allegation rule and the untrusted-input rule are unchanged. Cost: made-up answers have a slightly better chance of slipping through.
- **Verdict cache is versioned.** Cache keys carry a `v3:` prefix, so verdicts cached by the stricter earlier judges are ignored without touching the database.
- **Extra tables beyond `answer_counts`.** `prompt_totals`, `validity_cache`, `submissions`, `player_runs` and `rate_limits`. Counting and scoring go through two RPC functions so increments are atomic and replays are idempotent.
- **One counted answer per device per prompt per day,** enforced server-side. A repeat submit returns the stored result.
- **Rate limit.** 30 requests per minute per IP, fixed window, stored in Postgres because serverless instances share no memory. IPs are stored only as a salted SHA-256 hash.
- **The server checks the date.** A daily submit must match today's date in Toronto and the prompt must be one of that day's five.
- **Player answers are untrusted.** They are length-capped, stripped of control characters, passed to the model as JSON data, and only ever rendered with `textContent`.

## Local dev and tests

- **`npm run dev` has a built-in mock API.** It runs the real submit handler with an in-memory store and judges answers against each prompt's examples, so the game is playable with no keys. `vercel dev` runs the real function.
- **The submit handler takes its judge and store as arguments,** so the whole flow is unit-tested without network access.
- **The migration was run against a throwaway local Postgres** to check the RPCs, the idempotency, the rate limit, and that `anon` is denied.
- **The Playwright run mocks `/api/submit`** with obvious, rare, invalid, rare, rare. That lands at 7.51 km, in the CN Tower stretch, with one stall on the way.

## Look and sound

- **Original geometry for real landmarks.** The CN Tower, Rogers Centre dome, Ontario Place dome and pods, Exhibition gate, wind turbine, Ferris wheel and Fort York are simple low-poly shapes built in code. No logos, photos or third-party assets.
- **The tower ignores fog.** Everything else fades into heavy distance fog and is discarded once fully fogged, so the tower is visible from the first kilometre and grows as you approach.
- **Renders at about 480 lines** on the short side and scales up with pixelated filtering, for the PS2 look and for 60 fps on modest hardware.
- **Fonts.** Rubik Dirt for the title and stamps, Chakra Petch for the HUD. Both are free Google Fonts. Numbers use Chakra Petch because Rubik Dirt digits were hard to read at HUD sizes.
- **Radio.** "Lakeshore 104.6" is a made-up station. The loop is a four-bar progression at 74 bpm synthesised with WebAudio: detuned triangle keys, sine bass, noise drums and vinyl crackle. Audio starts on the first tap and the mute setting is remembered.
- **The player's car** is an original boxy coupe. Traffic keeps to the other two eastbound lanes so nothing has to dodge.
- **Mobile.** In portrait the HUD stacks, the camera frames the car above the prompt panel, and the panel lifts above the on-screen keyboard.
- **Drake station (added at the owner's request, overriding the spec's "no Drake audio" line).** The radio panel has a Drake button that opens Spotify's official embed of the "This Is Drake" playlist. No audio is hosted or copied here: Spotify streams it, plays full songs for logged-in listeners and 30 second previews otherwise. The iframe is only created when the button is pressed, and the lo-fi loop goes quiet while it is open.
- **Garage (added at the owner's request).** Ten original low-poly cars in `data/cars.json`, with invented names and no badges. Unlocks are worked out from the finished daily drives stored in the browser, so nothing new is sent to the server and a car can never re-lock. Streak rules use the longest streak ever, not the current one. "Rare answers" counts the rare and deep-cut tiers. Archive replays never count. Progress is per browser: a second device starts with the starter car.
- **Car speed is cosmetic.** `top_speed` only changes the speedometer ceiling and how long the drive animation takes (0.6x to 1.6x of the starter car). `handling_feel` only changes body movement. Distance and score come from the server and are the same in every car.
- **Starlight Phantom's star roof.** The request mentioned a cockpit view. The game has one chase camera, so the stars sit in a dark glass roof panel that the chase camera looks down on.
- **Easier curve (owner's request).** Distance is now `0.2 + 2.3 * e^(-6p)` instead of `0.15 + 2.35 * e^(-8p)`. The ends barely move (obvious about 0.2 to 0.3 km, cap 2.5 km) but the middle is worth more: a 5% answer goes from 1.73 to 1.90 km and a 20% answer from 0.62 to 0.89 km. Three rare answers and two solid ones now reach the CN Tower; before, it took four deep cuts.
- **Settings.** Music volume, engine and effects volume, mute, scanlines, and speed lines with camera shake. Saved in localStorage. The Spotify player keeps its own volume, which a page cannot control.
- **Tower ceremony (owner's request).** Reaching the CN Tower plays an 8 second ending: the driver hops out, does a two-step, leaps to the top of the tower and sits on the edge of the pod with his legs swinging. The camera flies up with him and then pulls back to an album-cover framing: the pod filling the frame and a small figure on its edge against the sky. (The first version kept the camera on the road and scaled him up, which read as him growing.) He is an original blocky figure in a red puffer jacket, with no photo or likeness asset. Reopening a finished tower run shows him already seated.
- **Walk of shame (owner's request).** A finished day under 1 km plays a second ending: the driver gets out, kicks the rear tyre twice, hops on the sore foot, trudges to a curb and sits with his head in his hands. It uses the same 1 km line as the Degrassi Chair unlock, so the two arrive together.
- **No quick repeats at a reshuffle.** With 111 prompts in rotation a cycle is 22 days. The first version reshuffled the whole pool for each cycle, so a prompt from the last day of one cycle could be dealt on the first day of the next. From the second cycle on, prompts used in the second half of the previous cycle are dealt in the second half again, which keeps any repeat at least 11 days apart. The first cycle is unchanged, so days already played keep their prompts.
- **Daily stats (owner's request).** The results card shows rank, today's average and best distance, how many reached the tower, and a histogram of finished drivers in 0.5 km steps with a bell curve drawn from their average and standard deviation and a marker for your drive. The bars are the real counts; the curve is a summary laid over them, and it only appears with at least five finished drivers. Stats come from a new read-only SQL function (`get_day_stats`, second migration). If that function is missing the game still works and just shows no stats. A stored result keeps the stats as they stood when the drive finished.
- **Driver in the wheelchair (owner's request).** The Degrassi Chair now carries the same red-puffer figure, seated and pushing the rims. The figure moved to `src/world/figure.ts` and gained knees, which the seated poses in both endings also use. When an ending has him get out, the chair is left empty.
- **Radio crackle.** The vinyl crackle was wired straight to the master output, so neither volume slider touched it. It now runs through the music bus (music slider and music toggle control it) at under half its old level.
- **Minimise the Drake station (owner's request).** The Spotify player has a Hide player / Show player button. Hiding collapses the iframe to zero height rather than removing it, so playback continues.
- **Native share (owner's request).** On touch devices whose browser supports it, the results card leads with a Share button that opens the system share sheet with the share string; Copy stays beside it. Desktop keeps Copy result only. If sharing fails for any reason other than the player closing the sheet, it falls back to copying.
- **Link preview (owner's request).** Open Graph and Twitter card tags, with the title screen as the image (`public/og.png`, 1200x630, padded rather than cropped). It was the only README screenshot that shows the game's name. Preview images need an absolute address, so the build fills it in from `SITE_URL`, or from Vercel's production domain.
- **Visitor counts (owner's request).** Own table instead of a third-party tracker: `device_events`, one row per device per day per step, written by a new `/api/event` function with the service role. The server sets the date and only accepts a fixed list of step names. A failed write never affects the game. Read through the `daily_funnel` view.
- **What everyone said (owner's request).** New `/api/answers` function reading the existing answer counts: no new tables. Only valid, model-canonicalised answers are listed, never raw typed text. Today's list needs a finished run on that device.
- **Challenge link (owner's request).** The shared link carries distance and day number as plain numbers; anything else in the address is ignored. The challenge is only scored against a drive on the same day. The share text gained a call to action and a line for the tower and walk-of-shame endings.

## Drizzy's Crib (the walkaround at `/drizzy-crib`)

Owner request: a no-score walkaround of the house, in the same style, reached only by typing the URL.

- **An impression, not a copy.** The rooms come from what has been published (the 2020 magazine feature, videos shot at the house): great room with the chandelier and piano, full-size court, awards room, two-storey closet, the one-ton bed, the black marble tub, pool, garage. The layout is invented, there is no address, and the rooms are arranged for walking, not accuracy. A measured floor plan of a real home was neither available nor something to publish.
- **Exterior follows the owner's reference picture** (a chateau: pale stone, slate mansard roofs with round dormers, a columned porch, a patterned court, clipped topiary, lantern gate posts, a pool house). The outline and trim match; the massing does not exactly, because the wings were already laid out around the rooms. A west pavilion (a screening room) was added to balance the garage wing. It stays night-time to match the game.
- **Separate page, shared code.** `drizzy-crib/index.html` is a second Vite entry with its own script (`src/crib/`). It reuses the game's car builder, the driver figure, materials and sky, so the main game's bundle is unchanged. `vercel.json` rewrites `/drizzy-crib` to it; the dev and preview servers redirect the same path. The page is `noindex` and nothing in the game links to it.
- **Three floors (owner feedback: it felt small inside).** Stairs in the front hall go up to a lounge, a betting office, a colour-changing light box, a gym and a guest suite, joined by a gallery across the great room; and down to a basement club and a champagne cellar. The new rooms are invented for jokes, not taken from published photos. Each obstacle has a bottom and a top, stairs are rectangles where height follows position, and rooms are matched by height as well as position.
- **Collision is flat boxes.** Walls, furniture and closed doors are axis-aligned boxes; the player is a circle that slides along them (`src/crib/collide.ts`, unit-tested). A browser test flood-fills each floor to prove it is sealed and every interactable can be reached, and another walks both staircases.
- **A song per room** uses Spotify's official embed with its iframe API. Nothing is requested from Spotify until the visitor presses "House music", and no audio is hosted here. Track ids were checked against Spotify's public oEmbed endpoint.
- **Jokes stay on the public record.** Captions are original lines; song and album titles appear, lyrics do not. No OVO owl, no artwork from the house's real art collection, no team logos. The pool guest is a plain blocky figure on an airplane float, a nod to a 2026 short-film cameo, shown doing nothing but waving. The one feud joke (the studio's aux rules) repeats no allegation.
- **Finds counter.** "Found N of 45" is kept in `localStorage` (try/catch, falls back to this visit only). It is not a score and nothing is sent to the server.
- **`window.__crib`** exposes teleport, use and map data for the browser tests.

