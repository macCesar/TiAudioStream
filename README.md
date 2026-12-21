# ti.audiostream

Use the same JavaScript API on Android and iOS to play live radio, podcast episodes, and other on-demand audio in Titanium apps. The module handles background playback, metadata, and system media controls.

<div align="center">

![Platform](https://img.shields.io/badge/platform-Android%20%7C%20iOS-blue)
![License](https://img.shields.io/badge/license-MIT-green)
![Android Titanium SDK](https://img.shields.io/badge/Android%20Titanium%20SDK-13.4.1.GA%2B-orange)
![iOS Titanium SDK](https://img.shields.io/badge/iOS%20Titanium%20SDK-13.1.1.GA%2B-orange)
</div>

[JavaScript API reference](API.md) · [Installation](#installation) · [Quick start](#quick-start)

## Playback engine

`Ti.Media.AudioPlayer` handles simple playback. Radio apps usually need extra platform code for lock screen controls, metadata, background playback, and audio focus.

`ti.audiostream` handles these tasks with Media3 ExoPlayer on Android and AVPlayer on iOS. It parses ICY and ID3 metadata, updates artwork, and handles interruptions and resume requests. See the platform guides for differences in system and car controls.

## Features

- Same JavaScript API for Android (Media3 ExoPlayer) and iOS (AVPlayer)
- Direct MP3, AAC, and HLS (`.m3u8`) playback with automatic `.pls` and `.m3u` playlist resolution. Pass SHOUTcast and Icecast URLs as supplied, including bare roots such as `http://host:8000` and directory mounts.
- Optional [listening analytics](#listening-analytics) for live and on-demand playback, including car catalog selections
- On-demand playback with position, duration, in-app seeking, and a completion event
- Metadata parsing from ICY headers, ID3 tags, and non-standard payloads (for example embedded JSON used by some stations)
- Artwork on the lock screen, in notifications, and on system controls. The app icon fills in when artwork is missing.
- Audio focus and interruption handling (calls, Siri, other apps) with resume logic that respects manual pauses
- Background playback support via Foreground Service (Android) and AVAudioSession (iOS)
- System media controls support: lock screen, notification shade, Control Center, CarPlay, Apple Watch, Android Auto
- Option to keep station branding on system controls while receiving live track metadata

## Requirements

|              | Version                              |
| :----------- | :----------------------------------- |
| Titanium SDK | Android: 13.4.1.GA+; iOS: 13.1.1.GA+ |
| Android      | API 24+ (Nougat)                     |
| iOS          | 15.0+                                |

Media3 1.11.1 requires compileSdk 36+ to build the Android app. Devices running API 24 or later can still play audio. If you use an older Titanium SDK, upgrade to 13.4.1.GA or later to meet the Android module manifest's minimum.

### Mac Catalyst note

The iOS module includes Mac Catalyst support (`mac: true` in manifest). Mac Catalyst apps are supported starting with Titanium SDK `13.1.1.GA`, the minimum declared by the prebuilt package. Building the module from source with `mac: true` requires the CLI fix merged in February 2026 and included in Titanium SDK `13.2.0.GA+`. [Titanium SDK fix](https://github.com/tidev/titanium-sdk/pull/14391)

## Installation

### 1. Install 2.2.0 and declare it in `tiapp.xml`

Extract the [Android ZIP](android/dist/ti.audiostream-android-2.2.0.zip) or [iOS ZIP](ios/dist/ti.audiostream-iphone-2.2.0.zip) at the root of your Titanium app. Extract both if you target both platforms. Each archive includes the `modules/` directory structure Titanium expects. Declare the version in your app.

```xml
<modules>
  <module version="2.2.0">ti.audiostream</module>
</modules>
```

### 2. iOS: enable background audio

Add the `audio` background mode to `tiapp.xml` inside `<ios><plist><dict>`.

```xml
<key>UIBackgroundModes</key>
<array>
  <string>audio</string>
</array>
```

Without this, iOS will suspend audio when the app goes to the background.

### 3. Android: permissions

Titanium merges the permissions declared in the module's `timodule.xml` into your build.

- `INTERNET` - stream access
- `WAKE_LOCK` - acquired by Media3 network wake mode during playback
- `FOREGROUND_SERVICE` - keeps audio alive in the background
- `FOREGROUND_SERVICE_MEDIA_PLAYBACK` - Android 14+ foreground service type

You don't need to add these to your `tiapp.xml`.

## Quick start

```javascript
const audioStream = require('ti.audiostream')

// Configure the stream
audioStream.setStream({
  isLive: true,
  title: 'Radio Paradise',
  artist: 'Eclectic Rock',
  url: 'https://stream.radioparadise.com/aac-320'
  // artwork: 'https://example.com/logo.png', // Optional. Use your station's artwork URL.
})

// Listen for state changes
audioStream.addEventListener('state', (e) => {
  Ti.API.info('State: ' + e.state) // playing, buffering, paused, stopped, error
})

// Listen for metadata updates
audioStream.addEventListener('metadata', (e) => {
  Ti.API.info(e.artist + ' - ' + e.title)

  if (e.artwork) {
    Ti.API.info('Artwork: ' + e.artwork)
  }
})

// Start playback
audioStream.start()
```

### Run the example

Install the module in a Titanium Classic app. Copy the shared sample into `Resources/app.js` from the module's `example/` directory in either ZIP. On iOS, enable background audio as described above.

For the 2.2.0 sample, also copy `demo-feed.json` and the `images/` folder into `Resources/`. Merge the English and Spanish strings from `example/i18n/` into the matching files under `i18n/` at the app root. Keep the folder structure so Titanium can find `images/default_artwork.png`. The 2.1.0 ZIPs contain the earlier sample.

Press Play or pick a station. You can press the same button to pause while the stream loads. The sample logs playback states and retry errors and keeps the selected station in sync with the car catalog. To test CarPlay, enable the entitlement and configure the scenes. [Sample source](example/app.js) · [CarPlay setup](ios/README.md#carplay)

#### Using the 2.2.0 sample

The app remembers your last station and waits for you to press Play or select a station. If audio is already playing, opening the screen leaves it running. The screen stays awake while the sample is open.

- **Stop** calls `stop()`. **Hard Stop** disconnects the stream. **Restart** calls `start()` on the current source, so it won’t interrupt a stream that’s already playing.
- The slider controls [player volume](API.md#player-volume). A new process starts at full gain.
- The player keeps the current image visible while it loads a replacement. A new song without a cover uses the station logo or the bundled image. The spinner appears over the image while audio buffers.
- The log stays visible as you scroll. **Stats** lists saved listening sessions in chronological order and requests the current total separately. **Copy** copies the log to the clipboard. **Clear** clears the display and keeps the listening history.

The first four stations are Radio Paradise, Groove Salad, Heart Radio UK and Jazz24. The other seven entries exercise specific cases.

| Entry | What to check |
| --- | --- |
| The VIP Lounge 2 | Artist names such as “Mission, The” become “The Mission”. Title cleanup removes a trailing year and release suffix. |
| JSON Feed Test | The app plays Radio Paradise with automatic metadata updates off. After a simulated 1.5-second delay, it reads [demo-feed.json](example/demo-feed.json) locally and calls `setMetadata()`. The console still shows the live tags. |
| Reference Streams | Inspect HLS metadata and the original payload. |
| Offline Test | The invalid address triggers error handling. Stop cancels retries. |
| Radio Caroline | Test a direct SHOUTcast host and port with no path. |
| Radio Caroline North | Follow the redirect to the mount point ending in a slash. |
| El Heraldo | Follow a Radiojar redirect from HTTPS to HTTP. |

Public streams can change. For HTTP sources and redirects, check your test app’s network policy and the [Android redirect setting](#transport-security-note-allowcrossprotocolredirects). The JSON test needs a network connection for audio only. If the file is missing or invalid, the sample logs the error and leaves the other stations available.

## API reference

### Methods

#### `setStream(options)`

Configures the audio source. For a user-selected station, call `setStream()` and `start()` together. Android stops the previous source before announcing the new load. While paused, selecting a source preserves the pause until you request playback.

| Parameter            | Type          | Required | Description                                                                                                                                                                         |
| :------------------- | :------------ | :------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `url`                | String        | Yes      | Direct audio stream, HLS (`.m3u8`), or a `.pls`/`.m3u` playlist (resolved automatically). SHOUTcast/Icecast URLs work as-is.                                                        |
| `isLive`             | Boolean       | No       | Use `false` for a podcast episode or other on-demand item. Defaults to `true`. Live mode sets the iOS Now Playing live indicator and leaves the Android media duration unavailable. |
| `contentId`          | String        | No       | Stable identifier for listening analytics. Use an opaque ID without credentials or personal data.                                                                                   |
| `playbackId`         | String        | No       | App-supplied playback identifier. Required to request progress or seek for an on-demand item loaded with `setStream()`. Use a new ID when loading another item.                     |
| `autoUpdateMetadata` | Boolean       | No       | Update system controls from stream metadata. Defaults to `true` on each call to `setStream()`.                                                                                      |
| `title`              | String        | No       | Initial title for lock screen / notification                                                                                                                                        |
| `artist`             | String        | No       | Initial artist for lock screen / notification                                                                                                                                       |
| `artwork`            | String / null | No       | Initial artwork URL for system controls. Pass `null` to clear it.                                                                                                                   |
| `metadataRules`      | Object / null | No       | Regex cleanup rules (see [`setMetadataRules()`](#setmetadatarulesrules)). Omit to keep existing rules, `null` to clear.                                                             |
| `force`              | Boolean       | No       | iOS only. Rebuild the player item even if the URL is unchanged. Defaults to `false`.                                                                                                |

```javascript
audioStream.setStream({
  isLive: true,
  title: 'Radio Paradise',
  artist: 'Eclectic Rock',
  artwork: 'https://example.com/cover.png',
  url: 'https://stream.radioparadise.com/aac-320',
  metadataRules: {
    artist: [
      { match: '^(.+),\\s*The$', replace: 'The $1' }
    ]
  }
})
```

#### `start()` / `play()`

Starts or resumes playback. `play()` is an alias of `start()` on both platforms. The module requests audio focus and enables system controls automatically. Calling either method again while already playing keeps the active stream. On Android, start a new playback session from a visible app or a supported system media control. [Android foreground service rules](https://developer.android.com/develop/background-work/services/fgs/launch)

#### `pause()`

Pauses playback and cancels automatic reconnection and resume, even during an interruption. The notification stays visible so the user can resume from the lock screen. After a manual pause, playback waits for an explicit command.

#### `stop()`

Stops a live stream, hides system controls, and releases audio focus. When possible, the module keeps the stream ready so `start()` can resume quickly.

#### `hardStop()`

Closes the active stream or session. The next `start()` reconnects from scratch.

For live radio, use this to return to the live broadcast and skip buffered audio.

```javascript
// Fast resume
audioStream.stop()

// Fresh reconnect to live edge
audioStream.hardStop()
// or, on both platforms:
audioStream.stop({ hard: true })
```

#### `requestPlaybackProgress([playbackId])`

Request the current position and duration of an on-demand item (`isLive: false`). Listen for [`playbackprogress`](#playbackprogress) to receive the snapshot. The player ignores requests for live streams and IDs that don’t match the loaded item.

In 2.1.0, omit the ID to find out what the driver selected before your listeners attached. The player responds once the catalog item has loaded, even if it’s paused. You may get no response during loading. Stopped and completed items never return a snapshot.

#### `seekTo({ playbackId, positionMs })`

Moves the active finite source to a position in milliseconds. Use the identifier passed to `setStream()` or provided for the active car catalog item. Enable seek controls once `playbackprogress` reports `seekable: true`. The module limits the position to the media duration.

#### `setMetadata(options)`

Updates lock screen and notification metadata without changing the stream. The module keeps any fields you omit and displays the title and artist while the artwork downloads. If the image is invalid or the download fails, the module uses the app icon. Android apps can supply a [square fallback image](android/README.md#square-fallback-artwork).

| Parameter | Type          | Description                                           |
| :-------- | :------------ | :---------------------------------------------------- |
| `title`   | String        | Track or station title                                |
| `artist`  | String        | Artist or description                                 |
| `artwork` | String / null | Artwork URL, `null` to clear, or omit to keep current |

- Set `artwork` to `null` or `""` to clear the image.
- Set `artwork` to a URL to load and display a new image.
- Omit `artwork` to keep the current image.

Some Android lock screens keep the previous cover when `largeIcon` is `null`. To clear it, the module sends a replacement icon whenever artwork is unavailable.

```javascript
audioStream.setMetadata({
  artist: 'Your Radio App',
  title: 'Station Branding'
  // artwork omitted, keeps current artwork
})
```

#### `setAutoUpdateMetadata(enabled)`

Controls whether stream metadata updates the lock screen and notification automatically.

- `true` - stream metadata updates system controls automatically (default)
- `false` - keep the station or manual metadata on system controls while the `metadata` event continues to deliver track data

```javascript
// Switch an already configured stream to manual metadata.
audioStream.setAutoUpdateMetadata(false)
```

```javascript
// Keep station branding on the lock screen when configuring a source.
audioStream.setStream({
  title: 'Radio Paradise',
  autoUpdateMetadata: false,
  url: 'https://stream.radioparadise.com/aac-320'
})
audioStream.start()
```

#### `setMetadataRules(rules)`

The module applies regex rules to parsed metadata before updating the lock screen and firing the `metadata` event. You can leave `autoUpdateMetadata` on.

| Parameter | Type          | Description                                                             |
| :-------- | :------------ | :---------------------------------------------------------------------- |
| `rules`   | Object / null | Object with `title` and/or `artist` arrays of rules, or `null` to clear |

Each rule has two fields.

| Property  | Type   | Description                                                    |
| :-------- | :----- | :------------------------------------------------------------- |
| `match`   | String | Regex pattern to match against the field value                 |
| `replace` | String | Replacement string (supports capture groups: `$1`, `$2`, etc.) |

The module applies rules in array order. Manual updates through `setMetadata()` bypass them. You can also pass `metadataRules` directly to [`setStream()`](#setstreamoptions).

```javascript
// Example: Radio sends "Mission, The - Tower Of Strength (1987) - Single"
// After built-in "Artist - Title" split:
//   artist = "Mission, The"
//   title  = "Tower Of Strength (1987) - Single"

audioStream.setMetadataRules({
  artist: [
    // "Mission, The" → "The Mission"
    { match: '^(.+),\\s*The$', replace: 'The $1' }
  ],
  title: [
    // Remove (YYYY) y también (YYYY) - ... al final del título
    { match: '\\s*\\(\\d{4}\\)(?:\\s*-\\s*.+)?$', replace: '' }
  ]
})

// Result on lock screen: "The Mission" - "Tower Of Strength"

// Clear all rules (raw metadata shows again)
audioStream.setMetadataRules(null)
```

<a id="setautomotivestationsstations"></a>

#### `setCarCatalog(stations)`

The previous name, `setAutomotiveStations()`, is deprecated in 2.1.0. See [how to migrate](API.md#deprecated-car-catalog-names).

Registers the catalog of stations and on-demand items for Android Auto and CarPlay. The module saves the list on the device so it survives app termination. Without a catalog, the car can show what’s playing, but the station list is empty when playback stops.

Pass an array of station objects or `null` to clear the catalog.

| Field       | Type    | Description                                                                                                               |
| :---------- | :------ | :------------------------------------------------------------------------------------------------------------------------ |
| `id`        | String  | Stable, unique ID returned in `caritemselected`                                                                 |
| `streamUrl` | String  | Stream URL to play when the station is tapped                                                                             |
| `title`     | String  | Station title shown in the list                                                                                           |
| `subtitle`  | String  | Secondary line (e.g. frequency or slogan)                                                                                 |
| `artist`    | String  | Optional; used for now-playing metadata                                                                                   |
| `artwork`   | String  | Optional artwork URL; shown as the station's thumbnail in the car list                                                    |
| `isLive`    | Boolean | Optional. Use `false` for a finite item. Defaults to `true`.                                                              |
| `category`  | String  | Optional section heading for Android Auto and CarPlay. Pass localized text and keep items with the same heading together. |

<a id="setcurrentautomotivestationstation"></a>

#### `setCurrentCarItem(station)`

The previous name, `setCurrentAutomotiveStation()`, is deprecated in 2.1.0.

Marks which station is currently playing (same object shape as above, or `null`). The car uses it for the "Resume last station" shortcut and the now-playing screen. Call it whenever you switch stations.

```javascript
const stations = [
  { id: 'rp', title: 'Radio Paradise', subtitle: 'Eclectic Rock', streamUrl: 'https://stream.radioparadise.com/aac-320', artwork: 'https://example.com/rp.png' },
  { id: 'gs', title: 'Groove Salad', subtitle: 'Ambient Beats', streamUrl: 'http://ice1.somafm.com/groovesalad-128-mp3' }
]

audioStream.setCarCatalog(stations)
audioStream.setCurrentCarItem(stations[0])

// When the driver taps a station in the car, the module starts it natively
// and fires this so you can sync your phone UI:
audioStream.addEventListener('caritemselected', (e) => {
  const key = e.station.id
  // update your UI to reflect `key`
})
```

Android Auto and CarPlay use the `artwork` URL for the thumbnail at the start of each row. If your app already supplies `artwork`, the module handles the rest. It downloads each image once and reuses the cached copy for the same URL.

Android grants media apps read access to catalog, resume, and playback artwork through local `content://` URIs. The FileProvider stays private. CarPlay checks that the image still belongs to the row before displaying it.

Both methods work on Android Auto and CarPlay. Builds without car support omit them. Check for `typeof audioStream.setCarCatalog === 'function'` before calling them.

### Properties

| Property                      | Type                | Description                                                                                                                       |
| :---------------------------- | :------------------ | :-------------------------------------------------------------------------------------------------------------------------------- |
| `volume`                      | Number (read/write) | [Player volume](API.md#player-volume) starts at 1 in each new process. Use `audioStream.volume = 0.5` for half gain. Available since 2.2.0. |
| `playing`                     | Boolean (read-only) | `true` if audio is currently playing                                                                                              |
| `allowCrossProtocolRedirects` | Boolean (Android)   | Follow cross-protocol redirects (HTTPS↔HTTP). Default `true`. Set before the playback service creates its player. See note below. |

#### Transport security note (`allowCrossProtocolRedirects`)

Many radio CDNs redirect an `https://` entry URL to an `http://` edge node (for example radiojar, `https://stream.radiojar.com/…` redirects to `http://nNN.radiojar.com/…?rj-tok=…`). ExoPlayer rejects these cross-protocol redirects by default with `Response code: 302`. The Android module enables them to match iOS/AVPlayer and browser behavior.

By default, a redirect can take an `https://` stream to an unencrypted `http://` connection. The risk is low for public radio audio. If your CDNs support HTTPS throughout and you want to block downgrades, disable redirects across protocols before the first `setStream()` or `start()`. Android reads this setting when it creates the player. For an existing player, the change takes effect after `hardStop()` recreates the service.

```javascript
audioStream.allowCrossProtocolRedirects = false // Android only; iOS/AVPlayer is unaffected
```

On iOS, this setting has no effect. AVPlayer follows these redirects natively.

### Events

#### `state`

Fires on playback state changes.

`buffering` covers URL resolution and player loading. Wait for `playing` to confirm playback. The module skips duplicate states and ignores callbacks from previous sources. At the end of an on-demand item it reports `stopped`. Call `start()` to play the item again.

| Property | Type   | Values                                               |
| :------- | :----- | :--------------------------------------------------- |
| `state`  | String | `playing`, `buffering`, `paused`, `stopped`, `error` |

#### `ended`

Fires when a finite source (`isLive: false`) reaches its natural end on Android or iOS. Manual stops, pauses, and errors do not emit this event. If you supplied `playbackId` to `setStream()` or the module assigned one to a car catalog selection, the event includes that value so the app can match the completion to the current item before advancing a queue. The event also includes `positionMs` and, when available, `durationMs` in milliseconds.

The app owns the queue. Use `ended` to select the next item and call `setStream()` and `start()` for that item.

#### `playbackprogress`

Reports a snapshot of a finite source following a progress request or a seek.

| Property     | Type    | Description                                                                        |
| :----------- | :------ | :--------------------------------------------------------------------------------- |
| `playbackId` | String  | Identifier supplied to `setStream()` or assigned to a finite car catalog selection |
| `positionMs` | Number  | Native player position in milliseconds when available                              |
| `durationMs` | Number  | Duration in milliseconds when known                                                |
| `seekable`   | Boolean | Whether the loaded source currently supports seeking                               |
| `station`    | Object  | Catalog item when playback was started from the car catalog                        |
| `source`     | String  | `androidauto` or `carplay` for those catalog items                                 |

#### `metadata`

Fires whenever the player extracts new metadata, regardless of the `autoUpdateMetadata` setting.

| Property  | Type          | Description                       |
| :-------- | :------------ | :-------------------------------- |
| `title`   | String        | Parsed track title                |
| `artist`  | String        | Parsed artist name                |
| `artwork` | String / null | Artwork URL when available        |
| `raw`     | Object        | Parsed source tags when available |

#### `error`

Fires on playback errors.

| Property  | Type   | Description       |
| :-------- | :----- | :---------------- |
| `message` | String | Error description |

The module retries temporary failures up to 5 times, with a 3-second delay between attempts. These include DNS and connectivity errors, timeouts, and temporary HTTP failures such as 429/503. Missing resources (404), invalid certificates, and unsupported content stop playback. Pausing, stopping, or changing stations cancels pending retries.

On both Android and iOS, the player can emit `error` before it returns to `buffering` for another attempt. Follow `state` to see whether playback recovers.

#### `remotecontrol`

Fires when the user interacts with system media controls (lock screen, notification, Control Center).

| Property  | Type   | Description                                           |
| :-------- | :----- | :---------------------------------------------------- |
| `action`  | String | `PLAY`, `PAUSE`, `STOP`, `PLAY_PAUSE`, `NEXT`, `PREV` |
| `subtype` | Number | Numeric constant (see table below)                    |

The engine handles `PLAY`, `PAUSE`, and `STOP` on its own. `NEXT` and `PREV` fire the event so your app can decide what to do. Without a JavaScript listener, the native automotive catalog handles adjacent stations, including when JavaScript is not running.

Transport constants:

| Constant                            | Value | Platform |
| :---------------------------------- | :---- | :------- |
| `REMOTE_CONTROL_PLAY`               | 100   | Both     |
| `REMOTE_CONTROL_PAUSE`              | 101   | Both     |
| `REMOTE_CONTROL_STOP`               | 102   | Both     |
| `REMOTE_CONTROL_PLAY_PAUSE`         | 103   | Both     |
| `REMOTE_CONTROL_NEXT`               | 104   | Both     |
| `REMOTE_CONTROL_PREV`               | 105   | Both     |
| `REMOTE_CONTROL_START_SEEK_BACK`    | 106   | Android  |
| `REMOTE_CONTROL_END_SEEK_BACK`      | 107   | Android  |
| `REMOTE_CONTROL_START_SEEK_FORWARD` | 108   | Android  |
| `REMOTE_CONTROL_END_SEEK_FORWARD`   | 109   | Android  |

<a id="automotivestationselected"></a>

#### `caritemselected`

The previous event name, `automotivestationselected`, is deprecated in 2.1.0. Subscribe to one name only. Both deliver the same `event.station` object fields.

Fires when the driver selects a station from Android Auto or CarPlay. The module requests playback natively. Use this handler to sync the phone's selection and the `state` event to show when playback begins. Calling `setStream()` or `start()` in this handler would issue another playback request.

| Property     | Type   | Description                                                                                    |
| :----------- | :----- | :--------------------------------------------------------------------------------------------- |
| `station`    | Object | The selected station object (same shape you registered, incl. `id`)                            |
| `source`     | String | Car surface that triggered it: `androidauto` or `carplay`                                      |
| `playbackId` | String | Present for a finite item in 2.1.0. Use it for progress, in-app seeking, and matching `ended`. |

Requires registering stations first with [`setCarCatalog()`](#setcarcatalogstations). A new finite selection gets a new ID, even if it uses the same URL. Pausing, resuming or retrying the item keeps its ID.

#### `audiofocuschange` (Android)

Fires when Android notifies the service of an audio focus change. Use the `state` event to update the playback UI.

| Property      | Type    | Description                                                                                                        |
| :------------ | :------ | :----------------------------------------------------------------------------------------------------------------- |
| `focusChange` | Number  | One of `AUDIOFOCUS_GAIN`, `AUDIOFOCUS_LOSS`, `AUDIOFOCUS_LOSS_TRANSIENT`, or `AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK`. |
| `focused`     | Boolean | `true` for `AUDIOFOCUS_GAIN`.                                                                                      |

## Guides

### Updating your app UI from stream metadata

By default, new stream metadata updates the lock screen, notification, and Control Center automatically.

Listen for `metadata` to update labels and images inside your app.

```javascript
const audioStream = require('ti.audiostream')

audioStream.setStream({
  isLive: true,
  title: 'Radio Paradise',
  artist: 'Eclectic Rock',
  artwork: 'https://example.com/logo.png',
  url: 'https://stream.radioparadise.com/aac-320'
})

audioStream.addEventListener('metadata', (e) => {
  if (e.title) titleLabel.text = e.title
  if (e.artist) artistLabel.text = e.artist
  if (e.artwork) artworkImage.image = e.artwork
})

audioStream.start()
```

### Showing loading state

When the user picks a station, call `setStream()` and `start()` back to back. You don’t need a timer. The player reports `buffering` while resolving the URL and loading the stream, then `playing` when playback begins. The read-only `playing` property stays false during loading. Use state events if the Play/Pause button also needs to cancel a pending start.

A manual `pause()` or `stop()` cancels pending retries and automatic resume after an interruption. Playback then waits for an explicit request. When an on-demand item ends, the module reports `stopped`. Call `start()` to reopen it.

### Handling remote controls (playlist rotation)

The player handles play, pause, and stop. To rotate through your own playlist, handle `NEXT` and `PREV`.

```javascript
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
  if (e.action === 'NEXT') {
    loadStation((currentIndex + 1) % STREAMS.length)
  }
  if (e.action === 'PREV') {
    loadStation((currentIndex - 1 + STREAMS.length) % STREAMS.length)
  }
})

loadStation(0)
```

### Custom metadata cleaning

Use `setMetadataRules()` to strip extra tags and raw codes or fix unusual formatting. The module applies the regex rules automatically, so you can keep automatic updates on and skip the manual event handler.

```javascript
// Stream sends: "Mission, The - Tower Of Strength (1987) - Single"
// Define rules to clean it up automatically
audioStream.setMetadataRules({
  artist: [
    // "Mission, The" → "The Mission"
    { match: '^(.+),\\s*The$', replace: 'The $1' }
  ],
  title: [
    { match: '\\s*\\[.*?\\]\\s*', replace: '' },       // Remove [tags]
    { match: '\\s*\\(\\d{4}\\)(?:\\s*-\\s*.+)?$', replace: '' }  // Remove trailing (YYYY) or (YYYY) - ...
  ]
})
```

Rules are applied after the module's built-in parsing (ICY split, "Artist - Title" split) and before updating the lock screen. The `metadata` event fires with the cleaned values. Call `setMetadataRules(null)` to clear all rules.

For more complex edits, update the metadata yourself.

```javascript
// Disable automatic lock screen updates
audioStream.setAutoUpdateMetadata(false)

audioStream.addEventListener('metadata', (e) => {
  // Clean up the title
  let title = e.title || ''
  title = title.replace(/\s*\[.*?\]\s*/g, '')  // Remove [tags]
  title = title.replace(/\s*\(.*?HD\)/gi, '')   // Remove (quality markers)
  title = title.trim()

  let artist = e.artist || ''

  // Push cleaned metadata to lock screen
  audioStream.setMetadata({
    title: title || 'Unknown Track',
    artist: artist || 'Live Radio'
  })

  // Update your app UI too
  titleLabel.text = title
  artistLabel.text = artist
})
```

The `metadata` event always fires regardless of `autoUpdateMetadata`. That flag only controls whether the lock screen gets updated automatically.

### Error handling

When a station fails, check the HTTP status and response body. A catalog URL can stop serving audio or return an HTML error page. Even if the playlist loads, the player still needs to reach the media URLs it contains.

```javascript
audioStream.addEventListener('error', (e) => {
  const msg = e.message || 'Stream unavailable'
  Ti.API.error('[AudioStream] ' + msg)
})

audioStream.addEventListener('state', (e) => {
  stateLabel.text = e.state.toUpperCase()
})
```

Temporary failures can emit `error` before the next retry. A later `buffering` or `playing` event updates the UI as the module recovers. See the [retry behavior](#error).

### Platform-specific behavior

#### iOS

- Background audio requires `UIBackgroundModes: audio` in your plist (see [Installation](#installation))
- Lock screen controls appear in Control Center and on Apple Watch / CarPlay through MPRemoteCommandCenter
- Audio session uses the Playback category, so audio continues when the screen locks or the app backgrounds
- After an interruption such as a phone call, playback resumes when the system permits it and the playback request is still active

#### Android

- Background playback runs inside a Foreground Service with a persistent media notification
- The foreground service can keep playing while Android restarts your app’s UI. A notification tap, the media output switcher, or an OS task kill can start a new JavaScript runtime. In that runtime, `playing` reflects the service state and won’t reset to `false` while playback continues. Save the selected station in your app. On launch, check `playing` and restore the station in your UI if `playing` is `true`. The module doesn’t restore the UI for you.
- The notification has compact (lock screen), expanded (drawer), and system media player (Quick Settings) views
- Uses MediaSession for Bluetooth devices and the system output switcher
- Android Auto support via MediaBrowserService: the module registers as a media source so Android Auto can discover, display, and control the stream (see [Android Auto](#android-auto))
- All permissions are declared in the module's `timodule.xml` and merged automatically. No manual manifest editing needed

## Android Auto

Android Auto discovers the module through `MediaBrowserService`.

- During playback, the car shows the title, artist, artwork and controls automatically.
- Register stations with [`setCarCatalog()`](#setcarcatalogstations) so drivers can browse the list, including when they open the app from the car before playback starts. Mark the active station with [`setCurrentCarItem()`](#setcurrentcaritemstation) and use [`caritemselected`](#caritemselected) to sync the phone UI when the driver selects a station. See `example/app.js` for a complete implementation.

For setup details, testing with Desktop Head Unit, and troubleshooting, see the [Android-specific documentation](android/README.md#android-auto).

## Listening analytics

In 2.1.0, listening analytics are off by default. Once you enable tracking, the setting persists across launches. The module can then measure playback even if the driver starts a track before your JavaScript listeners attach.

A session begins when the player starts playing a new source. If you enable tracking partway through a stream, the count starts at that moment.

```javascript
const audio = require('ti.audiostream')

audio.addEventListener('listeningstart', ({ session }) => {
  Ti.API.info('Started at ' + session.startedAt)
})

audio.addEventListener('listeningstats', ({ session }) => {
  if (session) Ti.API.info('Seconds so far: ' + session.listenedSeconds)
})

audio.addEventListener('listeningend', ({ session }) => {
  Ti.API.info('Total seconds: ' + session.listenedSeconds)
})

audio.setListeningAnalyticsEnabled(true)

audio.setStream({
  isLive: false,
  contentId: 'episode-42',
  playbackId: Ti.Platform.createUUID(),
  url: 'https://example.com/episode.mp3'
})

audio.start()

// Request a snapshot when opening the player or returning to the app.
Ti.App.addEventListener('resume', () => audio.requestListeningStats())
```

| Method                                  | Behavior                                                                                                     |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `setListeningAnalyticsEnabled(boolean)` | Enable measurement or close the current session with reason `disabled`. Existing history stays available.    |
| `requestListeningStats()`             | Emit `listeningstats` with the current snapshot, including a paused session, or `session: null` when idle. |
| `getListeningHistory()`                 | Return up to 500 finalized sessions, oldest first. Reading leaves records intact.                            |
| `removeListeningSession(sessionId)`     | Remove a finalized record after processing. Repeating the call is safe.                                      |
| `clearListeningHistory()`               | Clear all finalized records while preserving any open session.                                               |

All three events carry `event.session`. The module sends one start event per session and saves the final record before sending the end event. Once the history fills up, each new record replaces the oldest one.

Read the history when the app launches or resumes to catch events you missed. Use `sessionId` to avoid counting the same session twice if you receive it through both the event and the history.

The history lists completed sessions, so the same station can appear several times. Loop over the array to display them all. Request the current session separately and read it in the listener above.

```javascript
const history = audio.getListeningHistory()

history.forEach((session, index) => {
  Ti.API.info(`#${index + 1} [${session.contentId || session.title}] ${session.listenedSeconds.toFixed(2)} s · ${session.endReason}`)
})

audio.requestListeningStats()
```

| Session fields                         | Meaning                                                                                                                                                                            |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sessionId`, `contentId`, `playbackId` | Unique listening session UUID, optional content identifier (catalog `id` for car selections), and playback identifier when available.                                              |
| `title`, `artist`, `isLive`, `source`  | Metadata at the first playing transition and origin (`app`, `androidauto`, or `carplay`).                                                                                          |
| `startedAt`, `endedAt`                 | Unix milliseconds at first playback and finalization. Only closed records include the end timestamp.                                                                               |
| `listenedMs`, `listenedSeconds`        | Elapsed playback time in milliseconds and fractional seconds. Seeking does not add the skipped portion to the total. Replaying a passage counts the time spent playing it again.   |
| `state`                                | `playing`, `paused`, `buffering`, or `ended`.                                                                                                                                      |
| `endReason`, `incomplete`              | Final records only. Reasons include `ended`, `stopped`, `replaced`, `error`, `disabled`, `destroyed` (Android service teardown), and `interrupted` (recovered after process loss). |

The `source` field tells you how playback started. Selecting a catalog item in Android Auto or CarPlay gives you `androidauto` or `carplay`. If your `remotecontrol` listener calls `setStream()` to play the next item, the new session reports `app` even when the driver pressed Next in the car.

Only time spent playing counts. Pauses, stalls, and retry delays don’t add to the total. Call `start()` to resume the same session. Either form of stop closes it. Calling `setStream()` or selecting a new catalog item starts a new session when playback begins, even if the URL hasn’t changed.

A live station keeps the same session when its metadata changes. To track individual broadcasts, listen for `metadata` and request a snapshot at each change.

The module saves a checkpoint in private storage whenever playback changes state. If the process ends unexpectedly, you can lose the time since the last checkpoint. Recovered sessions have `incomplete: true`, and `endedAt` gives the time of the last checkpoint.

The module never polls on a timer or uploads listening data. Your app decides how to report sessions and associate them with users.

## On-demand audio in the car

Register episodes or songs through the same catalog API used for radio. Each item needs a stable content `id`, a playable `streamUrl` and `isLive: false`. Use the direct audio URL from the podcast feed or an on-demand HLS playlist. A `.m3u8` URL can serve either on-demand or live audio.

The following example requires 2.1.0.

```javascript
let activePlaybackId
const audioStream = require('ti.audiostream')

audioStream.addEventListener('caritemselected', ({ station, playbackId }) => {
  activePlaybackId = playbackId
  Ti.API.info('Selected from car catalog: ' + station.id)
})

audioStream.addEventListener('playbackprogress', (event) => {
  if (!activePlaybackId && event.station) activePlaybackId = event.playbackId
  if (event.playbackId !== activePlaybackId) return
  // Display event.positionMs and event.durationMs when available.
  // Enable in-app seeking when event.seekable is true.
})

audioStream.addEventListener('ended', ({ playbackId }) => {
  if (playbackId !== activePlaybackId) return
  activePlaybackId = undefined
  // Update the app's queue or load the next episode.
})

audioStream.setCarCatalog([
  { id: 'episode-1', title: 'Episode 1', streamUrl: 'https://example.com/episode-1.mp3', isLive: false },
  { id: 'episode-2', title: 'Episode 2', streamUrl: 'https://example.com/episode-2.m3u8', isLive: false }
])

// Discover the active episode when attaching after the car started playback.
audioStream.requestPlaybackProgress()
```

The native player starts the selected item. Update the phone UI when you receive the event and call `requestPlaybackProgress(activePlaybackId)` while the UI is visible. To seek from the phone, call `seekTo({ playbackId: activePlaybackId, positionMs })`. Android Auto shows elapsed and total time once the player knows the duration. This API doesn’t support seeking from the head unit.

For listening reports, enable [listening analytics](#listening-analytics) or use the module’s events to count time in the `playing` state by catalog ID. Exclude pauses and buffering. Position snapshots can jump when the listener seeks. Your app handles reporting and stores any records you need beyond the native history limit.

## CarPlay

CarPlay reads playback information through `MPNowPlayingSession` on iOS 16+ and the shared Now Playing centers on older versions. Titanium apps also need the CarPlay entitlement and `UIApplicationSceneManifest` entries in `tiapp.xml`.

CarPlay lists the stations registered with [`setCarCatalog()`](#setcarcatalogstations), with an `artwork` thumbnail for each station that has one. Set `category` to group consecutive entries under a section header. Selecting a station keeps the list open. Use the Play/Pause row at the top to control playback. The active station has a now-playing indicator and an "On Air" subtitle.

You can translate the Play/Pause row label, the "On Air" subtitle and the empty-list text. See [Localization](#localization).

For the step-by-step entitlement setup, testing with CarPlay Simulator, and troubleshooting, see the [iOS-specific documentation](ios/README.md#carplay).

### Car integration comparison

| Feature               | Bluetooth (AVRCP)            | Android Auto               | CarPlay                                        |
| :-------------------- | :--------------------------- | :------------------------- | :--------------------------------------------- |
| Title / Artist        | Yes (AVRCP 1.3+)             | Always                     | Always                                         |
| Artwork               | Depends on AVRCP version     | When provided              | When provided                                  |
| App icon on head unit | No                           | Yes                        | Yes                                            |
| Playback controls     | Basic (play/pause/next/prev) | Play/pause/stop/next/prev  | Play/Pause row and MediaPlayer remote commands |
| Content browsing      | No                           | Station and on-demand list | Station and on-demand list                     |
| Setup required        | None                         | None                       | Apple entitlement approval                     |

### Artwork on car stereos

On Android, the embedded MediaSession bitmap fits within 512 × 512 pixels to limit Binder transaction size. Authorized media consumers can read the separate cached image at up to 1024 pixels on its longest edge. Android Auto uses the media browser integration and the head unit chooses which representation to display. Over plain Bluetooth, the stereo's AVRCP support determines whether it can display artwork as well as title and artist. [Android artwork details](android/README.md#artwork-notes) · [Square fallback artwork](android/README.md#square-fallback-artwork)

## Localization

The module reads your app’s i18n strings for notification buttons, the Android notification channel, Android Auto lists, CarPlay rows, and the fallback lock screen title. You can translate any subset of the keys. Missing keys default to English.

Add the keys to `app/i18n/<lang>/strings.xml` (Alloy) or `i18n/<lang>/strings.xml` (Classic):

```xml
<?xml version="1.0" encoding="UTF-8"?>
<resources>
  <string name="ti_audiostream_play">Reproducir</string>
  <string name="ti_audiostream_pause">Pausar</string>
  <string name="ti_audiostream_next">Siguiente</string>
  <string name="ti_audiostream_previous">Anterior</string>
  <string name="ti_audiostream_live_stream">Transmisión en vivo</string>
  <string name="ti_audiostream_resume_last_station">Reanudar última estación</string>
  <string name="ti_audiostream_last_station">Última estación</string>
  <string name="ti_audiostream_replay_last_item">Volver a reproducir el último elemento</string>
  <string name="ti_audiostream_last_item">Último elemento</string>
  <string name="ti_audiostream_channel_name">Reproducción de audio</string>
  <string name="ti_audiostream_channel_description">Controles de reproducción de audio</string>
  <string name="ti_audiostream_on_air">Al aire</string>
  <string name="ti_audiostream_empty_title">Sin opciones de reproducción</string>
  <string name="ti_audiostream_empty_subtitle">Abre la app en el iPhone para actualizar la reproducción.</string>
</resources>
```

### Keys

| Key                                  | Default                                       | Where it shows                                            | Platform |
| :----------------------------------- | :-------------------------------------------- | :-------------------------------------------------------- | :------- |
| `ti_audiostream_play`                | `Play`                                        | Notification button; CarPlay transport row                | Both     |
| `ti_audiostream_pause`               | `Pause`                                       | Notification button; CarPlay transport row                | Both     |
| `ti_audiostream_next`                | `Next`                                        | Notification button                                       | Android  |
| `ti_audiostream_previous`            | `Previous`                                    | Notification button                                       | Android  |
| `ti_audiostream_live_stream`         | `Live Stream`                                 | Fallback title for notification, lock screen and car list | Both     |
| `ti_audiostream_resume_last_station` | `Resume last station`                         | Android Auto resume item                                  | Android  |
| `ti_audiostream_last_station`        | `Last station`                                | Android Auto resume item subtitle                         | Android  |
| `ti_audiostream_replay_last_item`    | `Play last item again`                        | Android Auto shortcut for a finite item                   | Android  |
| `ti_audiostream_last_item`           | `Last item`                                   | Fallback subtitle for that shortcut                       | Android  |
| `ti_audiostream_channel_name`        | `Audio Streaming`                             | Notification channel name, in Android system settings     | Android  |
| `ti_audiostream_channel_description` | `Audio streaming playback controls`           | Notification channel description                          | Android  |
| `ti_audiostream_on_air`              | `On Air`                                      | Subtitle of the station currently playing in CarPlay      | iOS      |
| `ti_audiostream_empty_title`         | `No playback options`                         | CarPlay list when no stations are registered              | iOS      |
| `ti_audiostream_empty_subtitle`      | `Open the app on iPhone to refresh playback.` | Subtitle of that empty list                               | iOS      |

### Android: `<defaultLang>` is required for single-language apps

On Android, Titanium compiles `app/i18n/<lang>/` into `res/values-<lang>/`. The locale named by `<defaultLang>` (which defaults to `en`) becomes the default `res/values/`. A locale absent from the default configuration is dropped from the APK. This was verified in a compiled APK with Titanium SDK 13.3.0.

| Your app's i18n                              | Result on Android                              |
| :------------------------------------------- | :--------------------------------------------- |
| `en/` only                                   | Works (`en` is the default)                    |
| `en/` + `es/`                                | English by default, Spanish on Spanish devices |
| `es/` only, no `<defaultLang>`               | Silently ignored. The module shows English.    |
| `es/` only + `<defaultLang>es</defaultLang>` | Spanish on every device                        |

If your app ships a single non-English language, add this to `tiapp.xml`:

```xml
<defaultLang>es</defaultLang>
```

Without it, the strings compile without a warning and the module shows English. iOS resolves its locale through `CFBundleDevelopmentRegion`.

## How metadata extraction works

Both platforms read metadata from the following sources.

| Format             | Source                            | Example                          |
| :----------------- | :-------------------------------- | :------------------------------- |
| ICY headers        | Shoutcast/Icecast `StreamTitle`   | `StreamTitle='Artist - Song';`   |
| ID3 text frames    | `TIT2` (title), `TPE1` (artist)   | Standard MP3 metadata            |
| ID3 comment frames | `COMM` field with embedded data   | Global Player / Heart Radio      |
| Embedded JSON      | JSON inside ID3 frames            | `{"title":"...","artist":"..."}` |
| Stream URL artwork | ICY URL ending in image extension | `http://...cover.jpg`            |
| Embedded artwork   | Binary image data in metadata     | APIC frames, CommonMetadata      |

When a stream sends `Artist - Title` as a single string, which is common with ICY, the module splits it automatically. The `raw` property in the `metadata` event includes parsed source tags when available.

## Technical implementation

| Feature         | Android                     | iOS                                         |
| :-------------- | :-------------------------- | :------------------------------------------ |
| Engine          | Media3 ExoPlayer 1.11.1     | AVFoundation (AVPlayer)                     |
| Background      | Foreground Service          | AVAudioSession (Playback)                   |
| System controls | MediaSessionCompat          | MPRemoteCommandCenter + MPNowPlayingSession |
| Metadata        | ID3 / ICY / Deep JSON       | TimedMetadata / CommonMetadata              |
| Audio focus     | AudioManager + MediaSession | AVAudioSession interruption handling        |
| Reconnect       | 5 retries, 3s delay         | 5 retries, 3s delay                         |

## Development verification

Run the regression and device tests in [tests/README.md](tests/README.md). The [second-pass results](tests/SEGUNDA_PASADA.md) include runs that exceeded the latency budget and list the remaining stress and hardware checks. The measurements don’t establish a maximum startup time.

Detailed iOS diagnostics are off by default. Compile with `TI_AUDIOSTREAM_DIAGNOSTICS=1` to enable logs with URLs redacted. On Android, Titanium’s `TiConfig.LOGD` controls debug and info logs. JavaScript events stay enabled regardless of these settings.

The automotive playback changes were built with Titanium 14.0.0.GA. See the [automotive test results](tests/README.md#automotive-verification) for the iPad and Android Auto runs. Native builds also passed checks with Titanium 13.4.1.GA. Test vehicles, Bluetooth, extended suspension, and manufacturer-specific artwork behavior separately. Automated method tests don’t cover those cases.

When packaging a release, include the entire shared `example/` directory in both archives. The Titanium 13.4.1.GA and 14.0.0.GA Android module builders can omit it. Check for `modules/android/ti.audiostream/<version>/example/app.js` and its adjacent JSON, image and translation files in the distribution ZIP.

## License

MIT License. Copyright (c) 2026 César Estrada ([macCesar](https://github.com/macCesar))
