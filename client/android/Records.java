package app.mori.mobile;

import java.io.IOException;
import java.util.*;
import org.json.*;

// Stable chat IDs keep message rows unchanged when a chat moves in the sidebar or to Trash.
final class Records {
    final Map<String,String> rows=new HashMap<>();
    final Set<String> retained=new HashSet<>();
    private void put(String key,String value) throws IOException {
        if(rows.put(key,value)!=null)throw new IOException("Duplicate row");
    }
    private String get(String key) throws IOException {
        String s=rows.get(key);
        if(s==null)throw new IOException("Missing row");
        return s;
    }
    private void split(String key,JSONObject obj) throws Exception {
        if(obj.has("pic")&&!obj.optString("pic").isEmpty()){
            put("photo/"+key,obj.getString("pic"));
            obj.remove("pic");
        }
        if(obj.optJSONObject("file")!=null){
            JSONObject f=obj.getJSONObject("file");
            put("file/"+key,f.getString("data"));
            f.remove("data");
        }
        put(key,obj.toString());
    }
    private JSONObject join(String key) throws Exception {
        JSONObject obj=new JSONObject(get(key));
        if(rows.containsKey("photo/"+key))obj.put("pic",get("photo/"+key));
        if(obj.optJSONObject("file")!=null)obj.getJSONObject("file").put("data",get("file/"+key));
        return obj;
    }
    static Records encode(String state,JSONObject credentials) throws Exception {
        return encode(state,credentials,null);
    }
    static Records encode(String state,JSONObject credentials,Records prior) throws Exception {
        Records out=new Records();
        JSONObject root=new JSONObject(state);
        JSONArray providers=root.getJSONArray("providers");
        for(int i=0;i<providers.length();i++)out.put("provider/"+i,providers.getJSONObject(i).toString());
        root.put("providers",providers.length());
        for(String bucket:new String[]{"chats","trash"}){
            if(!root.has(bucket))continue;
            JSONArray chats=root.getJSONArray(bucket),ids=new JSONArray();
            for(int i=0;i<chats.length();i++){
                JSONObject c=chats.getJSONObject(i);
                long id=c.getLong("id");
                ids.put(id);
                if(prior!=null && c.opt("messages") instanceof Number){
                    if(new JSONObject(prior.get("chat/"+id)).getInt("messages")!=c.getInt("messages"))throw new IOException("Stale thread");
                    out.retained.add(String.valueOf(id));
                    out.split("chat/"+id,c);
                    continue;
                }
                JSONArray messages=c.getJSONArray("messages");
                for(int j=0;j<messages.length();j++)out.split("message/"+id+"/"+j,messages.getJSONObject(j));
                c.put("messages",messages.length());
                out.split("chat/"+id,c);
            }
            root.put(bucket,ids);
        }
        for(String field:new String[]{"activity","perModel"}){
            if(root.has(field))out.put("usage/"+field,root.remove(field).toString());
        }
        out.put("settings",root.toString());
        JSONArray names=new JSONArray();
        for(Iterator<String> it=credentials.keys();it.hasNext();){
            String id=it.next();
            names.put(id);
            out.put("key/"+id,credentials.getJSONObject(id).toString());
        }
        out.put("keys",names.toString());
        return out;
    }
    JSONObject secrets() throws Exception {
        JSONObject result=new JSONObject();
        JSONArray names=new JSONArray(get("keys"));
        for(int i=0;i<names.length();i++){
            String id=names.getString(i);
            result.put(id,new JSONObject(get("key/"+id)));
        }
        return result;
    }
    JSONArray messages(long id,int n) throws Exception {
        JSONArray items=new JSONArray();
        for(int j=0;j<n;j++)items.put(join("message/"+id+"/"+j));
        return items;
    }
    String decode() throws Exception {return decode(false);}
    String decode(boolean headers) throws Exception {
        if(rows.isEmpty())return "";
        JSONObject root=new JSONObject(get("settings"));
        JSONArray providers=new JSONArray();
        int count=root.getInt("providers");
        for(int i=0;i<count;i++)providers.put(new JSONObject(get("provider/"+i)));
        root.put("providers",providers);
        for(String bucket:new String[]{"chats","trash"}){
            if(!root.has(bucket))continue;
            JSONArray ids=root.getJSONArray(bucket),chats=new JSONArray();
            for(int i=0;i<ids.length();i++){
                long id=ids.getLong(i);
                JSONObject c=join("chat/"+id);
                if(!headers)c.put("messages",messages(id,c.getInt("messages")));
                chats.put(c);
            }
            root.put(bucket,chats);
        }
        for(String field:new String[]{"activity","perModel"}){
            String value=rows.get("usage/"+field);
            if(value!=null)root.put(field,new JSONObject(value));
        }
        return root.toString();
    }
}
