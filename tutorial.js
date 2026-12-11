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

  function resolve(step) {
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

    // ----- Penjelasan layar pengerjaan soal (tanpa sorotan) -----
    list.push({
      title: 'Layar pengerjaan soal',
      body: `
        <p>Setelah menekan Mulai Simulasi, soal tampil di layar penuh. Bilah atasnya berisi:</p>
        <ul>
          <li><strong>Pilih Soal Lain</strong> (<strong>Portal</strong> di HP): kembali ke daftar paket.</li>
          <li>Pilihan paket cepat di layar lebar, untuk pindah paket tanpa kembali ke daftar.</li>
          <li>Tombol tema, dan <strong>Tandai Selesai</strong> untuk paket yang sedang dibuka.</li>
        </ul>`
    });

    list.push({
      title: 'Mode dan navigasi soal',
      body: `
        <ul>
          <li>Banyak paket menawarkan <strong>Mode Ujian</strong> dan <strong>Mode Latihan</strong>, ditambah pilihan seperti durasi, bidang, atau urutan soal. Pilihannya muncul di layar awal paket dan berbeda-beda tiap paket.</li>
          <li>Pindah soal lewat tombol di dalam paket, atau tekan <kbd>←</kbd> <kbd>→</kbd> di keyboard (saat tidak sedang mengetik).</li>
          <li>Jika layar HP mati atau tab ditinggal, timer menyesuaikan dengan waktu sebenarnya saat Anda kembali.</li>
        </ul>`
    });

    list.push({
      title: 'Simpan dan lanjutkan sesi',
      body: `
        <ul>
          <li>Jawaban Anda disimpan otomatis setiap beberapa detik selama ujian berjalan.</li>
          <li>Saat paket dibuka lagi, muncul pertanyaan <strong>Lanjutkan sesi sebelumnya?</strong> Pilih <strong>Lanjutkan</strong> untuk meneruskan dari sisa waktu terakhir, atau <strong>Mulai Baru</strong> untuk mengulang dari awal.</li>
          <li>Jika portal memperingatkan bahwa sebuah paket <strong>tidak menyimpan progres</strong>, selesaikan dulu sebelum keluar.</li>
        </ul>`
    });

    list.push({
      title: 'Keluar dan menyelesaikan ujian',
      body: `
        <ul>
          <li>Menekan <strong>Pilih Soal Lain</strong>, tombol Kembali di HP, atau menutup tab saat ujian berjalan akan meminta konfirmasi, supaya jawaban tidak hilang tanpa sengaja.</li>
          <li>Setelah ujian selesai, skor dan pembahasan tampil di dalam paket, dan hasilnya otomatis masuk ke <strong>Riwayat</strong>.</li>
          <li>Tekan <strong>Tandai Selesai</strong> di bilah atas agar paket terhitung di ringkasan portal.</li>
        </ul>`
    });

    // ----- Penjelasan panel upload (Admin) -----
    if (admin) {
      list.push({
        title: 'Admin: tab Upload Soal',
        body: `
          <ol>
            <li>Pilih file soal berformat <strong>.html</strong>. Judul terisi otomatis dari judul file bila masih kosong.</li>
            <li>Isi <strong>Kode Singkat</strong>, <strong>Institusi</strong>, <strong>Judul</strong>, <strong>Jumlah Soal</strong>, <strong>Durasi</strong>, dan deskripsi. Centang <strong>OSCE</strong> bila paket memuat materi OSCE.</li>
            <li>Tekan <strong>Upload ke GitHub</strong>. Paket baru langsung muncul di daftar untuk semua peserta.</li>
          </ol>
          <p>Upload hanya bisa dilakukan bila banner hijau <strong>Siap upload</strong> tampil. Jika muncul kotak <strong>Buka Kunci</strong>, masukkan Sandi Enkripsi.</p>`
      });

      list.push({
        title: 'Admin: tab Kelola Paket dan Pengaturan',
        body: `
          <ul>
            <li><strong>Kelola Paket</strong> menampilkan paket yang pernah diunggah. <strong>Muat Ulang</strong> menyegarkan daftar. <strong>Hapus</strong> membuang file dan entrinya dari GitHub, dan tidak bisa dibatalkan.</li>
            <li><strong>Pengaturan</strong> berisi Owner, Repository, Branch, dan Personal Access Token dengan izin <em>Contents: Read and write</em>.</li>
            <li>Isi <strong>Sandi Enkripsi</strong> (minimal 6 karakter, jangan sama dengan PIN Admin), lalu tekan <strong>Simpan &amp; Sinkronkan ke GitHub</strong>. Token tersimpan terenkripsi, dan di perangkat lain Anda cukup memasukkan sandi itu lewat <strong>Buka Kunci</strong>.</li>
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

    const target = resolve(step);
    let left;
    let top;

    if (target && isVisible(target)) {
      const r = target.getBoundingClientRect();
      spot.style.display = 'block';
      spot.style.left = (r.left - PAD) + 'px';
      spot.style.top = (r.top - PAD) + 'px';
      spot.style.width = (r.width + PAD * 2) + 'px';
      spot.style.height = (r.height + PAD * 2) + 'px';
      block.classList.remove('pt-dim');

      if (mobile) {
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

    ensureInView(resolve(step));
    layout();
    scheduleLayout();
    next.focus({ preventScroll: true });
  }

  function go(delta) {
    const to = idx + delta;
    if (to < 0) return;
    if (to >= steps.length) return close();
    idx = to;
    render();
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
    steps = buildSteps(isAdminSession()).filter((s) => !s.target || isVisible(resolve(s)));
    if (!steps.length) return;
    idx = 0;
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
