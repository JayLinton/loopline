package app.mori.mobile;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

final class Releases {
    static String latest(String repo){
        HttpURLConnection conn=null;
        try{
            conn=(HttpURLConnection)new URL("https://api.github.com/repos/"+repo+"/releases/latest").openConnection();
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(10000);
            conn.setUseCaches(false);
            conn.setInstanceFollowRedirects(false);
            conn.setRequestProperty("Accept","application/vnd.github+json");
            conn.setRequestProperty("User-Agent","Loopline-Android");
            int status=conn.getResponseCode();
            if(status==404)return "missing";
            if(status!=200)return "error";
            try(InputStream stream=conn.getInputStream();
                InputStreamReader reader=new InputStreamReader(stream,StandardCharsets.UTF_8)){
                StringBuilder json=new StringBuilder();
                char[] buf=new char[4096];
                for(int n;(n=reader.read(buf))!=-1;){
                    if(json.length()+n>2000000)return "error";
                    json.append(buf,0,n);
                }
                String tag=new JSONObject(json.toString()).getString("tag_name");
                return tag.matches("[vV]?[0-9]{1,9}([.][0-9]{1,9}){2}")?tag:"invalid";
            }
        }catch(Exception e){return "error";}
        finally{if(conn!=null)conn.disconnect();}
    }
}
