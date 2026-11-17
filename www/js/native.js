// Jembatan ke fitur Android (Capacitor). Di browser biasa semua fungsi ini diam saja,
// jadi web tetap jalan seperti semula.
(function () {
  const C = window.Capacitor;
  const isNative = !!(C && C.isNativePlatform && C.isNativePlatform());
  const cache = {};

  // PENTING: Capacitor.Plugins hanya berisi plugin yang sudah didaftarkan lewat registerPlugin().
  // Tanpa bundler (seperti proyek ini), kita harus mendaftarkannya sendiri.
  function plugin(name) {
    if (!C) return undefined;
    if (cache[name]) return cache[name];
    let p = C.Plugins && C.Plugins[name];
    if (!p && typeof C.registerPlugin === 'function') p = C.registerPlugin(name);
    if (p) cache[name] = p;
    return p;
  }

  const toBase64 = blob => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });

  // Simpan file ke cache lalu buka menu Bagikan Android (simpan ke Drive, WhatsApp, dll.)
  async function shareBlob(name, blob) {
    const Filesystem = plugin('Filesystem'), Share = plugin('Share');
    if (!Filesystem || !Share) throw new Error('Plugin Filesystem/Share tidak tersedia');
    const data = await toBase64(blob);
    const f = await Filesystem.writeFile({ path: name, data, directory: 'CACHE', recursive: true });
    await Share.share({ title: name, url: f.uri, dialogTitle: 'Simpan atau bagikan' });
  }

  // Simpan file langsung ke HP (Download/KasirKu). Mengembalikan { uri, lokasi, mime }.
  async function saveBlob(name, blob) {
    const FS = plugin('FileSaver'); if (!FS) throw new Error('Penyimpan file belum tersedia. Pasang ulang APK terbaru.');
    return FS.save({ name, mime: blob.type || 'application/octet-stream', data: await toBase64(blob) });
  }
  async function openSaved(info) { const FS = plugin('FileSaver'); if (!FS) throw new Error('Penyimpan file belum tersedia'); return FS.open({ uri: info.uri, mime: info.mime }); }

  // Tombol Back Android: tutup popup -> kembali ke tab Kasir -> keluar aplikasi
  function initBack() {
    const App = plugin('App'); if (!App) return;
    App.addListener('backButton', () => {
      const ov = document.querySelectorAll('.ov');
      if (ov.length) { ov[ov.length - 1].remove(); return; }
      const on = document.querySelector('nav button.on, .bnav button.on'), home = document.querySelector('nav button[data-t="kasir"], .bnav button[data-go="kasir"]');
      if (on && home && on !== home) { home.click(); return; }
      App.exitApp();
    });
  }

  window.KasirNative = { isNative, plugin, shareBlob, saveBlob, openSaved };
  if (isNative) {
    document.documentElement.classList.add('native');
    initBack();
    // sembunyikan splash bawaan Android begitu halaman siap
    const sp = plugin('SplashScreen'); if (sp) sp.hide().catch(() => {});
  }
})();
