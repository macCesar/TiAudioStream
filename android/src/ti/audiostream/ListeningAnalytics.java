package ti.audiostream;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.SystemClock;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.UUID;

// One tracker per process. The service can start before the Titanium runtime.
final class ListeningAnalytics {
	private static ListeningAnalytics instance;
	private final SharedPreferences store;
	private final List<Map<String, Object>> history = new ArrayList<>();
	private Map<String, Object> active;
	private long accumulated;
	private long started = -1;
	private boolean enabled;

	static synchronized ListeningAnalytics get(Context context) {
		if (instance == null) {
			instance = new ListeningAnalytics(context.getSharedPreferences("ti.audiostream.listening", Context.MODE_PRIVATE));
		}
		return instance;
	}

	ListeningAnalytics(SharedPreferences preferences) {
		store = preferences;
		enabled = store.getBoolean("enabled", false);
		try {
			JSONArray saved = new JSONArray(store.getString("history", "[]"));
			for (int i = 0; i < saved.length(); i++) history.add(read(saved.getJSONObject(i)));
			String checkpoint = store.getString("active", null);
			if (checkpoint != null) {
				active = read(new JSONObject(checkpoint));
				accumulated = ((Number) active.get("listenedMs")).longValue();
				finish("interrupted");
			}
		} catch (JSONException | ClassCastException | NullPointerException error) {
			active = null;
			DiagnosticLog.w("ListeningAnalytics", "Invalid listening checkpoint");
		}
	}

	private static Map<String, Object> read(JSONObject object) throws JSONException {
		Map<String, Object> record = new HashMap<>();
		for (Iterator<String> keys = object.keys(); keys.hasNext();) {
			String key = keys.next();
			record.put(key, object.get(key));
		}
		return record;
	}

	synchronized void enable(boolean value) {
		if (enabled == value) return;
		enabled = value;
		store.edit().putBoolean("enabled", value).apply();
		if (!value) finish("disabled");
	}

	synchronized void playing(String contentId, String playbackId, String title, String artist, boolean live, String source) {
		if (!enabled || started >= 0) return;
		boolean first = active == null;
		started = SystemClock.elapsedRealtime();
		if (first) {
			accumulated = 0;
			active = new HashMap<>();
			active.put("sessionId", UUID.randomUUID().toString());
			active.put("startedAt", System.currentTimeMillis());
			if (contentId != null) active.put("contentId", contentId);
			if (playbackId != null) active.put("playbackId", playbackId);
			active.put("title", title == null ? "" : title);
			active.put("artist", artist == null ? "" : artist);
			active.put("isLive", live);
			active.put("source", source);
		}
		checkpoint("playing");
		if (first) AudiostreamModule.fireListening("listeningstart", snapshot());
	}

	private void checkpoint(String state) {
		active.put("state", state);
		active.put("listenedMs", accumulated);
		active.put("updatedAt", System.currentTimeMillis());
		store.edit().putString("active", new JSONObject(active).toString()).apply();
	}

	private void accumulate() {
		if (started < 0) return;
		accumulated += SystemClock.elapsedRealtime() - started;
		started = -1;
	}

	synchronized void suspend(String state) {
		if (active == null || state.equals(active.get("state"))) return;
		accumulate();
		checkpoint(state);
	}

	synchronized Map<String, Object> snapshot() {
		if (active == null) return null;
		Map<String, Object> result = new HashMap<>(active);
		long elapsed = accumulated + (started < 0 ? 0 : SystemClock.elapsedRealtime() - started);
		result.put("listenedMs", elapsed);
		result.put("listenedSeconds", elapsed / 1000.0);
		result.remove("updatedAt");
		return result;
	}

	synchronized void finish(String reason) {
		if (active == null) return;
		accumulate();
		Map<String, Object> record = snapshot();
		boolean incomplete = "interrupted".equals(reason);
		record.put("state", "ended");
		record.put("endReason", reason);
		record.put("incomplete", incomplete);
		record.put("endedAt", incomplete ? active.get("updatedAt") : System.currentTimeMillis());
		active = null;
		history.add(record);
		if (history.size() > 500) history.remove(0);
		saveHistory(store.edit().remove("active"));
		if (!incomplete) AudiostreamModule.fireListening("listeningend", record);
	}

	private void saveHistory(SharedPreferences.Editor edit) {
		edit.putString("history", new JSONArray(history).toString()).apply();
	}

	synchronized Object[] history() {
		return history.stream().map(HashMap::new).toArray();
	}

	synchronized void remove(String id) {
		if (history.removeIf(item -> id.equals(item.get("sessionId")))) saveHistory(store.edit());
	}

	synchronized void clear() {
		history.clear();
		store.edit().remove("history").apply();
	}
}
