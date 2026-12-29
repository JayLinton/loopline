package app.mori.mobile;

import android.util.AtomicFile;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import org.json.*;

// Fetch a fixed public URL. No provider URL, model ID or credentials leave the device.
final class ModelDirectory {
    private static final long DAY = 86400000L;
    private static final String SOURCE = "https://modelinfo.dev/v1/models";
    private final AtomicFile cache;
    private long retryAt;

    ModelDirectory(File dir) {
        cache = new AtomicFile(new File(dir, "modelinfo-v2.json"));
    }

    private JSONObject download() throws Exception {
        HttpURLConnection conn = (HttpURLConnection)new URL(SOURCE).openConnection();
        conn.setConnectTimeout(7000);
        conn.setReadTimeout(12000);
        conn.setInstanceFollowRedirects(false);
        conn.setRequestProperty("Accept", "application/json");
        conn.setRequestProperty("User-Agent", "Loopline-Android");
        try {
            if (conn.getResponseCode() != 200) throw new IOException();
            StringBuilder json = new StringBuilder();
            try (Reader r = new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8)) {
                char[] buf = new char[8192];
                for (int n; (n = r.read(buf)) != -1;) {
                    if (json.length() + n > 12000000) throw new IOException();
                    json.append(buf, 0, n);
                }
            }
            JSONArray models = new JSONObject(json.toString()).getJSONArray("data");
            JSONObject index = new JSONObject();
            for (int i = 0; i < models.length(); i++) {
                JSONObject model = models.optJSONObject(i);
                if (model == null) continue;
                String id = model.optString("id", "").trim().toLowerCase(Locale.ROOT);
                JSONObject reason = model.optJSONObject("reasoning");
                if (id.isEmpty() || id.length() > 256) continue;
                JSONObject entry = new JSONObject();
                JSONObject modes = model.optJSONObject("modalities");
                if (modes != null) entry.put("modalities", modes);
                JSONArray values = reason == null ? null : reason.optJSONArray("efforts");
                if (values != null && values.length() > 0 && values.length() <= 32) {
                    entry.put("steps", values);
                } else if (reason != null && Boolean.FALSE.equals(reason.opt("supported"))) {
                    entry.put("steps", new JSONArray());
                }
                if (entry.length() > 0) index.put(id, entry);
            }
            if (index.length() == 0) throw new IOException();
            // Resolve aliases only after all canonical IDs have been indexed.
            for (int i = 0; i < models.length(); i++) {
                JSONObject model = models.optJSONObject(i);
                if (model == null) continue;
                String id = model.optString("id", "").trim().toLowerCase(Locale.ROOT);
                JSONObject levels = index.optJSONObject(id);
                JSONArray aliases = model.optJSONArray("aliases");
                if (levels == null || aliases == null) continue;
                for (int j = 0; j < aliases.length(); j++) {
                    if (!(aliases.opt(j) instanceof String)) continue;
                    String key = aliases.getString(j).trim().toLowerCase(Locale.ROOT);
                    if (!key.isEmpty() && key.length() <= 256 && !index.has(key)) index.put(key, levels);
                }
            }
            return index;
        } finally {
            conn.disconnect();
        }
    }

    synchronized void clear(){
        cache.delete();
        retryAt=0;
    }

    synchronized String load() {
        long now = System.currentTimeMillis();
        JSONObject result = new JSONObject();
        try {
            result = new JSONObject(new String(cache.readFully(), StandardCharsets.UTF_8));
            long age = now - cache.getBaseFile().lastModified();
            if (age >= 0 && age < DAY && result.optJSONObject(result.keys().next()) != null) return result.toString();
        } catch (Exception ignored) {}
        if (now >= retryAt) {
            try {
                result = download();
                FileOutputStream out = cache.startWrite();
                try {
                    out.write(result.toString().getBytes(StandardCharsets.UTF_8));
                    cache.finishWrite(out);
                } catch (IOException e) {
                    cache.failWrite(out);
                }
            } catch (Exception ignored) {
                retryAt = now + 300000;
            }
        }
        return result.toString();
    }
}
