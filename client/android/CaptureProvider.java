package app.mori.mobile;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

// Camera JPEGs allow capture. Generated PNGs are read-only and require a URI grant.
public final class CaptureProvider extends ContentProvider {
    static volatile File pending;
    @Override public boolean onCreate(){return true;}
    @Override public String getType(Uri uri){if("/update.apk".equals(uri.getPath()))return "application/vnd.android.package-archive";return uri.getPath()!=null && uri.getPath().endsWith(".png")?"image/png":"image/jpeg";}
    private File match(Uri uri){
        String path=uri.getPath();
        if("/update.apk".equals(path))return new File(getContext().getCacheDir(),"update.apk");
        if(path!=null && path.matches("/Loopline-[a-f0-9-]{36}\\.png")){
            File file=new File(getContext().getCacheDir(),path.substring(1));
            if(file.isFile() && System.currentTimeMillis()-file.lastModified()<86400000L)return file;
            return null;
        }
        File f=pending;
        return f!=null&&("/"+f.getName()).equals(uri.getPath())?f:null;
    }
    @Override public ParcelFileDescriptor openFile(Uri uri,String mode) throws FileNotFoundException {
        File f=match(uri);
        if(f==null||(!"image/jpeg".equals(getType(uri))&&!"r".equals(mode)))throw new FileNotFoundException();
        return ParcelFileDescriptor.open(f,ParcelFileDescriptor.parseMode(mode));
    }
    @Override public Cursor query(Uri uri,String[] columns,String selection,String[] args,String order){
        File f=match(uri);
        if(f==null)return null;
        if(columns==null)columns=new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE};
        MatrixCursor cursor=new MatrixCursor(columns);
        MatrixCursor.RowBuilder row=cursor.newRow();
        for(String col:columns){
            if(OpenableColumns.DISPLAY_NAME.equals(col))row.add(f.getName());
            else if(OpenableColumns.SIZE.equals(col))row.add(f.length());
            else row.add(null);
        }
        return cursor;
    }
    @Override public Uri insert(Uri uri,ContentValues values){throw new UnsupportedOperationException();}
    @Override public int update(Uri uri,ContentValues values,String where,String[] args){throw new UnsupportedOperationException();}
    @Override public int delete(Uri uri,String where,String[] args){throw new UnsupportedOperationException();}
}
