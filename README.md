# sinlash

**Say it. Own it. Get roasted.** A Berlin nightlife party game by Sin Alma, played on phones.

## How it works

- **Cloudflare Worker** (`src/worker.ts`) serves the app from `public/` and routes the API.
- **Room** Durable Object (`src/room.ts`), one per 4-letter room code. It owns the game: players, phases,
  timers (alarms), anonymous submissions, vote validation and server-side scoring. Phases advance on
  their own when the timer runs out or everyone is done. Rooms delete themselves 3 hours after the last activity.
- **Content** Durable Object (`src/content.ts`), one global SQLite database for categories, prompts,
  roast prompts, wildcards and settings (scoring, timers, player limits). Seeded from `src/seed.ts` on first start.
- **Modes** (`src/modes.ts`): a mode is an ordered list of round types (`classic`, `wildcard`, `roast`).
  The standard SINLASH mode is Classic, Classic, Wildcard, Roast Battle. New modes or round types plug in
  there without touching the engine.
- **Presentation Mode**: open `/?present` (or "Presentation Mode" on the home screen, or the TV chip in the
  lobby, which opens `/?present=CODE`) on a TV, beamer or laptop. The screen joins the room as a spectator
  (`{ t: "present" }` on the room socket, `view(null)` on the server): it shows the code + QR, the players,
  the duels, reveals and scores in a 16:9 layout, never anyone's secret prompts or wildcards, and never counts as a player.
  It can also open a new room itself; the first phone that joins becomes the host. Press F for fullscreen.
- **Admin dashboard** at `/admin`, protected by the `ADMIN_TOKEN` secret.

## Scoring (defaults, editable in /admin)

+1 per vote received · +2 for winning a round · +2 for nailing the wildcard (majority of voters tick it) · +3 for winning the roast battle. Ties share the bonus.

## Develop

```sh
npm install
echo 'ADMIN_TOKEN=dev-admin' > .dev.vars
npm run dev                 # http://localhost:8787 and /admin
npm run simulate            # plays a full 4-player game against the dev server and checks the rules
```

## Deploy

Cloudflare dashboard > Workers & Pages > Create > Import a repository > pick this repo (build command empty,
deploy command `npx wrangler deploy`). Then Settings > Variables and Secrets > add secret `ADMIN_TOKEN`.
Every push to `main` redeploys.

## Shop embed

The Shopify theme has a `page.games` template (section "SA · Games arcade"). Paste the worker URL into the
sinlash game block. The theme passes `?share=<shop page>` so invite links point to the shop.

## Releasing

Bump `BUILD` in `src/build.ts`, `public/app.js` and the `?v=` in `public/index.html` (same value) on every
release that changes the client or the room state. Open tabs then reload themselves, and rooms from an older
build reset to their lobby instead of crashing. `node scripts/upgrade-test.mjs` checks that path locally.

## Sin Alma Radio, sound effects and haptics

- `public/fx.js` + `public/fx.css` (identical in all three games): Sin Alma Radio (Phil's releases on shuffle with
  crossfades, previous/next, track title on the big screen), synthesized pixel sound effects, vibration, scratch
  card and swipe card. Sound button bottom corner; keys on the TV: M mute, N next track, B previous track.
- The big screen (Presentation Mode) plays the radio by default; phones only play effects unless turned up.
- Playlist: `public/audio/radio.json`, files in `public/audio/radio/` (AAC 128k .m4a, levelled with `gain`).
  The other two games load the playlist from this Worker, so a new release only has to be added here.
  `src/worker.ts` serves `/audio/radio/*` with byte ranges (Safari needs them) and CORS.
