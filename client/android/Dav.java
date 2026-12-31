package app.mori.mobile;

import java.io.*;
import java.net.*;
import java.util.*;
import java.security.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import org.json.*;
import static java.nio.charset.StandardCharsets.UTF_8;

// WebDAV v1. A conditional head PUT is the only operation that publishes a revision.
final class Dav {
    static class Failure extends IOException {Failure(String code){super(code);}}
    static final String HEAD="loopline-v1.bin";
    static final int LIMIT=32*1024*1024;
    private final SecureRandom random=new SecureRandom();
    private final JSONObject config;
    private String root;
    private final boolean nutstore;
    private final String nutstorePath;
    private final String auth;
    private String etag;
    private SecretKey key;

    static String hash(byte[] bytes) throws Exception {
        byte[] digest=MessageDigest.getInstance("SHA-256").digest(bytes);
        StringBuilder out=new StringBuilder();
        for(byte b:digest)out.append(Integer.toHexString(256+(b&255)).substring(1));
        return out.toString();
    }
    static String hash(String s) throws Exception {return hash(s.getBytes(UTF_8));}
    static Set<String> keys(JSONObject obj){
        TreeSet<String> keys=new TreeSet<>();
        for(Iterator<String> it=obj.keys();it.hasNext();)keys.add(it.next());
        return keys;
    }
    // Match serde_json's sorted object keys and unescaped slashes.
    static String json(Object obj) throws Exception {
        if(obj instanceof JSONObject){
            JSONObject o=(JSONObject)obj;
            StringJoiner s=new StringJoiner(",","{","}");
            for(String k:keys(o))s.add(json(k)+":"+json(o.get(k)));
            return s.toString();
        }
        if(obj instanceof JSONArray){
            JSONArray a=(JSONArray)obj;
            StringJoiner s=new StringJoiner(",","[","]");
            for(int i=0;i<a.length();i++)s.add(json(a.get(i)));
            return s.toString();
        }
        return obj instanceof String?JSONObject.quote((String)obj).replace("\\/","/"):String.valueOf(obj);
    }
    static void checkAddress(String value,boolean loopback) throws Failure {
        try{
            URI u=new URI(value);
            if(u.getHost()!=null&&u.getRawUserInfo()==null&&u.getRawQuery()==null&&u.getRawFragment()==null&&
                ("https".equals(u.getScheme())||(loopback&&"http".equals(u.getScheme())&&
                Arrays.asList("127.0.0.1","localhost","[::1]").contains(u.getHost()))))return;
        }catch(Exception ignored){}
        throw new Failure("url");
    }
    static JSONObject info(Vault vault) throws Exception {
        JSONObject o=vault.syncRead("config");
        o.remove("password");o.remove("secret");o.put("recovery",vault.hasRecovery());
        return o;
    }
    Dav(Vault vault,JSONObject c) throws Exception {
        config=c;
        config.remove("recovery");
        String url=c.getString("url").trim();
        checkAddress(url,Build.TEST);
        root=url.endsWith("/")?url:url+"/";
        URI endpoint=new URI(root);
        boolean local=Build.TEST&&"127.0.0.1".equals(endpoint.getHost())&&endpoint.getRawPath().startsWith("/nutstore/");
        nutstore=local||"dav.jianguoyun.com".equalsIgnoreCase(endpoint.getHost());
        nutstorePath=local?"/nutstore/":"/dav/";
        config.put("url",root);
        JSONObject old=vault.syncRead("config");
        String user=c.getString("user");
        if(root.equals(old.optString("url"))&&user.equals(old.optString("user")))
            for(String k:new String[]{"password","secret"})if(c.optString(k).isEmpty())c.put(k,old.optString(k));
        String secret=c.getString("secret"),password=c.getString("password");
        if(secret.codePointCount(0,secret.length())<8||secret.equals(password))throw new Failure("secret");
        if(!c.optBoolean("chats")&&!c.optBoolean("providers")&&!c.optBoolean("favorites")&&!c.optBoolean("settings"))
            throw new Failure("selection");
        auth="Basic "+Base64.getEncoder().encodeToString((user+":"+password).getBytes(UTF_8));
    }
    private boolean managed(String path) throws Exception {
        return nutstore&&new URI(root).getRawPath().equals(nutstorePath+path);
    }
    private void checkTag() throws Failure {
        if(etag==null||etag.isEmpty())throw new Failure("noTag");
        if(etag.startsWith("W/"))throw new Failure("weakTag");
        if(etag.matches("\"[!#-~]+\"")||(nutstore&&etag.matches("[a-zA-Z0-9._-]+")))return;
        throw new Failure("etag");
    }
    private void publish(byte[] previous,byte[] body) throws Exception {
        String expected=etag;
        try{transfer("PUT",HEAD,body);}
        catch(Failure failure){
            if(!"precondition".equals(failure.getMessage())||previous==null||!nutstore||
                expected==null||!expected.matches("\"[a-zA-Z0-9._-]+\""))throw failure;
            // Some Nutstore endpoints only accept the bare value in If-Match.
            byte[] latest=transfer("GET",HEAD,null);
            if(!expected.equals(etag)||!Arrays.equals(previous,latest))throw new Failure("changed");
            etag=expected.substring(1,expected.length()-1);
            transfer("PUT",HEAD,body);
        }
    }
    private byte[] transfer(String method,String file,byte[] payload) throws Exception {
        HttpURLConnection h=(HttpURLConnection)new URL(root+file).openConnection();
        try{
            h.setInstanceFollowRedirects(false);
            h.setUseCaches(false);
            h.setConnectTimeout(12000);h.setReadTimeout(75000);
            h.setRequestMethod(method);
            h.setRequestProperty("Authorization",auth);
            h.setRequestProperty("Cache-Control","no-cache");
            h.setRequestProperty("Accept-Encoding","identity");
            if(payload!=null){
                if(file.equals(HEAD)&&etag!=null)h.setRequestProperty("If-Match",etag);
                else h.setRequestProperty("If-None-Match","*");
                h.setRequestProperty("Content-Type","application/octet-stream");
                h.setDoOutput(true);
                h.setFixedLengthStreamingMode(payload.length);
                try(OutputStream out=h.getOutputStream()){out.write(payload);}
            }
            int code=h.getResponseCode();
            if(code==401||code==403)throw new Failure("auth");
            if("MKCOL".equals(method)){
                if(code==200||code==201||code==204||code==405)return null;
                throw new Failure("create");
            }
            if("PUT".equals(method)&&(code==404||code==409))throw new Failure("folder");
            if(file.equals(HEAD)&&"GET".equals(method)&&(code==404||
                    (code==409&&(managed("")||managed("Loopline/"))))){
                etag=null;
                return null;
            }
            if(code==412)throw new Failure("precondition");
            if(code==423)throw new Failure("locked");
            if(code==404)throw new Failure("missing");
            if(!"GET".equals(method)&&(code==201||code==204||code==200))return null;
            if(code!=200)throw new Failure("http"+code);
            if(file.equals(HEAD))etag=Objects.toString(h.getHeaderField("ETag"),"").trim();
            try(InputStream in=h.getInputStream()){
                ByteArrayOutputStream data=new ByteArrayOutputStream();
                byte[] buf=new byte[16384];
                for(int n;(n=in.read(buf))!=-1;){
                    if(data.size()+n>LIMIT)throw new Failure("size");
                    data.write(buf,0,n);
                }
                return data.toByteArray();
            }
        }finally{h.disconnect();}
    }
    // Android HttpURLConnection rejects MKCOL on some releases. This fallback
    // is limited to the fixed Nutstore collection and never follows redirects.
    private void createNutstoreFolder() throws Exception {
        URI uri=new URI(root);
        boolean test=Build.TEST&&"127.0.0.1".equals(uri.getHost())&&"/nutstore/Loopline/".equals(uri.getRawPath());
        if(!test&&!"https://dav.jianguoyun.com/dav/Loopline/".equalsIgnoreCase(root))throw new Failure("create");
        int port=test?uri.getPort():443;
        try(Socket connection=test?new Socket():javax.net.ssl.SSLSocketFactory.getDefault().createSocket()){
            connection.setSoTimeout(15000);
            connection.connect(new InetSocketAddress(uri.getHost(),port),12000);
            if(!test){
                javax.net.ssl.SSLSocket socket=(javax.net.ssl.SSLSocket)connection;
                javax.net.ssl.SSLParameters params=socket.getSSLParameters();
                params.setEndpointIdentificationAlgorithm("HTTPS");
                params.setServerNames(Collections.singletonList(new javax.net.ssl.SNIHostName(uri.getHost())));
                socket.setSSLParameters(params);
                socket.startHandshake();
                if(!javax.net.ssl.HttpsURLConnection.getDefaultHostnameVerifier().verify(uri.getHost(),socket.getSession()))
                    throw new Failure("create");
            }
            String request="MKCOL "+uri.getRawPath()+" HTTP/1.1\r\nHost: "+uri.getRawAuthority()+
                "\r\nAuthorization: "+auth+"\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
            OutputStream out=connection.getOutputStream();
            out.write(request.getBytes(java.nio.charset.StandardCharsets.US_ASCII));
            out.flush();
            BufferedReader in=new BufferedReader(new InputStreamReader(connection.getInputStream(),UTF_8));
            String status=in.readLine();
            if(status==null||!status.matches("HTTP/1[.][01] (200|201|204|405)( .*)?"))throw new Failure("create");
        }
    }
    private byte[] seal(String id,byte[] data,byte[] prefix) throws Exception {
        if(data.length>LIMIT-64)throw new Failure("size");
        byte[] iv=new byte[12];random.nextBytes(iv);
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,key,new GCMParameterSpec(128,iv));
        cipher.updateAAD(id.getBytes(UTF_8));
        byte[] buf=Arrays.copyOf(prefix,prefix.length+28+data.length);
        System.arraycopy(iv,0,buf,prefix.length,12);
        cipher.doFinal(data,0,data.length,buf,prefix.length+12);
        return buf;
    }
    private byte[] open(String id,byte[] data,int offset) throws Exception {
        if(data.length<offset+28)throw new Failure("decrypt");
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,key,new GCMParameterSpec(128,data,offset,12));
        cipher.updateAAD(id.getBytes(UTF_8));
        try{return cipher.doFinal(data,offset+12,data.length-offset-12);}
        catch(GeneralSecurityException e){throw new Failure("decrypt");}
    }
    private static String file(String id) throws Exception {return "ll-"+UUID.fromString(id)+".bin";}
    private boolean enabled(String id){
        if(id.startsWith("chat:")||id.startsWith("media:"))return config.optBoolean("chats");
        if(id.startsWith("favorite:"))return config.optBoolean("favorites");
        if(id.startsWith("provider:"))return config.optBoolean("providers");
        if(id.startsWith("credential:"))return config.optBoolean("providers")&&config.optBoolean("apiKeys");
        return config.optBoolean("settings")&&DavData.PREFS.containsKey(id);
    }
    private Object download(String id,JSONObject rev) throws Exception {
        byte[] plain=open(id,transfer("GET",file(rev.getString("file")),null),0);
        if(!hash(plain).equals(rev.getString("hash")))throw new Failure("decrypt");
        Object obj=new JSONTokener(new String(plain,UTF_8)).nextValue();
        if(id.startsWith("setting:")?!(obj instanceof String):!(obj instanceof JSONObject))throw new Failure("format");
        if(obj instanceof JSONObject){
            JSONObject record=(JSONObject)obj;
            if(id.startsWith("media:"))record=record.getJSONObject("info");
            if(!record.getString("id").equals(id.substring(id.indexOf(':')+1)))throw new Failure("format");
        }
        return obj;
    }
    JSONObject run(Vault vault,String choice) throws Exception {
        long version=vault.revision();
        String slot=hash(root+"\n"+config.getString("user"));
        JSONObject cursor=vault.syncRead(slot);
        byte[] head=transfer("GET",HEAD,null),salt=new byte[16];
        if(head==null&&!cursor.has("salt")&&managed("")){
            root+="Loopline/";
            slot=hash(root+"\n"+config.getString("user"));
            cursor=vault.syncRead(slot);
            head=transfer("GET",HEAD,null);
        }
        if(head==null&&!cursor.has("salt")&&managed("Loopline/")){
            try{transfer("MKCOL","",null);}
            catch(ProtocolException unsupported){createNutstoreFolder();}
            // Another device may have initialized the folder while we were creating it.
            head=transfer("GET",HEAD,null);
        }
        if(head==null)random.nextBytes(salt);
        else if(head.length<44)throw new Failure("decrypt");
        else System.arraycopy(head,0,salt,0,16);
        if(cursor.has("salt")&&!hash(salt).equals(cursor.getString("salt")))throw new Failure("replaced");
        cursor.put("salt",hash(salt));
        char[] pass=config.getString("secret").toCharArray();
        try{key=Archive.derive(pass,salt);}finally{Arrays.fill(pass,'\0');}
        JSONObject index=head==null?new JSONObject().put("version",1).put("entries",new JSONObject()):
            new JSONObject(new String(open(HEAD,head,16),UTF_8));
        if(index.getInt("version")!=1)throw new Failure("format");
        JSONObject entries=index.getJSONObject("entries");
        JSONObject previous=cursor.optJSONObject("previous");
        if(previous==null)previous=new JSONObject();
        DavData data=new DavData(vault.snapshot(false),config);
        Map<String,Object> rows=data.collect();
        Map<String,String> fingerprints=new HashMap<>();
        Set<String> all=keys(entries),push=new TreeSet<>(),pull=new TreeSet<>();
        all.addAll(rows.keySet());all.addAll(keys(previous));
        JSONObject conflicts=new JSONObject();
        for(String id:all){
            if(!enabled(id))continue;
            JSONObject base=previous.optJSONObject(id),entry=entries.optJSONObject(id);
            if(entry==null&&base!=null&&!base.optString("remote").isEmpty())throw new Failure("missing");
            String before=base==null?"":base.getString("remote");
            String remote=entry==null?"":entry.getString("hash");
            String local=rows.containsKey(id)?hash(json(rows.get(id))):"";
            fingerprints.put(id,local);
            // A platform can represent only part of a record. Compare to its own last projection.
            if(base!=null&&base.getString("local").equals(local))local=before;
            if(local.equals(remote))continue;
            if(local.equals(before))pull.add(id);
            else if(remote.equals(before)&&!(base==null&&entry!=null&&remote.isEmpty()))push.add(id);
            else conflicts.put(id,new JSONArray().put(local).put(remote));
        }
        boolean review=choice.startsWith("ui:")||choice.startsWith("auto:");
        Map<String,Object> legacy=new HashMap<>();
        if(review){
            Set<String> checks=new TreeSet<>(pull);
            checks.addAll(keys(conflicts));
            for(String id:checks){
                JSONObject rev=entries.optJSONObject(id);
                if(!id.startsWith("chat:")||rev==null||rev.has("trashed")||rev.optString("hash").isEmpty())continue;
                JSONObject row=(JSONObject)download(id,rev);
                legacy.put(id,row);
                rev.put("trashed",row.optLong("deletedAt")>0);
            }
        }
        int deletions=0;
        for(String k:push)if(!rows.containsKey(k)||rows.get(k) instanceof JSONObject&&((JSONObject)rows.get(k)).optLong("deletedAt")>0)deletions++;
        for(String k:pull)if(entries.getJSONObject(k).getString("hash").isEmpty()||entries.getJSONObject(k).optBoolean("trashed"))deletions++;
        if(conflicts.length()>0||review&&(deletions>0||previous.length()==0&&(!push.isEmpty()||!pull.isEmpty()))){
            String token=hash(slot+json(entries)+json(conflicts)+json(new JSONObject(rows))+push+pull);
            String[] parts=choice.split(":",-1);
            boolean approved=parts.length==3&&parts[1].equals(token)&&parts[2].length()==conflicts.length()&&parts[2].matches("[lr]*");
            if(choice.equals("local:"+token))push.addAll(keys(conflicts));
            else if(choice.equals("remote:"+token))pull.addAll(keys(conflicts));
            else{
                JSONArray items=new JSONArray();
                for(String id:keys(conflicts)){
                    if(approved){(parts[2].charAt(items.length())=='l'?push:pull).add(id);}
                    JSONObject row=rows.get(id) instanceof JSONObject?(JSONObject)rows.get(id):new JSONObject();
                    JSONArray pair=conflicts.getJSONArray(id);
                    items.put(new JSONObject().put("label",row.optString("title",row.optString("name",id)))
                        .put("localDeleted",pair.getString(0).isEmpty()||row.optLong("deletedAt")>0).put("remoteDeleted",pair.getString(1).isEmpty()||entries.getJSONObject(id).optBoolean("trashed")));
                }
                if(!approved)return new JSONObject().put("review",true).put("token",token).put("conflicts",conflicts.length())
                    .put("items",items).put("pushed",push.size()).put("pulled",pull.size()).put("deleted",deletions);
            }
        }
        if(!push.isEmpty()&&head!=null)checkTag();
        for(String id:pull){
            JSONObject rev=entries.getJSONObject(id);
            if(rev.getString("hash").isEmpty()){rows.remove(id);continue;}
            rows.put(id,legacy.containsKey(id)?legacy.get(id):download(id,rev));
        }
        if(!pull.isEmpty())data.merge(rows,pull);
        if(version!=vault.revision())throw new Failure("changed");

        List<String> obsolete=new ArrayList<>();
        for(String id:push){
            JSONObject old=entries.optJSONObject(id);
            if(old!=null&&!old.getString("file").isEmpty())obsolete.add(file(old.getString("file")));
            String uuid="",digest="";
            if(rows.containsKey(id)){
                byte[] plain=json(rows.get(id)).getBytes(UTF_8);
                digest=hash(plain);uuid=UUID.randomUUID().toString();
                transfer("PUT",file(uuid),seal(id,plain,new byte[0]));
            }
            entries.put(id,new JSONObject().put("file",uuid).put("hash",digest)
                .put("trashed",rows.get(id) instanceof JSONObject&&((JSONObject)rows.get(id)).optLong("deletedAt")>0));
        }
        Map<String,Object> projected=pull.isEmpty()?rows:data.collect();
        for(String id:all)if(enabled(id)){
            String local=pull.isEmpty()?fingerprints.get(id):projected.containsKey(id)?hash(json(projected.get(id))):"";
            previous.put(id,new JSONObject().put("remote",entries.getJSONObject(id).getString("hash")).put("local",local));
        }
        if(version!=vault.revision())throw new Failure("changed");
        if(head==null||!push.isEmpty())publish(head,seal(HEAD,index.toString().getBytes(UTF_8),salt));
        config.put("last",System.currentTimeMillis());
        vault.commitSync(version,pull.isEmpty()?null:data.state,data.credentials,slot,cursor.put("previous",previous),config);
        if(!obsolete.isEmpty())new Thread(()->{
            for(String f:obsolete)try{transfer("DELETE",f,null);}catch(Exception ignored){}
        },"Loopline-sync-cleanup").start();
        return new JSONObject().put("pulled",pull.size()).put("pushed",push.size());
    }
}
