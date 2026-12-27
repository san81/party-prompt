# Party Games TV app (Android TV, Google TV, Fire TV)

A thin Android app: one full-screen WebView on the Party Games site, plus a bridge that hands
the page Android's own speech recognition and text-to-speech. Plain Java, no libraries, ~20 KB.

## What it adds over opening the site in a TV browser

- **Voice through the remote.** `window.PartyTV` (see `MainActivity.Bridge`) exposes Android's
  `SpeechRecognizer` and `TextToSpeech`; `public/playmode.js` turns them into the Web Speech API,
  so both games run unchanged. The remote's mic button (`KEYCODE_SEARCH` / `VOICE_ASSIST`) or
  play/pause fires a `tvtalk` event: talk in voice mode, Got it ✓ in Rapid Fire's referee mode.
- **Host voice** through the TV's text-to-speech engine (WebView has no `speechSynthesis`).
- **D-pad navigation**: arrows move focus to the nearest control, OK clicks it (playmode.js).
- Back steps back through the site, then leaves the app.

## What to expect per device (not yet tested on real hardware)

| Device | Voice answers | Host voice |
|---|---|---|
| Google TV / Android TV (Sony, TCL, Xiaomi, Chromecast with Google TV…) | Should work: Google's recogniser, remote mic. Telugu if Google's speech service offers it on the device. | Google TTS |
| Amazon Fire TV | **Probably not**: Fire TV has no Google speech service and the remote mic belongs to Alexa, so `canListen()` is false and the mic check sends players to the no-mic mode. | Amazon's TTS |

The in-game mic check reports what actually works, so a device that can't listen falls back to
referee / scorekeeper mode by itself.

## Build

Needs JDK 17 and the Android SDK (Android Studio installs both).

```bash
cd tv/android
echo "sdk.dir=$HOME/Library/Android/sdk" > local.properties    # once
./gradlew assembleRelease                                       # app/build/outputs/apk/release/app-release.apk
./gradlew assembleDebug -PpartyUrl=http://192.168.1.20:3000     # point at a server on your Wi-Fi
```

The site URL defaults to `partyUrl` in `gradle.properties`. The release APK is signed with the
debug key so it can be sideloaded; a store listing needs a real signing key.

## Install on a TV (sideload)

1. On the TV: Settings → Device / My Fire TV → About → click the build number 7 times to enable
   developer options, then turn on **ADB debugging** (Fire TV also: **Apps from unknown sources**).
2. Find the TV's IP address (Settings → Network).
3. From the computer: `adb connect <tv-ip>:5555`, accept the prompt on the TV, then
   `adb install -r app/build/outputs/apk/release/app-release.apk`.
4. Party Games shows up in the TV's app row.

Without a computer: upload the APK somewhere and use the "Downloader" app on Fire TV.

## Test checklist on a real TV

1. App opens the landing page; the D-pad reaches every button; Back returns to the menu.
2. Rapid Fire → Start game → the mic chooser opens → **Test the mic**: on Google TV, allow the
   permission and say "hello" → ✅. On Fire TV expect "can't turn speech into text".
3. Voice mode: press the remote's mic button to talk; a right answer scores.
4. Host voice speaks English (and Telugu if the TV has a Telugu voice; otherwise captions only).
5. Referee mode: play/pause on the remote = Got it ✓.
