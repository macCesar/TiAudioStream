"""Exercise the Android catalog event bridge with old, new and mixed subscriptions."""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

root = Path(__file__).resolve().parents[1]
source = (root / 'android/src/ti/audiostream/AudiostreamModule.java').read_text()
start = source.index('public static void fireAutomotiveStationSelected(')
end = source.index('\n\t}', start) + 3
probe = '''
import java.util.*;

class AudiostreamModule {
    static AudiostreamModule activeModule = new AudiostreamModule();
    static final String AUTOMOTIVE_SOURCE_ANDROID_AUTO = "androidauto", LCAT = "";
    static final boolean DBG = false;
    static class DiagnosticLog { static void d(String tag, String message) {} }
    static class KrollDict extends HashMap<String,Object> {
        KrollDict() {}
        KrollDict(Map<String,Object> values) { super(values); }
    }
    Set<String> subscriptions = new HashSet<>();
    Map<String,KrollDict> received = new HashMap<>();
    boolean hasListeners(String name) { return subscriptions.contains(name); }
    void fireEvent(String name, KrollDict payload) {
        if (received.put(name, payload) != null) throw new AssertionError("Duplicate " + name);
    }
''' + source[start:end] + '''
    public static void main(String[] args) {
        String old = "automotivestationselected", current = "caritemselected";
        for (int mask = 0; mask < 4; mask++) {
            for (String id : new String[]{null, "play-42"}) {
                AudiostreamModule module = activeModule = new AudiostreamModule();
                if ((mask & 1) != 0) module.subscriptions.add(old);
                if ((mask & 2) != 0) module.subscriptions.add(current);
                Map<String,Object> station = Map.of("id", "42", "isLive", id == null);
                fireAutomotiveStationSelected(station, id);
                if (!module.received.keySet().equals(module.subscriptions)) throw new AssertionError(mask);
                Map<String,Object> expected = new HashMap<>();
                expected.put("station", station);
                expected.put("source", "androidauto");
                if (id != null) expected.put("playbackId", id);
                for (KrollDict event : module.received.values()) {
                    if (!event.equals(expected)) throw new AssertionError(event);
                }
            }
        }
        System.out.println("8 Android catalog event cases passed");
    }
}
'''
with TemporaryDirectory() as folder:
    path = Path(folder) / 'AudiostreamModule.java'
    path.write_text(probe)
    run(['java', str(path)], check=True)
