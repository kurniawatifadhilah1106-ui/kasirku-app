package com.kasirku.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.IOException;
import java.io.OutputStream;

/**
 * Menyimpan file (PDF/CSV) ke penyimpanan HP, bukan membuka menu Bagikan.
 * Android 10+ : Download/KasirKu lewat MediaStore (tanpa izin tambahan).
 * Android 9-  : pemilih lokasi sistem (ACTION_CREATE_DOCUMENT), juga tanpa izin tambahan.
 * JS: save({ name, mime, data(base64) }) -> { uri, lokasi, mime } ;  open({ uri, mime })
 */
@CapacitorPlugin(name = "FileSaver")
public class FileSaverPlugin extends Plugin {

    private byte[] pending;
    private String pendingMime;
    private String pendingName;

    @PluginMethod
    public void save(PluginCall call) {
        String name = call.getString("name");
        String mime = call.getString("mime", "application/octet-stream");
        String data = call.getString("data");
        if (name == null || name.trim().isEmpty() || data == null) { call.reject("Data file tidak lengkap"); return; }
        name = name.replaceAll("[\\\\/:*?\"<>|]", "_");
        byte[] bytes;
        try { bytes = Base64.decode(data, Base64.DEFAULT); }
        catch (IllegalArgumentException e) { call.reject("Data file tidak valid"); return; }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            Uri uri = null;
            ContentResolver r = getContext().getContentResolver();
            try {
                ContentValues v = new ContentValues();
                v.put(MediaStore.Downloads.DISPLAY_NAME, name);
                v.put(MediaStore.Downloads.MIME_TYPE, mime);
                v.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/KasirKu");
                v.put(MediaStore.Downloads.IS_PENDING, 1);
                uri = r.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (uri == null) throw new IOException("Tidak bisa membuat file di penyimpanan");
                try (OutputStream os = r.openOutputStream(uri)) {
                    if (os == null) throw new IOException("Tidak bisa menulis file");
                    os.write(bytes);
                }
                ContentValues done = new ContentValues();
                done.put(MediaStore.Downloads.IS_PENDING, 0);
                r.update(uri, done, null, null);
                JSObject o = new JSObject();
                o.put("uri", uri.toString());
                o.put("lokasi", "Download/KasirKu/" + name);
                o.put("mime", mime);
                call.resolve(o);
            } catch (Exception e) {
                if (uri != null) { try { r.delete(uri, null, null); } catch (Exception ignore) { } }
                call.reject("Gagal menyimpan: " + e.getMessage());
            }
        } else {
            pending = bytes; pendingMime = mime; pendingName = name;
            Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            i.addCategory(Intent.CATEGORY_OPENABLE);
            i.setType(mime);
            i.putExtra(Intent.EXTRA_TITLE, name);
            startActivityForResult(call, i, "pickResult");
        }
    }

    @ActivityCallback
    private void pickResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        byte[] bytes = pending; String mime = pendingMime, name = pendingName;
        pending = null; pendingMime = null; pendingName = null;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null || bytes == null) {
            call.reject("Penyimpanan dibatalkan"); return;
        }
        Uri uri = result.getData().getData();
        try (OutputStream os = getContext().getContentResolver().openOutputStream(uri)) {
            if (os == null) throw new IOException("Tidak bisa menulis file");
            os.write(bytes);
            JSObject o = new JSObject();
            o.put("uri", uri.toString());
            o.put("lokasi", "lokasi yang kamu pilih (" + name + ")");
            o.put("mime", mime);
            call.resolve(o);
        } catch (Exception e) {
            call.reject("Gagal menyimpan: " + e.getMessage());
        }
    }

    @PluginMethod
    public void open(PluginCall call) {
        String uri = call.getString("uri");
        String mime = call.getString("mime", "*/*");
        if (uri == null) { call.reject("File tidak ditemukan"); return; }
        Intent i = new Intent(Intent.ACTION_VIEW);
        i.setDataAndType(Uri.parse(uri), mime);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        try { getContext().startActivity(i); call.resolve(); }
        catch (ActivityNotFoundException e) { call.reject("Tidak ada aplikasi untuk membuka file ini. Buka lewat aplikasi File / Download."); }
        catch (Exception e) { call.reject("Gagal membuka file: " + e.getMessage()); }
    }
}
