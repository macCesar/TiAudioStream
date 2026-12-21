/**
 * ti.audiostream - Audio streaming module for Titanium
 *
 * Copyright (c) 2026 César Estrada (macCesar)
 * Licensed under the MIT License
 *
 * A native audio streaming module using ExoPlayer with proper audio focus handling
 */
package ti.audiostream;

import android.content.Context;
import android.content.Intent;
import android.media.AudioManager;
import android.os.Build;
import android.view.KeyEvent;

import org.appcelerator.kroll.KrollDict;
import org.appcelerator.kroll.KrollModule;
import org.appcelerator.kroll.KrollRuntime;
import org.appcelerator.kroll.annotations.Kroll;
import org.appcelerator.kroll.common.TiConfig;
import org.appcelerator.titanium.TiApplication;
import org.appcelerator.titanium.util.TiConvert;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.List;
import java.util.Map;

@Kroll.module(name="Audiostream", id="ti.audiostream")
public class AudiostreamModule extends KrollModule
{
	private static final String LCAT = "AudiostreamModule";
	private static final boolean DBG = TiConfig.LOGD;

	// Action constants
	private static final String ACTION_PLAY = "ti.audiostream.PLAY";
	private static final String ACTION_PAUSE = "ti.audiostream.PAUSE";
	private static final String ACTION_PLAY_PAUSE = "ti.audiostream.PLAY_PAUSE";
	private static final String ACTION_STOP = "ti.audiostream.STOP";
	private static final String ACTION_NEXT = "ti.audiostream.NEXT";
	private static final String ACTION_PREV = "ti.audiostream.PREV";
	private static final String ACTION_MEDIA_BUTTON = "android.intent.action.MEDIA_BUTTON";
	private static final String AUTOMOTIVE_SOURCE_ANDROID_AUTO = "androidauto";

	// Remote control constants
	@Kroll.constant public static final int REMOTE_CONTROL_PLAY = 100;
	@Kroll.constant public static final int REMOTE_CONTROL_PAUSE = 101;
	@Kroll.constant public static final int REMOTE_CONTROL_STOP = 102;
	@Kroll.constant public static final int REMOTE_CONTROL_PLAY_PAUSE = 103;
	@Kroll.constant public static final int REMOTE_CONTROL_NEXT = 104;
	@Kroll.constant public static final int REMOTE_CONTROL_PREV = 105;
	@Kroll.constant public static final int REMOTE_CONTROL_START_SEEK_BACK = 106;
	@Kroll.constant public static final int REMOTE_CONTROL_END_SEEK_BACK = 107;
	@Kroll.constant public static final int REMOTE_CONTROL_START_SEEK_FORWARD = 108;
	@Kroll.constant public static final int REMOTE_CONTROL_END_SEEK_FORWARD = 109;

	// Audio focus constants
	@Kroll.constant public static final int AUDIOFOCUS_GAIN = AudioManager.AUDIOFOCUS_GAIN;
	@Kroll.constant public static final int AUDIOFOCUS_LOSS = AudioManager.AUDIOFOCUS_LOSS;
	@Kroll.constant public static final int AUDIOFOCUS_LOSS_TRANSIENT = AudioManager.AUDIOFOCUS_LOSS_TRANSIENT;
	@Kroll.constant public static final int AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK = AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK;

	// Static reference for callbacks from service
	private static AudiostreamModule activeModule;

	// State
	private boolean isPlaying = false;
	private static String lastEmittedState = null;

	public AudiostreamModule()
	{
		super();
		activeModule = this;
		// A fresh JS runtime (app relaunched by a notification tap, the media output
		// switcher, or a task kill) creates a new module instance while the playback
		// service keeps streaming in the same process. Seed the playing flag from the
		// last service-reported state so `playing` doesn't lie right after a relaunch.
		isPlaying = "playing".equals(lastEmittedState);
	}

	private void appendMetadataRule(JSONArray target, Object item) throws Exception
	{
		String match = null;
		String replace = "";

		if (item instanceof KrollDict) {
			KrollDict rule = (KrollDict) item;
			match = TiConvert.toString(rule.get("match"), null);
			replace = TiConvert.toString(rule.get("replace"), "");
		} else if (item instanceof Map) {
			Map<?, ?> rule = (Map<?, ?>) item;
			match = TiConvert.toString(rule.get("match"), null);
			replace = TiConvert.toString(rule.get("replace"), "");
		}

		if (match == null || match.isEmpty()) {
			return;
		}

		JSONObject ruleJson = new JSONObject();
		ruleJson.put("match", match);
		ruleJson.put("replace", replace);
		target.put(ruleJson);
	}

	private JSONArray serializeMetadataRulesArray(Object value) throws Exception
	{
		JSONArray result = new JSONArray();
		if (value == null) {
			return result;
		}

		if (value instanceof Object[]) {
			for (Object item : (Object[]) value) {
				appendMetadataRule(result, item);
			}
			return result;
		}

		if (value instanceof List) {
			for (Object item : (List<?>) value) {
				appendMetadataRule(result, item);
			}
			return result;
		}

		// Titanium may pass a single object instead of an array in edge cases.
		appendMetadataRule(result, value);
		return result;
	}

	private Object serializeJsonValue(Object value) throws Exception
	{
		if (value == null) {
			return JSONObject.NULL;
		}

		if (value instanceof KrollDict) {
			JSONObject json = new JSONObject();
			KrollDict dict = (KrollDict) value;
			for (String key : dict.keySet()) {
				json.put(key, serializeJsonValue(dict.get(key)));
			}
			return json;
		}

		if (value instanceof Map) {
			JSONObject json = new JSONObject();
			Map<?, ?> map = (Map<?, ?>) value;
			for (Map.Entry<?, ?> entry : map.entrySet()) {
				if (entry.getKey() == null) {
					continue;
				}
				json.put(String.valueOf(entry.getKey()), serializeJsonValue(entry.getValue()));
			}
			return json;
		}

		if (value instanceof Object[]) {
			JSONArray array = new JSONArray();
			for (Object item : (Object[]) value) {
				array.put(serializeJsonValue(item));
			}
			return array;
		}

		if (value instanceof List) {
			JSONArray array = new JSONArray();
			for (Object item : (List<?>) value) {
				array.put(serializeJsonValue(item));
			}
			return array;
		}

		if (value instanceof Boolean || value instanceof Number || value instanceof String) {
			return value;
		}

		return JSONObject.wrap(value);
	}

	private JSONArray serializeAutomotiveStationsArray(Object value) throws Exception
	{
		JSONArray result = new JSONArray();
		if (value == null) {
			return result;
		}

		if (value instanceof Object[]) {
			for (Object item : (Object[]) value) {
				Object serialized = serializeJsonValue(item);
				if (serialized instanceof JSONObject) {
					result.put(serialized);
				}
			}
			return result;
		}

		if (value instanceof List) {
			for (Object item : (List<?>) value) {
				Object serialized = serializeJsonValue(item);
				if (serialized instanceof JSONObject) {
					result.put(serialized);
				}
			}
			return result;
		}

		Object serialized = serializeJsonValue(value);
		if (serialized instanceof JSONObject) {
			result.put(serialized);
		}
		return result;
	}

	@Kroll.onAppCreate
	public static void onAppCreate(TiApplication app)
	{
		if (DBG) {
			if (DBG) DiagnosticLog.d(LCAT, "onAppCreate");
		}
	}

	// ========== Public API Methods ==========

	/**
	 * Set the stream URL
	 * @param args Dictionary with 'url' and optional 'isLive' (default true)
	 */
	@Kroll.method
	public void setStream(KrollDict args)
	{
		if (args == null) {
			DiagnosticLog.e(LCAT, "setStream: args is null");
			return;
		}

		String url = TiConvert.toString(args.get("url"), null);
		if (url == null || url.isEmpty()) {
			DiagnosticLog.e(LCAT, "setStream: url is required");
			return;
		}

		boolean isLive = TiConvert.toBoolean(args.get("isLive"), true);
		boolean autoUpdateMetadata = TiConvert.toBoolean(args.get("autoUpdateMetadata"), true);

		if (DBG) DiagnosticLog.d(LCAT, "setStream: " + url + " (live: " + isLive + ", autoUpdateMetadata: " + autoUpdateMetadata + ")");

		Intent intent = new Intent(getContext(), MediaPlaybackService.class);
		intent.setAction(MediaPlaybackService.ACTION_SET_STREAM);
		intent.putExtra(MediaPlaybackService.EXTRA_URL, url);
		intent.putExtra(MediaPlaybackService.EXTRA_IS_LIVE, isLive);
		intent.putExtra("contentId", TiConvert.toString(args.get("contentId"), null));
		intent.putExtra(MediaPlaybackService.EXTRA_PLAYBACK_ID, TiConvert.toString(args.get("playbackId"), null));
		intent.putExtra(MediaPlaybackService.EXTRA_AUTO_UPDATE_METADATA, autoUpdateMetadata);

		if (args.containsKey("title")) {
			intent.putExtra(MediaPlaybackService.EXTRA_TITLE, TiConvert.toString(args.get("title"), ""));
		}

		if (args.containsKey("artist")) {
			intent.putExtra(MediaPlaybackService.EXTRA_ARTIST, TiConvert.toString(args.get("artist"), ""));
		}

		if (args.containsKey("artwork")) {
			intent.putExtra(MediaPlaybackService.EXTRA_ARTWORK_URL, TiConvert.toString(args.get("artwork"), ""));
		}

		// Handle metadataRules: present + KrollDict → serialize, present + null → clear, absent → preserve
		if (args.containsKey("metadataRules")) {
			Object rulesObj = args.get("metadataRules");
			if (rulesObj instanceof KrollDict || rulesObj instanceof Map) {
				try {
					JSONObject json = new JSONObject();
					Object titleRules = null;
					Object artistRules = null;
					if (rulesObj instanceof KrollDict) {
						KrollDict rulesDict = (KrollDict) rulesObj;
						if (rulesDict.containsKey("title")) titleRules = rulesDict.get("title");
						if (rulesDict.containsKey("artist")) artistRules = rulesDict.get("artist");
					} else {
						Map<?, ?> rulesMap = (Map<?, ?>) rulesObj;
						if (rulesMap.containsKey("title")) titleRules = rulesMap.get("title");
						if (rulesMap.containsKey("artist")) artistRules = rulesMap.get("artist");
					}

					if (titleRules != null) {
						json.put("title", serializeMetadataRulesArray(titleRules));
					}
					if (artistRules != null) {
						json.put("artist", serializeMetadataRulesArray(artistRules));
					}

					if (DBG) DiagnosticLog.d(LCAT, "Metadata or error event processed");
					intent.putExtra(MediaPlaybackService.EXTRA_METADATA_RULES, json.toString());
				} catch (Exception e) {
					DiagnosticLog.e(LCAT, "setStream: failed to serialize metadataRules: " + e.getClass().getSimpleName());
				}
			} else {
				// null → signal clear rules
				if (DBG) DiagnosticLog.d(LCAT, "setStream: clearing metadataRules");
				intent.putExtra(MediaPlaybackService.EXTRA_METADATA_RULES, "");
			}
		}
		// Key not present → don't add the extra (rules preserved in service)

		startServiceSafely(intent);
	}

	/**
	 * Start playback
	 */
	@Kroll.method
	public void start()
	{
		if (DBG) DiagnosticLog.d(LCAT, "start");

		Intent intent = new Intent(getContext(), MediaPlaybackService.class);
		intent.setAction(MediaPlaybackService.ACTION_PLAY);

		if (MediaPlaybackService.isForegroundReady()) {
			// Service already in foreground — just deliver the play intent.
			// Avoids Android 12+ background startForegroundService() restriction.
			startServiceSafely(intent);
		} else {
			startForegroundServiceSafely(intent);
		}
	}

	@Kroll.method
	public void play()
	{
		start();
	}

	/**
	 * Pause playback
	 */
	@Kroll.method
	public void pause()
	{
		if (DBG) DiagnosticLog.d(LCAT, "pause");
		isPlaying = false;

		Intent intent = new Intent(getContext(), MediaPlaybackService.class);
		intent.setAction(MediaPlaybackService.ACTION_PAUSE);

		startServiceSafely(intent);
	}

	/**
	 * Soft-stop playback while keeping the stream ready for quick resume
	 */
	@Kroll.method
	public void stop(@Kroll.argument(optional = true) KrollDict args)
	{
		if (DBG) DiagnosticLog.d(LCAT, "stop");
		isPlaying = false;
		boolean hardStop = args != null && TiConvert.toBoolean(args.get("hard"), false);

		Intent intent = new Intent(getContext(), MediaPlaybackService.class);
		intent.setAction(MediaPlaybackService.ACTION_STOP);
		intent.putExtra(MediaPlaybackService.EXTRA_HARD_STOP, hardStop);

		startServiceSafely(intent);
	}

	@Kroll.method
	public void setListeningAnalyticsEnabled(boolean enabled)
	{
		ListeningAnalytics.get(getContext()).enable(enabled);
		if (enabled) MediaPlaybackService.captureCurrentPlayback();
	}

	@Kroll.method
	public void requestListeningStats()
	{
		fireListening("listeningstats", ListeningAnalytics.get(getContext()).snapshot());
	}

	@Kroll.method
	public Object[] getListeningHistory()
	{
		return ListeningAnalytics.get(getContext()).history();
	}

	@Kroll.method
	public void removeListeningSession(String sessionId)
	{
		if (sessionId != null) ListeningAnalytics.get(getContext()).remove(sessionId);
	}

	@Kroll.method
	public void clearListeningHistory()
	{
		ListeningAnalytics.get(getContext()).clear();
	}

	static void fireListening(String name, Map<String, Object> session)
	{
		AudiostreamModule module = activeModule;
		if (module == null || !module.hasListeners(name)) return;
		KrollDict event = new KrollDict();
		event.put("session", session == null ? null : new KrollDict(session));
		module.fireEvent(name, event);
	}

	@Kroll.method
	public void requestPlaybackProgress(@Kroll.argument(optional = true) String playbackId)
	{
		MediaPlaybackService.withPlayback(playbackId, MediaPlaybackService::publishPlaybackProgress);
	}

	@Kroll.method
	public void seekTo(KrollDict args)
	{
		if (args == null || !(args.get("positionMs") instanceof Number)) return;
		double positionMs = ((Number) args.get("positionMs")).doubleValue();
		if (!Double.isFinite(positionMs) || positionMs < 0) return;
		String playbackId = TiConvert.toString(args.get("playbackId"), null);
		if (playbackId == null) return;
		MediaPlaybackService.withPlayback(playbackId, service -> service.seekTo(Math.round(positionMs)));
	}

	/**
	 * Stop playback completely, release resources, and force a fresh reconnect on next start
	 */
	@Kroll.method
	public void hardStop()
	{
		if (DBG) DiagnosticLog.d(LCAT, "hardStop");
		isPlaying = false;

		Intent intent = new Intent(getContext(), MediaPlaybackService.class);
		intent.setAction(MediaPlaybackService.ACTION_STOP);
		intent.putExtra(MediaPlaybackService.EXTRA_HARD_STOP, true);

		startServiceSafely(intent);
	}

	/**
	 * Set metadata for display in notification and lock screen
	 * @param args Dictionary with 'title', 'artist', 'artwork'
	 */
	@Kroll.method
	public void setMetadata(KrollDict args)
	{
		if (args == null) {
			return;
		}

		String title = TiConvert.toString(args.get("title"), "");
		String artist = TiConvert.toString(args.get("artist"), "");
		String artwork = TiConvert.toString(args.get("artwork"), null);

		if (DBG) DiagnosticLog.d(LCAT, "Metadata or error event processed");

		Intent intent = new Intent(getContext(), MediaPlaybackService.class);
		intent.setAction(MediaPlaybackService.ACTION_SET_METADATA);
		if (args.containsKey("title")) intent.putExtra(MediaPlaybackService.EXTRA_TITLE, title);
		if (args.containsKey("artist")) intent.putExtra(MediaPlaybackService.EXTRA_ARTIST, artist);

		if (args.containsKey("artwork")) {
			intent.putExtra(MediaPlaybackService.EXTRA_ARTWORK_URL, artwork);
		}

		startServiceSafely(intent);
	}

	/**
	 * Set whether to automatically update remote controls from stream metadata
	 * @param enabled true to auto-update, false to only use manual setMetadata
	 */
	@Kroll.method
	public void setAutoUpdateMetadata(boolean enabled)
	{
		if (DBG) DiagnosticLog.d(LCAT, "setAutoUpdateMetadata: " + enabled);

		Intent intent = new Intent(getContext(), MediaPlaybackService.class);
		intent.setAction(MediaPlaybackService.ACTION_SET_AUTO_UPDATE_METADATA);
		intent.putExtra(MediaPlaybackService.EXTRA_AUTO_UPDATE_METADATA, enabled);

		startServiceSafely(intent);
	}

	/**
	 * Set metadata rules for automatic regex-based cleanup of stream metadata.
	 * Rules are applied after the module's built-in parsing (ICY split, "Artist - Title" split)
	 * and before updating the lock screen / notification.
	 * Pass null to clear all rules.
	 * @param args Dictionary with 'title' and/or 'artist' arrays of {match, replace} rules, or null
	 */
	@Kroll.method
	public void setMetadataRules(@Kroll.argument(optional = true) KrollDict args)
	{
		Intent intent = new Intent(getContext(), MediaPlaybackService.class);
		intent.setAction(MediaPlaybackService.ACTION_SET_METADATA_RULES);

		if (args == null) {
			if (DBG) DiagnosticLog.d(LCAT, "setMetadataRules: clearing rules");
			// Send empty string to signal "clear rules"
			intent.putExtra(MediaPlaybackService.EXTRA_METADATA_RULES, "");
		} else {
			try {
				JSONObject json = new JSONObject();

				if (args.containsKey("title")) {
					json.put("title", serializeMetadataRulesArray(args.get("title")));
				}

				if (args.containsKey("artist")) {
					json.put("artist", serializeMetadataRulesArray(args.get("artist")));
				}

				if (DBG) DiagnosticLog.d(LCAT, "Metadata or error event processed");
				intent.putExtra(MediaPlaybackService.EXTRA_METADATA_RULES, json.toString());
			} catch (Exception e) {
				DiagnosticLog.e(LCAT, "setMetadataRules: failed to serialize rules: " + e.getClass().getSimpleName());
				return;
			}
		}

		startServiceSafely(intent);
	}

	/** @deprecated Use {@link #setCarCatalog(Object)} instead. */
	@Deprecated
	@Kroll.method
	public void setAutomotiveStations(@Kroll.argument(optional = true) Object stations)
	{
		setCarCatalog(stations);
	}

	@Kroll.method
	public void setCarCatalog(@Kroll.argument(optional = true) Object stations)
	{
		Intent intent = new Intent(getContext(), MediaPlaybackService.class);
		intent.setAction(MediaPlaybackService.ACTION_SET_AUTOMOTIVE_STATIONS);

		if (stations == null) {
			if (DBG) DiagnosticLog.d(LCAT, "setCarCatalog: clearing stations");
			intent.putExtra(MediaPlaybackService.EXTRA_AUTOMOTIVE_STATIONS, "");
			startServiceSafely(intent);
			return;
		}

		try {
			JSONArray json = serializeAutomotiveStationsArray(stations);
			if (DBG) DiagnosticLog.d(LCAT, "setCarCatalog: " + json.length() + " stations");
			intent.putExtra(MediaPlaybackService.EXTRA_AUTOMOTIVE_STATIONS, json.toString());
			startServiceSafely(intent);
		} catch (Exception e) {
			DiagnosticLog.e(LCAT, "setCarCatalog: failed to serialize stations: " + e.getClass().getSimpleName());
		}
	}

	/** @deprecated Use {@link #setCurrentCarItem(Object)} instead. */
	@Deprecated
	@Kroll.method
	public void setCurrentAutomotiveStation(@Kroll.argument(optional = true) Object station)
	{
		setCurrentCarItem(station);
	}

	@Kroll.method
	public void setCurrentCarItem(@Kroll.argument(optional = true) Object station)
	{
		Intent intent = new Intent(getContext(), MediaPlaybackService.class);
		intent.setAction(MediaPlaybackService.ACTION_SET_CURRENT_AUTOMOTIVE_STATION);

		if (station == null) {
			if (DBG) DiagnosticLog.d(LCAT, "setCurrentCarItem: clearing current station");
			intent.putExtra(MediaPlaybackService.EXTRA_CURRENT_AUTOMOTIVE_STATION, "");
			startServiceSafely(intent);
			return;
		}

		try {
			Object serialized = serializeJsonValue(station);
			if (!(serialized instanceof JSONObject)) {
				DiagnosticLog.e(LCAT, "setCurrentCarItem: station must serialize to an object");
				return;
			}
			intent.putExtra(MediaPlaybackService.EXTRA_CURRENT_AUTOMOTIVE_STATION, serialized.toString());
			startServiceSafely(intent);
		} catch (Exception e) {
			DiagnosticLog.e(LCAT, "setCurrentCarItem: failed to serialize station: " + e.getClass().getSimpleName());
		}
	}

	/**
	 * Get current playing state
	 */
	@Kroll.getProperty
	public boolean getPlaying()
	{
		return isPlaying;
	}

	/**
	 * Whether the HTTP data source follows cross-protocol redirects (HTTPS<->HTTP).
	 * Default true: parity with iOS/AVPlayer and browsers, and required by CDNs that redirect
	 * an HTTPS entry URL to an HTTP edge node (e.g. radiojar). Set false for strict transport
	 * (an https:// URL will then never be downgraded to http://). Read when the player is
	 * built, so set it before the first play().
	 */
	@Kroll.getProperty
	public boolean getAllowCrossProtocolRedirects()
	{
		return MediaPlaybackService.sAllowCrossProtocolRedirects;
	}

	@Kroll.setProperty
	public void setAllowCrossProtocolRedirects(boolean value)
	{
		MediaPlaybackService.sAllowCrossProtocolRedirects = value;
		if (DBG) DiagnosticLog.d(LCAT, "allowCrossProtocolRedirects set to " + value);
	}

	@Kroll.getProperty
	public double getVolume()
	{
		return MediaPlaybackService.getRequestedVolume();
	}

	@Kroll.setProperty
	public void setVolume(Object value)
	{
		if (!(value instanceof Number)) return;
		double gain = ((Number) value).doubleValue();
		if (Double.isFinite(gain)) MediaPlaybackService.setRequestedVolume(Math.max(0, Math.min(1, gain)));
	}

	// ========== Service Helpers ==========

	private void startServiceSafely(Intent intent)
	{
		try {
			getContext().startService(MediaPlaybackService.authorizeCommand(intent));
		} catch (Exception e) {
			MediaPlaybackService.releaseHardStopRequest(intent);
			DiagnosticLog.e(LCAT, "Failed to start service: " + e.getClass().getSimpleName());
			fireState("error");
			fireError("Cannot deliver playback command: " + e.getMessage());
		}
	}

	private void startForegroundServiceSafely(Intent intent)
	{
		try {
			if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
				getContext().startForegroundService(MediaPlaybackService.authorizeCommand(intent));
			} else {
				getContext().startService(MediaPlaybackService.authorizeCommand(intent));
			}
		} catch (Exception e) {
			MediaPlaybackService.releaseHardStopRequest(intent);
			DiagnosticLog.e(LCAT, "Failed to start foreground service: " + e.getClass().getSimpleName());
			fireState("error");
			fireError("Cannot start playback from background: " + e.getMessage());
		}
	}

	private Context getContext()
	{
		return TiApplication.getInstance().getApplicationContext();
	}

	// ========== Static Callbacks from Service ==========

	/**
	 * Called by MediaPlaybackService when state changes
	 */
	public static void fireState(String state)
	{
		// Record the state at process level BEFORE the null check: it must be tracked
		// even while no JS runtime exists, so a new runtime can seed `isPlaying` from
		// it in the constructor (relaunch with the service still streaming).
		boolean duplicate = state.equals(lastEmittedState);
		lastEmittedState = state;

		if (activeModule == null) {
			return;
		}

		// Update internal state regardless of listeners
		activeModule.isPlaying = "playing".equals(state);

		// Deduplicate: only emit on actual state transitions
		if (duplicate) {
			return;
		}

		if (!activeModule.hasListeners("state")) {
			return;
		}

		KrollDict event = new KrollDict();
		event.put("state", state);
		activeModule.fireEvent("state", event);

		if (DBG) {
			if (DBG) DiagnosticLog.d(LCAT, "State event fired: " + state);
		}
	}

	static void firePlaybackProgress(String playbackId, long positionMs, long durationMs, boolean seekable, Map<String, Object> station)
	{
		if (activeModule == null || !activeModule.hasListeners("playbackprogress")) return;

		KrollDict event = new KrollDict();
		event.put("playbackId", playbackId);
		event.put("positionMs", positionMs);
		if (durationMs > 0) event.put("durationMs", durationMs);
		event.put("seekable", seekable);
		if (station != null) {
			event.put("station", new KrollDict(station));
			event.put("source", AUTOMOTIVE_SOURCE_ANDROID_AUTO);
		}
		activeModule.fireEvent("playbackprogress", event);
	}

	static void fireEnded(String playbackId, long positionMs, long durationMs)
	{
		if (activeModule == null || !activeModule.hasListeners("ended")) return;

		KrollDict event = new KrollDict();
		if (playbackId != null) event.put("playbackId", playbackId);
		event.put("positionMs", positionMs);
		if (durationMs >= 0) event.put("durationMs", durationMs);
		activeModule.fireEvent("ended", event);
	}

	/**
	 * Called by MediaPlaybackService when error occurs
	 */
	public static void fireError(String message)
	{
		if (activeModule == null || !activeModule.hasListeners("error")) {
			return;
		}

		KrollDict event = new KrollDict();
		event.put("message", message);
		activeModule.fireEvent("error", event);

		if (DBG) {
			if (DBG) DiagnosticLog.d(LCAT, "Metadata or error event processed");
		}
	}

	/**
	 * Called by MediaPlaybackService when audio focus changes
	 */
	public static void fireAudioFocusChange(int focusChange)
	{
		if (activeModule == null || !activeModule.hasListeners("audiofocuschange")) {
			return;
		}

		KrollDict event = new KrollDict();
		event.put("focusChange", focusChange);
		event.put("focused", focusChange == AudioManager.AUDIOFOCUS_GAIN);
		activeModule.fireEvent("audiofocuschange", event);

		if (DBG) {
			if (DBG) DiagnosticLog.d(LCAT, "Audio focus event fired: " + focusChange);
		}
	}

	/**
	 * Called by MediaPlaybackService when remote control events occur
	 */
	public static void fireRemoteControl(int subtype)
	{
		if (activeModule == null || !activeModule.hasListeners("remotecontrol")) {
			return;
		}

		String action = "UNKNOWN";
		switch (subtype) {
			case REMOTE_CONTROL_PLAY: action = "PLAY"; break;
			case REMOTE_CONTROL_PAUSE: action = "PAUSE"; break;
			case REMOTE_CONTROL_STOP: action = "STOP"; break;
			case REMOTE_CONTROL_PLAY_PAUSE: action = "PLAY_PAUSE"; break;
			case REMOTE_CONTROL_NEXT: action = "NEXT"; break;
			case REMOTE_CONTROL_PREV: action = "PREV"; break;
		}

		KrollDict event = new KrollDict();
		event.put("subtype", subtype);
		event.put("action", action);
		activeModule.fireEvent("remotecontrol", event);

		if (DBG) {
			if (DBG) DiagnosticLog.d(LCAT, "Remote control event fired: " + action + " (" + subtype + ")");
		}
	}

	/**
	 * Whether the app's JS is alive and listening for remote-control events. When false
	 * (e.g. launched cold from the car), the service handles next/prev natively.
	 */
	public static boolean hasRemoteControlListeners()
	{
		// A swiped-away app leaves activeModule (a static) pointing at a stale proxy whose
		// listener registry still reports true, even though its V8 runtime is gone. Without
		// the isDisposed() guard the service would defer to dead JS and never skip natively.
		return !KrollRuntime.isDisposed()
			&& activeModule != null
			&& activeModule.hasListeners("remotecontrol");
	}

	/**
	 * Called by MediaPlaybackService when stream metadata changes
	 */
	public static void fireMetadata(String title, String artist, String artwork, java.util.Map<String, Object> raw)
	{
		if (activeModule == null || !activeModule.hasListeners("metadata")) {
			return;
		}

		KrollDict event = new KrollDict();
		event.put("title", title);
		event.put("artist", artist);
		event.put("artwork", artwork);
		if (raw != null) {
			event.put("raw", new KrollDict(raw));
		}
		activeModule.fireEvent("metadata", event);

		if (DBG) {
			if (DBG) DiagnosticLog.d(LCAT, "Metadata or error event processed");
		}
	}

	public static void fireAutomotiveStationSelected(Map<String, Object> station, String playbackId)
	{
		AudiostreamModule module = activeModule;
		if (module == null) return;
		boolean selected = module.hasListeners("caritemselected");
		boolean legacy = module.hasListeners("automotivestationselected");
		if (!selected && !legacy) return;

		KrollDict event = new KrollDict();
		event.put("source", AUTOMOTIVE_SOURCE_ANDROID_AUTO);
		if (playbackId != null) event.put("playbackId", playbackId);
		if (station != null) {
			event.put("station", new KrollDict(station));
		}
		if (selected) module.fireEvent("caritemselected", event);
		// Deprecated since 2.1.0. Both names describe the same native selection.
		if (legacy) module.fireEvent("automotivestationselected", new KrollDict(event));

		if (DBG) {
			if (DBG) DiagnosticLog.d(LCAT, "Automotive station selected event fired");
		}
	}

	/**
	 * Called by MediaActionReceiver for media button/notification actions
	 */
	public static void handleMediaAction(String action, KeyEvent keyEvent)
	{
		if (activeModule == null) {
			return;
		}

		if (ACTION_MEDIA_BUTTON.equals(action) && keyEvent != null) {
			activeModule.handleMediaButton(keyEvent);
			return;
		}

		if (action == null) {
			return;
		}

		Intent intent = new Intent(activeModule.getContext(), MediaPlaybackService.class);

		switch (action) {
			case ACTION_PLAY:
				intent.setAction(MediaPlaybackService.ACTION_PLAY);
				activeModule.startServiceSafely(intent);
				fireRemoteControl(REMOTE_CONTROL_PLAY);
				break;

			case ACTION_PAUSE:
				intent.setAction(MediaPlaybackService.ACTION_PAUSE);
				activeModule.startServiceSafely(intent);
				fireRemoteControl(REMOTE_CONTROL_PAUSE);
				break;

			case ACTION_STOP:
				intent.setAction(MediaPlaybackService.ACTION_STOP);
				activeModule.startServiceSafely(intent);
				fireRemoteControl(REMOTE_CONTROL_STOP);
				break;

			case ACTION_NEXT:
				fireRemoteControl(REMOTE_CONTROL_NEXT);
				break;

			case ACTION_PREV:
				fireRemoteControl(REMOTE_CONTROL_PREV);
				break;
		}
	}

	private void handleMediaButton(KeyEvent keyEvent)
	{
		int action = keyEvent.getAction();
		int keyCode = keyEvent.getKeyCode();
		boolean isDown = action == KeyEvent.ACTION_DOWN;

		if (!isDown) {
			return;
		}

		Intent intent = new Intent(getContext(), MediaPlaybackService.class);

		switch (keyCode) {
			case KeyEvent.KEYCODE_MEDIA_PLAY:
				intent.setAction(MediaPlaybackService.ACTION_PLAY);
				startForegroundServiceSafely(intent);
				fireRemoteControl(REMOTE_CONTROL_PLAY);
				break;

			case KeyEvent.KEYCODE_MEDIA_PAUSE:
				intent.setAction(MediaPlaybackService.ACTION_PAUSE);
				startServiceSafely(intent);
				fireRemoteControl(REMOTE_CONTROL_PAUSE);
				break;

			case KeyEvent.KEYCODE_MEDIA_STOP:
				intent.setAction(MediaPlaybackService.ACTION_STOP);
				startServiceSafely(intent);
				fireRemoteControl(REMOTE_CONTROL_STOP);
				break;

			case KeyEvent.KEYCODE_MEDIA_NEXT:
				fireRemoteControl(REMOTE_CONTROL_NEXT);
				break;

			case KeyEvent.KEYCODE_MEDIA_PREVIOUS:
				fireRemoteControl(REMOTE_CONTROL_PREV);
				break;
		}
	}
}
