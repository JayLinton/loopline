package app.mori.mobile;

import java.util.*;
import org.json.*;

// Translate Windows' UUIDs and turn-based messages without renumbering local model slots.
final class DavData {
    static final Map<String,String> PREFS=new LinkedHashMap<>();
    static {
        PREFS.put("setting:theme","theme");
        PREFS.put("setting:language","language");
        PREFS.put("setting:compression","compression");
        PREFS.put("setting:tokens","showTokens");
        PREFS.put("setting:start","startup");
        PREFS.put("setting:fontSize","font");
    }
    final JSONObject state,credentials,config;
    final JSONArray providers;
    final Map<String,Integer> ids=new HashMap<>();
    final Map<String,JSONObject> chats=new HashMap<>();
    final Map<String,JSONObject> saved=new HashMap<>();
    final Map<String,JSONObject> targets=new HashMap<>();
    final Map<String,Object> rows=new TreeMap<>();
    DavData(JSONObject snapshot,JSONObject config) throws Exception {
        this.config=config;
        state=new JSONObject(snapshot.getString("state"));
        credentials=snapshot.getJSONObject("credentials");
        providers=state.getJSONArray("providers");
        for(int i=0;i<providers.length();i++){
            JSONObject p=providers.getJSONObject(i);
            if(ids.put(p.getString("syncId"),i)!=null)throw new Dav.Failure("duplicate");
        }
    }
    static JSONArray array(JSONObject o,String name){
        JSONArray a=o.optJSONArray(name);
        return a==null?new JSONArray():a;
    }
    static int find(JSONArray list,String name) throws Exception {
        for(int i=0;i<list.length();i++)if(name.equals(list.getString(i)))return i;
        return -1;
    }
    static void copy(JSONObject src,String key,JSONObject dst,String field)throws Exception{
        if(src!=null&&!src.isNull(key))dst.put(field,src.get(key));
    }
    private void exportProvider(JSONObject p)throws Exception{
        String id=p.getString("syncId");
        if(p.optBoolean("removed"))return;
        Dav.checkAddress(p.getString("endpoint"),true);
        if(config.optBoolean("apiKeys")){
            JSONObject entry=credentials.optJSONObject(String.valueOf(ids.get(id)));
            if(entry!=null&&p.getString("endpoint").equals(entry.optString("url"))&&!entry.optString("token").isEmpty())
                rows.put("credential:"+id,new JSONObject().put("id",id).put("base",p.getString("endpoint"))
                    .put("protocol",p.optString("protocol","openai")).put("token",entry.getString("token")));
        }
        JSONArray selected=p.getJSONArray("selected"),models=new JSONArray();
        JSONObject details=new JSONObject();
        for(int i=0;i<selected.length();i++){
            int n=selected.getInt(i);
            String k=""+n,model=p.getJSONArray("models").getString(n);
            models.put(model);
            JSONObject detail=new JSONObject();
            for(boolean custom:new boolean[]{false,true}){
                JSONObject block=new JSONObject();
                copy(p.optJSONObject(custom?"aliases":"names"),k,block,"name");
                copy(p.optJSONObject(custom?"customSearch":"search"),k,block,"search");
                copy(p.optJSONObject(custom?"customEfforts":"efforts"),k,block,"steps");
                if(!custom)copy(p.optJSONObject("limits"),k,block,"limit");
                JSONObject all=p.optJSONObject(custom?"customMedia":"media");
                JSONObject modes=all==null?null:all.optJSONObject(k);
                copy(modes,"input",block,"input");copy(modes,"output",block,"output");
                detail.put(custom?"custom":"reported",block);
            }
            details.put(model,detail);
        }
        if(models.length()==0)throw new Dav.Failure("format");
        rows.put("provider:"+id,new JSONObject().put("id",id).put("name",p.getString("label"))
            .put("base",p.getString("endpoint")).put("protocol",p.optString("protocol","openai"))
            .put("responses",p.optBoolean("responses")).put("models",models).put("details",details));
    }
    private void importProvider(String id,JSONObject record)throws Exception{
        int n=ids.getOrDefault(id,providers.length());
        JSONObject old=providers.optJSONObject(n);
        if(record==null){
            if(old!=null){
                old.put("off",true).put("removed",true).put("endpoint","").put("selected",new JSONArray());
                credentials.remove(""+n);
            }
            return;
        }
        Dav.checkAddress(record.getString("base"),true);
        if(!record.optString("key","").isEmpty()||!record.getString("protocol").matches("openai|anthropic|gemini")
            ||record.getJSONArray("models").length()==0)throw new Dav.Failure("format");
        JSONObject p=DesktopImport.providerForSync(record).put("syncId",id);
        boolean same=old!=null&&p.getString("endpoint").equals(old.optString("endpoint"))
            &&p.getString("protocol").equals(old.optString("protocol","openai"));
        if(!same)credentials.remove(""+n);
        boolean missing=!credentials.has(""+n);
        p.put("missingKey",missing).put("off",missing||old.optBoolean("off"));
        JSONArray models=old==null?new JSONArray():old.getJSONArray("models");
        JSONArray incoming=p.getJSONArray("models"),selected=new JSONArray();
        for(int j=0;j<incoming.length();j++){
            String model=incoming.getString(j);
            int slot=find(models,model);
            if(slot<0){slot=models.length();models.put(model);}
            selected.put(slot);
        }
        for(String field:new String[]{"aliases","names","efforts","customEfforts","media","customMedia","limits","search","customSearch"}){
            JSONObject map=new JSONObject(),before=p.getJSONObject(field);
            for(String k:Dav.keys(before))map.put(""+selected.getInt(Integer.parseInt(k)),before.get(k));
            p.put(field,map);
        }
        p.put("models",models).put("selected",selected).put("available",selected);
        providers.put(n,p);ids.put(id,n);
    }
    private String ref(JSONObject obj,boolean history)throws Exception{
        String id=obj.optString("provider"),model=obj.optString("model");
        int n=ids.getOrDefault(id,-1);
        if(n<0){
            if(!history)return "";
            n=providers.length();
            ids.put(id,n);
            providers.put(new JSONObject().put("label","Archived").put("models",new JSONArray())
                .put("selected",new JSONArray()).put("available",new JSONArray()).put("endpoint","")
                .put("off",true).put("removed",true).put("syncId",id).put("protocol","openai"));
        }
        JSONObject p=providers.getJSONObject(n);
        JSONArray models=p.getJSONArray("models");
        int slot=find(models,model);
        if(!history&&(p.optBoolean("off")||slot<0||find(p.getJSONArray("selected"),""+slot)<0))return "";
        if(slot<0){slot=models.length();models.put(model);}
        return n+"."+slot;
    }
    private JSONObject pick(JSONObject obj)throws Exception{
        String[] parts=obj.optString("model").split("\\.");
        if(parts.length!=2)return new JSONObject().put("provider",obj.optString("syncProvider"))
            .put("model",obj.optString("syncModel"));
        JSONObject p=providers.getJSONObject(Integer.parseInt(parts[0]));
        return new JSONObject().put("provider",p.getString("syncId"))
            .put("model",p.getJSONArray("models").getString(Integer.parseInt(parts[1])));
    }
    private static String star(String id,int turn,int ix,JSONObject a)throws Exception{
        String req=a.isNull("requestId")?Dav.hash(Dav.json(a.getString("text"))):a.getString("requestId");
        return "favorite:"+id+"/"+turn+"/"+ix+"/"+req;
    }
    private JSONObject answer(String id,int turn,int ix,JSONObject msg)throws Exception{
        JSONObject a=pick(msg).put("text",msg.getString("text")).put("thought",msg.optString("reason"));
        for(String k:new String[]{"error","requestId","inputTokens","estimateIn","completedAt"})copy(msg,k,a,k);
        copy(msg,"outputTokens",a,"tokens");
        copy(msg,"syncOrigin",a,"origin");
        String key=star(id,turn,ix,a);
        targets.put(key,msg);
        if(msg.optBoolean("saved"))saved.put(key,new JSONObject().put("id",key.substring(9))
            .put("text",a.getString("text")).put("model",a.getString("model")));
        return a;
    }
    private JSONObject message(JSONObject a)throws Exception{
        JSONObject m=new JSONObject().put("role","ai").put("text",a.getString("text")).put("origin","")
            .put("model",ref(a,true)).put("reason",a.optString("thought"));
        for(String k:new String[]{"error","requestId","inputTokens","estimateIn","completedAt"})copy(a,k,m,k);
        copy(a,"tokens",m,"outputTokens");copy(a,"origin",m,"syncOrigin");
        return m;
    }
    private static int checkMedia(String mime,String data)throws Exception{
        if(data.length()>14*1024*1024)throw new Dav.Failure("media");
        byte[] bytes=Base64.getDecoder().decode(data);
        int n=bytes.length;
        String header=new String(bytes,0,Math.min(n,12),java.nio.charset.StandardCharsets.ISO_8859_1);
        boolean valid=("application/pdf".equals(mime)&&header.startsWith("%PDF-")&&n<=10*1024*1024)
            ||(n<=5*1024*1024&&(("image/jpeg".equals(mime)&&header.startsWith("\u00ff\u00d8\u00ff"))
            ||("image/png".equals(mime)&&header.startsWith("\u0089PNG\r\n\u001a\n"))
            ||("image/webp".equals(mime)&&header.startsWith("RIFF")&&header.endsWith("WEBP"))));
        if(!valid)throw new Dav.Failure("media");
        return n;
    }
    private void attachments(JSONObject m,JSONArray files)throws Exception{
        if(!config.optBoolean("chats"))return;
        String pic=m.optString("pic","");
        JSONObject f=m.optJSONObject("file");
        for(boolean photo:new boolean[]{true,false}){
            if(photo?pic.isEmpty():f==null||f.optString("mime").startsWith("text/"))continue;
            String mime=photo?pic.substring(5,pic.indexOf(';')):f.getString("mime");
            String data=photo?pic.substring(pic.indexOf(',')+1):f.getString("data");
            String digest=Dav.hash(data),name=photo?"image."+mime.substring(6):f.getString("name");
            JSONObject prev=m.optJSONObject(photo?"syncPic":"syncFile");
            String id=UUID.nameUUIDFromBytes((digest+name).getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();
            if(prev!=null&&digest.equals(prev.optString("digest"))){
                id=prev.getString("id");name=prev.getString("name");
            }
            int size=checkMedia(mime,data);
            JSONObject info=new JSONObject().put("id",id).put("name",name).put("mime",mime).put("size",size);
            rows.put("media:"+id,new JSONObject().put("info",info).put("data",data));
            files.put(info);
        }
    }
    private void attach(JSONObject obj,JSONObject info,Map<String,Object> incoming)throws Exception{
        JSONObject file=(JSONObject)incoming.get("media:"+info.getString("id"));
        if(file==null)throw new Dav.Failure("missing");
        String data=file.getString("data"),mime=info.getString("mime");
        if(!mime.equals(file.getJSONObject("info").getString("mime"))||checkMedia(mime,data)!=info.getInt("size"))
            throw new Dav.Failure("media");
        boolean photo=mime.startsWith("image/");
        obj.put(photo?"syncPic":"syncFile",new JSONObject(info.toString()).put("digest",Dav.hash(data)));
        if(photo)obj.put("pic","data:"+mime+";base64,"+data);
        else obj.put("file",new JSONObject(info.toString()).put("data",data));
    }

    private void exportChat(JSONObject c)throws Exception{
        String id=c.getString("syncId");
        if(chats.put(id,c)!=null)throw new Dav.Failure("duplicate");
        JSONArray messages=c.getJSONArray("messages"),turns=new JSONArray(),draftFiles=new JSONArray();
        JSONObject out=pick(c).put("id",id).put("title",c.getString("title")).put("updated",c.optLong("updated"))
            .put("draft",c.optString("draft")).put("turns",turns);
        if(c.optBoolean("pinned"))out.put("pin",true);
        copy(c,"deletedAt",out,"deletedAt");copy(c,"rank",out,"rank");
        attachments(c,draftFiles);
        textAttachment(c,out);
        JSONArray extra=array(c,"syncDrafts");
        for(int j=0;j<extra.length();j++)attachments(extra.getJSONObject(j),draftFiles);
        if(draftFiles.length()>0)out.put("draftFiles",draftFiles);
        int start=c.optInt("start"),boundary=0;
        for(int i=0;i<messages.length();){
            JSONObject turn=new JSONObject();
            JSONArray files=new JSONArray(),answers=new JSONArray();
            StringJoiner prompt=new StringJoiner("\n");
            while(i<messages.length()&&"me".equals(messages.getJSONObject(i).getString("role"))){
                JSONObject m=messages.getJSONObject(i++);
                if(!m.optString("text").isEmpty())prompt.add(m.getString("text"));
                attachments(m,files);textAttachment(m,turn);copy(m,"syncOrigin",turn,"origin");
            }
            if(files.length()>0)turn.put("files",files);
            if(i>=messages.length())throw new Dav.Failure("incomplete");
            JSONObject m=messages.getJSONObject(i++);
            JSONArray alt=array(m,"alternatives");
            int ix=m.optInt("version");
            if(ix<0||ix>alt.length())throw new Dav.Failure("format");
            for(int j=0;j<=alt.length();j++)
                answers.put(answer(id,turns.length(),j,j==ix?m:alt.getJSONObject(j<ix?j:j-1)));
            turns.put(turn.put("prompt",prompt.toString()).put("index",ix).put("answers",answers));
            if(i<=start)boundary=turns.length();
        }
        if(boundary>0)out.put("contextFrom",boundary);
        if(config.optBoolean("chats")&&(messages.length()>0||c.has("deletedAt")||draftFiles.length()>0||
            out.has("mobileFile")||!c.optString("draft").isEmpty()||c.optBoolean("synced")))rows.put("chat:"+id,out);
    }
    // v1 desktop clients preserve extension fields but only render native media references.
    private void textAttachment(JSONObject m,JSONObject out)throws Exception{
        JSONObject f=m.optJSONObject("file");
        if(config.optBoolean("chats")&&f!=null&&f.getString("mime").startsWith("text/"))out.put("mobileFile",f);
    }
    private static void readText(JSONObject src,JSONObject dst)throws Exception{
        JSONObject f=src.optJSONObject("mobileFile");
        if(f==null)return;
        if(!f.getString("mime").matches("text/(plain|markdown)")||f.getString("data").length()>14*1024*1024||
            Base64.getDecoder().decode(f.getString("data")).length!=f.getInt("size")||f.getString("name").isEmpty())
            throw new Dav.Failure("media");
        dst.put("file",f);
    }
    private long next()throws Exception{
        long value=state.getLong("uid")+1;
        state.put("uid",value);
        return value;
    }
    private JSONObject importChat(JSONObject c,JSONObject old,Map<String,Object> incoming)throws Exception{
        JSONArray turns=c.getJSONArray("turns"),messages=new JSONArray();
        JSONObject local=new JSONObject().put("id",old==null?next():old.getLong("id")).put("syncId",c.getString("id"))
            .put("synced",true).put("title",c.getString("title")).put("updated",c.getLong("updated"))
            .put("pinned",c.optBoolean("pin")).put("draft",c.optString("draft")).put("messages",messages)
            .put("model",ref(c,false)).put("syncProvider",c.optString("provider")).put("syncModel",c.optString("model")).put("pic","");
        for(String k:new String[]{"web","compress","parent"})copy(old,k,local,k);
        if(c.optLong("deletedAt")>0)local.put("deletedAt",c.getLong("deletedAt"));
        copy(c,"rank",local,"rank");
        JSONArray draft=array(c,"draftFiles"),extra=new JSONArray();
        for(int j=0;j<draft.length();j++){
            JSONObject dst=j==0?local:new JSONObject();
            attach(dst,draft.getJSONObject(j),incoming);
            if(j>0)extra.put(dst);
        }
        if(extra.length()>0)local.put("syncDrafts",extra);
        readText(c,local);
        for(int i=0;i<turns.length();i++){
            if(c.optInt("contextFrom")==i)local.put("start",messages.length());
            JSONObject t=turns.getJSONObject(i);
            JSONArray files=array(t,"files"),answers=t.getJSONArray("answers"),alt=new JSONArray();
            for(int j=0;j<Math.max(1,files.length());j++){
                JSONObject m=new JSONObject().put("role","me").put("origin","")
                    .put("text",j+1>=files.length()?t.getString("prompt"):"");
                copy(t,"origin",m,"syncOrigin");
                if(j<files.length())attach(m,files.getJSONObject(j),incoming);
                if(j+1>=files.length())readText(t,m);
                messages.put(m);
            }
            int ix=t.getInt("index");
            JSONObject current=message(answers.getJSONObject(ix));
            for(int j=0;j<answers.length();j++)if(ix!=j)alt.put(message(answers.getJSONObject(j)));
            if(alt.length()>0)current.put("alternatives",alt).put("version",ix);
            messages.put(current);
        }
        if(c.optInt("contextFrom")==turns.length())local.put("start",messages.length());
        return local;
    }
    private void applyPref(String k,String v)throws Exception{
        String field=PREFS.get(k);
        if(field.equals("font")){
            int n=v.isEmpty()?16:Integer.parseInt(v);
            state.put(field,n<=15?15:n<=17?16:n<=19?18:20);
        }else if(field.equals("showTokens"))state.put(field,!v.equals("false"));
        else if(field.equals("startup"))state.put(field,v.equals("new")?"welcome":"last");
        else if(field.equals("theme"))state.put(field,v.matches("light|dark")?v:"auto");
        else if(field.equals("language"))state.put(field,v.equals("zh")?"zh-CN":v.equals("en")?"en":"auto");
        else state.put(field,v.matches("off|recent")?v:"extract");
    }
    Map<String,Object> collect()throws Exception{
        rows.clear();targets.clear();saved.clear();chats.clear();
        if(config.optBoolean("providers"))
            for(int i=0;i<providers.length();i++)exportProvider(providers.getJSONObject(i));
        if(config.optBoolean("settings"))for(String key:PREFS.keySet()){
            String value=state.optString(PREFS.get(key));
            if(value.equals("welcome"))value="new";
            if(value.equals("zh-CN"))value="zh";
            rows.put(key,value);
        }
        if(config.optBoolean("chats")||config.optBoolean("favorites")){
            for(String bucket:new String[]{"chats","trash"}){
                JSONArray list=state.getJSONArray(bucket);
                for(int i=0;i<list.length();i++)exportChat(list.getJSONObject(i));
            }
            JSONArray loose=array(state,"looseStars");
            for(int i=0;i<loose.length();i++){
                JSONObject item=loose.getJSONObject(i);
                saved.put("favorite:"+item.getString("id"),item);
            }
            if(config.optBoolean("favorites"))rows.putAll(saved);
        }
        return new TreeMap<>(rows);
    }
    private boolean usable(String model)throws Exception{
        if(model.isEmpty())return false;
        String[] pair=model.split("\\.");
        JSONObject p=providers.getJSONObject(Integer.parseInt(pair[0]));
        return !p.optBoolean("off")&&find(p.getJSONArray("selected"),pair[1])>=0;
    }
    void merge(Map<String,Object> incoming,Set<String> pull)throws Exception{
        Map<String,JSONObject> stars=new TreeMap<>(saved);
        for(String key:pull){
            if(key.startsWith("provider:"))importProvider(key.substring(9),(JSONObject)incoming.get(key));
            if(key.startsWith("setting:"))applyPref(key,(String)incoming.getOrDefault(key,""));
            if(key.startsWith("favorite:")){
                if(incoming.containsKey(key))stars.put(key,(JSONObject)incoming.get(key));
                else stars.remove(key);
            }
        }
        for(String key:pull)if(key.startsWith("credential:")){
            String id=key.substring("credential:".length());
            if(!ids.containsKey(id))continue;
            int index=ids.get(id);
            JSONObject p=providers.getJSONObject(index),item=(JSONObject)incoming.get(key);
            if(p.optBoolean("removed"))continue;
            if(item==null){
                credentials.remove(""+index);
                p.put("off",true).put("missingKey",true);
                continue;
            }
            if(!p.getString("endpoint").equals(item.getString("base"))||
                !p.optString("protocol","openai").equals(item.getString("protocol")))continue;
            String token=item.getString("token");
            if(token.isEmpty()||token.length()>65536)throw new Dav.Failure("format");
            credentials.put(""+index,new JSONObject().put("id",""+index).put("url",p.getString("endpoint")).put("token",token));
            if(p.optBoolean("missingKey"))p.put("off",false);
            p.remove("missingKey");
        }
        String preferred=state.optString("preferred");
        if(!usable(preferred)){
            preferred="";
            for(int i=0;i<providers.length();i++){
                JSONObject p=providers.getJSONObject(i);
                if(!p.optBoolean("off")){preferred=i+"."+p.getJSONArray("selected").getInt(0);break;}
            }
            state.put("preferred",preferred);
        }
        JSONArray live=new JSONArray(),trash=new JSONArray();
        Set<Long> kept=new HashSet<>();
        List<JSONObject> list=new ArrayList<>();
        for(String bucket:new String[]{"chats","trash"}){
            JSONArray items=state.getJSONArray(bucket);
            for(int i=0;i<items.length();i++){
                JSONObject c=items.getJSONObject(i);
                String key="chat:"+c.getString("syncId");
                if(!pull.contains(key)){
                    if(incoming.containsKey(key))c.put("synced",true);
                    list.add(c);
                }
            }
        }
        for(String key:pull)if(key.startsWith("chat:")&&incoming.containsKey(key))
            list.add(importChat((JSONObject)incoming.get(key),chats.get(key.substring(5)),incoming));
        if(config.optBoolean("chats"))list.sort((a,b)->Long.compare(b.optLong("updated"),a.optLong("updated")));
        for(JSONObject c:list){
            if(!usable(c.optString("model"))){
                if(!c.optString("model").isEmpty()){
                    JSONObject prior=pick(c);
                    c.put("syncProvider",prior.getString("provider")).put("syncModel",prior.getString("model"));
                }
                String mapped=ref(pick(c.put("model","")),false);
                c.put("model",mapped.isEmpty()&&c.getJSONArray("messages").length()==0?preferred:mapped);
            }
            if(c.has("deletedAt"))trash.put(c);
            else{live.put(c);kept.add(c.getLong("id"));}
        }
        if(live.length()==0)live.put(new JSONObject().put("id",next()).put("syncId",UUID.randomUUID().toString())
            .put("title","Loopline").put("draft","").put("pic","").put("model",preferred).put("messages",new JSONArray()));
        if(!kept.contains(state.getLong("active")))state.put("active",live.getJSONObject(0).getLong("id"));
        state.put("chats",live).put("trash",trash);
        if(config.optBoolean("chats")||config.optBoolean("favorites")){
            Map<String,Object> merged=collect();
            if(config.optBoolean("chats"))for(String key:merged.keySet())
                if(key.startsWith("media:")&&!incoming.containsKey(key))throw new Dav.Failure("missing");
            for(Map.Entry<String,JSONObject> item:targets.entrySet())
                item.getValue().put("saved",stars.remove(item.getKey())!=null);
            state.put("looseStars",new JSONArray(stars.values()));
        }
    }
}
