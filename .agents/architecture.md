# Architecture

## Server (`server.js`)

Zero-dependency Node HTTP server. Serves static files from `public/` and a small JSON API.
The Jev API key lives only on the server (`.env`), never sent to the browser.

- Pretty routes: `{ '/': 'index.html', '/vibe': 'vibe.html', '/rapid': 'rapid.html' }`.
- Static files are read as Buffers and sent as-is (so images/audio aren't corrupted). MIME
  types are in the `TYPES` map — add new extensions there.
- API:
  - `GET /api/status` → `{ jev, model, accept, confirm, multiMatch }`.
  - `GET /api/topics` → Vibe boards (incl. `style`) + `locales` + `points`. The landing and
    both games read `locales` here to agree on language labels.
  - `POST /api/match` → Vibe: match a guess against a whole board (`matchGuess`).
  - `POST /api/match-one` → Rapid Fire: match one spoken guess against one expected answer
    (`matchOne`). Body `{ expected, guess, category }`.
  - `POST /api/warm` → opens the Jev connection before a turn (first call is ~1s slower cold).
  - `/api/room/*` → phones as extra mics (see below). The two `GET` routes are SSE streams: a
    handler that returns `undefined` has taken over the response and keeps it open.

## Matching (two paths, one Jev client)

Both games are two-stage: a free/instant local check first, Jev only when needed.

- **Vibe (`matchGuess` in `lib/matcher.js`)** — splits the guess, does exact/alias/plural/typo
  local matching against the board, and for anything ambiguous asks Jev one request with a
  Choice over the board + a Noul per answer. Thresholds in `lib/config.js` (accept ≥ 0.75,
  confirm ≥ 0.45). See root `CLAUDE.md` for the full invariants — keep them.
- **Rapid Fire (`matchOne` in `lib/matcher.js`)** — stage 1 is a Levenshtein similarity
  (≥ 0.8 = match, English only, fast). Stage 2 asks Jev a single Noul: "does `player_guess`
  name/describe `expected_answer`?" This is **cross-lingual**: a Telugu/Hindi word for the
  item matches the English answer (verified: "పిల్లి" → "Cat" ≈ 0.97). Falls back to the local
  result on any Jev error. On any error the game still works via the host's Got it/Skip buttons.

## Themes (`public/theme.css` + `public/theme.js`)

- Colour/elevation tokens (`--stage`, `--panel`, `--brass`, `--coral`, `--mint`, `--seg1..6`,
  `--glow`, …) are defined per theme under `html[data-theme="..."]`. Fonts live in `:root`.
- Grown-up themes: `newyear` (default, high-energy midnight party; soft firework bursts and "Happy New Year 2027" behind the page, Telugu when `lang="te"`;
  also in the kid picker), `celebration`, `fall`, `midnight`, `neon`, `daylight` (light), `diwali`.
  The default is also in each page's inline head script (`||'newyear'`): change both together. Kid mode has its own three (see Kid mode below).
- `window.Shell` (theme.js) reads/writes `localStorage['pg-theme']`, applies `data-theme`, and
  builds the theme `<select>`. A tiny inline `<head>` script on every page sets `data-theme`
  before CSS loads to avoid a flash — keep that script when adding pages.
- Pages reference tokens only; they must not hardcode colours. `color-mix()` is used for the
  radial backdrop so it tints per theme.

## Global language / i18n (`pg-lang`)

- `Shell.getLang()/setLang()` persist `localStorage['pg-lang']` and fire a `langchange` event.
- Each page has a per-page `STR` object keyed by locale (`en-US`, `te-IN`) with every visible
  string, and an `applyLang(code)` that re-renders. Pages listen for `langchange` so switching
  language anywhere updates everywhere. Vibe keeps its own `sg-locale` in sync with `pg-lang`.
- Rapid Fire category labels are bilingual in `RAPID_CATEGORIES` (`en`/`te`). Answers stay in
  English; Jev handles the player speaking Telugu.
- Telugu host voice depends on a device TTS voice; most devices have none → captions only (by
  design). Test spoken host with English.

## Play mode: mic or no mic (`public/playmode.js`)

- `PlayMode.ensure(game, go)` wraps each game's start action (Rapid's Start game; Vibe's spin /
  Start turn / Space). First time on a device it opens the chooser and calls `go()` from the
  option's click, so `go()` still runs inside a user gesture (speech unlock rules hold).
- The chooser's **mic check** starts a real `SpeechRecognition` and waits for words: `onaudiostart`
  then up to 7 s for a result. Results: `ok | quiet | blocked | nomic | unsupported | service |
  language`. A silent pre-check marks `unsupported` (no SR) or `nomic` (a non-empty device list
  with no `audioinput`). TV browsers often have the constructor but fail on start, which is why
  only heard words count.
- `PlayMode.voice()` is false in no-mic mode. Both games check it in `warmMic`, `startListening`
  and the "wait for mic permission" clock gate, and hide the talk button. Rapid: Got it/Skip get
  bigger, keys Enter / → / P, `tvtalk` = Got it. Vibe: the typing box gets focus when the clock
  starts. `playmodechange` applies a switch mid-round.
- Strings (en + te) and styles (`.pm-*` in theme.css) live with the module, like feedback.js.

## TV app bridge (`tv/android` + playmode.js)

- The Android app injects `window.PartyTV` before page scripts run. playmode.js (loaded before
  each game's inline script) then replaces `SpeechRecognition` with a class over
  `PartyTV.startListening/stopListening` (callbacks `PartyTV_sr(id, type, data)`), and
  `speechSynthesis` / `SpeechSynthesisUtterance` with Android TTS (`PartyTV_tts`, `PartyTV_voices`).
  If `canListen()` is false (Fire TV), `SpeechRecognition` is set to undefined so the mic check
  says "unsupported" and recommends no-mic mode.
- Android recognises one utterance per session; the games already restart on `onend` while the
  talk button is on, so this matches browser behaviour.
- Remote mic (`KEYCODE_SEARCH` / `VOICE_ASSIST`) and play/pause dispatch `tvtalk`. D-pad focus
  movement is done in JS (`html.tv-app`, bigger focus ring).

## Phones as extra mics (`lib/rooms.js` + `public/phones.js` + `public/join.html`)

- **Server = dumb relay.** `lib/rooms.js` keeps rooms in memory: `{ code, key, host, phones, state }`.
  The main screen ("host") creates a room (4 letters, no I/O) and holds a secret `key`; phones join
  and get a `pid` + `token`. Two SSE streams (`GET /api/room/host`, `GET /api/room/phone`) carry
  events; everything else is a POST. Phones may only send `hello` (name + seat), `say` (text ≤ 200)
  and `confirm` (yes/no), rate-limited per phone. The host pushes `state` (kept for late joiners)
  and targeted `reply` messages. No game rules on the server.
- **The talk rule lives on the main screen.** Each game calls `Phones.update(state)` with
  `seats` (Rapid: the two teams; Vibe: the player names, `seatIsPlayer: true`) and
  `talk: { who, seats }`. `who: 'turn'` lets only phones on the listed seats answer; `'any'` lets
  every phone answer (for a "first right answer wins" game: `onSay` gets the seat, so the game
  credits whoever's guess scores first); `'none'` between turns. `phones.js` drops words from
  phones that may not answer and tells them "Not your turn"; the phone page also disables itself.
- **Same judging as the main mic.** `onSay` → the game's `handleUtterance(text, from)`; `from` is
  passed down so `Phones.reply(from, tone, text)` can tell that phone the result. Rapid Fire's
  `S.seq` now changes only with the picture, so parallel guesses from several phones don't cancel
  each other; the first right one scores and the rest are dropped as stale.
- **Recovery.** The host keeps `{code, key}` in `sessionStorage` (survives a reload and moving
  between /rapid and /vibe in the same tab). If its stream closes (server restart), it calls
  `create` with the same code and key, which recreates the room. Phones whose stream closes rejoin
  the same code every 3 s for ~2 minutes, keeping their seat.
- **Phone page.** One tap arms the mic; it listens whenever this phone may answer and pauses
  otherwise (recogniser restarts are capped so a broken one can't loop). Wake Lock keeps the screen
  on while armed. Typing always works, including where `SpeechRecognition` is missing.
- **QR** comes from `public/qr.js` (byte mode, ECC M, all versions), drawn black on white whatever
  the theme because scanners need dark-on-light.

## Feedback / high-fives

- `public/feedback.js` → `Feedback.mount(el, getContext, { made })` renders the 🙌 / 💌 row
  (landing footer, Rapid Fire winner screen, Vibe side panel) and a `<dialog>` with emoji
  rating, message and optional contact (hidden in kid mode). Strings en + te inside the file.
- `POST /api/feedback` (`lib/feedback.js`): honeypot field `website`, length caps, whitelisted
  context keys, one high-five and one message per address per 15 s, `allowed_mentions` off.
  Appends `logs/feedback.jsonl` (lost on Render redeploys) and forwards to the Discord webhook
  in `DISCORD_WEBHOOK_URL`, the durable copy. Without the env var it only logs locally.
- Test locally with a fake webhook: a tiny HTTP server that prints POST bodies, and
  `DISCORD_WEBHOOK_URL=http://localhost:<port>/hook npm start`.

## Kid mode (global)

- `Shell.getKids()/setKids()/bindKidsToggle()` in theme.js persist `localStorage['pg-kids']`,
  set `html[data-kids="on|off"]` (also in each page's head script) and fire `kidschange`.
- Each page merges a `KID_STR` block over `STR` when kid mode is on. Games read the flag at
  setup/between turns; a switch mid-turn applies afterwards.
- Vibe: only `kids: true` boards (style filter ignored), 60/90/120 s turns, a first-letter
  hint on a hidden tile after 10 s without a score, major-key music, softer buzzer/miss.
- Rapid Fire: `KID_CATS` (Addition, Subtraction, Alphabet, Animals, Kitchen), 10–30 s shots,
  three hints (maths: dots → counting strategy → range; words: … → `Z _ B _ A` mask), toy-like
  sounds, star burst instead of an explosion. Maths sums come from `mathPool` (all 100
  additions, 145 subtractions); decks are built by `deckFor` (no repeats per game, unseen-first
  across games via `rapid-seen-<category>`); answers are read locally by `readNumber` (digits, English, Telugu script,
  romanized Telugu), otherwise `match-one` with `kind: 'number'`.
- Landing: Everyone/Kids switch; the hero photo is replaced by an inline SVG kids poster.
- Kid palettes: `KID_THEMES` (candy (default), jungle, space) in theme.js/theme.css. While Kids
  is on, the theme picker lists only these and saves to `pg-kids-theme`; grown-up themes keep
  `pg-theme`. `setKids()` switches palette and fires `themechange` (Vibe redraws its wheel).

## Rapid Fire game flow

- One round = alternating shots. The active team's picture card (`#shot`) is moved into its
  half; the fire (`.fire`, `--p` 0→1 set every frame from `S.deadline`) is the clock.
- Correct → +1, `S.curTeam` flips, fresh clock. Skip → new picture, same clock. Clock out →
  `burn()`: other team +1, round ends, reveal waits. Starting team alternates per round.
- Team colours are the `--team1`/`--team2` tokens in `theme.css`; fire colours derive from
  `--brass` → `--coral`, so each theme gets its own fire.

## Rapid Fire assets

- Images copied from the old repo into `public/rapid/items/<category>/`. `missingPerson`
  (personal photos) was excluded.
- `public/rapid/items.js` is generated — it lists `{ file, answer }` per category with cleaned
  display/answer names (camelCase split, extension stripped). Regenerate with the script in
  [build-guidelines.md](build-guidelines.md) if images change.
