package app.mori.mobile;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Arrays;
import javax.crypto.*;
import javax.crypto.spec.*;
import org.json.*;

// File v1: magic, 16-byte salt, 12-byte IV, authenticated ciphertext and tag.
final class Archive {
    private static final int LIMIT=128*1024*1024;
    private static final byte[] HEADER="Loopline/1\n".getBytes(StandardCharsets.US_ASCII);
    private static SecretKey derive(char[] pass,byte[] salt) throws Exception {
        PBEKeySpec spec=new PBEKeySpec(pass,salt,600000,256);
        try{
            return new SecretKeySpec(SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded(),"AES");
        }finally{spec.clearPassword();}
    }
    static void pack(JSONObject snapshot,char[] pass,OutputStream out) throws Exception {
        byte[] clear=snapshot.put("created",System.currentTimeMillis()).toString().getBytes(StandardCharsets.UTF_8);
        if(clear.length>LIMIT)throw new IllegalArgumentException();
        byte[] salt=new byte[16];
        new SecureRandom().nextBytes(salt);
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE,derive(pass,salt));
        c.updateAAD(HEADER);
        out.write(HEADER);
        out.write(salt);
        out.write(c.getIV());
        for(int i=0;i<clear.length;i+=32768){
            byte[] block=c.update(clear,i,Math.min(32768,clear.length-i));
            if(block!=null)out.write(block);
        }
        out.write(c.doFinal());
    }
    static JSONObject unpack(InputStream input,char[] pass) throws Exception {
        DataInputStream in=new DataInputStream(input);
        ByteArrayOutputStream line=new ByteArrayOutputStream();
        while(line.size()<32){int b=in.readUnsignedByte();line.write(b);if(b==10)break;}
        byte[] head=line.toByteArray(),salt=new byte[16],iv=new byte[12];
        boolean desktop=Arrays.equals(head,"Loopline/Desktop/1\n".getBytes(StandardCharsets.US_ASCII));
        if(!desktop&&!Arrays.equals(head,HEADER))throw new IOException();
        in.readFully(salt);
        in.readFully(iv);
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE,derive(pass,salt),new GCMParameterSpec(128,iv));
        c.updateAAD(head);
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        byte[] buf=new byte[16384];
        for(int n;(n=in.read(buf))!=-1;){
            if(out.size()+n>LIMIT+16)throw new IOException();
            out.write(buf,0,n);
        }
        JSONObject snapshot=new JSONObject(new String(c.doFinal(out.toByteArray()),StandardCharsets.UTF_8));
        if(desktop)snapshot=DesktopImport.convert(snapshot);
        JSONObject state=new JSONObject(snapshot.getString("state"));
        JSONArray providers=state.getJSONArray("providers");
        JSONObject secrets=snapshot.getJSONObject("credentials");
        for(int i=0;i<providers.length();i++){
            JSONObject p=providers.getJSONObject(i);
            String id=Integer.toString(i);
            if(p.optBoolean("removed")){secrets.remove(id);continue;}
            if(snapshot.optBoolean("partial")&&!secrets.has(id)){
                p.put("missingKey",true).put("off",true);
                continue;
            }
            p.remove("missingKey");
            JSONObject entry=secrets.getJSONObject(id);
            if(!p.getString("endpoint").equals(entry.getString("url"))||entry.getString("token").isEmpty())throw new IOException();
        }
        state.put("providers",providers);
        if(snapshot.optBoolean("partial")){
            String first="";
            for(int i=0;i<providers.length();i++){
                JSONObject p=providers.getJSONObject(i);
                if(!p.optBoolean("off")&&p.getJSONArray("selected").length()>0){
                    first=i+"."+p.getJSONArray("selected").getInt(0);break;
                }
            }
            String model=state.optString("preferred");
            if(!model.isEmpty()&&providers.getJSONObject(Integer.parseInt(model.split("[.]")[0])).optBoolean("missingKey"))
                state.put("preferred",first);
            JSONArray chats=state.getJSONArray("chats");
            for(int i=0;i<chats.length();i++){
                JSONObject chat=chats.getJSONObject(i);
                model=chat.optString("model");
                if(!model.isEmpty()&&providers.getJSONObject(Integer.parseInt(model.split("[.]")[0])).optBoolean("missingKey"))
                    chat.put("model","");
            }
        }
        return snapshot.put("state",state.toString());
    }
}
