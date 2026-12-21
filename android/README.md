# ti.audiostream - Android

For Android builds, `ti.audiostream` uses Media3 to play audio in a foreground service.

For the full API reference, see the [main README](../README.md).

## Build requirements

Build with Titanium SDK 13.4.1.GA+ and Android compileSdk 36+. The app runs on devices with API 24 or later. This build uses Media3 1.11.1 and Guava 33.8.0-android. Upgrade older Titanium apps before installing the module.

## Android-specific behavior

### Listening analytics

The playback service reads the saved tracking preference and measures listening time from Media3 callbacks. If tracking is on, it works even when Android Auto starts a station before JavaScript runs. The service saves the checkpoint and completed sessions in private SharedPreferences. See the [shared API and recovery example](../README.md#listening-analytics).

### Background playback

A foreground service plays the audio and keeps a media notification visible. Android shows a different view in each location.

- Compact view on the lock screen
- Expanded view in the notification drawer
- System media player in Quick Settings

Start playback from a visible activity or a supported system media control. Android can reject a new foreground service started from the background. If a restart after `hardStop()` is rejected, handle the `error` event and let the user start again from the app. [Android foreground service rules](https://developer.android.com/develop/background-work/services/fgs/launch)

### MediaSession

The module shares playback state and metadata through a `MediaSession` with the following devices and services.

- Bluetooth devices (AVRCP)
- Android Auto head units
- The system output switcher (media routing)

### Station transitions

Selecting a source stops the previous audio. The module reports `buffering` while the new source loads. If you pause or stop during URL resolution, playback stays paused or stopped when the response arrives.

When an external controller prepares a station by ID, the module clears the previous item and selects the new station without taking audio focus. Pressing Play loads the station.

Media3 opens audio and HLS URLs with recognized suffixes directly. The module resolves `.pls`, `.m3u` and extensionless HTTP URLs, including relative playlist entries and mixed-case MIME types. It can cancel a playlist request without cancelling the artwork download.

During initial loading and station changes in the app, the foreground notification includes a Pause button. Media browsers can read the buffering state and cancel loading. The SystemUI media card connects when native playback begins. An explicit Play or Resume command from SystemUI connects the controls immediately.

Stopping playback or selecting a station in the app disconnects the old card. A delayed Stop command from that card can’t cancel the new request.

If Android temporarily takes audio focus while a source is loading, the module reports paused. It holds the prepared item until focus returns, then resumes if playback is still requested. A manual pause, a stop or permanent loss of focus cancels the resume. The module uses `isPlaying` to confirm playback after Media3 reaches READY.

### Auto-retry on stream failure

The player retries temporary transport failures up to 5 times, waiting 3 seconds between attempts. It can emit `error` before returning to `buffering` for another attempt. Follow `state` to see whether playback recovers.

The player stops retrying if the resource is missing (404), the certificate is invalid, or the content is unsupported. Pausing, stopping, or changing stations cancels pending retries.

### Player volume (2.2.0)

Set [`volume`](../API.md#player-volume) to a value from 0 to 1 to adjust ExoPlayer without changing the device volume. Each new app process starts at 1. You can set the volume before playback without starting the service.

If Android asks the player to lower the audio temporarily, the slider still works. For example, moving it to 50% immediately sets playback to 10% of full gain. When focus returns, the player uses the latest slider setting, even if the user moved it to zero.

### Audio focus handling

| Scenario                                    | Behavior                                                                        |
| :------------------------------------------ | :------------------------------------------------------------------------------ |
| Transient loss with permission to duck      | The player reduces volume to 20% of the current setting.                        |
| Transient loss without ducking              | Playback pauses. It can resume on focus gain while playback is still requested. |
| Permanent loss                              | Playback pauses and requires a new playback request.                            |
| Manual pause or stop during an interruption | The manual command cancels automatic resume.                                    |

Android exposes the focus change via [`audiofocuschange`](../README.md#audiofocuschange-android).

### Permissions

Titanium merges the module’s permissions from `timodule.xml` into the app manifest during the build.

- `INTERNET` - stream access
- `WAKE_LOCK` - prevents CPU sleep during playback
- `FOREGROUND_SERVICE` - keeps audio alive in the background
- `FOREGROUND_SERVICE_MEDIA_PLAYBACK` - Android 14+ foreground service type

## Android Auto

Android Auto uses these parts of the module to find the app and control playback.

- `MediaBrowserServiceCompat` implementation with `onGetRoot` / `onLoadChildren`
- `automotive_app_desc.xml` resource descriptor
- `meta-data` declaration and `intent-filter` in `timodule.xml`
- Session token binding via `setSessionToken`

Register stations or on-demand items with `setCarCatalog()` so drivers can browse before playback starts. When someone selects an item on the phone, call `setCurrentCarItem()`. The module handles selections from Android Auto automatically.
The catalog also handles Next and Previous when no JavaScript listener is active.
See the [automotive API](../README.md#setcarcatalogstations).

### What appears on the head unit

Android Auto shows the following items on a connected display.

- App icon
- Stream title and artist
- Artwork when supplied. The receiver can choose between the embedded bitmap and the cached URI.
- Transport controls: play, pause, stop, next, previous
- Elapsed time, total duration, and a progress indicator for on-demand tracks once the duration is known. The head unit controls the bar’s appearance.

### On-demand catalog playback

Set `isLive: false` for each episode or song. The module assigns a `playbackId` when it starts the selected item. If Android Auto prepares the item first, the service waits for Play to assign the ID.

Voice search and the native Next and Previous controls use the same catalog. Give consecutive items the same localized `category` to group them under one heading. The “Play last item again” shortcut restarts an on-demand item from the beginning. You can localize that default label.

Android publishes the duration when Media3 knows it. The JavaScript progress and seek APIs work from the phone with the active playback ID. Use the [on-demand catalog example](../README.md#on-demand-audio-in-the-car) to synchronize the app and handle natural completion.

### Handling controls from Android Auto

Android Auto, the lock screen, and notifications all send the same `remotecontrol` event. The module handles play, pause, and stop. If you register a `remotecontrol` listener, handle `NEXT` and `PREV` there to switch stations.

```javascript
const audioStream = require('ti.audiostream')

const STREAMS = [
  { url: 'https://stream.radioparadise.com/aac-320', title: 'Radio Paradise', artist: 'Eclectic Rock' },
  { url: 'http://ice1.somafm.com/groovesalad-128-mp3', title: 'Groove Salad', artist: 'Ambient Beats' },
  { url: 'https://knkx-live-a.edge.audiocdn.com/6285_256k/playlist.m3u8', title: 'Jazz24', artist: 'Public Radio' }
]

let currentIndex = 0

function loadStation(index) {
  currentIndex = index
  const station = STREAMS[currentIndex]

  audioStream.setStream({
    isLive: true,
    url: station.url,
    title: station.title,
    artist: station.artist
  })

  audioStream.start()
}

audioStream.addEventListener('remotecontrol', (e) => {
  // Works from lock screen, notification, Bluetooth, AND Android Auto
  if (e.action === 'NEXT') {
    loadStation((currentIndex + 1) % STREAMS.length)
  }
  if (e.action === 'PREV') {
    loadStation((currentIndex - 1 + STREAMS.length) % STREAMS.length)
  }
})

loadStation(0)
```

### Bluetooth vs Android Auto

| Feature               | Bluetooth (AVRCP)            | Android Auto  |
| :-------------------- | :--------------------------- | :------------ |
| Title / Artist        | Yes (AVRCP 1.3+)             | Always        |
| Artwork               | Depends on AVRCP version     | When provided |
| App icon on head unit | No                           | Yes           |
| Playback controls     | Basic (play/pause/next/prev) | Full          |
| Content browsing      | No                           | Yes           |

### Artwork notes

- To stay within Binder IPC limits, the module scales the MediaSession image to fit within 512x512 pixels.
- The module downloads up to 8 MiB per image and decodes the notification image at about 1024 pixels. MediaSession gets a separate 512-pixel copy. For catalog and resume entries, the module grants read access to local cached URIs and keeps the FileProvider private.
- If artwork does not show over Bluetooth, the car stereo likely uses AVRCP 1.3 or below, which only transmits title and artist.

Registered catalog stations also support native next/previous and voice search without a live JavaScript handler. Search selects only registered catalog items.

### Square fallback artwork

The module uses the cover when available. If it’s missing or fails to load, you can supply an opaque square PNG named `ti_audiostream_fallback_artwork.png`.

| Project type | Resource directory                         |
| :----------- | :----------------------------------------- |
| Classic      | `platform/android/res/drawable-nodpi/`     |
| Alloy        | `app/platform/android/res/drawable-nodpi/` |

To reuse `DefaultIcon.png`, copy it to the resource directory above under the fallback filename. Android Auto can then apply its own frame to the square image. Without this resource, the module uses the launcher icon, which may already have an adaptive mask.

## Testing

### Sideloaded apps (not from Play Store)

By default, Android Auto hides apps installed outside Google Play. To show a development build, enable “Unknown sources” on the phone.

1. Open the Android Auto app on your phone (or Settings > Apps > Android Auto)
2. Go to Settings > scroll to About or Version
3. Tap Version 10 times to enable Developer Mode
4. Tap the three-dot menu (top right) > Developer settings
5. Enable "Unknown sources" (in Spanish: "Mostrar las aplicaciones externas")

This setting is required even when the module is configured correctly.

### Desktop Head Unit (DHU)

1. Install DHU: Android Studio > SDK Manager > SDK Tools > check "Android Auto Desktop Head Unit Emulator"
2. Enable developer mode on the phone, unlock it, and connect it by USB.
3. In an interactive terminal, start DHU 2.x with `./desktop-head-unit --usb` and leave the process running. If you use ADB tunneling, start the head unit server on the phone and follow Google’s port forwarding steps. [Official DHU setup](https://developer.android.com/training/cars/testing/dhu)
4. Open your app from the DHU's audio sources. Select a station and test the playback controls.

## Troubleshooting

### App does not appear in Android Auto

- Check "Unknown sources" in Android Auto Developer settings first. This is the most common cause of a missing app.
- Verify you are using a module version that includes the MediaBrowserService changes
- Rebuild your app with the latest module to ensure the manifest entries are merged
- Check that Android Auto is installed and updated on the phone

### No artwork on Android Auto

- Confirm that `setStream()` or `setMetadata()` includes an `artwork` URL
- The URL must be reachable from the device (test it in a browser)
- If the fallback has a second rounded outline inside the head unit’s frame, provide [square fallback artwork](#square-fallback-artwork).

### Controls do not respond

- If your app listens for `remotecontrol`, handle `NEXT` and `PREV` in that listener. Without a listener, the module uses the registered automotive catalog to choose the adjacent station.
- The module handles play, pause, and stop automatically.
