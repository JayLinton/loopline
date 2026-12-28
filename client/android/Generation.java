package app.mori.mobile;

import android.app.*;
import android.content.Intent;
import android.os.IBinder;

public final class Generation extends Service {
    private static final String CHANNEL="generation";
    @Override public IBinder onBind(Intent intent){return null;}
    @Override public void onCreate(){
        super.onCreate();
        boolean en=getSharedPreferences("ui",MODE_PRIVATE).getBoolean("english",false);
        NotificationManager manager=getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(CHANNEL,en?"Background generation":"后台生成",NotificationManager.IMPORTANCE_LOW));
        PendingIntent show=PendingIntent.getActivity(this,0,new Intent(this,Main.class),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n=new Notification.Builder(this,CHANNEL)
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .setContentTitle("Loopline").setContentText(en?"Generating a reply":"正在生成回复")
            .setContentIntent(show).setOngoing(true).setShowWhen(false).build();
        startForeground(8,n);
    }
    @Override public int onStartCommand(Intent intent,int flags,int id){return START_NOT_STICKY;}
    @Override public void onTimeout(int startId,int type){stopSelf();}
}
