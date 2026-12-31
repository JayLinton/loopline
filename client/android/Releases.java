package app.mori.mobile;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import org.json.*;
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
    private static String raw(HttpURLConnection c) throws Exception {
        try(InputStreamReader reader=new InputStreamReader(c.getInputStream(),StandardCharsets.UTF_8)){
            StringBuilder json=new StringBuilder();
            char[] buf=new char[4096];
            for(int n;(n=reader.read(buf))!=-1;){
                if(json.length()+n>2000000)throw new IOException();
                json.append(buf,0,n);
            }
            return json.toString();
        }
    }
    private static String version(String tag) throws IOException {
        if(!tag.matches("[vV]?[0-9]{1,9}([.][0-9]{1,9}){2}"))throw new IOException();
        return tag.replaceFirst("^[vV]","");
    }
    private static JSONObject fetch(String repo) throws Exception {
        HttpURLConnection c=open("https://api.github.com/repos/"+repo+"/releases?per_page=50");
        try{
            c.setRequestProperty("Accept","application/vnd.github+json");
            JSONArray releases=new JSONArray(raw(c));
            for(int i=0;i<releases.length();i++){
                JSONObject data=releases.getJSONObject(i);
                if(data.optBoolean("draft")||data.optBoolean("prerelease"))continue;
                String tag=data.optString("tag_name","");
                if(!tag.matches("[vV]?[0-9]{1,9}([.][0-9]{1,9}){2}"))continue;
                JSONArray assets=data.optJSONArray("assets");
                for(int a=0;assets!=null&&a<assets.length();a++){
                    JSONObject asset=assets.getJSONObject(a);
                    if(asset.optString("name").equals("Loopline-"+version(tag)+".apk"))
                        return new JSONObject().put("version",version(tag)).put("tag",tag).put("date",data.optString("published_at","")).put("body",data.optString("body","")).put("digest",asset.optString("digest"));
                }
            }
            throw new IOException("No Android package");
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

        c=open("https://raw.githubusercontent.com/"+repo+"/"+tag+"/client/release.json");
        try{
            JSONObject data=new JSONObject(raw(c));
            if(v.equals(data.optString("version"))&&data.has("zh")&&data.has("en"))return data.put("tag",tag);
        }catch(Exception ignored){}finally{c.disconnect();}
        throw new IOException("No Android release metadata");
    }
    static synchronized void stage(android.content.Context context,String repo,boolean install)throws Exception{
        JSONObject info=fetch(repo);
        String expected=info.getString("digest");
        if(!expected.matches("sha256:[0-9a-f]{64}"))throw new IOException();
        File f=new File(context.getCacheDir(),"update.apk");
        if(!install){
            URL url=new URL("https://github.com/"+repo+"/releases/download/"+info.getString("tag")+"/Loopline-"+info.getString("version")+".apk");
            HttpURLConnection conn=open(url.toString());
            try{
                if(conn.getResponseCode()/100==3){
                    URL to=new URL(conn.getHeaderField("Location"));
                    if(!"https".equals(to.getProtocol())||!("release-assets.githubusercontent.com".equals(to.getHost())||"objects.githubusercontent.com".equals(to.getHost())))throw new IOException();
                    conn.disconnect();
                    conn=open(to.toString());
                }
                if(conn.getResponseCode()!=200)throw new IOException();
                try(InputStream in=conn.getInputStream();OutputStream out=new FileOutputStream(f)){
                    byte[] buf=new byte[16384];int n,total=0;
                    while((n=in.read(buf))!=-1){if((total+=n)>67108864)throw new IOException();out.write(buf,0,n);}
                }
            }finally{conn.disconnect();}
        }
        java.security.MessageDigest sha=java.security.MessageDigest.getInstance("SHA-256");
        try(InputStream in=new FileInputStream(f)){
            byte[] buf=new byte[16384];int n;
            while((n=in.read(buf))!=-1)sha.update(buf,0,n);
        }
        StringBuilder actual=new StringBuilder("sha256:");
        for(byte b:sha.digest())actual.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
        if(!expected.equals(actual.toString()))throw new IOException();
        android.content.pm.PackageManager pm=context.getPackageManager();
        int flags=android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES;
        android.content.pm.PackageInfo local=pm.getPackageInfo(context.getPackageName(),flags),next=pm.getPackageArchiveInfo(f.getPath(),flags);
        if(next==null||!local.packageName.equals(next.packageName)||next.getLongVersionCode()<=local.getLongVersionCode()
            ||!info.getString("version").equals(next.versionName)||next.signingInfo==null||local.signingInfo==null
            ||!java.util.Arrays.equals(local.signingInfo.getApkContentsSigners(),next.signingInfo.getApkContentsSigners()))throw new IOException();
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
