package app.mori.mobile;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;
import android.util.AtomicFile;

final class Releases {
    private static HttpURLConnection open(String url) throws IOException {
        HttpURLConnection c=(HttpURLConnection)new URL(url).openConnection();
        c.setConnectTimeout(4000);
        c.setReadTimeout(5000);
        c.setUseCaches(false);
        c.setInstanceFollowRedirects(false);
        c.setRequestProperty("User-Agent","Loopline-Android");
        return c;
    }
    private static JSONObject read(HttpURLConnection c) throws Exception {
        try(InputStreamReader reader=new InputStreamReader(c.getInputStream(),StandardCharsets.UTF_8)){
            StringBuilder json=new StringBuilder();
            char[] buf=new char[4096];
            for(int n;(n=reader.read(buf))!=-1;){
                if(json.length()+n>2000000)throw new IOException();
                json.append(buf,0,n);
            }
            return new JSONObject(json.toString());
        }
    }
    private static String version(String tag) throws IOException {
        if(!tag.matches("[vV]?[0-9]{1,9}([.][0-9]{1,9}){2}"))throw new IOException();
        return tag.replaceFirst("^[vV]","");
    }
    private static JSONObject fetch(String repo) throws Exception {
        HttpURLConnection c=open("https://api.github.com/repos/"+repo+"/releases/latest");
        try{
            c.setRequestProperty("Accept","application/vnd.github+json");
            JSONObject data=read(c);
            return new JSONObject().put("version",version(data.getString("tag_name"))).put("date",data.optString("published_at","")).put("body",data.optString("body",""));
        }finally{c.disconnect();}
    }
    private static JSONObject fallback(String repo) throws Exception {
        String base="https://github.com/"+repo+"/releases/";
        HttpURLConnection c=open(base+"latest");
        String tag;
        try{
            int status=c.getResponseCode();
            if(status<300||status>=400)throw new IOException();
            String location=c.getHeaderField("Location");
            if(location==null||!location.startsWith(base+"tag/"))throw new IOException();
            tag=location.substring((base+"tag/").length());
        }finally{c.disconnect();}
        String v=version(tag);
        JSONObject result=new JSONObject().put("version",v);
        c=open("https://raw.githubusercontent.com/"+repo+"/"+tag+"/client/release.json");
        try{
            JSONObject data=read(c);
            if(v.equals(data.optString("version"))&&data.has("zh")&&data.has("en"))return data;
        }catch(Exception ignored){}finally{c.disconnect();}
        return result;
    }
    static synchronized String latest(String repo,File dir){
        AtomicFile file=new AtomicFile(new File(dir,"release.json"));
        JSONObject cached=new JSONObject(),data;
        try{cached=new JSONObject(new String(file.readFully(),StandardCharsets.UTF_8));}catch(Exception ignored){}
        try{
            try{data=fetch(repo);}catch(Exception e){data=fallback(repo);}
            if(data.length()==1&&data.getString("version").equals(cached.optString("version")))data=cached;
            try{
                FileOutputStream out=file.startWrite();
                try{
                    out.write(data.toString().getBytes(StandardCharsets.UTF_8));
                    file.finishWrite(out);
                }catch(IOException e){file.failWrite(out);}
            }catch(IOException ignored){}
            return data.toString();
        }catch(Exception e){
            try{cached.put("offline",true);}catch(Exception ignored){}
            return cached.toString();
        }
    }
}
