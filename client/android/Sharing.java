package app.mori.mobile;

import android.app.Activity;
import android.content.*;
import android.content.pm.*;
import android.database.Cursor;
import android.graphics.*;
import android.net.Uri;
import android.os.Build;
import android.provider.*;
import android.util.Base64;
import java.io.*;
import java.nio.ByteBuffer;
import java.util.UUID;
import org.json.JSONObject;

/** Only read granted content URIs. Never forward the caller's intent or submit a model request. */
final class Sharing {
    static final String NEW="app.mori.mobile.NEW_CHAT";
    private static final int MB=1024*1024;

    static JSONObject incoming(Activity app,Intent intent) throws Exception {
        JSONObject value=new JSONObject();
        if(NEW.equals(intent.getAction()))return value.put("create",true);
        if(!Intent.ACTION_SEND.equals(intent.getAction()))throw new IOException();
        CharSequence raw=intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        String text=raw==null?"":raw.toString();
        if(text.length()>250000)throw new IOException();
        value.put("text",text);
        Uri uri=intent.getParcelableExtra(Intent.EXTRA_STREAM);
        ClipData clip=intent.getClipData();
        if(uri==null&&clip!=null&&clip.getItemCount()>0)uri=clip.getItemAt(0).getUri();
        if(uri==null){
            if(text.trim().isEmpty())throw new IOException();
            return value;
        }
        if(!"content".equals(uri.getScheme())||uri.getAuthority()==null||
            uri.getAuthority().endsWith(app.getPackageName()+".capture")||
            app.checkUriPermission(uri,android.os.Process.myPid(),android.os.Process.myUid(),
                Intent.FLAG_GRANT_READ_URI_PERMISSION)!=PackageManager.PERMISSION_GRANTED)throw new IOException();
        ContentResolver resolver=app.getContentResolver();
        boolean pdf="application/pdf".equals(intent.getType())||"application/pdf".equals(resolver.getType(uri));
        int limit=(pdf?10:15)*MB;
        byte[] bytes;
        try(InputStream in=resolver.openInputStream(uri);ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] buffer=new byte[32768];
            for(int n;(n=in.read(buffer))!=-1;){
                if(n+out.size()>limit)throw new IOException();
                out.write(buffer,0,n);
            }
            bytes=out.toByteArray();
        }
        if(pdf){
            if(bytes.length<5||!new String(bytes,0,5,java.nio.charset.StandardCharsets.US_ASCII).equals("%PDF-"))throw new IOException();
            String name="Document.pdf";
            try(Cursor c=resolver.query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){
                if(c!=null&&c.moveToFirst()&&!c.isNull(0))name=c.getString(0);
            }catch(RuntimeException ignored){}
            if(!name.toLowerCase(java.util.Locale.ROOT).endsWith(".pdf"))name+=".pdf";
            value.put("file",new JSONObject().put("name",name).put("mime","application/pdf")
              .put("size",bytes.length).put("data",Base64.encodeToString(bytes,Base64.NO_WRAP)));
        }else{
            Bitmap image=ImageDecoder.decodeBitmap(ImageDecoder.createSource(ByteBuffer.wrap(bytes)),(decoder,info,src)->{
                decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
                int w=info.getSize().getWidth(),h=info.getSize().getHeight();
                double scale=Math.min(1.,1600./Math.max(w,h));
                decoder.setTargetSize(Math.max(1,(int)(scale*w)),Math.max(1,(int)(scale*h)));
            });
            try(ByteArrayOutputStream out=new ByteArrayOutputStream()){
                if(!image.compress(Bitmap.CompressFormat.JPEG,90,out))throw new IOException();
                value.put("pic","data:image/jpeg;base64,"+Base64.encodeToString(out.toByteArray(),Base64.NO_WRAP));
            }finally{ image.recycle(); }
        }
        return value;
    }

    static void save(Activity app,File file,Uri chosen) throws IOException {
        ContentResolver resolver=app.getContentResolver();
        Uri dst=chosen;
        if(dst==null){
            if(Build.VERSION.SDK_INT<29)throw new IOException();
            ContentValues row=new ContentValues();
            row.put(MediaStore.Images.Media.DISPLAY_NAME,file.getName());
            row.put(MediaStore.Images.Media.MIME_TYPE,"image/png");
            row.put(MediaStore.Images.Media.RELATIVE_PATH,"Pictures/Loopline");
            row.put(MediaStore.Images.Media.IS_PENDING,1);
            dst=resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,row);
        }
        if(dst==null||!"content".equals(dst.getScheme()))throw new IOException();
        try{
            try(FileInputStream in=new FileInputStream(file);OutputStream out=resolver.openOutputStream(dst,"wt")){
                if(out==null)throw new IOException();
                byte[] buffer=new byte[32768];
                for(int n;(n=in.read(buffer))!=-1;)out.write(buffer,0,n);
            }
            if(chosen==null){
                ContentValues done=new ContentValues();
                done.put(MediaStore.Images.Media.IS_PENDING,0);
                if(resolver.update(dst,done,null,null)!=1)throw new IOException();
            }
        }catch(Exception e){
            if(chosen==null)resolver.delete(dst,null,null);
            throw new IOException(e);
        }
    }
    static File png(Activity app,String encoded) throws Exception{
        if(encoded.length()>20*MB)throw new IOException();
        byte[] bytes=Base64.decode(encoded,Base64.NO_WRAP);
        BitmapFactory.Options options=new BitmapFactory.Options();
        options.inJustDecodeBounds=true;
        BitmapFactory.decodeByteArray(bytes,0,bytes.length,options);
        if(!"image/png".equals(options.outMimeType)||options.outWidth<=0||options.outWidth>1200||options.outHeight<=0||options.outHeight>16000)throw new IOException();
        File file=new File(app.getCacheDir(),"Loopline-"+UUID.randomUUID()+".png");
        try(FileOutputStream out=new FileOutputStream(file)){out.write(bytes);}
        return file;
    }
    private static ComponentName wechat(String target){
        return new ComponentName("com.tencent.mm","com.tencent.mm.ui.tools."+
            ("moments".equals(target)?"ShareToTimeLineUI":"ShareImgUI"));
    }
    static String icons(Activity app){
        PackageManager pm=app.getPackageManager();
        JSONObject result=new JSONObject();
        for(String target:new String[]{"wechat","moments","rednote"}){
            try{
                android.graphics.drawable.Drawable icon;
                if("rednote".equals(target))icon=pm.getApplicationIcon("com.xingin.xhs");
                else {
                    try{icon=pm.getActivityIcon(wechat(target));}
                    catch(PackageManager.NameNotFoundException e){icon=pm.getApplicationIcon("com.tencent.mm");}
                }
                if(icon==null)continue;
                Bitmap bitmap=Bitmap.createBitmap(144,144,Bitmap.Config.ARGB_8888);
                try(ByteArrayOutputStream output=new ByteArrayOutputStream()){
                    icon.setBounds(0,0,144,144);
                    icon.draw(new Canvas(bitmap));
                    if(bitmap.compress(Bitmap.CompressFormat.PNG,100,output))
                        result.put(target,Base64.encodeToString(output.toByteArray(),Base64.NO_WRAP));
                }finally{bitmap.recycle();}
            }catch(Exception ignored){ /* Keep the standard share action if the app isn't visible. */ }
        }
        return result.toString();
    }
    static void send(Activity app,File file,String target){
        Uri uri=new Uri.Builder().scheme("content").authority(app.getPackageName()+".capture").appendPath(file.getName()).build();
        Intent send=new Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM,uri)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        send.setClipData(ClipData.newRawUri("Loopline",uri));
        Intent direct=new Intent(send);
        if("wechat".equals(target)||"moments".equals(target)){
            direct.setComponent(wechat(target));
        }else if("rednote".equals(target)){
            direct.setPackage("com.xingin.xhs");
        }
        if(direct.getComponent()!=null||direct.getPackage()!=null){
            try{app.startActivity(direct);return;}
            catch(ActivityNotFoundException|SecurityException ignored){}
        }
        app.startActivity(Intent.createChooser(send,null));
    }
}
