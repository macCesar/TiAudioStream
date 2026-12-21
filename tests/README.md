# Native stabilization regressions

Run these checks from the repository root.

```sh
python3 tests/android_regressions.py
python3 tests/android_buffering.py
python3 tests/android_transitions.py
python3 tests/android_catalog_events.py
python3 tests/android_receiver.py
python3 tests/android_focus.py
python3 tests/ios_regressions.py
python3 tests/ios_content.py
python3 tests/carplay_regressions.py
node --check tests/device/app.js
```

Android tests require a JDK with `javac` and `java`. For iOS and CarPlay, use macOS with Xcode Command Line Tools.

The tests compile selected production methods in temporary directories and use substitutes for the OS APIs they call. The content-loader test compiles the full Foundation loader and serves local HTTP responses. The checks cover publication, field retention, asynchronous cancellation, typed HLS sources, request limits, status classification, and row reuse. Test AVPlayer, MediaSession/Binder, and in-car behavior separately.

## Classic example

Run `node --test tests/example.test.js` to check the example with simulated Titanium events and a controlled clock. For device checks, [install the complete example](../README.md#run-the-example) and try each of the seven diagnostic entries.

Check the first buffering and playing times after pressing Play. They include event delivery to JavaScript. Tap the same station twice while loading and check that only one request appears. Switch away from JSON Feed Test before 1.5 seconds elapse and verify that its test values never replace the next station’s metadata. Compare the log with the clipboard and check that Clear preserves the sessions listed under Stats. Reopen the app after stopping playback and verify that it selects the last station without starting it.

## Player volume

Install the 2.2.0 ZIP in a disposable Titanium Classic app. Use the sample app.js, JSON, images and i18n files. Copy `tests/device/volume.js` into Resources and add `require('volume')` at the end of the sample app.js. Allow the test app to make HTTP requests to 127.0.0.1.

Run these commands in an empty directory to create a minute of silent audio and serve it locally.

```sh
ffmpeg -f lavfi -i anullsrc -t 60 test.mp3
python3 -m http.server 18768 --bind 127.0.0.1
```

On Android, run `adb reverse tcp:18768 tcp:18768` for the test device before launching the app. Remove the forwarding rule after the test.

Start the app in a fresh process. Open `volume.json` in the app’s data directory and verify that all 17 checks passed. The last check is `on demand after hard stop`.

The silent recording tests the JavaScript bridge and playback lifecycle. To check the sound, play a radio station and move the slider. Listen for a change in loudness and verify that the device volume stays the same. Repeat with CarPlay connected, then switch stations from the car and check that the player keeps the same volume.

## Listening analytics

On macOS, run the deterministic clock and persistence checks from the repository root.

```sh
clang -fobjc-arc -framework Foundation tests/listening.m -o /tmp/listening && /tmp/listening
node --check tests/device/listening.js
```

Use a disposable Classic app for the Titanium bridge test because the probe clears the app’s listening history. Install module 2.1.0 and use `tests/device/listening.js` as `Resources/app.js`. Start the [silent fixture](#silent-second-pass-acceptance) and allow local HTTP. On Android, forward port 18767 as described below.

Open `listening.json` in the app data directory. A successful run lists ten checks and `done: true` with no error.

To test recovery, set the boolean app property `testInterruption` to true before building. Once the file shows `readyToTerminate: true`, you have 180 seconds to force-stop the test process. Relaunch the app without reinstalling it or clearing its data.

Look for `recover last checkpoint` and `done: true` in the file. The probe checks that the app recovered the time saved before the pause. The final uninterrupted interval may be lost.

## Device smoke test

`device/app.js` is a disposable Titanium app entry point. Copy the existing test app into a temporary directory, exclude its build/modules, change its app ID to `mx.codigomovil.audiostreamaudit`, install the newly built module ZIPs there and replace only the copy's `Resources/app.js`. Keep the normal background-audio and scene configuration; a vehicle entitlement is unnecessary for the phone/tablet checks.

Start the fixture server for a repeatable test.

```sh
python3 tests/device/serve.py
```

The server requires FFmpeg and listens on port 18765. Set the copied app's string property `auditBaseURL` to `http://<Mac-LAN-address>:18765` and enable local HTTP in the copy's ATS or Android network configuration. Accept the Local Network prompt in the iPadOS test app before starting the timed run. The prompt comes from connecting to the test server on the LAN. The server generates quiet MP3 audio and sends known ICY metadata (`Fixture Artist - Fixture Song`).

The test covers direct playback, repeated starts, metadata reception with automatic updates off, pause, soft and hard stops, relative playlists, and retry cancellation. It then plays Radio Paradise, Heart London HLS, and The VIP Lounge 2, records the metadata, and checks play and pause. These public streams can change or go offline independently of the module.

Review `audit-results.json` in the app data directory and the platform’s native logs. Check lock screen metadata and URI permissions separately, even if the JavaScript test passes.

Use Device Hub for the physical iPad and Visor Android for the connected Android. Bluetooth, headset removal, extended suspension, car cold start/search and Patrick's exact URI-reader problem need separate hardware acceptance.

See [VALIDACION.md](VALIDACION.md) for the first audit results and
[SEGUNDA_PASADA.md](SEGUNDA_PASADA.md) for the second audit, final-package
measurements and remaining limits. Both reports retain incomplete runs and
measurements that exceeded their budget.

Run `device/second-pass.js` only in the disposable audit app. Use the silent fixture described in the second audit to check cold starts, delayed playlists, pauses during URL resolution, rapid switches, end of playback for finite items, and restarts. Keep this test out of the original apps.

## Silent second-pass acceptance

Run `python3 tests/device/second_pass_serve.py --output /tmp/tiaudiostream-silent`. The server listens on loopback port 18767 by default. It generates silent audio and writes fixture assets, request logs, and posted results only to the selected evidence directory.

On Android, use `adb reverse tcp:18767 tcp:18767` and set the app property `auditBaseURL=http://127.0.0.1:18767`. For an authorized iPad LAN test, pass `--host 0.0.0.0` and use the Mac’s LAN address.

Install the module ZIP in the disposable app before building. Run `second-pass.js` first, then run `stability.js` for 30 minutes. Wait until the run ends before rebuilding or installing another APK. Unlock the Android before launch and check that the app is visible. Each script keeps its window awake during the run, restores the flag afterward and hard-stops playback on completion or error. Remove the ADB reverse mapping afterward.

Use `controller-target.js` and `controller/MainActivity.java` to test the target app with an independent MediaBrowser/MediaController reader. Build and install them only under their disposable audit package IDs.

The external controller supports inspect, prepareB/play, playB, pause/play/stop, next/search, and transient focus with a manual pause. These checks verify transport, published bitmap and URI image dimensions, hashes, and reader permissions. Check the appearance of the artwork on the car display separately.

See [SEGUNDA_PASADA.md](SEGUNDA_PASADA.md) for implementation details, results, and remaining hardware tests.

Build the reader with `python3 tests/device/controller/build.py --output /tmp/tiaudio-controller.apk` and install it. Build the disposable target app with `controller-target.js` and the final module. With the phone unlocked, run `python3 tests/device/controller/run.py --fixture-evidence /tmp/tiaudiostream-silent --output /tmp/tiaudio-controller-results`. The runner needs one authorized ADB device and force-stops only the two disposable packages between cases. Check its results for playback and artwork as well as the MediaBrowser connection.

## Finite playback from the car catalog

Use the existing dedicated automotive test app with the module build and `device/carplay.js` as its entry point. Use the silent server above and set `auditBaseURL` to an address reachable from the device. On iOS, use the signed CarPlay test app and a physical iPhone in Device Hub. On Android, use Desktop Head Unit.

Register the on-demand test items on the phone. Select the MP3 episode in the car and pause it there. Request the active episode from the phone, seek to four seconds, and resume playback. Keep CarPlay on the catalog and use the phone for seeking.

In `carplay-results.json`, verify that selection, progress, and completion share one `playbackId`. Expect a position near four seconds after the seek and exactly one completion event. Repeat with the HLS episode, then select it again and verify that it gets a new ID. Finally, select live radio and confirm that playback starts and the selection event has no playback ID.

## Automotive verification

| Target                              | Observed result                                                                                                                                                                                                                                       |
| :---------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OPPO CPH2639 with Desktop Head Unit | The AI Stations Pilot catalog exposed 17 Ambient songs. Selecting a song started playback. Android Auto showed the elapsed time, total duration, and advancing progress bar. “Anticip” displayed the square fallback inside Android Auto’s own frame. |
| iPad A16 with AI Stations Pilot     | Playback, pause, and in-app seek worked. After seeking to 3:54 of a 3:55 track and resuming, the app advanced to “Anticip”.                                                                                                                           |
| NotiGAPE with Desktop Head Unit     | The localized live-stations heading and resume shortcut appeared. Selecting a station and pressing Next updated the program and artwork. In one attempt, Previous stayed on the same station.                                                         |
| CarPlay                             | The iOS grouping regressions passed and NotiGAPE built for the iOS simulator. Catalog headings and selection on CarPlay still need testing with a signed app and a physical iPhone.                                                                   |

Both module builds used Titanium SDK 14.0.0.GA. The silent server was checked for finite MP3 byte ranges and HLS playlist and segment responses. The Desktop Head Unit runs used tracks from the Pilot catalog.
