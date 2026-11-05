package com.kasirku.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.OutputStream;
import java.util.Set;
import java.util.UUID;

/**
 * Printer thermal Bluetooth Classic (SPP / RFCOMM) untuk struk ESC/POS.
 * Printer harus sudah di-pairing lewat Pengaturan Bluetooth Android.
 * JS: Capacitor.registerPlugin('BtPrinter') -> list(), print({address, data(base64)}), openSettings()
 */
@CapacitorPlugin(
    name = "BtPrinter",
    permissions = { @Permission(alias = "bluetooth", strings = { Manifest.permission.BLUETOOTH_CONNECT }) }
)
public class BtPrinterPlugin extends Plugin {

    private static final UUID SPP = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private final Object lock = new Object();

    /** Android 12+ butuh izin BLUETOOTH_CONNECT saat runtime; di bawahnya cukup izin di manifest. */
    private boolean permissionOk() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.S
            || getPermissionState("bluetooth") == PermissionState.GRANTED;
    }

    private BluetoothAdapter adapter() {
        BluetoothManager bm = (BluetoothManager) getContext().getSystemService(Context.BLUETOOTH_SERVICE);
        return bm == null ? null : bm.getAdapter();
    }

    @PluginMethod
    public void list(PluginCall call) {
        if (!permissionOk()) {
            requestPermissionForAlias("bluetooth", call, "permCallback");
            return;
        }
        doList(call);
    }

    @PluginMethod
    public void print(PluginCall call) {
        if (!permissionOk()) {
            requestPermissionForAlias("bluetooth", call, "permCallback");
            return;
        }
        doPrint(call);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_BLUETOOTH_SETTINGS);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("Tidak bisa membuka pengaturan Bluetooth");
        }
    }

    @PermissionCallback
    private void permCallback(PluginCall call) {
        if (!permissionOk()) {
            call.reject("Izin Bluetooth ditolak. Aktifkan di Pengaturan > Aplikasi > KasirKu > Izin.");
            return;
        }
        String m = call.getMethodName();
        if ("list".equals(m)) doList(call);
        else if ("print".equals(m)) doPrint(call);
        else call.reject("Metode tidak dikenal");
    }

    @SuppressLint("MissingPermission")
    private void doList(PluginCall call) {
        try {
            BluetoothAdapter ad = adapter();
            if (ad == null) {
                call.reject("Perangkat ini tidak mendukung Bluetooth");
                return;
            }
            if (!ad.isEnabled()) {
                call.reject("Bluetooth belum menyala. Nyalakan Bluetooth lalu coba lagi.");
                return;
            }
            JSArray arr = new JSArray();
            Set<BluetoothDevice> bonded = ad.getBondedDevices();
            if (bonded != null) {
                for (BluetoothDevice d : bonded) {
                    JSObject o = new JSObject();
                    String name = d.getName();
                    o.put("name", name == null ? d.getAddress() : name);
                    o.put("address", d.getAddress());
                    arr.put(o);
                }
            }
            JSObject res = new JSObject();
            res.put("devices", arr);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Gagal membaca daftar Bluetooth: " + e.getMessage());
        }
    }

    @SuppressLint("MissingPermission")
    private void doPrint(final PluginCall call) {
        final String address = call.getString("address");
        final String b64 = call.getString("data");
        if (address == null || b64 == null) {
            call.reject("address dan data wajib diisi");
            return;
        }
        final BluetoothAdapter ad = adapter();
        if (ad == null || !ad.isEnabled()) {
            call.reject("Bluetooth belum menyala");
            return;
        }
        final byte[] bytes;
        try {
            bytes = Base64.decode(b64, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("Data cetak tidak valid");
            return;
        }

        new Thread(new Runnable() {
            @Override
            public void run() {
                synchronized (lock) {
                    BluetoothSocket socket = null;
                    try {
                        BluetoothDevice dev = ad.getRemoteDevice(address);
                        ad.cancelDiscovery();
                        try {
                            socket = connect(dev);
                        } catch (Exception ce) {
                            // belum ada data terkirim => aman dicoba ulang dari aplikasi
                            call.reject("Tidak bisa terhubung ke printer: " + ce.getMessage()
                                + ". Pastikan printer menyala, dalam jangkauan, dan sudah di-pairing.", "CONNECT_FAILED");
                            return;
                        }
                        OutputStream out = socket.getOutputStream();
                        int off = 0;
                        final int chunk = 512;
                        while (off < bytes.length) {
                            int n = Math.min(chunk, bytes.length - off);
                            out.write(bytes, off, n);
                            out.flush();
                            off += n;
                            Thread.sleep(25);
                        }
                        // beri waktu printer menghabiskan buffer sebelum koneksi ditutup
                        Thread.sleep(Math.min(4000, 400 + bytes.length / 20));
                        call.resolve();
                    } catch (Exception e) {
                        call.reject("Gagal mencetak: " + e.getMessage()
                            + ". Pastikan printer menyala, sudah di-pairing, dan tidak dipakai aplikasi lain.");
                    } finally {
                        if (socket != null) {
                            try { socket.close(); } catch (Exception ignored) { }
                        }
                    }
                }
            }
        }).start();
    }

    /** Coba soket aman dulu, lalu soket tak-aman (sebagian printer murah butuh ini). */
    @SuppressLint("MissingPermission")
    private BluetoothSocket connect(BluetoothDevice dev) throws Exception {
        try {
            BluetoothSocket s = dev.createRfcommSocketToServiceRecord(SPP);
            s.connect();
            return s;
        } catch (Exception first) {
            BluetoothSocket s2 = dev.createInsecureRfcommSocketToServiceRecord(SPP);
            s2.connect();
            return s2;
        }
    }
}
