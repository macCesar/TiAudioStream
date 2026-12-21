# ti.audiostream 2.2.0 JavaScript API

[Playback](#playback) · [Progress and seeking](#progress-and-seeking) · [Metadata](#metadata) · [Car catalogs](#car-catalogs) · [Listening time](#listening-time) · [Events](#events) · [Properties](#properties) · [Constants](#constants)

[Install the module](README.md#installation) and load it once in your app.

```javascript
const audio = require('ti.audiostream')
```

All 18 methods work on Android and iOS. Apps upgrading from 2.0.1 can still use the [deprecated car catalog names](#deprecated-car-catalog-names). Only `getListeningHistory()` returns data directly. For progress and listening time, register an event listener before requesting a snapshot.

## Playback

| Method               | Behavior                                                                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `setStream(options)` | Selects a source. Call `start()` to play it.                                                                                                      |
| `start()`            | Starts or resumes playback. Calling it during playback keeps the current stream.                                                                  |
| `play()`             | Alias for `start()`.                                                                                                                              |
| `pause()`            | Pauses playback and cancels pending retries and automatic resume. The listening session stays open.                                               |
| `stop([options])`    | Stops playback and closes the listening session. By default the player keeps the source ready when possible. Pass `{ hard: true }` to disconnect. |
| `hardStop()`         | Disconnects and closes the session. The next start reconnects to the source, which takes live radio back to the live broadcast.                   |

### Stream options

| Field                | Type              | Use                                                                                                                        |
| -------------------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `url`                | String, required  | Direct audio, HLS, SHOUTcast, Icecast, or a playlist. The module resolves `.pls` and `.m3u` entries.                       |
| `isLive`             | Boolean           | Defaults to `true`. Set it to `false` for episodes and songs. An HLS URL ending in `.m3u8` can carry either kind of audio. |
| `contentId`          | String            | Stable ID for the station, episode, or song. Use an opaque value without credentials or personal data.                     |
| `playbackId`         | String            | Use a new ID each time you load an on-demand item. Progress requests and seeks for app selections require this ID.         |
| `title`, `artist`    | String            | Initial text for system controls.                                                                                          |
| `artwork`            | String or null    | Cover URL. Pass `null` to clear it.                                                                                        |
| `autoUpdateMetadata` | Boolean           | Defaults to `true` on each call. Set to `false` to keep your own text and artwork on system controls.                      |
| `metadataRules`      | Object or null    | Omit to keep existing [rules](#metadata). Pass `null` to clear them.                                                       |
| `force`              | Boolean, iOS only | Defaults to `false`. If true, rebuilds the player item even when the URL stays the same.                                   |

```javascript
audio.addEventListener('state', e => Ti.API.info(e.state))
audio.setStream({
  contentId: 'rp',
  title: 'Radio Paradise',
  url: 'https://stream.radioparadise.com/aac-320'
})
audio.start()
```

## Progress and seeking

| Method                                  | Behavior                                                                                                                                                   |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `requestPlaybackProgress([playbackId])` | Requests one `playbackprogress` event. Pass the active ID as a string. Omit it to discover a loaded on-demand item selected in the car, even while paused. |
| `seekTo({ playbackId, positionMs })`    | Seeks from the app and reports progress. Pass the active ID and a finite, nonnegative number of milliseconds. The player caps the target at the duration.  |

Wait for `seekable: true` before enabling the seek control. A progress request can go unanswered during loading. Live streams, stopped or completed items, and mismatched IDs produce no snapshot.

```javascript
let canSeek = false
const playbackId = Ti.Platform.createUUID()

audio.addEventListener('playbackprogress', e => {
  if (e.playbackId !== playbackId) return
  canSeek = e.seekable
  Ti.API.info(JSON.stringify({ position: e.positionMs, duration: e.durationMs }))
})

audio.addEventListener('state', e => {
  if (e.state === 'playing') audio.requestPlaybackProgress(playbackId)
})

audio.setStream({
  playbackId,
  isLive: false,
  contentId: 'episode-42',
  url: 'https://example.com/episode.mp3' // Replace with your audio URL.
})

audio.start()

function jumpToOneMinute() {
  if (canSeek) audio.seekTo({ playbackId, positionMs: 60000 })
}
```

## Metadata

| Method                           | Behavior                                                                                                                                                                                                    |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `setMetadata(options)`           | Updates system controls without changing the source. Pass any combination of `title`, `artist`, and `artwork` as strings. Omitted fields keep their values. Use `null` or an empty string to clear artwork. |
| `setMetadataRules(rules)`        | Pass an object with `title` or `artist` arrays, or both. Each rule has a regex string `match` and a replacement string `replace`. Pass `null` to clear all rules.                                           |
| `setAutoUpdateMetadata(enabled)` | Pass `false` to keep your own branding while the app continues to receive `metadata` events. Pass `true` to resume automatic updates.                                                                       |

Rules run in array order after parsing and before the app receives `metadata`. Manual updates bypass them.

```javascript
audio.setMetadataRules({
  artist: [{ match: '^(.+),\\s*The$', replace: 'The $1' }]
})
```

## Car catalogs

| Method                       | Behavior                                                                                                                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `setCarCatalog(stations)`    | Saves an array of catalog items for Android Auto and CarPlay. The list survives app termination. Pass `null` to clear it.             |
| `setCurrentCarItem(station)` | Pass the catalog object when the phone selects an item, or `null` to clear the selection. The module handles selections from the car. |

| Item field  | Type    | Use                                                                                        |
| ----------- | ------- | ------------------------------------------------------------------------------------------ |
| `id`        | String  | Stable, unique catalog ID. Car selections use this as the listening session’s `contentId`. |
| `streamUrl` | String  | Playable audio URL.                                                                        |
| `title`     | String  | Text on the first line.                                                                    |
| `subtitle`  | String  | Secondary text, such as the station frequency.                                             |
| `artist`    | String  | Optional artist for system controls.                                                       |
| `artwork`   | String  | Optional thumbnail URL.                                                                    |
| `isLive`    | Boolean | Defaults to `true`. Use `false` for on-demand items.                                       |
| `category`  | String  | Optional localized heading. Keep items with the same heading together.                     |

```javascript
audio.addEventListener('caritemselected', e => {
  Ti.API.info(e.station.id)
  if (e.playbackId) Ti.API.info(e.playbackId)
})

audio.setCarCatalog([
  { id: 'rp', title: 'Radio Paradise', streamUrl: 'https://stream.radioparadise.com/aac-320' }
])
```

The player already starts the driver’s selection. Calling `setStream()` or `start()` in the listener would request playback twice. A new on-demand selection gets a new playback ID even for the same URL. Pauses and retries keep the ID. See [on-demand playback in the car](README.md#on-demand-audio-in-the-car) for the phone controls. The module doesn’t expose seeking from the car display.

### Deprecated car catalog names

These names still work in 2.1.0 on both platforms. They will be removed in a future release.

| Deprecated                             | Use instead                  |
| -------------------------------------- | ---------------------------- |
| `setAutomotiveStations(stations)`      | `setCarCatalog(stations)`    |
| `setCurrentAutomotiveStation(station)` | `setCurrentCarItem(station)` |
| `automotivestationselected`            | `caritemselected`            |

Keep your existing catalog objects and read the selection from `event.station`. Replace the event name when adding and removing the listener. If you subscribe to both names, your app receives both callbacks for the same selection.

## Listening time

Listening time counts the seconds the player spends playing. If you listen for 20 seconds, skip ahead one minute and listen for another 10 seconds, the total is 30 seconds. Replaying a passage counts again. Pauses, buffering and retry delays add nothing.

| Method                                  | Behavior                                                                                                                                                                                     |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `setListeningAnalyticsEnabled(enabled)` | Off by default. Pass `true` to start measuring from now on. The setting persists across launches. Passing `false` closes the current session with reason `disabled` and keeps saved records. |
| `requestListeningStats()`               | Requests one `listeningstats` event with the current session or `null` when idle.                                                                                                            |
| `getListeningHistory()`                 | Returns an array of up to 500 closed sessions, oldest first. Reading keeps the records. New records displace the oldest when the history is full.                                            |
| `removeListeningSession(sessionId)`     | Removes one saved record by its string UUID. Repeating the call is safe.                                                                                                                     |
| `clearListeningHistory()`               | Removes all closed sessions. The active session stays open.                                                                                                                                  |

```javascript
audio.addEventListener('listeningstart', ({ session }) => {
  Ti.API.info('Started at ' + session.startedAt)
})

audio.addEventListener('listeningend', ({ session }) => {
  Ti.API.info('Final seconds: ' + session.listenedSeconds)
})

audio.addEventListener('listeningstats', ({ session }) => {
  if (session) Ti.API.info('Seconds so far: ' + session.listenedSeconds)
})

audio.setListeningAnalyticsEnabled(true)

function showListeningTime() {
  for (const session of audio.getListeningHistory()) {
    Ti.API.info(JSON.stringify(session))
  }

  audio.requestListeningStats()
}

showListeningTime()
```

Call `start()` to resume a paused session. A new call to `setStream()` or a new car selection closes the previous session. The next session starts when audio plays. A live station keeps one session across song changes. Listen for `metadata` if your app tracks individual songs.

### Session fields

| Field                           | Type    | Meaning                                                                                                                                                                  |
| ------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sessionId`                     | String  | Unique UUID for this listening session. Use it to avoid counting a record twice when reading both events and history.                                                    |
| `contentId`, `playbackId`       | String  | Content and playback IDs, when available.                                                                                                                                |
| `title`, `artist`               | String  | Metadata when measurement began.                                                                                                                                         |
| `isLive`                        | Boolean | Whether the source is live.                                                                                                                                              |
| `source`                        | String  | `app`, `androidauto`, or `carplay`.                                                                                                                                      |
| `startedAt`, `endedAt`          | Number  | Unix timestamps in milliseconds. Only closed sessions have an end time.                                                                                                  |
| `listenedMs`, `listenedSeconds` | Number  | Accumulated playback time in milliseconds and fractional seconds.                                                                                                        |
| `state`                         | String  | `playing`, `paused`, `buffering`, or `ended`.                                                                                                                            |
| `endReason`                     | String  | Closed sessions only. Possible values are `ended`, `stopped`, `replaced`, `error`, `disabled`, `destroyed` (Android service teardown), and `interrupted` (process loss). |
| `incomplete`                    | Boolean | True when the module recovered a closed record from the last saved checkpoint. Absent on open sessions.                                                                  |

A selection from the car catalog sets `session.source` to `androidauto` or `carplay`. If your app handles `NEXT` or `PREV` by calling `setStream()`, the new session reports `app`. Use `remotecontrol` to track the command separately.

The module saves a checkpoint on state changes. If the process dies, the last playing interval may be lost. The recovered record uses the checkpoint time for `endedAt`. Read the history on launch or resume to catch missed events. The module never polls on a timer or uploads listening data.

## Events

### Playback events

| Event              | Fields                                                                                              | When it fires                                                                                                            |
| ------------------ | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `state`            | `state` (string)                                                                                    | Playback changes to `buffering`, `playing`, `paused`, `stopped`, or `error`.                                             |
| `metadata`         | `title`, `artist` (strings), `artwork` (URL or null), optional `raw` (object)                       | The player extracts new metadata, even with automatic updates off.                                                       |
| `error`            | `message` (string)                                                                                  | Playback fails. Temporary failures can trigger up to 5 retries, 3 seconds apart. Follow `state` to track recovery.       |
| `ended`            | `positionMs` (number), optional `durationMs` (number) and `playbackId` (string)                     | An on-demand item reaches its natural end. Check the ID before advancing your queue.                                     |
| `playbackprogress` | `playbackId` (string), `positionMs` and `durationMs` (numbers when available), `seekable` (boolean) | The player responds to a progress request or seek. Car selections also include `station` (object) and `source` (string). |

### External controls

| Event              | Fields                                                                                            | When it fires                                                             |
| ------------------ | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `remotecontrol`    | `action` (string), `subtype` (number)                                                             | A system or car control sends a command. See [constants](#constants).     |
| `audiofocuschange` | `focusChange` (number), `focused` (boolean)                                                       | Android only. The service gains or loses audio focus.                     |
| `caritemselected`  | `station` (catalog object), `source` (`androidauto` or `carplay`), optional `playbackId` (string) | The driver selects an item. On-demand selections include the playback ID. |

The module handles play, pause and stop. If you register a `remotecontrol` listener, handle `NEXT` and `PREV` there. Without a listener, the module uses adjacent items in the car catalog.

### Listening events

| Event            | Value of `event.session`   | When it fires                                                               |
| ---------------- | -------------------------- | --------------------------------------------------------------------------- |
| `listeningstart` | [Session](#session-fields) | Once when measurement begins.                                               |
| `listeningstats` | Session or null            | In response to a snapshot request, including while paused.                  |
| `listeningend`   | Closed session             | After the module saves the record, including on manual stop or replacement. |

## Properties

| Property                      | Type                | Availability                                                                                                                                                         |
| ----------------------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `volume`                     | Number, read/write  | [Player volume](#player-volume) on Android and iOS. Available since 2.2.0. Defaults to 1. |
| `playing`                     | Boolean, read-only  | Both platforms. False while loading.                                                                                                                                 |
| `allowCrossProtocolRedirects` | Boolean, read/write | Android only. Defaults to `true`, so an HTTPS request can redirect to unencrypted HTTP. Set to `false` before creating the player to block cross-protocol redirects. |

### Player volume

Set `audio.volume` before or during playback without changing the volume on the device or in the car. At 0, playback continues silently and listening time still counts if tracking is on. At 1, the player applies no attenuation.

The player treats finite numbers below 0 as 0 and above 1 as 1. It ignores all other invalid values.

Reading the property immediately returns the last level you set, even when Android temporarily lowers the volume. The setting survives pauses, stops (including hard stops) and retries. It also stays the same when you switch sources from the phone or the car.

Each new app process starts at 1. To keep the user’s setting between launches, save it with `Ti.App.Properties` and restore it when the app starts.

```javascript
const slider = Ti.UI.createSlider({ min: 0, max: 100, value: audio.volume * 100 })
slider.addEventListener('postlayout', function bindVolume() {
  slider.removeEventListener('postlayout', bindVolume)
  slider.value = audio.volume * 100
  slider.addEventListener('change', e => { audio.volume = e.value / 100 })
})
win.add(slider) // Your phone app's window
```

## Constants

Read constants from the module, for example `audio.REMOTE_CONTROL_NEXT`. The numeric value matches `remotecontrol.subtype`.

| Constant                            | Value | Action                | Platform |
| ----------------------------------- | ----- | --------------------- | -------- |
| `REMOTE_CONTROL_PLAY`               | 100   | `PLAY`                | Both     |
| `REMOTE_CONTROL_PAUSE`              | 101   | `PAUSE`               | Both     |
| `REMOTE_CONTROL_STOP`               | 102   | `STOP`                | Both     |
| `REMOTE_CONTROL_PLAY_PAUSE`         | 103   | `PLAY_PAUSE`          | Both     |
| `REMOTE_CONTROL_NEXT`               | 104   | `NEXT`                | Both     |
| `REMOTE_CONTROL_PREV`               | 105   | `PREV`                | Both     |
| `REMOTE_CONTROL_START_SEEK_BACK`    | 106   | `UNKNOWN` if received | Android  |
| `REMOTE_CONTROL_END_SEEK_BACK`      | 107   | `UNKNOWN` if received | Android  |
| `REMOTE_CONTROL_START_SEEK_FORWARD` | 108   | `UNKNOWN` if received | Android  |
| `REMOTE_CONTROL_END_SEEK_FORWARD`   | 109   | `UNKNOWN` if received | Android  |

### Android audio focus

Compare `event.focusChange` with these constants in an `audiofocuschange` listener. Only a gain sets `event.focused` to true.

| Constant                             | Player behavior                                                                    |
| ------------------------------------ | ---------------------------------------------------------------------------------- |
| `AUDIOFOCUS_GAIN`                    | Restores the latest volume setting. After a temporary loss, playback resumes unless the app or user paused or stopped it. |
| `AUDIOFOCUS_LOSS`                    | Pauses until the user requests playback again.                                     |
| `AUDIOFOCUS_LOSS_TRANSIENT`          | Pauses while waiting for focus to return.                                          |
| `AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK` | Reduces playback volume to 20% of the current setting until focus returns. |

For setup and testing, see the [Android guide](android/README.md) and [iOS guide](ios/README.md).
