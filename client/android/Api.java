package app.mori.mobile;

import java.io.*;
import java.net.*;
import java.util.HashSet;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.SSLException;
import org.json.*;

final class Api {
    interface Sink {void send(String type,String value);}
    private final Vault vault;
    private final String raw;
    private final Sink sink;
    private volatile boolean stopped;
    private volatile HttpURLConnection conn;
    Api(Vault vault,String raw,Sink sink){this.vault=vault;this.raw=raw;this.sink=sink;}
    void cancel(){stopped=true;HttpURLConnection c=conn;if(c!=null)c.disconnect();}
    private void fail(String s){if(!stopped)sink.send("error",s);}
    private void emit(JSONObject part){
        if(part==null)return;
        for(String field:new String[]{"reasoning_content","reasoning","thinking"}){
            if(part.opt(field) instanceof String&&!part.optString(field).isEmpty()){
                sink.send("reason",part.optString(field));
                break;
            }
        }
        if(part.opt("content") instanceof String)sink.send("delta",part.optString("content"));
    }
    private final JSONArray sources=new JSONArray();
    private final HashSet<String> urls=new HashSet<>();
    private void source(JSONObject entry) throws JSONException {
        if(entry==null||sources.length()>=60)return;
        String url=entry.optString("url",entry.optString("uri",""));
        if(url.length()>8192||!(url.startsWith("https://")||url.startsWith("http://"))||!urls.add(url))return;
        String title=entry.optString("title","");
        sources.put(new JSONObject().put("url",url).put("title",title.substring(0,Math.min(title.length(),256))));
    }
    private void citations(JSONArray array) throws JSONException {
        for(int i=0;array!=null&&i<array.length();i++)source(array.optJSONObject(i));
    }
    private static final class RateLimited extends JSONException {
        RateLimited(){super("rate_limit_exceeded");}
    }
    private boolean textReceived,summaryReceived;
    private final JSONArray consulted=new JSONArray();
    private void responseItem(JSONObject item) throws JSONException {
        if(item==null)return;
        if("web_search_call".equals(item.optString("type"))){
            counts.put("searchStarted",true);
            String status=item.optString("status");
            if("completed".equals(status))counts.put("searched",true);
            if("failed".equals(status))counts.put("searchError",true);
            JSONObject action=item.optJSONObject("action");
            JSONArray links=action==null?null:action.optJSONArray("sources");
            for(int i=0;links!=null&&i<links.length()&&consulted.length()<120;i++)
                consulted.put(links.opt(i));
        }
        JSONArray content=item.optJSONArray("content");
        for(int i=0;content!=null&&i<content.length();i++){
            JSONObject part=content.optJSONObject(i);
            if(part!=null)citations(part.optJSONArray("annotations"));
        }
    }
    private boolean response(JSONObject event,boolean sse) throws JSONException {
        String type=event.optString("type");
        if(type.equals("response.output_text.delta")||type.equals("response.refusal.delta")){
            textReceived=true;
            sink.send("delta",event.optString("delta"));
        }
        if(type.equals("response.reasoning_summary_text.delta")){
            summaryReceived=true;
            sink.send("reason",event.optString("delta"));
        }
        if(type.equals("response.output_text.annotation.added"))source(event.optJSONObject("annotation"));
        if(type.equals("response.output_item.done")||type.equals("response.output_item.added"))responseItem(event.optJSONObject("item"));
        if(type.equals("response.content_part.done")&&event.optJSONObject("part")!=null)
            citations(event.getJSONObject("part").optJSONArray("annotations"));
        if(type.equals("response.output_text.done"))citations(event.optJSONArray("annotations"));
        if(type.startsWith("response.web_search_call.")){
            counts.put("searchStarted",true);
            if(type.endsWith(".completed"))counts.put("searched",true);
            if(type.endsWith(".failed"))counts.put("searchError",true);
        }
        if(type.equals("response.failed")||type.equals("response.incomplete")||type.equals("error")){
            JSONObject result=event.optJSONObject("response");
            JSONObject err=result==null?event:result.optJSONObject("error");
            if(err!=null&&"rate_limit_exceeded".equals(err.optString("code")))throw new RateLimited();
            throw new JSONException("Response failed");
        }
        if(sse&&!type.equals("response.completed"))return false;
        JSONObject result=sse?event.getJSONObject("response"):event;
        if(!result.isNull("error")||!"completed".equals(result.optString("status","completed")))throw new JSONException("Response failed");
        JSONObject u=result.optJSONObject("usage");
        if(u!=null){
            counts.put("prompt_tokens",u.opt("input_tokens"));
            counts.put("completion_tokens",u.opt("output_tokens"));
            counts.put("total_tokens",u.opt("total_tokens"));
        }
        JSONArray output=result.optJSONArray("output");
        for(int i=0;output!=null&&i<output.length();i++){
            JSONObject item=output.getJSONObject(i);
            responseItem(item);
            if("reasoning".equals(item.optString("type"))){
                JSONArray summary=item.optJSONArray("summary");
                if(!summaryReceived)for(int j=0;summary!=null&&j<summary.length();j++)
                    sink.send("reason",summary.getJSONObject(j).optString("text"));
                continue;
            }
            JSONArray parts=item.optJSONArray("content");
            for(int j=0;parts!=null&&j<parts.length();j++){
                JSONObject part=parts.getJSONObject(j);
                if(!textReceived)sink.send("delta",part.optString("text",part.optString("refusal","")));
            }
        }
        return true;
    }
    private void anthropicPart(JSONObject block) throws JSONException {
        if(block==null)return;
        String kind=block.optString("type");
        source(block.optJSONObject("citation"));
        citations(block.optJSONArray("citations"));
        if("web_search_tool_result".equals(kind)){
            if(block.optJSONObject("content")!=null)counts.put("searchError",true);
            else citations(block.optJSONArray("content"));
        }
        if("text".equals(kind)||"text_delta".equals(kind))sink.send("delta",block.optString("text"));
        if("thinking".equals(kind)||"thinking_delta".equals(kind))sink.send("reason",block.optString("thinking"));
    }
    private final JSONObject counts=new JSONObject();
    private void usage(JSONObject obj) throws JSONException {
        JSONObject u=obj.optJSONObject(gemini?"usageMetadata":"usage");
        if(anthropic&&obj.optJSONObject("message")!=null)u=obj.getJSONObject("message").optJSONObject("usage");
        if(u==null)return;
        // Stream events are cumulative. Anthropic splits input and output over two events.
        String[] keys=gemini?new String[]{"promptTokenCount","totalTokenCount","candidatesTokenCount","thoughtsTokenCount"}:
            anthropic?new String[]{"input_tokens","output_tokens","cache_creation_input_tokens","cache_read_input_tokens"}:
            new String[]{"prompt_tokens","completion_tokens","total_tokens"};
        for(String key:keys){
            long n=u.optLong(key,-1);
            if(n>=0&&n<=Integer.MAX_VALUE)counts.put(key,n);
        }
    }
    private boolean receive(JSONObject obj,boolean sse) throws JSONException {
        if(responses)return response(obj,sse);
        usage(obj);
        if(anthropic){
            if(sse){
                anthropicPart(obj.optJSONObject("content_block"));
                anthropicPart(obj.optJSONObject("delta"));
                return "message_stop".equals(obj.optString("type"));
            }
            JSONArray blocks=obj.getJSONArray("content");
            for(int i=0;i<blocks.length();i++)anthropicPart(blocks.optJSONObject(i));
            return true;
        }
        if(gemini){
            JSONArray candidates=obj.optJSONArray("candidates");
            if(candidates==null||candidates.length()==0)return false;
            JSONObject candidate=candidates.getJSONObject(0);
            JSONObject metadata=candidate.optJSONObject("groundingMetadata");
            JSONArray chunks=metadata==null?null:metadata.optJSONArray("groundingChunks");
            for(int i=0;chunks!=null&&i<chunks.length();i++)source(chunks.getJSONObject(i).optJSONObject("web"));
            JSONObject content=candidate.optJSONObject("content");
            JSONArray parts=content==null?null:content.optJSONArray("parts");
            for(int i=0;parts!=null&&i<parts.length();i++){
                JSONObject part=parts.getJSONObject(i);
                if(part.opt("text") instanceof String)sink.send(part.optBoolean("thought")?"reason":"delta",part.getString("text"));
            }
            return !candidate.isNull("finishReason");
        }
        JSONArray choices=obj.optJSONArray("choices");
        if(choices==null||choices.length()==0)return false;
        JSONObject first=choices.getJSONObject(0);
        emit(first.optJSONObject(sse?"delta":"message"));
        return !first.isNull("finish_reason");
    }
    private boolean anthropic,gemini,responses;
    private String addModels(JSONObject page,JSONArray ids) throws Exception {
        JSONArray data=page.getJSONArray(gemini?"models":"data");
        for(int i=0;i<data.length();i++){
            JSONObject m=data.optJSONObject(i);
            if(m==null)continue;
            if(gemini){
                JSONArray methods=m.optJSONArray("supportedGenerationMethods");
                if(methods!=null){
                    boolean chat=false;
                    for(int j=0;j<methods.length();j++)if("generateContent".equals(methods.optString(j)))chat=true;
                    if(!chat)continue;
                }
            }
            String field=gemini?"name":"id";
            if(!(m.opt(field) instanceof String))continue;
            String model=m.getString(field).trim();
            if(gemini&&model.startsWith("models/"))model=model.substring(7);
            if(!model.isEmpty()){
                Object value=m.opt(gemini?"displayName":"display_name");
                if(!gemini&&(!(value instanceof String)||((String)value).trim().isEmpty()))value=m.opt("name");
                String name=value instanceof String?((String)value).trim():"";
                JSONObject entry=new JSONObject().put("id",model).put("name",name);
                for(String key:new String[]{"web_search","webSearch","supports_web_search","tools","modalities","input_modalities","output_modalities","architecture","inputTokenLimit","context_length","context_window","max_input_tokens","capabilities","reasoning_effort","supported_reasoning_efforts",
                        "reasoning_efforts","reasoning_effort_levels","supported_reasoning_levels",
                        "supportedThinkingLevels","thinkingLevels","thinking","supported_parameters","supportedReasoningEfforts"}){
                    if(!m.isNull(key))entry.put(key,m.get(key));
                }
                ids.put(entry);
            }
        }
        if(anthropic&&page.optBoolean("has_more"))return "?after_id="+URLEncoder.encode(page.getString("last_id"),"UTF-8");
        if(gemini&&!page.isNull("nextPageToken")&&!page.getString("nextPageToken").isEmpty())
            return "?pageToken="+URLEncoder.encode(page.getString("nextPageToken"),"UTF-8");
        return "";
    }
    void run(){
        try{
            JSONObject req=new JSONObject(raw);
            boolean chat=req.has("body");
            String protocol=req.optString("protocol","openai");
            responses="openai".equals(protocol)&&req.optBoolean("responses");
            anthropic="anthropic".equals(protocol);
            gemini="gemini".equals(protocol);
            if(!anthropic&&!gemini&&!responses&&!"openai".equals(protocol)){fail("不支持此接口协议");return;}
            String endpoint=req.getString("url");
            URI uri=new URI(endpoint);
            boolean local=Build.TEST && "http".equals(uri.getScheme()) && "127.0.0.1".equals(uri.getHost());
            if((!"https".equals(uri.getScheme())&&!local)||uri.getHost()==null||uri.getUserInfo()!=null||
              uri.getQuery()!=null||uri.getFragment()!=null){fail("请使用 HTTPS 接口地址");return;}
            String token=req.optString("token","");
            if(token.isEmpty())token=vault.token(req.getString("id"),endpoint);
            if(token.isEmpty()||token.contains("\r")||token.contains("\n")){fail("请检查 API 密钥");return;}
            String path=chat?(anthropic?"/messages":responses?"/responses":"/chat/completions"):"/models";
            if(gemini&&chat){
                String model=req.getString("model");
                if(!model.matches("[A-Za-z0-9_][A-Za-z0-9_.-]*")){fail("无效的 Gemini 模型名称");return;}
                path="/models/"+model+":streamGenerateContent?alt=sse";
            }
            JSONArray ids=new JSONArray();
            String cursor="";
            java.util.HashSet<String> pages=new java.util.HashSet<>();
            do{
                if(!pages.add(cursor)||pages.size()>100){fail("模型分页异常");return;}
                conn=(HttpURLConnection)new URL(endpoint+path+cursor).openConnection();
                if(stopped)return;
                conn.setUseCaches(false);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(chat?150000:25000);
                conn.setInstanceFollowRedirects(false);
                if(anthropic){
                    conn.setRequestProperty("x-api-key",token);
                    conn.setRequestProperty("anthropic-version","2023-06-01");
                }else if(gemini)conn.setRequestProperty("x-goog-api-key",token);
                else conn.setRequestProperty("Authorization","Bearer "+token);
                conn.setRequestProperty("Accept",chat?"text/event-stream, application/json":"application/json");
                if(chat){
                    byte[] bytes=req.getJSONObject("body").toString().getBytes(StandardCharsets.UTF_8);
                    conn.setRequestMethod("POST");
                    conn.setDoOutput(true);
                    conn.setRequestProperty("Content-Type","application/json; charset=UTF-8");
                    conn.setFixedLengthStreamingMode(bytes.length);
                    try(OutputStream stream=conn.getOutputStream()){stream.write(bytes);}
                }
                int status=conn.getResponseCode();
                if(status<200||status>299){
                    String hint="服务商请求失败";
                    if(status==401||status==403)hint="请检查密钥和模型权限";
                    if(status==404)hint="请检查 API 地址和版本路径";
                    if(status==429)hint="请求受限，请稍后重试或检查额度";
                    if(status==400||status==422)hint=chat?"请检查思考档位或尝试纯文字":"请检查接口地址";
                    if(chat&&(status==400||status==404||status==422)&&(req.getJSONObject("body").has("tools")||req.optBoolean("files")))
                        hint="请确认当前接口与模型支持所选文件或联网工具";
                    if(chat&&responses&&req.getJSONObject("body").has("tools")&&(status==404||status==405||status==501||
                        (!req.optBoolean("files")&&(status==400||status==422))))
                        hint="当前接口可能不支持 Responses 联网，请关闭联网搜索后重试";
                    if(chat&&responses&&!req.getJSONObject("body").has("tools")&&(status==404||status==405||status==501))
                        hint="请检查 API 地址，并确认服务商支持 /responses";
                    fail(hint+" ("+status+")");
                    return;
                }
                try(BufferedReader r=new BufferedReader(new InputStreamReader(conn.getInputStream(),StandardCharsets.UTF_8))){
                    String line;
                    StringBuilder json=new StringBuilder();
                    boolean sse=false,finished=false;
                    int total=0;
                    while(!stopped&&(line=r.readLine())!=null){
                        total+=line.length();
                        if(total>12000000){fail("服务商响应过大");return;}
                        if(chat&&line.startsWith("data:")){
                            sse=true;
                            String chunk=line.substring(5).trim();
                            if("[DONE]".equals(chunk)){finished=true;break;}
                            if(chunk.isEmpty())continue;
                            JSONObject obj=new JSONObject(chunk);
                            if(!obj.isNull("error")){fail("服务商中断了回复");return;}
                            finished|=receive(obj,true);
                            if(responses&&finished)break;
                        }else if(!sse&&!line.startsWith(":")&&!line.startsWith("event:"))json.append(line).append('\n');
                    }
                    if(stopped)return;
                    if(!chat){
                        cursor=addModels(new JSONObject(json.toString()),ids);
                        if(!req.optBoolean("probe")&&!cursor.isEmpty())continue;
                        sink.send("done",ids.toString());
                        return;
                    }
                    if(!sse){
                        JSONObject obj=new JSONObject(json.toString());
                        if(!obj.isNull("error")){fail("服务商返回错误");return;}
                        receive(obj,false);
                    }else if(!finished){fail("连接提前结束");return;}
                    if(responses)citations(consulted);
                    if(sources.length()>0)counts.put("sources",sources);
                    sink.send("done",counts.toString());
                    return;
                }finally{conn.disconnect();}
            }while(!stopped);
        }catch(SSLException e){fail("无法验证 HTTPS 连接");}
        catch(SocketTimeoutException e){fail("请求超时，请重试");}
        catch(RateLimited e){fail("请求受限，请稍后重试或检查额度");}
        catch(JSONException e){fail("响应格式与接口不兼容");}
        catch(Exception e){fail("无法连接，请检查网络、地址与密钥");}
        finally{if(conn!=null)conn.disconnect();}
    }
}
