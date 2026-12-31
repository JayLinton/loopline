package app.mori.mobile;

import java.io.IOException;
import java.util.*;
import org.json.*;

// Translate only after Archive has authenticated the entire desktop archive.
// Never expose keys to the WebView. Imported origins stay untrusted for history sharing.
final class DesktopImport {
    private final JSONArray providers=new JSONArray(),chats=new JSONArray(),trash=new JSONArray();
    private final JSONObject credentials=new JSONObject();
    private final Map<String,Integer> ids=new HashMap<>();
    private final Map<String,JSONObject> media=new HashMap<>();
    private int uid=0;
    static JSONObject providerForSync(JSONObject source) throws Exception {
        DesktopImport reader=new DesktopImport();
        reader.provider(source);
        return reader.providers.getJSONObject(0);
    }
    private void provider(JSONObject source) throws Exception {
        String id=source.getString("id"),base=source.getString("base");
        if(ids.containsKey(id))throw new IOException();
        int index=providers.length();ids.put(id,index);
        JSONObject p=new JSONObject().put("label",source.getString("name")).put("endpoint",base)
            .put("protocol",source.getString("protocol")).put("responses",source.optBoolean("responses"));
        String token=source.optString("key","");
        if(!token.isEmpty()&&base.startsWith("https://")){
            credentials.put(String.valueOf(index),new JSONObject().put("id",String.valueOf(index)).put("url",base).put("token",token));
        }else p.put("off",true);
        JSONArray models=source.getJSONArray("models"),selected=new JSONArray();
        JSONObject details=source.optJSONObject("details");
        for(String field:new String[]{"aliases","names","efforts","customEfforts","media","customMedia","limits","search","customSearch"})p.put(field,new JSONObject());
        for(int j=0;j<models.length();j++){
            String k=String.valueOf(j);
            selected.put(j);
            JSONObject detail=details==null?null:details.optJSONObject(models.getString(j));
            if(detail==null)continue;
            for(String domain:new String[]{"reported","custom"}){
                boolean custom=domain.equals("custom");
                JSONObject d=detail.optJSONObject(domain);
                if(d==null)continue;
                if(!d.isNull("name"))p.getJSONObject(custom?"aliases":"names").put(k,d.getString("name"));
                if(!d.isNull("search"))p.getJSONObject(custom?"customSearch":"search").put(k,d.getBoolean("search"));
                if(!d.isNull("limit"))p.getJSONObject("limits").put(k,d.getLong("limit"));
                JSONObject modes=new JSONObject();
                for(String field:new String[]{"input","output"}){
                    JSONArray values=d.optJSONArray(field);
                    if(values==null)continue;
                    JSONArray supported=new JSONArray();
                    for(int a=0;a<values.length();a++){
                        String v=values.getString(a).replaceAll("^(pdf|file)$","document");
                        if(v.matches("text|image|document|audio|video|3d|embedding|score"))supported.put(v);
                    }
                    modes.put(field,supported);
                }
                if(modes.length()>0)p.getJSONObject(custom?"customMedia":"media").put(k,modes);
                JSONArray steps=d.optJSONArray("steps");
                if(steps!=null){
                    JSONArray mapped=new JSONArray();
                    for(int a=0;a<steps.length();a++){
                        String v=steps.getString(a).replaceAll("^(none|disabled)$","off").replaceAll("^extra$","xhigh");
                        if(v.matches("off|minimal|low|medium|high|xhigh|max"))mapped.put(v);
                    }
                    p.getJSONObject(custom?"customEfforts":"efforts").put(k,mapped);
                }
            }
        }
        p.put("models",models).put("selected",selected).put("available",new JSONArray(selected.toString()));
        providers.put(p);
    }
    private String model(JSONObject source,boolean historical) throws Exception {
        String id=source.getString("provider"),model=source.getString("model");
        Integer index=ids.get(id);
        if(index==null){
            if(!historical)return "";
            index=providers.length();ids.put(id,index);
            providers.put(new JSONObject().put("off",true).put("removed",true).put("label","Archived")
                .put("endpoint","").put("protocol","openai").put("selected",new JSONArray())
                .put("available",new JSONArray()).put("models",new JSONArray()));
        }
        JSONObject p=providers.getJSONObject(index);
        JSONArray models=p.getJSONArray("models");
        for(int k=0;k<models.length();k++)if(models.getString(k).equals(model))return index+"."+k;
        if(!historical)return "";
        models.put(model);
        return index+"."+(models.length()-1);
    }
    private JSONObject answer(JSONObject a) throws Exception {
        JSONObject out=new JSONObject().put("role","ai").put("model",model(a,true)).put("origin","")
            .put("text",a.getString("text")).put("reason",a.optString("thought","")).put("saved",a.optBoolean("saved"));
        if(!a.isNull("error"))out.put("error",a.getString("error"));
        if(!a.isNull("tokens"))out.put("outputTokens",a.getLong("tokens"));
        return out;
    }
    private void attach(JSONObject item,JSONObject ref) throws Exception {
        JSONObject file=media.get(ref.getString("id"));
        if(file==null)throw new IOException();
        JSONObject info=file.getJSONObject("info");
        String type=info.getString("mime");
        if("application/pdf".equals(type)){
            item.put("file",new JSONObject(info.toString()).put("data",file.getString("data")));
        }else if(type.matches("image/(jpeg|webp|png)")){
            item.put("pic","data:"+type+";base64,"+file.getString("data"));
        }else throw new IOException();
    }
    static JSONObject convert(JSONObject src) throws Exception{return new DesktopImport().translate(src);}
    private JSONObject translate(JSONObject src) throws Exception {
        JSONArray list=src.getJSONArray("providers"),files=src.getJSONArray("media"),all=src.getJSONArray("chats");
        for(int i=0;i<list.length();i++)provider(list.getJSONObject(i));
        for(int i=0;i<files.length();i++){
            JSONObject f=files.getJSONObject(i);
            media.put(f.getJSONObject("info").getString("id"),f);
        }
        for(int i=0;i<all.length();i++){
            JSONObject c=all.getJSONObject(i);
            JSONArray turns=c.getJSONArray("turns"),messages=new JSONArray();
            JSONObject out=new JSONObject().put("id",++uid).put("model",model(c,false))
                .put("title",c.getString("title")).put("draft",c.optString("draft","")).put("pic","")
                .put("pinned",c.optBoolean("pin")).put("updated",c.optLong("updated")).put("messages",messages);
            for(int j=0;j<turns.length();j++){
                if(c.optInt("contextFrom",0)==j)out.put("start",messages.length());
                JSONObject t=turns.getJSONObject(j);
                JSONArray refs=t.optJSONArray("files"),answers=t.getJSONArray("answers");
                int n=refs==null?0:refs.length();
                for(int r=0;r<Math.max(1,n);r++){
                    JSONObject m=new JSONObject().put("role","me").put("origin","").put("text",r+1>=n?t.getString("prompt"):"");
                    if(n>0)attach(m,refs.getJSONObject(r));
                    messages.put(m);
                }
                int ix=t.getInt("index");
                JSONObject current=answer(answers.getJSONObject(ix));
                if(answers.length()>1){
                    JSONArray alt=new JSONArray();
                    for(int k=0;k<answers.length();k++)if(k!=ix)alt.put(answer(answers.getJSONObject(k)));
                    current.put("alternatives",alt).put("version",ix);
                }
                messages.put(current);
            }
            if(c.optInt("contextFrom",0)==turns.length())out.put("start",messages.length());
            JSONArray draft=c.optJSONArray("draftFiles");
            if(draft!=null&&draft.length()>0)attach(out,draft.getJSONObject(0));
            boolean deleted=c.optLong("deletedAt")>0;
            if(deleted)out.put("deletedAt",c.getLong("deletedAt"));
            JSONArray bucket=deleted?trash:chats;
            bucket.put(out);
            // Android has one draft slot per conversation. Keep additional files as separate drafts.
            for(int j=1;draft!=null&&j<draft.length();j++){
                JSONObject extra=new JSONObject().put("id",++uid).put("model",out.getString("model"))
                    .put("title",out.getString("title")+" · "+(j+1)+"/"+draft.length())
                    .put("draft","").put("pic","").put("updated",out.getLong("updated")).put("messages",new JSONArray());
                attach(extra,draft.getJSONObject(j));
                if(deleted)extra.put("deletedAt",c.getLong("deletedAt"));
                bucket.put(extra);
            }
        }
        String first="";
        for(int i=0;i<providers.length();i++){
            JSONObject p=providers.getJSONObject(i);
            if(!p.optBoolean("off")&&p.getJSONArray("selected").length()>0){first=i+".0";break;}
        }
        if(chats.length()==0)chats.put(new JSONObject().put("id",++uid).put("title","Loopline").put("messages",new JSONArray()).put("draft","").put("pic","").put("model",first));
        JSONObject state=new JSONObject().put("providers",providers).put("chats",chats).put("trash",trash).put("uid",uid)
            .put("active",chats.getJSONObject(0).getLong("id")).put("preferred",first).put("theme","auto")
            .put("font",16).put("showTools",true).put("enterSend",true).put("levels",new JSONArray());
        return new JSONObject().put("state",state.toString()).put("partial",true).put("credentials",credentials);
    }
}
