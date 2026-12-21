# ti.audiostream - iOS

`ti.audiostream` uses AVPlayer for playback on iOS.

For the full API reference, see the [main README](../README.md).

The iOS package requires Titanium SDK 13.1.1.GA+ and iOS 15.0+. See the [source build requirements](../README.md#mac-catalyst-note) if you rebuild the module with Mac Catalyst support.

## iOS-specific behavior

### Player volume (2.2.0)

Connect a slider in your iPhone app to [`volume`](../API.md#player-volume) to adjust AVPlayer from 0 to 1 without changing the system volume. Each new app process starts at 1.

The slider belongs to your app, so you can keep it on the phone screen when CarPlay connects. You don’t need `MPVolumeView`. Selecting a station or track in CarPlay keeps the same volume setting. The slider appears only on the phone.

### Listening analytics

On iPhone and iPad, the module measures listening time as AVPlayer changes playback state. For CarPlay selections, it records the catalog ID even for live stations. It saves the checkpoint and completed sessions in the app’s NSUserDefaults. See the [shared API and recovery example](../README.md#listening-analytics).

### Source completion and metadata

When the user selects a station, call `setStream()` and `start()` back to back. You don’t need a timer. Listen for `state` events to tell when loading ends and playback begins.

AVPlayer opens direct audio and HLS URLs with recognized suffixes without first requesting a playlist. The module resolves extensionless URLs and station playlists. It accepts timed metadata only from the selected item’s output and URL, even if you change stations while paused.

At the end of the item, the module reports `stopped`. The next `start()` prepares a fresh item.

CarPlay keeps the station list open. Rows with the same artwork URL share a download. If a row’s URL changes before the download finishes, CarPlay discards the old image for that row. Verify this on a CarPlay display.

### Background audio

The module sets `AVAudioSession` to the Playback category so audio can continue when the screen locks or the app moves to the background.

In `tiapp.xml`, add `UIBackgroundModes` inside `<ios><plist><dict>` to enable background audio.

```xml
<key>UIBackgroundModes</key>
<array>
  <string>audio</string>
</array>
```

Without this, iOS suspends audio when the app goes to the background.

### Lock screen and system controls

The module registers these commands with `MPRemoteCommandCenter.sharedCommandCenter`.

- Play
- Pause
- Toggle play/pause
- Stop
- Next track
- Previous track

These controls appear on the lock screen, in Control Center, and on Apple Watch automatically.

### Audio interruption handling

| Scenario                               | Behavior                                                                   |
| :------------------------------------- | :------------------------------------------------------------------------- |
| Interruption begins (phone call, Siri) | Playback pauses                                                            |
| Interruption ends                      | Playback resumes when the system allows it and playback is still requested |

If the user pauses before or during an interruption, playback stays paused afterward. A manual pause or stop also cancels pending retries.

The module resolves relative M3U and PLS entries against the response URL. Changing URLs invalidates the previous result. AVPlayer handles HLS even when the URL ends in `.m3u`.

The module publishes text while artwork loads. It limits each image download to 8 MiB, sets a 15-second resource timeout, and decodes images at up to 1024 pixels.

Detailed native diagnostics are off by default. Compile with `TI_AUDIOSTREAM_DIAGNOSTICS=1` to enable logs with URLs redacted.

### Mac Catalyst

The iOS module includes Mac Catalyst support (`mac: true` in manifest). See the [main README](../README.md#mac-catalyst-note) for SDK version requirements.

## CarPlay

To use the module’s built-in CarPlay support, request the CarPlay entitlement and add the scene manifest entries to `tiapp.xml`.

The module includes the following CarPlay features.

- CarPlay and window scene delegates for Titanium apps
- A station browsing list backed by `setCarCatalog(...)`
- Title, artist, and artwork for the system’s Now Playing screen through MediaPlayer
- `remotecontrol` events from CarPlay with the same `PLAY`, `PAUSE`, `STOP`, `NEXT`, and `PREV` actions used on the lock screen

### Setup

#### 1. Request the entitlement

1. Go to [Apple's CarPlay entitlement request form](https://developer.apple.com/contact/carplay/)
2. Fill in your app details and select Audio as the app type
3. Submit the request and wait for Apple's approval before enabling the capability in your provisioning profile.

#### 2. Update your provisioning profile

Wait for Apple to approve the entitlement before updating the profile.

1. Go to [Apple Developer account](https://developer.apple.com/account) > Certificates, Identifiers & Profiles > Identifiers
2. Select your app identifier
3. Enable the CarPlay Audio capability
4. Regenerate your provisioning profile and download it

#### 3. Add entitlements to `tiapp.xml`

Add the CarPlay Audio entitlement inside the `<ios>` section.

```xml
<ios>
    <entitlements>
        <dict>
            <key>com.apple.developer.carplay-audio</key>
            <true/>
        </dict>
    </entitlements>
</ios>
```

If your approved App ID and provisioning profile also include `com.apple.developer.playable-content`, keep it enabled consistently in the same block.

#### 4. Add the scene manifest (required for Titanium)

CarPlay uses the iOS scene lifecycle. Add the scene configuration inside `<ios><plist><dict>`.

```xml
<key>UIApplicationSceneManifest</key>
<dict>
    <key>UIApplicationSupportsMultipleScenes</key>
    <true/>
    <key>UISceneConfigurations</key>
    <dict>
        <key>CPTemplateApplicationSceneSessionRoleApplication</key>
        <array>
            <dict>
                <key>UISceneClassName</key>
                <string>CPTemplateApplicationScene</string>
                <key>UISceneConfigurationName</key>
                <string>Default Configuration</string>
                <key>UISceneDelegateClassName</key>
                <string>TiAudiostreamCarPlaySceneDelegate</string>
            </dict>
        </array>
        <key>UIWindowSceneSessionRoleApplication</key>
        <array>
            <dict>
                <key>UISceneConfigurationName</key>
                <string>Default Configuration</string>
                <key>UISceneDelegateClassName</key>
                <string>TiAudiostreamWindowSceneDelegate</string>
            </dict>
        </array>
    </dict>
</dict>
```

These delegate classes ship inside the module. Your app only references them by name in `tiapp.xml`.

Use the manifest above on every supported Titanium SDK version. On `13.3.0.GA+`, TiApp uses the UIScene lifecycle natively and the module forwards the window scene to it. On `≤ 13.2.x.GA`, the module attaches Titanium's window to the connecting scene.

#### 5. Background audio (required)

CarPlay requires the same background audio setting as regular playback. Check that your `tiapp.xml` includes this entry inside `<ios><plist><dict>`.

```xml
<key>UIBackgroundModes</key>
<array>
  <string>audio</string>
</array>
```

#### 6. Check the active stream

Check that CarPlay shows the same stream metadata and playback state as the lock screen and Control Center.

### What appears on CarPlay

- Station list with artwork thumbnails, a Play/Pause row, and a single active station indicator
- The system’s Now Playing screen receives the title, artist, and artwork. When you select a station or episode, the app stays on the CarPlay list.
- Transport controls exposed through MediaPlayer
- CarPlay sends the same `remotecontrol` event and `action` values (`PLAY`, `PAUSE`, `STOP`, `NEXT`, `PREV`) as the lock screen and Control Center.

### On-demand catalog playback

Register episodes or songs with `setCarCatalog()` and `isLive: false`. On selection, the module starts playback and emits `caritemselected` with a `playbackId`. The phone app can use the ID to request progress, seek in the app, and match the `ended` event. See the [on-demand catalog example](../README.md#on-demand-audio-in-the-car).

Use the same localized `category` on consecutive items to group them under one heading in CarPlay and Android Auto. During testing, keep the CarPlay list, Play/Pause row, and active item indicator visible. Check progress and seeking on the phone.

### Limitations

Apple must approve the CarPlay entitlement for each app before CarPlay works. Approval applies to the app, not the module.

## Testing CarPlay

In Xcode 27.2, connect a physical iPhone to the Mac by USB and open CarPlay Simulator for that iPhone in Device Hub. An iPad, a simulated iPhone, or a network-only connection won’t work.

Install a build signed with the approved entitlement. Select a station from the CarPlay list and check the active indicator, artwork, and playback controls. [Xcode 27.2 release notes](https://developer.apple.com/documentation/xcode-release-notes/xcode-27_2-release-notes)

On older Xcode versions that provide the CarPlay external display in Simulator, run the app on an existing iOS simulator, then choose I/O → External Displays → CarPlay. Open the app on the CarPlay home screen and select a station. The app still needs its CarPlay entitlement. [Apple's Simulator guide](https://developer.apple.com/documentation/carplay/using-the-carplay-simulator)

You can also retest an existing simulator build by installing and launching its `.app` with `xcrun simctl install` and `xcrun simctl launch`, then opening the CarPlay display.

### Using a physical device

Connect an iPhone to a CarPlay-compatible head unit (USB or wireless). The CarPlay entitlement must be approved and included in the provisioning profile.

## Troubleshooting

### App does not appear on CarPlay

- Verify the CarPlay Audio entitlement is approved in your Apple Developer account
- Confirm the provisioning profile has been regenerated and installed after approval
- Make sure `UIBackgroundModes: audio` is set in `tiapp.xml`

### No metadata on CarPlay

- Call `setStream()` or `setMetadata()` before or during playback
- Check that audio is playing. CarPlay needs an active Now Playing session.
- Check the scene manifest in the built `Info.plist` as well as the source `tiapp.xml`

### Controls do not respond

- If your app listens for `remotecontrol`, handle `NEXT` and `PREV` there. Without a listener, the registered station list provides native next/previous behavior.
- The module handles play, pause, and stop automatically
- If no controls appear at all, verify the `UIBackgroundModes: audio` configuration
