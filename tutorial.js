/* Tutorial penggunaan portal: tur terpandu yang tampil otomatis setelah login pertama kali
 * (per username & peran), lalu bisa dibuka lagi kapan saja lewat tombol "Tutorial" di bilah atas.
 * Tur menyorot elemen asli di portal. Langkah yang elemennya tidak tampil (mis. filter kosong
 * atau tombol khusus Admin saat login sebagai Peserta) dilewati otomatis. */
(function () {
  'use strict';

  const SEEN_PREFIX = 'portal_ukmppdh_2026_tutorial_seen_v1_';
  const MARGIN = 12;
  const PAD = 6;

  let overlay = null;
  let steps = [];
  let idx = 0;
  let lastFocus = null;
  let rafId = 0;
  let view = 'portal';
  let busy = false;
  let simStarted = false;
  let canStart = true;
  let demo = { id: null, storage: null, lastOpened: null };

  // ==================== UTIL ====================
  function session() {
    try {
      return typeof currentSession !== 'undefined' && currentSession ? currentSession : null;
    } catch (e) {
      return null;
    }
  }

  function seenKey() {
    const s = session();
    if (!s) return null;
    const name = String(s.username || '').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    return `${SEEN_PREFIX}${s.role === 'admin' ? 'admin' : 'user'}_${name}`;
  }

  function hasSeen() {
    const key = seenKey();
    if (!key) return true;
    try {
      return !!localStorage.getItem(key);
    } catch (e) {
      return true; // penyimpanan diblokir: jangan memunculkan tur berulang-ulang
    }
  }

  function markSeen() {
    const key = seenKey();
    if (!key) return;
    try {
      localStorage.setItem(key, String(Date.now()));
    } catch (e) {}
  }

  function isAdminSession() {
    const s = session();
    return !!(s && s.role === 'admin');
  }

  // Elemen di dalam iframe paket dibungkus agar posisinya terbaca dalam koordinat halaman portal.
  function resolveFrame(step) {
    const frame = document.getElementById('exam-frame');
    let doc;
    try { doc = frame && frame.contentDocument; } catch (e) { return null; }
    if (!doc || !doc.body) return null;
    for (const sel of [].concat(step.frame)) {
      let el = null;
      try { el = typeof sel === 'function' ? sel(doc) : doc.querySelector(sel); } catch (e) {}
      if (!el || !el.getClientRects().length) continue;
      const r0 = el.getBoundingClientRect();
      if (r0.width <= 0 || r0.height <= 0) continue;
      return {
        isConnected: true,
        getClientRects: () => el.getClientRects(),
        getBoundingClientRect() {
          const f = frame.getBoundingClientRect();
          const r = el.getBoundingClientRect();
          return { left: f.left + r.left, top: f.top + r.top, width: r.width, height: r.height, right: f.left + r.right, bottom: f.top + r.bottom };
        },
        scrollIntoView: (o) => { try { el.scrollIntoView(o); } catch (e) {} }
      };
    }
    return null;
  }

  function resolve(step) {
    if (step.frame) return resolveFrame(step);
    if (!step.target) return null;
    try {
      return typeof step.target === 'function' ? step.target() : document.querySelector(step.target);
    } catch (e) {
      return null;
    }
  }

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && el.getClientRects().length > 0;
  }

  // ==================== ISI TUTORIAL ====================
  function buildSteps(admin) {
    const list = [];

    list.push({
      title: 'Selamat datang di Portal UKMPPDH',
      body: `
        <p>Tur singkat ini menjelaskan semua fitur portal, dari memilih paket soal sampai melihat riwayat hasil.</p>
        <p>Anda bisa melewatinya kapan saja dan membukanya lagi lewat tombol <strong>Tutorial</strong> di bilah atas.</p>
        ${admin ? '<p>Anda masuk sebagai <strong>Admin</strong>, jadi ada tambahan penjelasan tentang upload paket ke GitHub.</p>' : ''}`
    });

    list.push({
      title: 'Akun Anda',
      target: () => {
        const badge = document.getElementById('session-role-badge');
        return badge ? badge.parentElement : null;
      },
      body: `
        <p>Di kiri atas tampil peran dan username Anda.</p>
        <p>Progres, penanda selesai, dan riwayat dipisah per username. Pakai username yang sama setiap kali masuk agar data Anda tetap terbaca.</p>`
    });

    list.push({
      title: 'Ringkasan paket',
      target: () => {
        const el = document.getElementById('stat-total-packages');
        return el && el.parentElement ? el.parentElement.parentElement : null;
      },
      body: `<p>Menampilkan jumlah paket Try Out, total soal, dan berapa paket yang sudah Anda tandai <strong>Selesai</strong>.</p>`
    });

    list.push({
      title: 'Cari paket',
      target: '#search-input',
      body: `
        <p>Ketik nama kampus atau judul paket untuk menyaring daftar.</p>
        <ul>
          <li>Di desktop, tekan <kbd>/</kbd> untuk langsung mengetik di kolom ini.</li>
          <li>Tekan <kbd>Esc</kbd> untuk menghapus pencarian.</li>
        </ul>`
    });

    list.push({
      title: 'Filter paket',
      target: () => {
        const chip = document.getElementById('chip-all');
        return chip ? chip.parentElement : null;
      },
      body: `
        <ul>
          <li><strong>Semua</strong>: seluruh paket.</li>
          <li><strong>≥ 95 Soal</strong> dan <strong>&lt; 95 Soal</strong>: menyaring menurut jumlah soal.</li>
          <li><strong>OSCE</strong>: hanya paket yang menyertakan latihan OSCE.</li>
          <li><strong>Belum Selesai</strong>: menyembunyikan paket yang sudah Anda tandai selesai.</li>
        </ul>`
    });

    list.push({
      title: 'Kartu paket',
      target: '#packages-grid .pkg-card',
      body: `
        <p>Setiap kartu adalah satu paket Try Out.</p>
        <ul>
          <li>Badge di kiri atas adalah kode kampus. <strong>+ OSCE</strong> berarti ada latihan OSCE, dan <strong>Terakhir</strong> menandai paket yang terakhir Anda buka.</li>
          <li>Di bawah judul tertera jumlah soal dan durasi.</li>
        </ul>`
    });

    list.push({
      title: 'Tandai selesai',
      target: '#packages-grid .pkg-card button[title="Tandai selesai"]',
      body: `
        <p>Tekan <strong>Tandai</strong> untuk menandai paket sebagai selesai, dan tekan lagi untuk membatalkan.</p>
        <p>Ini penanda pribadi Anda. Penanda dipakai oleh angka <strong>Selesai</strong> di ringkasan dan filter <strong>Belum Selesai</strong>.</p>`
    });

    list.push({
      title: 'Mulai simulasi',
      target: '#packages-grid .pkg-card button[onclick^="openExam"]',
      body: `
        <p>Tekan <strong>Mulai Simulasi</strong> untuk membuka paket di layar penuh. Pada paket yang sudah ditandai selesai, tombolnya berubah menjadi <strong>Ulangi Simulasi</strong>.</p>
        <p>Paket mulai dimuat saat kartu disorot kursor atau disentuh, jadi biasanya terbuka cepat.</p>`
    });

    list.push({
      title: 'Riwayat pengerjaan',
      target: 'nav button[onclick="PortalHistory.openModal()"]',
      body: `
        <p>Setiap ujian yang Anda selesaikan tercatat otomatis: skor, jumlah benar, salah, dan kosong, serta modenya.</p>
        <ul>
          <li><strong>Buka</strong> menampilkan kembali hasil dan pembahasannya.</li>
          <li><strong>Hapus</strong> membuang satu catatan.</li>
          <li>Riwayat hanya tersimpan di browser perangkat ini, dan tidak ikut terbawa ke perangkat lain.</li>
        </ul>`
    });

    list.push({
      title: 'Mode gelap / terang',
      target: 'nav button[onclick="togglePortalTheme()"]',
      body: `<p>Mengganti tampilan terang dan gelap. Pilihan Anda tersimpan dan ikut diterapkan ke tampilan soal.</p>`
    });

    if (admin) {
      list.push({
        title: 'Upload ke GitHub (Admin)',
        target: '#btn-open-gh-sync',
        body: `
          <p>Membuka panel untuk mengunggah dan mengelola paket soal di repository. Panel punya tiga tab; penjelasannya ada beberapa langkah lagi.</p>`
      });
      list.push({
        title: 'PIN Admin',
        target: '#btn-admin-settings',
        body: `<p>Mengganti PIN login Admin (minimal 4 karakter). PIN baru hanya tersimpan di perangkat ini.</p>`
      });
    }

    list.push({
      title: 'Keluar',
      target: 'nav button[onclick="logoutUser()"]',
      body: `
        <p>Dipakai untuk ganti akun. Progres dan riwayat tetap tersimpan di perangkat ini.</p>
        <p>Untuk Peserta, pilihan <strong>Ingat perangkat ini</strong> ikut dilupakan, sehingga login berikutnya perlu mengisi username lagi.</p>`
    });

    // ----- Layar pengerjaan soal: paket asli dibuka, simulasi dimulai sungguhan, bagiannya disorot -----
    list.push({
      view: 'exam', phase: 'menu',
      title: 'Layar pengerjaan soal',
      target: '#exam-view > div:first-child',
      body: `
        <p>Portal baru saja membuka satu paket soal contoh. Setelah menekan <strong>Mulai Simulasi</strong>, inilah layar tempat Anda mengerjakan soal. Yang bisa Anda lakukan di sini:</p>
        <ul>
          <li>Memilih <strong>Mode Ujian</strong> atau <strong>Mode Latihan</strong> lalu memulai.</li>
          <li>Menjawab soal, berpindah soal, dan menandai soal yang masih ragu.</li>
          <li>Melompat ke nomor soal tertentu dan memantau timer serta progres.</li>
          <li>Menyelesaikan ujian lalu melihat skor dan pembahasan.</li>
          <li>Berpindah paket, mengganti tema, dan menandai paket selesai lewat bilah di atas.</li>
        </ul>
        <p>Semuanya dijelaskan satu per satu berikut ini. Paket contoh ini hanya untuk tur, tidak ada yang tercatat.</p>`
    });

    list.push({
      view: 'exam', phase: 'menu',
      title: 'Kembali ke daftar paket',
      target: '#exam-view button[onclick="closeExam()"]',
      body: `
        <p><strong>Pilih Soal Lain</strong> (<strong>Portal</strong> di HP) membawa Anda kembali ke daftar paket.</p>
        <p>Jika ujian sedang berjalan, portal meminta konfirmasi lebih dulu supaya jawaban tidak hilang tanpa sengaja. Hal yang sama berlaku untuk tombol Kembali di HP dan menutup tab.</p>`
    });

    list.push({
      view: 'exam', phase: 'menu', optional: true,
      title: 'Pindah paket cepat',
      target: '#quick-switcher',
      body: `<p>Di layar lebar, daftar ini dipakai untuk berpindah ke paket lain tanpa kembali ke daftar paket.</p>`
    });

    list.push({
      view: 'exam', phase: 'menu',
      title: 'Tema di layar soal',
      target: '#exam-view button[title="Ubah Tema"]',
      body: `<p>Mengganti terang/gelap langsung di layar soal. Pilihannya sama dengan di portal.</p>`
    });

    list.push({
      view: 'exam', phase: 'menu',
      title: 'Tandai Selesai',
      target: '#btn-toggle-done',
      body: `<p>Menandai paket yang sedang dibuka sebagai selesai, supaya terhitung di ringkasan dan filter <strong>Belum Selesai</strong> pada portal. Tekan lagi untuk membatalkan.</p>`
    });

    list.push({
      view: 'exam', phase: 'menu', clear: true,
      title: 'Memilih mode',
      body: `
        <p>Layar awal paket menawarkan dua cara mengerjakan:</p>
        <ul>
          <li><strong>Mode Ujian</strong>: ada timer hitung mundur dan fitur ragu-ragu. Skor dan pembahasan baru tampil setelah selesai.</li>
          <li><strong>Mode Latihan</strong>: tanpa timer. Begitu Anda menjawab, status benar/salah dan pembahasan langsung muncul.</li>
        </ul>
        <p>Beberapa paket punya pilihan tambahan seperti durasi, bidang, atau acak soal. Berikutnya tur memulai simulasi contoh.</p>`
    });

    list.push({
      view: 'exam', phase: 'sim',
      title: 'Soal dan pilihan jawaban',
      frame: ['#question-card', '#q-text'],
      body: `
        <p>Simulasi contoh sudah dimulai. Soal tampil di sini. Klik salah satu pilihan untuk menjawab; Anda bisa mengganti jawaban selama ujian belum diakhiri.</p>
        <p>Di Mode Latihan, status benar/salah dan pembahasan langsung muncul setelah memilih.</p>`
    });

    list.push({
      view: 'exam', phase: 'sim',
      title: 'Progres dan timer',
      frame: ['#cbt-screen header', '#timer-box', '#header-progress'],
      body: `
        <p>Bilah ini menampilkan mode yang dipakai, jumlah soal yang sudah terjawab, dan (di Mode Ujian) sisa waktu.</p>
        <p>Jika layar HP mati atau tab ditinggal, timer menyesuaikan dengan waktu sebenarnya saat Anda kembali.</p>`
    });

    list.push({
      view: 'exam', phase: 'sim',
      title: 'Berpindah soal',
      frame: [(d) => { const n = d.querySelector('#btn-next'); return n ? n.parentElement : null; }, '#btn-next'],
      body: `
        <ul>
          <li><strong>Sebelumnya</strong> dan <strong>Selanjutnya</strong> berpindah satu soal. Di soal terakhir tombol berubah menjadi <strong>Selesai</strong>.</li>
          <li>Di keyboard, tekan <kbd>←</kbd> <kbd>→</kbd> (saat tidak sedang mengetik).</li>
        </ul>`
    });

    list.push({
      view: 'exam', phase: 'sim',
      title: 'Tandai ragu-ragu',
      frame: ['#btn-flag'],
      body: `<p>Tekan untuk menandai soal yang masih ragu supaya mudah dicari lagi. Tanda tampil di daftar nomor soal, dan tombol yang sama dipakai untuk melepasnya.</p>`
    });

    list.push({
      view: 'exam', phase: 'sim',
      title: 'Daftar nomor soal',
      frame: ['#nav-grid-desktop', 'button[onclick*="toggleMobileNav"]'],
      body: `
        <p>Klik nomor untuk melompat langsung ke soal itu. Warna nomor menunjukkan soal yang sudah dijawab, belum dijawab, dan yang ditandai ragu-ragu.</p>
        <p>Di HP, daftar ini dibuka lewat tombol nomor di bilah atas.</p>`
    });

    list.push({
      view: 'exam', phase: 'sim',
      title: 'Selesai ujian',
      frame: ['button[onclick="openFinishModal()"]'],
      body: `
        <p>Tekan <strong>Selesai Ujian</strong> bila sudah selesai. Portal meminta konfirmasi dulu, karena setelah diakhiri jawaban tidak bisa diubah.</p>
        <p>Setelah itu skor beserta pembahasan tiap soal tampil, dan hasilnya otomatis masuk ke <strong>Riwayat</strong> sehingga bisa dibuka lagi kapan saja.</p>`
    });

    list.push({
      view: 'exam', phase: 'sim', clear: true,
      title: 'Simpan dan lanjutkan sesi',
      body: `
        <ul>
          <li>Jawaban disimpan otomatis setiap beberapa detik selama ujian berjalan.</li>
          <li>Saat paket dibuka lagi, muncul <strong>Lanjutkan sesi sebelumnya?</strong>. <strong>Lanjutkan</strong> meneruskan dari sisa waktu terakhir, <strong>Mulai Baru</strong> mengulang dari awal.</li>
          <li>Bila portal menyebut sebuah paket <strong>tidak menyimpan progres</strong>, selesaikan dulu sebelum keluar.</li>
        </ul>
        <p>Setelah Anda menekan Lanjut, paket contoh ini ditutup dan tidak meninggalkan jawaban apa pun.</p>`
    });

    // ----- Panel Upload ke GitHub (Admin): panel asli dibuka dan tab-nya disorot -----
    if (admin) {
      list.push({
        view: 'admin',
        tab: 'upload',
        title: 'Admin: tab Upload Soal',
        target: '#gh-panel-upload',
        body: `
          <ol>
            <li>Pilih file soal berformat <strong>.html</strong>. Judul terisi otomatis bila masih kosong.</li>
            <li>Isi <strong>Kode Singkat</strong>, <strong>Institusi</strong>, <strong>Judul</strong>, <strong>Jumlah Soal</strong>, <strong>Durasi</strong>, dan deskripsi. Centang <strong>OSCE</strong> bila ada materi OSCE.</li>
            <li>Tekan <strong>Upload ke GitHub</strong>. Paket baru muncul di daftar untuk semua peserta.</li>
          </ol>
          <p>Upload hanya bisa bila banner hijau <strong>Siap upload</strong> tampil. Bila muncul kotak <strong>Buka Kunci</strong>, masukkan Sandi Enkripsi.</p>`
      });

      list.push({
        view: 'admin',
        tab: 'manage',
        title: 'Admin: tab Kelola Paket',
        target: '#gh-panel-manage',
        body: `
          <ul>
            <li>Menampilkan paket yang pernah diunggah. <strong>Muat Ulang</strong> menyegarkan daftar.</li>
            <li><strong>Hapus</strong> membuang file dan entrinya dari GitHub, dan tidak bisa dibatalkan.</li>
          </ul>`
      });

      list.push({
        view: 'admin',
        tab: 'settings',
        title: 'Admin: tab Pengaturan',
        target: '#gh-panel-settings',
        body: `
          <ul>
            <li>Isi Owner, Repository, Branch, dan Personal Access Token dengan izin <em>Contents: Read and write</em>.</li>
            <li>Isi <strong>Sandi Enkripsi</strong> (minimal 6 karakter, jangan sama dengan PIN Admin), lalu <strong>Simpan &amp; Sinkronkan ke GitHub</strong>. Di perangkat lain cukup memasukkan sandi itu lewat <strong>Buka Kunci</strong>.</li>
            <li><strong>Tes Koneksi</strong> memeriksa token dan izin tulis. <strong>Simpan Lokal Saja</strong> menyimpan hanya di browser ini. <strong>Hapus Sesi Lokal</strong> menghapus token dari browser ini.</li>
          </ul>`
      });
    }

    list.push({
      title: 'Selesai, selamat berlatih!',
      target: '#btn-tutorial',
      doneLabel: 'Mulai Berlatih',
      body: `<p>Anda bisa membuka tutorial ini lagi kapan saja lewat tombol <strong>Tutorial</strong> ini.</p>`
    });

    return list;
  }

  // ==================== TAMPILAN ====================
  function injectStyle() {
    if (document.getElementById('portal-tutorial-style')) return;
    const style = document.createElement('style');
    style.id = 'portal-tutorial-style';
    style.textContent = `
      #portal-tutorial { position: fixed; inset: 0; z-index: 120; }
      #portal-tutorial .pt-block { position: absolute; inset: 0; }
      #portal-tutorial .pt-block.pt-dim { background: rgba(2, 6, 23, 0.62); }
      #portal-tutorial .pt-spot {
        position: absolute; display: none; pointer-events: none; border-radius: 14px;
        box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.92), 0 0 0 9999px rgba(2, 6, 23, 0.62);
        transition: left .18s ease, top .18s ease, width .18s ease, height .18s ease;
      }
      #portal-tutorial .pt-card {
        position: absolute; overflow-y: auto; box-sizing: border-box;
        background: var(--bg-surface); color: var(--text-primary);
        border: 1px solid var(--border-color); border-radius: 16px;
        box-shadow: 0 18px 48px -12px rgba(0, 0, 0, 0.45);
      }
      #portal-tutorial .pt-bar { height: 3px; background: var(--bg-subtle); }
      #portal-tutorial .pt-bar > div { height: 100%; background: var(--accent-bg); transition: width .2s ease; }
      #portal-tutorial .pt-inner { padding: 16px 18px 14px; }
      #portal-tutorial .pt-count { font-size: 11px; font-weight: 700; color: var(--text-muted); letter-spacing: .02em; }
      #portal-tutorial .pt-title { font-size: 16px; font-weight: 800; margin: 2px 0 8px; line-height: 1.3; }
      #portal-tutorial .pt-body { font-size: 13px; line-height: 1.6; color: var(--text-secondary); }
      #portal-tutorial .pt-body p { margin: 0 0 8px; }
      #portal-tutorial .pt-body ul, #portal-tutorial .pt-body ol { margin: 4px 0 8px; padding-left: 18px; }
      #portal-tutorial .pt-body ul { list-style: disc; }
      #portal-tutorial .pt-body ol { list-style: decimal; }
      #portal-tutorial .pt-body li { margin: 4px 0; }
      #portal-tutorial .pt-body strong { color: var(--text-primary); }
      #portal-tutorial .pt-body kbd {
        font-family: inherit; font-size: 11px; font-weight: 700; padding: 1px 6px; border-radius: 6px;
        background: var(--bg-subtle); border: 1px solid var(--border-strong); color: var(--text-primary);
      }
      #portal-tutorial .pt-actions { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 12px; }
      #portal-tutorial .pt-actions .pt-right { display: flex; gap: 8px; }
      #portal-tutorial button[data-pt] { height: 38px; padding: 0 14px; border-radius: 12px; font-size: 12px; font-weight: 700; }
      #portal-tutorial button[data-pt="skip"] { background: transparent; border: 0; color: var(--text-muted); padding: 0 6px; }
      #portal-tutorial button[data-pt="skip"]:hover { color: var(--text-primary); }
      @media (prefers-reduced-motion: reduce) {
        #portal-tutorial .pt-spot, #portal-tutorial .pt-bar > div { transition: none; }
      }
    `;
    document.head.appendChild(style);
  }

  function ensureInView(el) {
    if (!el || el.closest('nav')) return;
    const r = el.getBoundingClientRect();
    if (r.top < 64 || r.bottom > window.innerHeight - 8) {
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
    }
  }

  function layout() {
    rafId = 0;
    if (!overlay) return;
    const step = steps[idx];
    const card = overlay.querySelector('.pt-card');
    const spot = overlay.querySelector('.pt-spot');
    const block = overlay.querySelector('.pt-block');
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const mobile = vw < 640;

    const cw = mobile ? vw - MARGIN * 2 : Math.min(380, vw - MARGIN * 2);
    card.style.width = cw + 'px';
    card.style.maxHeight = (vh - MARGIN * 2) + 'px';
    const ch = card.offsetHeight;

    const target = step.clear ? null : resolve(step);
    let left;
    let top;

    if (step.clear || (step.frame && !(target && isVisible(target)))) {
      // Halaman asli dibiarkan terlihat jelas; kartu diletakkan di sudut bawah
      spot.style.display = 'none';
      block.classList.remove('pt-dim');
      left = mobile ? MARGIN : Math.max(MARGIN, vw - cw - MARGIN);
      top = vh - ch - MARGIN;
    } else if (target && isVisible(target)) {
      const r = target.getBoundingClientRect();
      spot.style.display = 'block';
      spot.style.left = (r.left - PAD) + 'px';
      spot.style.top = (r.top - PAD) + 'px';
      spot.style.width = (r.width + PAD * 2) + 'px';
      spot.style.height = (r.height + PAD * 2) + 'px';
      block.classList.remove('pt-dim');

      if (r.height > vh * 0.55) {
        // Target tinggi (mis. panel): kartu di sisi kanan/bawah agar tidak menutupinya
        left = mobile ? MARGIN : Math.max(MARGIN, vw - cw - MARGIN);
        top = vh - ch - MARGIN;
      } else if (mobile) {
        left = MARGIN;
        top = (r.top + r.height / 2) > vh / 2 ? MARGIN : vh - ch - MARGIN;
      } else {
        const gap = 14;
        if (r.bottom + PAD + gap + ch <= vh - MARGIN) top = r.bottom + PAD + gap;
        else if (r.top - PAD - gap - ch >= MARGIN) top = r.top - PAD - gap - ch;
        else top = Math.max(MARGIN, vh - ch - MARGIN);
        left = Math.min(Math.max(MARGIN, r.left), vw - cw - MARGIN);
      }
    } else {
      spot.style.display = 'none';
      block.classList.add('pt-dim');
      left = Math.max(MARGIN, (vw - cw) / 2);
      top = Math.max(MARGIN, (vh - ch) / 2);
    }

    card.style.left = left + 'px';
    card.style.top = Math.max(MARGIN, top) + 'px';
  }

  function scheduleLayout() {
    if (!rafId) rafId = requestAnimationFrame(layout);
  }

  function render() {
    const step = steps[idx];
    const last = idx === steps.length - 1;
    const card = overlay.querySelector('.pt-card');

    card.querySelector('.pt-count').textContent = `Langkah ${idx + 1} dari ${steps.length}`;
    card.querySelector('.pt-title').textContent = step.title;
    card.querySelector('.pt-body').innerHTML = step.body;
    card.querySelector('.pt-bar > div').style.width = ((idx + 1) / steps.length * 100) + '%';
    card.scrollTop = 0;

    const prev = card.querySelector('[data-pt="prev"]');
    const next = card.querySelector('[data-pt="next"]');
    const skip = card.querySelector('[data-pt="skip"]');
    prev.style.visibility = idx === 0 ? 'hidden' : 'visible';
    skip.style.visibility = last ? 'hidden' : 'visible';
    next.textContent = last ? (step.doneLabel || 'Selesai') : 'Lanjut';

    if (step.frame) {
      const fe = resolve(step);
      if (fe) fe.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    } else if (!step.clear) {
      ensureInView(resolve(step));
    }
    layout();
    scheduleLayout();
    // Posisi di dalam iframe bisa bergeser sesaat setelah scroll: hitung ulang sebentar kemudian
    [120, 400].forEach((ms) => setTimeout(() => { if (overlay && steps[idx] === step) scheduleLayout(); }, ms));
    next.focus({ preventScroll: true });
  }

  // ==================== PERGANTIAN TAMPILAN (portal / layar soal / panel admin) ====================
  // ----- Data paket contoh: dipulihkan seperti semula setelah tur -----
  const PROGRESS_DB = 'portal_ukmppdh_progress';
  const PROGRESS_STORE = 'sessions';

  function progressDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(PROGRESS_DB, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(PROGRESS_STORE)) {
          req.result.createObjectStore(PROGRESS_STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function sessionOp(mode, work) {
    try {
      const db = await progressDb();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(PROGRESS_STORE, mode);
        const req = work(tx.objectStore(PROGRESS_STORE));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = tx.onabort = () => reject(tx.error);
      });
    } catch (e) {
      return null;
    }
  }

  const sessionKey = (pkgId) => `${typeof getUserProgressKey === 'function' ? getUserProgressKey() : 'guest'}|builtin|${pkgId}`;

  function snapshotStorage() {
    const snap = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        snap[k] = localStorage.getItem(k);
      }
    } catch (e) {}
    return snap;
  }

  function restoreStorage(snap) {
    if (!snap) return;
    try {
      const now = [];
      for (let i = 0; i < localStorage.length; i++) now.push(localStorage.key(i));
      now.forEach((k) => { if (!(k in snap)) localStorage.removeItem(k); });
      Object.keys(snap).forEach((k) => { if (localStorage.getItem(k) !== snap[k]) localStorage.setItem(k, snap[k]); });
    } catch (e) {}
  }

  const wait = (ms) => new Promise((res) => setTimeout(res, ms));

  async function leaveView() {
    const was = view;
    view = 'portal';
    if (was === 'exam') {
      const pkgId = demo.id;
      const snap = demo.storage;
      const prevLast = demo.lastOpened;
      demo = { id: null, storage: null, lastOpened: null };
      simStarted = false;

      try { if (window.PortalRuntime) window.PortalRuntime.reset(); } catch (e) {} // tutup tanpa konfirmasi
      if (history.state && history.state.exam) {
        await new Promise((res) => {
          const done = () => { window.removeEventListener('popstate', done); res(); };
          window.addEventListener('popstate', done);
          try { history.back(); } catch (e) { done(); }
          setTimeout(done, 400);
        });
      }
      await wait(300); // beri waktu simpan-otomatis paket selesai sebelum dibersihkan
      if (pkgId) await sessionOp('readwrite', (st) => st.delete(sessionKey(pkgId)));
      restoreStorage(snap);
      try {
        if (typeof progress !== 'undefined' && progress) progress.lastOpened = prevLast;
        if (typeof renderCards === 'function') renderCards();
      } catch (e) {}
    } else if (was === 'admin') {
      const m = document.getElementById('gh-sync-modal');
      if (m) m.classList.add('hidden');
    }
  }

  async function startSimInFrame() {
    const frame = document.getElementById('exam-frame');
    let win;
    try { win = frame.contentWindow; } catch (e) { return; }
    if (!win) return;
    for (const name of ['startSimulation', 'startNewSimulation', 'startNewSession', 'startQuiz', 'startSession']) {
      if (typeof win[name] === 'function') {
        try {
          win[name]();
          simStarted = true;
          await wait(300);
          return;
        } catch (e) {}
      }
    }
    try {
      const btn = win.document.querySelector('#btn-start, button[onclick*="start" i]');
      if (btn) {
        btn.click();
        simStarted = true;
        await wait(300);
      }
    } catch (e) {}
  }

  async function enterView(next) {
    if (next === view) return true;
    await leaveView();
    if (!overlay) return false;
    if (next === 'portal') return true;

    if (next === 'exam') {
      const pkgs = (typeof getAllPackages === 'function' ? getAllPackages() : [])
        .filter((p) => p && p.id && p.source !== 'cloud')
        .sort((a, b) => (Number(a.questions) || 0) - (Number(b.questions) || 0));
      if (!pkgs.length || typeof openExam !== 'function') return false;

      // Pilih paket yang belum punya sesi tersimpan, supaya sesi asli Anda tidak tertimpa
      let chosen = null;
      for (const p of pkgs.slice(0, 6)) {
        if (!(await sessionOp('readonly', (st) => st.get(sessionKey(p.id))))) { chosen = p; break; }
      }
      canStart = !!chosen;
      if (!chosen) chosen = pkgs[0];
      if (!overlay) return false;

      demo = {
        id: chosen.id,
        storage: snapshotStorage(),
        lastOpened: (typeof progress !== 'undefined' && progress) ? progress.lastOpened : null
      };
      await openExam(chosen.id);
      const examView = document.getElementById('exam-view');
      if (!overlay || !examView || examView.classList.contains('hidden')) {
        const d = demo;
        demo = { id: null, storage: null, lastOpened: null };
        restoreStorage(d.storage);
        return false;
      }
      view = 'exam';
      simStarted = false;
      const frame = document.getElementById('exam-frame');
      await new Promise((res) => {
        const done = () => res();
        try {
          const d = frame.contentDocument;
          if (d && d.readyState === 'complete' && d.body && d.body.children.length) return done();
        } catch (e) {}
        frame.addEventListener('load', done, { once: true });
        setTimeout(done, 4000);
      });
      await wait(150);
      return !!overlay;
    }

    if (next === 'admin') {
      const btn = document.getElementById('btn-open-gh-sync');
      if (!btn) return false;
      btn.click();
      for (let i = 0; i < 30 && overlay; i++) {
        const m = document.getElementById('gh-sync-modal');
        if (m && !m.classList.contains('hidden')) {
          view = 'admin';
          return true;
        }
        await wait(100);
      }
      return false;
    }
    return false;
  }

  async function go(delta) {
    if (busy || !overlay) return;
    busy = true;
    const nextBtn = overlay.querySelector('[data-pt="next"]');
    const prevBtn = overlay.querySelector('[data-pt="prev"]');
    const nextLabel = nextBtn ? nextBtn.textContent : '';
    if (nextBtn) { nextBtn.disabled = true; nextBtn.textContent = 'Memuat…'; }
    if (prevBtn) prevBtn.disabled = true;
    try {
      let to = idx + delta;
      while (overlay) {
        if (to < 0) return;
        if (to >= steps.length) {
          busy = false;
          close();
          return;
        }
        const step = steps[to];
        const wantView = step.view || 'portal';

        // Kembali ke langkah sebelum simulasi dimulai: muat ulang paket agar layarnya awal lagi
        if (wantView === 'exam' && step.phase === 'menu' && simStarted) await leaveView();
        if (!overlay) return;

        if (!(await enterView(wantView))) {
          to += delta; // tampilan tidak bisa dibuka: lewati langkah ini
          continue;
        }
        if (!overlay) return;

        if (step.phase === 'sim') {
          if (!canStart) { to += delta; continue; }
          if (!simStarted) await startSimInFrame();
          if (!simStarted) { to += delta; continue; }
        }
        if (step.tab) {
          const tabBtn = document.querySelector(`#gh-sync-modal [data-gh-tab="${step.tab}"]`);
          if (tabBtn) tabBtn.click();
          await wait(60);
        }
        if (step.optional && !isVisible(resolve(step))) {
          to += delta;
          continue;
        }
        idx = to;
        render();
        return;
      }
    } finally {
      busy = false;
      if (nextBtn) { nextBtn.disabled = false; if (nextBtn.textContent === 'Memuat…') nextBtn.textContent = nextLabel; }
      if (prevBtn) prevBtn.disabled = false;
    }
  }

  function onKeyDown(e) {
    if (!overlay) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopImmediatePropagation();
      go(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopImmediatePropagation();
      go(-1);
    } else if (e.key === '/') {
      e.preventDefault();
      e.stopImmediatePropagation();
    } else if (e.key === 'Tab') {
      // Fokus tetap berputar di dalam kartu tutorial
      const items = Array.from(overlay.querySelectorAll('button[data-pt]')).filter((b) => b.style.visibility !== 'hidden');
      if (!items.length) return;
      const first = items[0];
      const lastEl = items[items.length - 1];
      if (!overlay.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && document.activeElement === lastEl) {
        e.preventDefault();
        first.focus();
      }
    }
  }

  // ==================== KONTROL ====================
  function close() {
    if (!overlay) return;
    leaveView();
    overlay.remove();
    overlay = null;
    steps = [];
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('resize', scheduleLayout);
    window.removeEventListener('scroll', scheduleLayout, true);
    if (lastFocus && lastFocus.isConnected && typeof lastFocus.focus === 'function') {
      try { lastFocus.focus({ preventScroll: true }); } catch (e) {}
    }
    lastFocus = null;
  }

  function start() {
    const portal = document.getElementById('portal-view');
    if (!session() || !portal || portal.classList.contains('hidden')) return;
    close();

    // Hanya langkah yang elemennya benar-benar tampil (atau yang memang tanpa sorotan)
    steps = buildSteps(isAdminSession()).filter((s) => (s.view && s.view !== 'portal') || s.frame || !s.target || isVisible(resolve(s)));
    if (!steps.length) return;
    idx = 0;
    view = 'portal';
    busy = false;
    markSeen();

    injectStyle();
    lastFocus = document.activeElement;
    overlay = document.createElement('div');
    overlay.id = 'portal-tutorial';
    overlay.innerHTML = `
      <div class="pt-block"></div>
      <div class="pt-spot"></div>
      <div class="pt-card" role="dialog" aria-modal="true" aria-labelledby="pt-title" aria-describedby="pt-body">
        <div class="pt-bar"><div></div></div>
        <div class="pt-inner">
          <div class="pt-count" aria-live="polite"></div>
          <h3 class="pt-title" id="pt-title"></h3>
          <div class="pt-body" id="pt-body"></div>
          <div class="pt-actions">
            <button type="button" data-pt="skip">Lewati</button>
            <div class="pt-right">
              <button type="button" data-pt="prev" class="btn-secondary">Kembali</button>
              <button type="button" data-pt="next" class="btn-primary">Lanjut</button>
            </div>
          </div>
        </div>
      </div>`;
    overlay.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pt]');
      if (!btn) return;
      const act = btn.dataset.pt;
      if (act === 'next') go(1);
      else if (act === 'prev') go(-1);
      else if (act === 'skip') close();
    });
    document.body.appendChild(overlay);

    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', scheduleLayout);
    window.addEventListener('scroll', scheduleLayout, true);
    render();
  }

  /** Dipanggil setelah login: tur hanya muncul otomatis sekali per username & peran. */
  function maybeAutoStart() {
    if (hasSeen()) return;
    setTimeout(() => {
      if (!overlay && session() && !hasSeen()) start();
    }, 350);
  }

  window.PortalTutorial = { start, close, maybeAutoStart };
})();
