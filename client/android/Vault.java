package app.mori.mobile;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

final class Vault {
    private static final String ALIAS = "mori.private.v1";
    private final AtomicFile file;
    private final SecretKey key;
    private JSONObject credentials;
    private String state;
    Vault(File dir) throws Exception {
        file = new AtomicFile(new File(dir,"mori.bin"));
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if(!store.containsAlias(ALIAS)){
            KeyGenerator gen=KeyGenerator.getInstance("AES","AndroidKeyStore");
            gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                .setKeySize(256).setBlockModes("GCM").setEncryptionPaddings("NoPadding").build());
            gen.generateKey();
        }
        key=(SecretKey)store.getKey(ALIAS,null);
        if(file.getBaseFile().exists()){
            byte[] bytes=file.readFully();
            Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE,key,new GCMParameterSpec(128,bytes,0,12));
            JSONObject obj=new JSONObject(new String(c.doFinal(bytes,12,bytes.length-12),StandardCharsets.UTF_8));
            state=obj.getString("state");
            credentials=obj.getJSONObject("credentials");
        }else{
            credentials=new JSONObject();
            state="";
        }
    }
    synchronized String load(){return state;}
    synchronized String token(String id,String endpoint) throws Exception {
        JSONObject entry=credentials.optJSONObject(id);
        if(entry==null || !entry.getString("url").equals(endpoint))throw new IOException("endpoint changed");
        return entry.getString("token");
    }
    synchronized void write(String next,String change) throws Exception {
        JSONObject copy=new JSONObject(credentials.toString());
        if(!change.isEmpty()){
            JSONObject entry=new JSONObject(change);
            String id=entry.getString("id");
            if(entry.optBoolean("remove"))copy.remove(id);
            else copy.put(id,entry);
        }
        replace(next,copy);
    }
    synchronized JSONObject snapshot() throws Exception {
        return new JSONObject().put("state",state).put("credentials",new JSONObject(credentials.toString()));
    }
    synchronized void replace(String next,JSONObject copy) throws Exception {
        String payload=new JSONObject().put("state",next).put("credentials",copy).toString();
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE,key);
        byte[] data=c.doFinal(payload.getBytes(StandardCharsets.UTF_8));
        FileOutputStream out=file.startWrite();
        try{
            out.write(c.getIV());
            out.write(data);
            file.finishWrite(out);
        }catch(Exception e){
            file.failWrite(out);
            throw e;
        }
        credentials=copy;
        state=next;
    }
}
