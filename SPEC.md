# Drake: Late Night Drive (SPEC)

Build a browser game and push it to a new public GitHub repo on my personal account: **jamesmoraless/drake-late-night-drive**.

Work autonomously. Don't ask me questions. Make reasonable calls and log them in DECISIONS.md. Re-read this file whenever you lose track.

## Concept
A daily Drake answer game in the style of krillion.io, but you drive instead of diving. You're cruising east on the Gardiner Expressway in Toronto late at night toward the CN Tower. Everyone gets the same 5 open-ended prompts each day. Valid but obvious answers barely move the car. Rare valid answers push it much further. Distance in km is your score. An invalid answer stalls the car.

## Game loop
- The car idles at Humber Bay. Each prompt appears in the HUD with a free-text box, and the player gives one answer per prompt.
- After each submit, show the validity check, then a rarity reveal ("12% of drivers said this"), then drive a distance based on rarity. Rare answers get a speed burst.
- After prompt 5, show the final distance and where you ended up on the route (Ontario Place / Fort York / Rogers Centre / CN Tower). Also show your percentile against today's players and a copyable share string (Wordle-style emoji).
- Show a countdown to tomorrow's prompts.
- One play per day, tracked with localStorage plus an anonymous device id. Wrap all storage access in try/catch.
- Add an Archive mode to replay past days without scoring.

## Prompts
- `data/prompts.json` holds 120 open-ended prompts, each with many valid answers. Fields are id, category (music | features | beef | timeline | memes | toronto), prompt, validity_notes and example_valid_answers[].
- Examples:
  - "Name a Drake song that mentions a Toronto neighbourhood or street"
  - "Name an artist Drake has publicly beefed with"
  - "Name a Drake album or mixtape"
  - "Name a viral Drake moment or meme (e.g. Anita Max Wynn)"
- Beef prompts only ask for names, tracks or dates that were publicly released. Never treat allegations made in diss tracks as fact.
- If you're unsure a prompt is answerable or accurate, set `"needs_review": true` and leave it out of rotation.
- The daily pick is seeded by the date in America/Toronto, so every player gets the same 5. No repeats until the pool is used up.

## Validation and rarity
`api/submit.ts` is a Vercel serverless function. It runs these steps.

1. Calls Claude Haiku (newest Haiku model, `ANTHROPIC_API_KEY` from env, never in client code). The model returns JSON only, shaped `{valid, canonical_answer, baseline_obviousness 0-100}`. `canonical_answer` merges spellings, nicknames and typos into one name.
2. Upserts into Supabase table `answer_counts(date, prompt_id, canonical_answer, count)` and tracks total players per prompt per day.
3. Sets rarity as a blend of the real share (count / total) and baseline_obviousness. Real counts take over once there are 30+ answers for that prompt that day.
4. Converts rarity to distance on a curve. An obvious answer is about 0.2 km and a very rare one about 2 km, capped at 2.5 km per prompt. The full route is about 8 km.

Also:
- Cache validity per (prompt_id, canonical_answer) so repeat answers skip the model call.
- Rate limit per IP.
- Write a Supabase migration with RLS enabled. Only the serverless function writes, using the service role key from env.

## Visual style (original assets only)
- A PS2-era, GTA San Andreas-inspired low-poly look. Flat-shaded geometry, low-res textures made in code, heavy distance fog and a chase cam behind the car.
- Night palette: deep navy sky, orange sodium streetlights, red taillights and lit windows on the skyline.
- The route, heading east: Humber Bay condos, then Ontario Place with the lake on the right, the Exhibition grounds, Fort York, the Rogers Centre dome and the CN Tower. The tower grows from tiny on the horizon to filling the screen at the finish.
- A lit elevated highway with guardrails, overhead signs (Spadina, York, Bay) and light traffic.
- A chunky retro HUD with a radio station name, a minimap and a distance meter. Use a free Google Font that feels gritty.
- No Rockstar or GTA logos, fonts or assets. No Drake photos, no OVO owl and no Drake audio. Write an original lo-fi synth loop in code (Tone.js or WebAudio) and include a mute button.
- 60fps on a mid laptop. Playable on mobile in portrait.

## Tech
- Vite + TypeScript + Three.js.
- Supabase for answer counts.
- Deploy on Vercel: a static site plus `api/submit.ts`.
- README covers local dev, env vars (`ANTHROPIC_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) and deploying to Vercel.
- Add `.env.example`. Never commit real keys.

## Done means
1. `npm run build` passes with zero TypeScript errors.
2. Unit tests pass for the daily picker (same date gives the same 5, Toronto timezone), the rarity blend and the distance curve.
3. The Supabase migration is written.
4. You ran the game in a headless browser (Playwright) and played a full day end to end. Use a mocked `/api/submit` that returns a mix of obvious, rare and invalid answers. Save screenshots of the start, mid-drive and CN Tower finish to `/screenshots`. The car should be at visibly different distances.
5. The repo is pushed to jamesmoraless/drake-late-night-drive with a clean commit history.

Show proof of each point in your output before you call it done.
