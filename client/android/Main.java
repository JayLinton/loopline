package app.mori.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.view.*;
import android.webkit.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

import java.util.concurrent.*;
import org.json.*;

public final class Main extends Activity {
    private WebView web;
    private volatile String safeArea="[0,0,false]";
    private void setBars(boolean dark){
        Window window=getWindow();
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        if(android.os.Build.VERSION.SDK_INT>=29){
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }
        if(android.os.Build.VERSION.SDK_INT>=30){
            window.setDecorFitsSystemWindows(false);
            int mask=WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS|WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            window.getInsetsController().setSystemBarsAppearance(dark?0:mask,mask);
        }else{
            int layout=View.SYSTEM_UI_FLAG_LAYOUT_STABLE|View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN|View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;
            window.getDecorView().setSystemUiVisibility(layout|(dark?0:View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR));
        }
    }
    private volatile Vault vault;
    private View cover;
    private boolean launchFailed;
    private void failLaunch(){
        if(isDestroyed()||isFinishing()||launchFailed)return;
        launchFailed=true;
        boolean en=getSharedPreferences("ui",MODE_PRIVATE).getBoolean("english",false);
        new AlertDialog.Builder(this).setMessage(en?"Cannot load local data. Your files have been preserved.":"无法读取本地数据，原有文件已保留。").setCancelable(false)
            .setPositiveButton(en?"Close":"关闭",(d,i)->finish()).show();
    }
    private void openVault(){
        try{
            Vault opened=new Vault(getNoBackupFilesDir());
            runOnUiThread(()->{
                if(isDestroyed()||isFinishing()||launchFailed){opened.close();return;}
                vault=opened;
                web.evaluateJavascript("window.startLoopline && window.startLoopline()",null);
            });
        }catch(Exception e){runOnUiThread(this::failLaunch);}
    }
    private volatile int foreground=-1;
    private final ExecutorService pool=Executors.newFixedThreadPool(4);
    private final ConcurrentHashMap<Integer,Api> tasks=new ConcurrentHashMap<>();
    private ValueCallback<Uri[]> picker;
    private Uri captureUri;
    private static final int CAPTURE_FLAGS=Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    private void clearCapture(){
        if(captureUri==null)return;
        revokeUriPermission(captureUri,CAPTURE_FLAGS);
        captureUri=null;
        File f=CaptureProvider.pending;
        CaptureProvider.pending=null;
        if(f!=null)f.delete();
    }
    private void takePhoto(){
        clearCapture();
        try{
            File f=File.createTempFile("photo-", ".jpg",getCacheDir());
            CaptureProvider.pending=f;
            captureUri=new Uri.Builder().scheme("content").authority(getPackageName()+".capture").appendPath(f.getName()).build();
            Intent camera=new Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE)
                .putExtra(android.provider.MediaStore.EXTRA_OUTPUT,captureUri).addFlags(CAPTURE_FLAGS);
            camera.setClipData(android.content.ClipData.newRawUri("photo",captureUri));
            startActivityForResult(camera,11);
        }catch(Exception e){
            clearCapture();
            picker.onReceiveValue(null);
            picker=null;
            feedback("无法打开相机");
        }
    }
    private char[] password;
    private String pendingCsv;
    private boolean omitKeys;
    private void feedback(String label){
        runOnUiThread(()->{if(!isDestroyed())web.evaluateJavascript("notify(tr("+JSONObject.quote(label)+"))",null);});
    }
    private void openLink(String address,boolean preview){
        Uri url=Uri.parse(address);
        if(url.getHost()==null||url.getUserInfo()!=null||
            !("https".equals(url.getScheme())||(!preview&&"http".equals(url.getScheme()))))return;
        if(!preview){
            try{startActivity(new Intent(Intent.ACTION_VIEW,url).addCategory(Intent.CATEGORY_BROWSABLE));}
            catch(Exception e){feedback("无法打开浏览器");}
            return;
        }
        // This separate read-only preview has no bridge, scripts or access to local files.
        WebView page=new WebView(this);
        page.getSettings().setAllowFileAccess(false);
        page.getSettings().setAllowContentAccess(false);
        page.getSettings().setBuiltInZoomControls(true);
        page.getSettings().setDisplayZoomControls(false);
        page.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
                return !"https".equals(r.getUrl().getScheme());
            }
        });
        boolean english=getSharedPreferences("ui",MODE_PRIVATE).getBoolean("english",false);
        android.widget.FrameLayout frame=new android.widget.FrameLayout(this);
        frame.addView(page,new android.widget.FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,(int)(web.getHeight()*.64)));
        AlertDialog dialog=new AlertDialog.Builder(this).setTitle(url.getHost()).setView(frame)
            .setPositiveButton(english?"Done":"完成",null)
            .setNeutralButton(english?"Open":"打开",
                (d,n)->openLink(address,false)).create();
        dialog.setOnDismissListener(d->{page.stopLoading();frame.removeView(page);page.destroy();});
        dialog.show();
        dialog.getWindow().setLayout(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.WRAP_CONTENT);
        page.loadUrl(address);
    }
    private volatile JSONObject candidate;
    private void archiveResult(String status,String detail){
        runOnUiThread(()->{
            if(!isDestroyed())web.evaluateJavascript("window.archiveResult('"+status+"',"+JSONObject.quote(detail)+")",null);
        });
    }
    private void document(boolean export,String secret){
        if(password!=null||secret.length()<8){archiveResult("error","请检查备份密码");return;}
        password=secret.toCharArray();
        Intent intent=new Intent(export?Intent.ACTION_CREATE_DOCUMENT:Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE).setType(export?"application/octet-stream":"*/*");
        if(export)intent.putExtra(Intent.EXTRA_TITLE,"Loopline-"+new java.text.SimpleDateFormat("yyyyMMdd-HHmmss",java.util.Locale.US).format(new java.util.Date())+".loopline");
        try{startActivityForResult(intent,export?21:22);}
        catch(Exception e){
            java.util.Arrays.fill(password,(char)0);password=null;
            archiveResult("error","无法打开文件选择器");
        }
    }
    private boolean omitMedia;
    private void transfer(Uri uri,boolean export,char[] pass){
        try{
            if(export){
                JSONObject snapshot=vault.snapshot(omitMedia);
                if(omitKeys)snapshot.put("credentials",new JSONObject());
                {
                    JSONArray providers=new JSONObject(snapshot.getString("state")).getJSONArray("providers");
                    JSONObject secrets=snapshot.getJSONObject("credentials");
                    for(int i=0;i<providers.length();i++){
                        if(!providers.getJSONObject(i).optBoolean("removed")&&!secrets.has(String.valueOf(i))){
                            snapshot.put("partial",true);break;
                        }
                    }
                }
                File temp=File.createTempFile("backup-", ".encrypted",getCacheDir());
                try{
                    try(OutputStream out=new BufferedOutputStream(new FileOutputStream(temp))){Archive.pack(snapshot,pass,out);}
                    try(InputStream in=new FileInputStream(temp);OutputStream out=getContentResolver().openOutputStream(uri,"wt")){
                        byte[] buffer=new byte[32768];
                        for(int n;(n=in.read(buffer))!=-1;)out.write(buffer,0,n);
                    }
                }finally{temp.delete();}
                getSharedPreferences("ui",MODE_PRIVATE).edit().putLong("backup",System.currentTimeMillis()).apply();
                archiveResult("success","备份已保存");
            }else{
                try(InputStream input=getContentResolver().openInputStream(uri)){
                    candidate=Archive.unpack(input,pass);
                }
                archiveResult("review",candidate.getString("state"));
            }
        }catch(Exception|OutOfMemoryError e){
            candidate=null;
            archiveResult("error",export?"备份失败，请检查空间及文件大小":"密码不正确、文件损坏或格式不受支持");
        }finally{java.util.Arrays.fill(pass,(char)0);}
    }
    private static final String ORIGIN="https://appassets.androidplatform.net/";
    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);
        try{
            pool.submit(this::openVault);
            pool.submit(()->{
                File[] orphaned=getCacheDir().listFiles((dir,name)->name.startsWith("photo-")&&name.endsWith(".jpg"));
                if(orphaned!=null)for(File f:orphaned)if(!f.equals(CaptureProvider.pending))f.delete();
            });
            boolean night=(getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES;
            String appearance=getSharedPreferences("ui",MODE_PRIVATE).getString("theme","auto");
            boolean dark="auto".equals(appearance)?night:"dark".equals(appearance);
            int background=Color.parseColor(dark?"#111214":"#FDFDFD");
            if(Build.TEST)WebView.setWebContentsDebuggingEnabled(true);
            web=new WebView(this);
            android.widget.FrameLayout root=new android.widget.FrameLayout(this);
            web.setBackgroundColor(background);
            root.setBackgroundColor(background);
            root.addView(web);
            cover=new View(this){
            final android.graphics.Paint ink=new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
            final android.graphics.Path drawn=new android.graphics.Path();
            final android.graphics.PathMeasure trace=makeTrace();
            private android.graphics.PathMeasure makeTrace(){
                android.graphics.Path p=new android.graphics.Path();
                p.moveTo(10,73);p.cubicTo(30,62,64,29,64,17);p.cubicTo(64,5,45,12,34,31);
                p.cubicTo(11,72,39,99,69,71);p.cubicTo(87,54,88,32,73,46);p.cubicTo(49,69,49,117,93,62);
                return new android.graphics.PathMeasure(p,false);
            }
            final long start=android.os.SystemClock.uptimeMillis();
            @Override protected void onDraw(android.graphics.Canvas canvas){
                float size=64*getResources().getDisplayMetrics().density;
                float t=android.animation.ValueAnimator.areAnimatorsEnabled()?Math.min(1,(android.os.SystemClock.uptimeMillis()-start+20)/380f):1;
                canvas.translate((getWidth()-size)/2,(getHeight()-size)/2);
                canvas.scale(size/100,size/100);
                ink.setColor(0xffc94a29);ink.setStyle(android.graphics.Paint.Style.STROKE);
                ink.setStrokeWidth(8);ink.setStrokeCap(android.graphics.Paint.Cap.ROUND);
                drawn.rewind();trace.getSegment(0,trace.getLength()*(1-(1-t)*(1-t)),drawn,true);
                canvas.drawPath(drawn,ink);
                if(t<1)postInvalidateOnAnimation();
            }
        };
        cover.setBackgroundColor(background);
            root.addView(cover);
            web.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
            setContentView(root);
            setBars(dark);
            root.setOnApplyWindowInsetsListener((v,insets)->{
                // Keep the WebView surface stable. The page animates to the final IME inset.
                int left,top,right,bottom,keyboard;
                if(android.os.Build.VERSION.SDK_INT>=30){
                    android.graphics.Insets b=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
                    left=b.left;top=b.top;right=b.right;bottom=b.bottom;
                    keyboard=insets.getInsets(WindowInsets.Type.ime()).bottom;
                }else{
                    left=insets.getSystemWindowInsetLeft();top=insets.getSystemWindowInsetTop();
                    right=insets.getSystemWindowInsetRight();bottom=insets.getSystemWindowInsetBottom();
                    keyboard=bottom>insets.getStableInsetBottom()?bottom:0;
                }
                v.setPadding(left,0,right,0);
                String next="["+top+","+(keyboard>0?0:bottom)+","+(keyboard>0)+","+keyboard+"]";
                if(!next.equals(safeArea)){
                    safeArea=next;
                    web.evaluateJavascript("window.applySafeArea && window.applySafeArea("+next+")",null);
                }
                return android.os.Build.VERSION.SDK_INT>=30?WindowInsets.CONSUMED:insets.consumeSystemWindowInsets();
            });
            root.requestApplyInsets();
            WebSettings prefs=web.getSettings();
            prefs.setJavaScriptEnabled(true);
            prefs.setAllowContentAccess(false);
            prefs.setAllowFileAccess(false);
            prefs.setBlockNetworkLoads(true);
            prefs.setJavaScriptCanOpenWindowsAutomatically(false);
            web.setWebViewClient(new WebViewClient(){
                @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
                @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
                    String url=r.getUrl().toString();
                    if("GET".equals(r.getMethod()))try{
                        if(r.isForMainFrame()&&ORIGIN.equals(url))
                            return new WebResourceResponse("text/html","utf-8",getAssets().open("index.html"));
                        if(!r.isForMainFrame()&&(url.equals(ORIGIN+"math.js")||url.equals(ORIGIN+"highlight.js")))
                            return new WebResourceResponse("application/javascript","utf-8",getAssets().open(url.substring(ORIGIN.length())));
                    }catch(IOException e){
                        if(r.isForMainFrame())runOnUiThread(Main.this::failLaunch);
                    }
                    return new WebResourceResponse("text/plain","utf-8",new ByteArrayInputStream(new byte[0]));
                }
            });
            web.setWebChromeClient(new WebChromeClient(){
                @Override public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> cb,FileChooserParams params){
                    if(picker!=null)picker.onReceiveValue(null);
                    picker=cb;
                    if(params.isCaptureEnabled()){takePhoto();return true;}
                    Intent intent=android.os.Build.VERSION.SDK_INT>=33
                        ?new Intent(android.provider.MediaStore.ACTION_PICK_IMAGES).setType("image/*")
                        :new Intent(Intent.ACTION_PICK).setDataAndType(android.provider.MediaStore.Images.Media.EXTERNAL_CONTENT_URI,"image/*");
                    for(String mime:params.getAcceptTypes())if(mime.contains("application/pdf")){
                        intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/pdf","text/plain","text/markdown","text/x-markdown"});
                        break;
                    }
                    try{startActivityForResult(intent,10);}catch(Exception e){
                        try{
                            if(Intent.ACTION_OPEN_DOCUMENT.equals(intent.getAction()))throw e;
                            startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*"),10);
                        }catch(Exception unavailable){picker=null;cb.onReceiveValue(null);}
                    }
                    return true;
                }
            });
            web.addJavascriptInterface(new Bridge(),"Mori");
            web.loadUrl(ORIGIN);
            if(saved==null)receiveIntent(getIntent());
            pool.execute(()->{
                File[] old=getCacheDir().listFiles((dir,n)->n.startsWith("Loopline-")&&n.endsWith(".png"));
                if(old!=null)for(File f:old)if(System.currentTimeMillis()-f.lastModified()>86400000L)f.delete();
                try{
                    android.content.pm.ShortcutManager mgr=getSystemService(android.content.pm.ShortcutManager.class);
                    String label="zh".equals(getResources().getConfiguration().getLocales().get(0).getLanguage())?"新建对话":"New chat";
                    android.content.pm.ShortcutInfo shortcut=new android.content.pm.ShortcutInfo.Builder(this,"new-chat")
                        .setShortLabel(label)
                        .setIcon(android.graphics.drawable.Icon.createWithResource(this,android.R.drawable.ic_input_add))
                        .setIntent(new Intent(this,Main.class).setAction(Sharing.NEW)).build();
                    if(mgr.getDynamicShortcuts().stream().noneMatch(s->"new-chat".equals(s.getId())&&label.contentEquals(s.getShortLabel())))
                        mgr.setDynamicShortcuts(java.util.Collections.singletonList(shortcut));
                }catch(Exception ignored){}
            });
            web.postDelayed(()->{if(cover!=null)failLaunch();},30000);
        }catch(Exception e){failLaunch();}
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==24&&pendingCard!=null){
            File card=pendingCard;pendingCard=null;
            Uri dst=result==RESULT_OK&&data!=null?data.getData():null;
            if(dst!=null)pool.execute(()->saveCard(card,dst));
            else card.delete();
            return;
        }
        if((request==21||request==22)&&password!=null){
            char[] pass=password;password=null;
            Uri uri=result==RESULT_OK&&data!=null?data.getData():null;
            if(uri!=null&&"content".equals(uri.getScheme()))pool.submit(()->transfer(uri,request==21,pass));
            else{java.util.Arrays.fill(pass,(char)0);archiveResult("cancel","已取消");}
        }
        if(request==23&&pendingCsv!=null){
            String text=pendingCsv;pendingCsv=null;
            Uri uri=result==RESULT_OK&&data!=null?data.getData():null;
            if(uri!=null&&"content".equals(uri.getScheme()))pool.submit(()->{
                try(OutputStream out=getContentResolver().openOutputStream(uri,"wt")){
                    out.write(("\uFEFF"+text).getBytes(StandardCharsets.UTF_8));
                }catch(Exception e){feedback("导出失败");return;}
                feedback("已导出 CSV");
            });
        }
        if(request==11&&picker!=null){
            File photo=CaptureProvider.pending;
            boolean ok=result==RESULT_OK&&photo!=null&&photo.length()>0&&captureUri!=null;
            if(ok)revokeUriPermission(captureUri,CAPTURE_FLAGS);
            else{
                clearCapture();
                if(result==RESULT_OK)feedback("无法打开这张图片");
            }
            picker.onReceiveValue(ok?new Uri[]{captureUri}:null);
            picker=null;
        }
        if(request==10&&picker!=null){
            Uri value=result==RESULT_OK&&data!=null?data.getData():null;
            picker.onReceiveValue(value!=null&&"content".equals(value.getScheme())?new Uri[]{value}:null);
            picker=null;
        }
    }
    @Override public void onConfigurationChanged(Configuration config){
        super.onConfigurationChanged(config);
        if(web!=null)web.evaluateJavascript("if (window.moriSystemChanged) window.moriSystemChanged()",null);
    }
    @Override public void onBackPressed(){
        if(web==null){finish();return;}
        web.evaluateJavascript("window.moriBack && moriBack()",r->{if(!"true".equals(r))moveTaskToBack(true);});
    }
    @Override protected void onDestroy(){
        if(foreground!=-1)stopService(new Intent(this,Generation.class));
        for(Api call:tasks.values())call.cancel();
        clearCapture();
        pool.shutdownNow();
        if(web!=null)web.destroy();
        if(vault!=null)vault.close();
        super.onDestroy();
    }
    private final java.util.ArrayDeque<Intent> inbox=new java.util.ArrayDeque<>();
    private boolean shareReady,receiving;
    private File pendingCard;
    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        receiveIntent(intent);
    }
    private void receiveIntent(Intent intent){
        if(intent==null||!(Intent.ACTION_SEND.equals(intent.getAction())||Sharing.NEW.equals(intent.getAction())))return;
        if(inbox.size()>=5)return;
        inbox.add(intent);
        deliver();
    }
    private void deliver(){
        if(!shareReady||receiving||inbox.isEmpty()||isDestroyed())return;
        receiving=true;
        Intent item=inbox.remove();
        pool.execute(()->{
            try{
                JSONObject data=Sharing.incoming(this,item);
                String js="window.incomingShare("+data.toString()+")";
                runOnUiThread(()->{if(!isDestroyed())web.evaluateJavascript(js,null);});
            }catch(Exception|OutOfMemoryError ex){feedback("无法读取分享内容，请检查格式、大小及读取权限");}
            finally{runOnUiThread(()->{receiving=false;deliver();});}
        });
    }
    private void saveCard(File file,Uri dst){
        try{Sharing.save(this,file,dst);feedback(dst==null?"已保存至相册":"图片已保存");}
        catch(Exception ex){feedback("保存图片失败");}
        finally{file.delete();}
    }
    private final class Bridge {
        @JavascriptInterface public void exportCard(String encoded,boolean save){
            pool.execute(()->{
                try{
                    File card=Sharing.png(Main.this,encoded);
                    if(save&&android.os.Build.VERSION.SDK_INT>=29){saveCard(card,null);return;}
                    runOnUiThread(()->{
                        if(isDestroyed())return;
                        try{
                            if(!save){Sharing.send(Main.this,card);return;}
                            pendingCard=card;
                            startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("image/png")
                                .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,card.getName()),24);
                        }catch(Exception ex){card.delete();feedback("无法分享图片");}
                    });
                }catch(Exception|OutOfMemoryError e){feedback("无法生成图片");}
            });
        }
        @JavascriptInterface public void ready(){
            runOnUiThread(()->{
                if(isDestroyed()||cover==null)return;
                web.postVisualStateCallback(1,new WebView.VisualStateCallback(){
                    @Override public void onComplete(long id){
                        if(isDestroyed()||cover==null)return;
                        View logo=cover;
                        cover=null;
                        shareReady=true;deliver();
                        if(logo.getParent()!=null)((ViewGroup)logo.getParent()).removeView(logo);
                        Runnable drawn=()->{
                            if(isDestroyed())return;
                            reportFullyDrawn();
                            web.evaluateJavascript("loadSavedDirectory()",null);
                        };
                        if(android.os.Build.VERSION.SDK_INT>=29&&web.isHardwareAccelerated()){
                            web.getViewTreeObserver().registerFrameCommitCallback(drawn);
                            web.invalidate();
                        }else web.postOnAnimation(()->web.postOnAnimation(drawn));
                    }
                });
            });
        }
        @JavascriptInterface public void photoRead(){runOnUiThread(Main.this::clearCapture);}
        @JavascriptInterface public void link(String address,boolean preview){
            runOnUiThread(()->openLink(address,preview));
        }
        @JavascriptInterface public void tick(){
            runOnUiThread(()->web.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK));
        }
        @JavascriptInterface public void csv(String text){
            runOnUiThread(()->{
                if(pendingCsv!=null)return;
                pendingCsv=text;
                try{startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("text/csv").putExtra(Intent.EXTRA_TITLE,"Loopline.csv"),23);}
                catch(Exception e){pendingCsv=null;feedback("无法打开文件选择器");}
            });
        }
        private final java.util.concurrent.atomic.AtomicBoolean syncing=new java.util.concurrent.atomic.AtomicBoolean();
        @JavascriptInterface public String localFlag(String key,String value){
        if(!key.matches("syncAuto|syncLog|syncPending|updateAuto|updateTime|updateReady"))return "";
        android.content.SharedPreferences prefs=getSharedPreferences("ui",MODE_PRIVATE);
        if(!value.isEmpty()&&value.length()<4096)prefs.edit().putString(key,value).apply();
        return prefs.getString(key,"");
    }
    @JavascriptInterface public String syncInfo(boolean disconnect){
            try{
                if(disconnect&&!syncing.get())vault.disconnect();
                return Dav.info(vault).toString();
            }catch(Exception e){return "";}
        }
        @JavascriptInterface public void interruptIdleSync(){
            if(syncing.get())vault.interruptIdleSync();
        }
        @JavascriptInterface public boolean syncNow(String raw,String choice){
            if(!tasks.isEmpty()||!syncing.compareAndSet(false,true))return false;
            pool.execute(()->{
                String result;
                try{
                    if("recover".equals(choice)){
                        vault.restoreRecovery();
                        result="{\"pulled\":1,\"pushed\":0,\"recovered\":true}";
                    }else result=new Dav(vault,new JSONObject(raw)).run(vault,choice).toString();
                }catch(Exception e){
                    if(Build.TEST)android.util.Log.e("DavTest","Sync failed",e);
                    String code=e instanceof Dav.Failure?e.getMessage():e instanceof IOException?"network":"format";
                    result="{\"error\":"+JSONObject.quote(code)+"}";
                }finally{syncing.set(false);}
                String js="window.syncDone("+result+")";
                runOnUiThread(()->{if(!isDestroyed())web.evaluateJavascript(js,null);});
            });
            return true;
        }
        @JavascriptInterface public long lastBackup(){return getSharedPreferences("ui",MODE_PRIVATE).getLong("backup",0);}
        @JavascriptInterface public long backupBytes(boolean media,boolean keys){return vault.size(media,keys);}
        @JavascriptInterface public void backup(boolean export,String secret,boolean skip,boolean media){
            omitMedia=media;
            runOnUiThread(()->{omitKeys=skip;document(export,secret);});
        }
        @JavascriptInterface public boolean mergeImport(String json,String mapping){
            JSONObject next=candidate;candidate=null;
            if(next==null)return false;
            try{
                JSONObject credentials=vault.credentialCopy();
                JSONObject imported=next.getJSONObject("credentials");
                JSONArray targets=new JSONArray(mapping);
                for(int i=0;i<targets.length();i++){
                    String id=String.valueOf(targets.getInt(i));
                    if(!credentials.has(id)&&imported.has(String.valueOf(i))&&targets.getInt(i)>=0)
                        credentials.put(id,imported.getJSONObject(String.valueOf(i)).put("id",id));
                }
                vault.replace(json,credentials);
                return true;
            }catch(Exception|OutOfMemoryError e){return false;}
        }
        @JavascriptInterface public boolean finishImport(boolean commit){
            JSONObject next=candidate;candidate=null;
            if(!commit||next==null)return false;
            try{
                vault.replace(next.getString("state"),next.getJSONObject("credentials"));
                return true;
            }catch(Exception|OutOfMemoryError e){return false;}
        }
        @JavascriptInterface public void notifications(){
            runOnUiThread(()->{
                if(android.os.Build.VERSION.SDK_INT>=33&&checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)!=0)
                    requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS},32);
            });
        }
        @JavascriptInterface public String systemLanguage(){
            String code=getResources().getConfiguration().getLocales().get(0).getLanguage();
            return "zh".equals(code)?"zh-CN":"en";
        }
        @JavascriptInterface public void language(String value){
            getSharedPreferences("ui",MODE_PRIVATE).edit().putBoolean("english","en".equals(value)).apply();
        }
        private final ModelDirectory directory=new ModelDirectory(getCacheDir(),getAssets());
        @JavascriptInterface public void loadDirectory(String ids){
            pool.submit(()->directory.load(ids,(rows,refresh)->{
                String data=JSONObject.quote(rows).replace("\u2028","\\u2028").replace("\u2029","\\u2029");
                runOnUiThread(()->{
                    if(!isDestroyed())web.evaluateJavascript("window.receiveDirectory("+data+","+refresh+")",null);
                });
            }));
        }
        private static final String REPOSITORY="JayLinton/loopline";
        @JavascriptInterface public void openRepository(String page){
            String path;
            switch(page){
                case "github":path="";break;
                case "changes":path="/releases";break;
                case "openRelease":path="/releases/latest";break;
                default:return;
            }
            Uri url=Uri.parse("https://github.com/"+REPOSITORY+path);
            runOnUiThread(()->{
                try{startActivity(new Intent(Intent.ACTION_VIEW,url));}
                catch(android.content.ActivityNotFoundException e){web.evaluateJavascript("notify(tr('无法打开浏览器'))",null);}
            });
        }
        @JavascriptInterface public void stageRelease(boolean install){
            pool.submit(()->{
                boolean valid=false;
                try{Releases.stage(Main.this,REPOSITORY,install);valid=true;}catch(Exception ignored){}
                final boolean ok=valid;
                runOnUiThread(()->{
                    if(isDestroyed())return;
                    if(ok&&install)try{
                        if(!getPackageManager().canRequestPackageInstalls()){
                            startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+getPackageName())));
                        }else startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(Uri.parse("content://"+getPackageName()+".capture/update.apk"),"application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
                    }catch(Exception e){web.evaluateJavascript("window.stageResult(false)",null);return;}
                    web.evaluateJavascript("window.stageResult("+ok+")",null);
                });
            });
        }
        @JavascriptInterface public void checkRelease(int id){
            pool.submit(()->{
                String tag=Releases.latest(REPOSITORY,getCacheDir());
                runOnUiThread(()->{
                    if(!isDestroyed())web.evaluateJavascript("window.releaseResult("+id+","+JSONObject.quote(tag)+")",null);
                });
            });
        }
        @JavascriptInterface public void storage(int id,boolean clear){
            runOnUiThread(()->{
                if(isDestroyed())return;
                if(clear)web.clearCache(true);
                pool.submit(()->{
                    String result="null";
                    try{
                        if(clear){
                            directory.clear();
                            synchronized(Releases.class){
                                new android.util.AtomicFile(new File(getCacheDir(),"release.json")).delete();
                            }
                            Thread.sleep(300);
                        }
                        android.app.usage.StorageStats stats=getSystemService(android.app.usage.StorageStatsManager.class)
                            .queryStatsForUid(android.os.storage.StorageManager.UUID_DEFAULT,android.os.Process.myUid());
                        long cache=stats.getCacheBytes();
                        result=new JSONArray().put(stats.getAppBytes()).put(Math.max(0,stats.getDataBytes()-cache))
                            .put(cache).toString();
                    }catch(Exception ignored){}
                    String js="window.storageResult("+id+","+result+")";
                    runOnUiThread(()->{if(!isDestroyed())web.evaluateJavascript(js,null);});
                });
            });
        }
        @JavascriptInterface public String safeArea(){return safeArea;}
        @JavascriptInterface public boolean saveDraft(long chat,String text){
            try{return vault.draft(chat,text);}catch(Exception e){return false;}
        }
        @JavascriptInterface public boolean hasVault(){return vault!=null;}
        @JavascriptInterface public String thread(long id){
            try{return vault.messages(id);}catch(Exception e){return "";}
        }
        @JavascriptInterface public String load(){return vault.load();}
        @JavascriptInterface public boolean save(String state,String change){
            try{vault.write(state,change);return true;}catch(Exception e){return false;}
        }
        @JavascriptInterface public boolean systemDark(){
            return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)==Configuration.UI_MODE_NIGHT_YES;
        }
        @JavascriptInterface public void theme(boolean dark,String preference){
            getSharedPreferences("ui",MODE_PRIVATE).edit().putString("theme",preference).apply();
            runOnUiThread(()->{
                int color=Color.parseColor(dark?"#111214":"#FDFDFD");
                if(isDestroyed()||web.getParent()==null)return;
                getWindow().getDecorView().setBackgroundColor(color);
                web.setBackgroundColor(color);
                ((View)web.getParent()).setBackgroundColor(color);
                setBars(dark);
            });
        }
        @JavascriptInterface public void request(int id,String raw,boolean background){
            Api call=new Api(vault,raw,(type,text)->{
                String data=JSONObject.quote(text).replace("\u2028","\\u2028").replace("\u2029","\\u2029");
                runOnUiThread(()->{
                    if(!isDestroyed())web.evaluateJavascript("window.moriReceive("+id+",'"+type+"',"+data+")",null);
                });
            });
            tasks.put(id,call);
            if(background){
                    try{
                        startForegroundService(new Intent(Main.this,Generation.class));
                        foreground=id;
                    }catch(RuntimeException unavailable){
                        runOnUiThread(()->{if(!isDestroyed())web.evaluateJavascript("notify(tr('系统限制后台运行，请保持应用打开'))",null);});
                    }
            }
            pool.submit(()->{
                try{call.run();}
                finally{
                    tasks.remove(id);
                    runOnUiThread(()->{
                        if(foreground==id){
                            foreground=-1;
                            stopService(new Intent(Main.this,Generation.class));
                        }
                    });
                }
            });
        }
        @JavascriptInterface public void cancel(int id){
            Api call=tasks.get(id);
            if(call!=null)pool.submit(call::cancel);
        }
    }
}
