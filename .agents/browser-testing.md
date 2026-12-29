# Browser testing rules

These games are almost entirely about runtime behaviour (voice, timers, audio, animation).
Reading the code proves nothing. **Run the app and observe it.**

## Baseline

- Serve through the server (`npm start`), not `file://` — the API and mic (secure-context) need it.
- After any logic change, open the affected page and **check the console for errors** first.
- For server/API changes, `curl` the endpoint and read the JSON (see examples below).

## What you CAN verify with automation (headless / devtools)

- Routes, status codes, content-types (`curl -w`).
- API responses — e.g. `POST /api/match-one`:
  ```bash
  curl -s -X POST localhost:3000/api/match-one -H 'Content-Type: application/json' \
    -d '{"expected":"Cat","guess":"a kitty","category":"Animals"}'   # → match:true, source:jev
  ```
  Verify: exact → `source:local score:1`; synonym/Telugu → `source:jev match:true`;
  wrong → `match:false`.
- DOM/state transitions by calling game functions and reading `S` / the DOM (stub
  `navigator.mediaDevices.getUserMedia` to resolve, and `SR.prototype.start` to a no-op so a
  turn can run without a real mic): confirm image loads, score increments, team switches,
  final screen, theme swaps, `langchange` re-renders.
- Layout at mobile width (`resize_window` to ~402×840) via screenshots.
- Visual theme correctness via screenshots in each theme (esp. `daylight` contrast).

- Play mode chooser + TV bridge: inject a fake recogniser with `addInitScript` (a class whose
  `start()` calls `onaudiostart` then `onresult`, or `onerror({error:'network'})`) to drive each
  mic-check result; inject a fake `window.PartyTV` (canListen/startListening/voices/speak calling
  `PartyTV_sr` / `PartyTV_tts` back) to test the TV path. Set `pg-play-mode` in localStorage to
  skip the chooser. Note the "Say “hello” now…" prompt contains "hello": wait for "Heard".

- Phones as mics: open the main screen in one browser context and each phone in its own
  context (separate storage). Give phones a fake recogniser via `addInitScript` (`start()` stores
  the instance; a `window.__speak(text)` helper calls its `onresult` with a final result). Join with
  `/join?r=<code>` read from `.ph-code`. To test a restart, spawn the server from the test on its
  own port and kill/respawn it. Room endpoints can also be driven with `curl` (SSE with `curl -N`).
  Chrome's `BarcodeDetector` works in Playwright on macOS for checking `QR.svg()` output.

## What you CANNOT verify with automation — must be ear/eye-checked on a real device

- **Whether speech synthesis actually makes sound.** Chrome only renders speech after a
  *genuine* user gesture; synthetic/dispatched events don't grant user activation, so
  `speechSynthesis.speak()` reports `speaking:true` but emits nothing in automation. Do not
  claim host voice "works" from `speaking:true`. Ask the user to listen.
- **Whether the mic actually hears the player** and SpeechRecognition transcribes it.
- **iOS Safari / Android Chrome speech + mic.** Different engines, stricter gesture rules,
  no Telugu TTS on most devices (→ captions only, expected).

When you hand off, state plainly what was ear-verified vs reasoned.

## Known-good manual test pass (do this before saying "done")

1. Landing `/`: switch theme (all 4) and language (en/te) — both apply and persist; the
   setting carries to `/vibe` and `/rapid`.
2. Vibe `/vibe`: start a turn (sequence mode); type a guess that should score; confirm the
   board + host caption + score update. `← Menu` returns to landing.
3. Rapid `/rapid`: pick a category, Start game → Start round; the picture shows on the starting
   team's half and the fire spreads from the centre seam. `Got it ✓` → +1 and the picture + fire
   jump to the other half; `Skip →` swaps the picture but the fire keeps going; `Pause` freezes it.
   Set `S.deadline = Date.now()` → that half burns (explosion), the other team +1, reveal waits
   for Next round; rounds alternate the starting team; last round → winner screen. Check portrait
   phone width too (halves stack, fire runs up/down). In Telugu, a spoken Telugu word should match via Jev.
4. Mobile width: both games' setup + play stage are readable and usable.
5. Kid mode: flip Kids on the landing → kids poster + copy; `/rapid` lists Addition/Subtraction
   first with 10–30 s shots, a sum renders on one line, `handleUtterance('seven')` scores, a burn
   shows the star burst + "Time's up"; `/vibe` offers only `kids` boards with 60–120 s turns and
   letter hints appear on tiles. Flip back to Everyone → everything returns to normal.

## Gotchas that have bitten us

- `speaking:true` ≠ audio (above).
- A hung `volume=0` utterance poisons the speech engine process-wide; clears only on a full
  **Chrome restart**, not a tab reload. We removed the primer — don't reintroduce it.
- Binary assets corrupt if the server stringifies them — keep Buffer passthrough.
- Jev on a host: needs `TYPESAFE_URL` + `JEV_MODEL`, not just the key.
