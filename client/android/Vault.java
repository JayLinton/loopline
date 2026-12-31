package app.mori.mobile;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import java.util.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import org.json.*;

final class Vault {
    private static final String ALIAS = "mori.private.v1";
    private final SQLiteDatabase db;
    private Records records=new Records();
    private final SecretKey key;
    private JSONObject credentials;
    private String state;
    private long revision;
    Vault(File dir) throws Exception {
        AtomicFile file = new AtomicFile(new File(dir,"mori.bin"));
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if(!store.containsAlias(ALIAS)){
            KeyGenerator gen=KeyGenerator.getInstance("AES","AndroidKeyStore");
            gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
                .setKeySize(256).setBlockModes("GCM").setEncryptionPaddings("NoPadding").build());
            gen.generateKey();
        }
        key=(SecretKey)store.getKey(ALIAS,null);
        File path=new File(dir,"loopline.db");
        db=SQLiteDatabase.openOrCreateDatabase(path.getPath(),null,(database)->{throw new IllegalStateException("SQLite corruption");});
        try{
            db.execSQL("CREATE TABLE IF NOT EXISTS records (id TEXT NOT NULL, part INTEGER NOT NULL, value BLOB NOT NULL, PRIMARY KEY(id,part)) WITHOUT ROWID");
            db.execSQL("CREATE TABLE IF NOT EXISTS sync (slot TEXT, part INTEGER, value BLOB NOT NULL, PRIMARY KEY(slot,part)) WITHOUT ROWID");
            if(db.getVersion()==1){
                records=read(" WHERE id NOT GLOB '*message/*'");
                state=records.decode(true);
                credentials=records.secrets();
            }else if(db.getVersion()!=0)throw new IOException("Unknown storage version");
            else if(file.getBaseFile().exists()||new File(dir,"mori.bin.bak").exists()){
            byte[] bytes=file.readFully();
            Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE,key,new GCMParameterSpec(128,bytes,0,12));
            JSONObject obj=new JSONObject(new String(c.doFinal(bytes,12,bytes.length-12),StandardCharsets.UTF_8));
            replace(obj.getString("state"),obj.getJSONObject("credentials"));
            }else{
                credentials=new JSONObject();
                state="";
            }
            if(db.getVersion()==1&&file.getBaseFile().exists())file.delete();
        }catch(Exception e){db.close();throw e;}
    }
    synchronized void close(){db.close();}
    private static final int CHUNK=256*1024;
    private byte[] crypt(String id,int part,byte[] data,boolean encrypt) throws Exception {
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        if(encrypt)cipher.init(Cipher.ENCRYPT_MODE,key);
        else cipher.init(Cipher.DECRYPT_MODE,key,new GCMParameterSpec(128,data,0,12));
        cipher.updateAAD(("loopline:1:"+id+":"+part).getBytes(StandardCharsets.UTF_8));
        if(!encrypt)return cipher.doFinal(data,12,data.length-12);
        byte[] bytes=cipher.doFinal(data);
        byte[] result=Arrays.copyOf(cipher.getIV(),12+bytes.length);
        System.arraycopy(bytes,0,result,12,bytes.length);
        return result;
    }
    private Records read() throws Exception {return read("");}
    private Records read(String filter) throws Exception {
        Records out=new Records();
        try(Cursor c=db.rawQuery("SELECT id,part,value FROM records"+filter+" ORDER BY id,part",null)){
            ByteArrayOutputStream buffer=new ByteArrayOutputStream();
            String last=null;
            int n=0;
            while(c.moveToNext()){
                String id=c.getString(0);
                if(!id.equals(last)){
                    if(last!=null)out.rows.put(last,buffer.toString("UTF-8"));
                    last=id;
                    buffer.reset();
                    n=0;
                }
                if(c.getInt(1)!=n)throw new IOException("Invalid parts");
                buffer.write(crypt(id,n++,c.getBlob(2),false));
            }
            if(last!=null)out.rows.put(last,buffer.toString("UTF-8"));
        }
        if(!filter.startsWith(" WHERE id GLOB")&&!out.rows.containsKey("settings"))throw new IOException("Missing state");
        return out;
    }
    private void store(String id,String value) throws Exception {
        db.execSQL("DELETE FROM records WHERE id=?",new Object[]{id});
        if(value==null)return;
        byte[] bytes=value.getBytes(StandardCharsets.UTF_8);
        int parts=Math.max(1,(bytes.length+CHUNK-1)/CHUNK);
        for(int i=0;i<parts;i++){
            byte[] block=Arrays.copyOfRange(bytes,i*CHUNK,Math.min(bytes.length,(i+1)*CHUNK));
            db.execSQL("INSERT INTO records VALUES (?,?,?)",new Object[]{id,i,crypt(id,i,block,true)});
        }
    }
    synchronized String load(){
        if(state==null){
            try{state=records.decode(true);}
            catch(Exception e){throw new IllegalStateException(e);}
        }
        return state;
    }
    synchronized boolean draft(long chat,String text) throws Exception {
        String id="chat/"+chat;
        String prior=records.rows.get(id);
        if(prior==null)return false;
        JSONObject row=new JSONObject(prior);
        if(text.equals(row.getString("draft")))return true;
        String updated=row.put("draft",text).toString();
        db.beginTransaction();
        try{
            store(id,updated);
            db.setTransactionSuccessful();
        }finally{db.endTransaction();}
        records.rows.put(id,updated);
        revision++;
        state=null;
        return true;
    }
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
        save(next,copy,false);
    }
    synchronized String messages(long id) throws Exception {
        int n=new JSONObject(records.rows.get("chat/"+id)).getInt("messages");
        if(n==0)return "[]";
        Records subset=read(" WHERE id GLOB 'message/"+id+"/*' OR id GLOB 'photo/message/"+id+"/*' OR id GLOB 'file/message/"+id+"/*'");
        String body=subset.messages(id,n).toString();
        records.rows.putAll(subset.rows);
        return body;
    }
    synchronized JSONObject credentialCopy() throws Exception {return new JSONObject(credentials.toString());}
    synchronized long size(boolean omitMedia,boolean omitKeys){
        String sql="SELECT sum(length(value)) FROM records WHERE 1=1"+(omitMedia?" AND id NOT GLOB 'file/*' AND id NOT GLOB 'photo/*'":"")+(omitKeys?" AND id NOT GLOB 'key/*'":"");
        try(Cursor c=db.rawQuery(sql,null)){return c.moveToFirst()?c.getLong(0):0;}
    }
    synchronized JSONObject snapshot(boolean omitMedia) throws Exception {
        Records full=omitMedia?read(" WHERE id NOT GLOB 'photo/*' AND id NOT GLOB 'file/*'"):read();
        if(omitMedia){
            for(Map.Entry<String,String> row:full.rows.entrySet()){
                if(!row.getKey().startsWith("message/")&&!row.getKey().startsWith("chat/"))continue;
                JSONObject obj=new JSONObject(row.getValue());
                obj.remove("file");
                obj.remove("fileOnly");
                obj.remove("imageOnly");
                row.setValue(obj.toString());
            }
        }
        return new JSONObject().put("state",full.decode()).put("credentials",new JSONObject(credentials.toString()));
    }
    synchronized void replace(String next,JSONObject copy) throws Exception {
        save(next,copy,true);
    }
    private void saveRecovery() {
            db.execSQL("CREATE TABLE IF NOT EXISTS recovery AS SELECT * FROM records WHERE 0");
            db.execSQL("DELETE FROM recovery");
            db.execSQL("INSERT INTO recovery SELECT * FROM records");
    }
    synchronized void restoreRecovery() throws Exception {
        db.beginTransaction();
        try{
            try(Cursor c=db.rawQuery("SELECT 1 FROM recovery LIMIT 1",null)){if(!c.moveToFirst())throw new IOException();}
            db.execSQL("DELETE FROM records");
            db.execSQL("INSERT INTO records SELECT * FROM recovery");
            Records verified=read();
            verified.decode();
            Records old=read(" WHERE id NOT GLOB '*message/*'");
            JSONObject keys=old.secrets();
            String data=old.decode(true);
            db.execSQL("DELETE FROM sync WHERE slot!='config'");
            db.execSQL("DELETE FROM recovery");
            db.setTransactionSuccessful();
            records=old;credentials=keys;state=data;revision++;
        }finally{db.endTransaction();}
    }
    synchronized void interruptIdleSync(){revision++;}
    synchronized long revision(){return revision;}
    synchronized JSONObject syncRead(String slot) throws Exception {
        try(Cursor c=db.rawQuery("SELECT part,value FROM sync WHERE slot=? ORDER BY part",new String[]{slot})){
            ByteArrayOutputStream data=new ByteArrayOutputStream();
            int n=0;
            while(c.moveToNext()){
                if(c.getInt(0)!=n)throw new IOException();
                data.write(crypt("sync/"+slot,n++,c.getBlob(1),false));
            }
            return n==0?new JSONObject():new JSONObject(data.toString("UTF-8"));
        }
    }
    synchronized boolean hasRecovery(){
        try(Cursor c=db.rawQuery("SELECT 1 FROM recovery LIMIT 1",null)){return c.moveToFirst();}
        catch(android.database.sqlite.SQLiteException e){return false;}
    }
    synchronized void disconnect(){db.execSQL("DELETE FROM sync WHERE slot='config'");revision++;}
    private void syncWrite(String slot,JSONObject value) throws Exception {
        db.execSQL("DELETE FROM sync WHERE slot=?",new Object[]{slot});
        byte[] bytes=value.toString().getBytes(StandardCharsets.UTF_8);
        for(int i=0;i*CHUNK<bytes.length;i++){
            byte[] block=Arrays.copyOfRange(bytes,i*CHUNK,Math.min(bytes.length,(i+1)*CHUNK));
            db.execSQL("INSERT INTO sync VALUES(?,?,?)",new Object[]{slot,i,crypt("sync/"+slot,i,block,true)});
        }
    }
    synchronized void commitSync(long expected,JSONObject state,JSONObject keys,String slot,JSONObject cursor,JSONObject config) throws Exception {
        if(revision!=expected)throw new Dav.Failure("changed");
        if(state!=null){save(state.toString(),keys,true,slot,cursor,config);return;}
        db.beginTransaction();
        try{
            syncWrite(slot,cursor);
            syncWrite("config",config);
            db.setTransactionSuccessful();
        }finally{db.endTransaction();}
        revision++;
    }
    private void save(String next,JSONObject copy,boolean verify) throws Exception {
        save(next,copy,verify,null,null,null);
    }
    private void save(String next,JSONObject copy,boolean verify,String slot,JSONObject cursor,JSONObject config) throws Exception {
        Records updated=Records.encode(next,copy,verify?null:records);
        // Numeric message counts are untouched conversations. Preserve unopened rows.
        if(!verify&&records.rows.equals(updated.rows)){state=next;return;}
        db.beginTransaction();
        try{
            if(slot!=null)saveRecovery();
            if(verify)db.execSQL("DELETE FROM records");
            else for(String id:records.rows.keySet()){
                if(updated.rows.containsKey(id))continue;
                if(id.startsWith("chat/")){
                    String prefix="message/"+id.substring(5)+"/*";
                    db.execSQL("DELETE FROM records WHERE id GLOB ? OR id GLOB ? OR id GLOB ?",new Object[]{prefix,"photo/"+prefix,"file/"+prefix});
                }
                int off=id.indexOf("message/");
                if(off>=0&&updated.retained.contains(id.substring(off+8,id.indexOf('/',off+8))))continue;
                store(id,null);
            }
            for(Map.Entry<String,String> row:updated.rows.entrySet()){
                if(verify||!row.getValue().equals(records.rows.get(row.getKey())))store(row.getKey(),row.getValue());
            }
            if(verify){
                Records check=read();
                if(!updated.rows.equals(check.rows)||
                    !Records.encode(check.decode(),check.secrets()).rows.equals(updated.rows))
                    throw new IOException("Storage verification failed");
            }
            if(slot!=null){
                syncWrite(slot,cursor);
                syncWrite("config",config);
            }else if(verify){
                // A restored backup cannot use the previous dataset as a deletion baseline.
                db.execSQL("DELETE FROM sync WHERE slot!='config'");
            }
            if(db.getVersion()!=1)db.setVersion(1);
            db.setTransactionSuccessful();
        }finally{db.endTransaction();}
        credentials=copy;
        revision++;
        state=next;
        records=updated;
    }
}
