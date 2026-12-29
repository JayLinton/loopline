package app.mori.mobile;

import android.util.AtomicFile;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.*;
import android.content.res.AssetManager;
import org.json.*;

// Fetch a fixed public URL. No provider URL, model ID or credentials leave the device.
final class ModelDirectory {
    private static final long DAY = 86400000L;
    private static final String SOURCE = "https://modelinfo.dev/v1/models";
    private final AtomicFile cache;
    private long retryAt;
    private final AssetManager assets;
    private final Set<String> requested=new HashSet<>();
    private Map<String,String> local;
    private boolean updating;
    private int generation;

    ModelDirectory(File dir,AssetManager assets) {
        this.assets=assets;
        cache = new AtomicFile(new File(dir, "modelinfo-v3.tsv"));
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
                if(model.opt("name") instanceof String){
                    String name=model.getString("name").trim();
                    if(!name.isEmpty()&&name.length()<=128)entry.put("name",name);
                }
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
        generation++;
        cache.delete();
        local=null;
        retryAt=0;
    }

    private static Map<String,String> read(InputStream input) throws IOException {
        Map<String,String> rows=new HashMap<>();
        try(BufferedReader r=new BufferedReader(new InputStreamReader(input,StandardCharsets.UTF_8))){
            for(String line;(line=r.readLine())!=null;){
                int split=line.indexOf('\t');
                if(split>0)rows.put(line.substring(0,split),line.substring(split+1));
            }
        }
        if(rows.isEmpty())throw new IOException();
        return rows;
    }
    private String matches(){
        JSONObject out=new JSONObject();
        for(String key:requested){
            String row=local.get(key);
            if(row!=null)try{out.put(key,new JSONObject(row));}catch(JSONException ignored){}
        }
        return out.toString();
    }
    interface Sink {void send(String value,boolean refresh);}
    void load(String ids,Sink sink){
        int version;
        synchronized(this){
            try{
                JSONArray keys=new JSONArray(ids);
                for(int i=0;i<keys.length();i++)requested.add(keys.getString(i));
                if(local==null){
                    try{local=read(cache.openRead());}
                    catch(IOException e){local=read(assets.open("modelinfo.tsv"));}
                }
                sink.send(matches(),false);
            }catch(Exception e){sink.send("{}",false);return;}
            long now=System.currentTimeMillis(),age=now-cache.getBaseFile().lastModified();
            if(updating||now<retryAt||(age>=0&&age<DAY))return;
            version=generation;
            updating=true;
        }
        // A slow refresh must never block the next provider's local lookup or cache clearing.
        try{
            JSONObject online=download();
            Map<String,String> rows=new HashMap<>();
            StringBuilder data=new StringBuilder();
            for(Iterator<String> it=online.keys();it.hasNext();){
                String key=it.next();
                if(key.indexOf('\t')>=0||key.indexOf('\n')>=0||key.indexOf('\r')>=0)continue;
                String entry=online.getJSONObject(key).toString();
                rows.put(key,entry);
                data.append(key).append('\t').append(entry).append('\n');
            }
            if(rows.size()<1000)throw new IOException();
            byte[] bytes=data.toString().getBytes(StandardCharsets.UTF_8);
            synchronized(this){
                if(version!=generation)return;
                String before=matches();
                local=rows;
                String after=matches();
                if(!before.equals(after))sink.send(after,true);
                FileOutputStream out=cache.startWrite();
                try{out.write(bytes);cache.finishWrite(out);}
                catch(IOException e){cache.failWrite(out);throw e;}
            }
        }catch(Exception e){
            synchronized(this){if(version==generation)retryAt=System.currentTimeMillis()+300000;}
        }finally{synchronized(this){updating=false;}}
    }
}
