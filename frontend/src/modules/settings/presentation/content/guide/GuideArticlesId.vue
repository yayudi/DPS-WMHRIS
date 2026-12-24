<script setup lang="ts">
import type {
  GuidePermissions,
  GuideTopicId,
  HotkeyGroup,
  PwaStep
} from './guide.types'

defineProps<{
  activeGuide: GuideTopicId
  pwaSteps: PwaStep[]
  hotkeyGroups: HotkeyGroup[]
  permissions: GuidePermissions
}>()
</script>

<template>
  <!-- PWA Guide -->
  <section
    v-if="activeGuide === 'pwa'"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 relative overflow-hidden animate-fade-in shadow-sm"
  >
    <div class="absolute -right-10 -top-10 text-primary/5 text-9xl pointer-events-none">
      <font-awesome-icon icon="fa-brands fa-chrome" />
    </div>
    <div class="relative z-10">
      <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
        <span class="bg-accent/10 text-accent w-10 h-10 rounded-xl flex items-center justify-center">
          <font-awesome-icon icon="fa-solid fa-mobile-screen" />
        </span>
        <span>Cara Instalasi Aplikasi (PWA)</span>
      </h2>
      <p class="text-text/80 mb-8 max-w-3xl text-sm leading-relaxed">
        Instal website ini sebagai aplikasi <em>native</em> di Desktop maupun Mobile. Aplikasi akan berjalan lebih cepat,
        memiliki ikon mandiri di <em>home screen</em>, dan beroperasi secara layar penuh (<em>full-screen</em>). Ini
        sangat disarankan bagi pengguna operasional WMS harian.
      </p>
      <div class="grid grid-cols-1 gap-4">
        <div
          v-for="item in pwaSteps"
          :key="item.step"
          class="bg-background rounded-xl p-5 shadow-sm border border-secondary/10 flex gap-5 items-start hover:border-accent/30 transition-colors"
        >
          <div
            class="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold shrink-0 text-lg border border-primary/20"
          >
            {{ item.step }}
          </div>
          <div>
            <h3 class="font-bold text-text mb-1">{{ item.title }}</h3>
            <p class="text-sm text-text/70 leading-relaxed">{{ item.desc }}</p>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- Hotkeys Guide -->
  <section
    v-if="activeGuide === 'hotkeys'"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-primary/10 text-primary w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-keyboard" />
      </span>
      <span>Jalan Pintas Keyboard (Hotkeys)</span>
    </h2>
    <p class="text-text/70 mb-8 text-sm">
      Pelajari pintasan ini untuk menguasai navigasi tanpa <em>mouse</em>. Sangat efisien untuk Admin input data.
    </p>

    <div class="space-y-8">
      <div v-for="group in hotkeyGroups" :key="group.label">
        <h3 class="text-xs font-bold text-text/40 mb-4 uppercase tracking-wider flex items-center gap-2">
          <font-awesome-icon icon="fa-solid fa-layer-group" /> {{ group.label }}
        </h3>
        <div class="grid grid-cols-1 gap-3">
          <div
            v-for="(hotkey, index) in group.items"
            :key="index"
            class="flex flex-col sm:flex-row sm:items-center justify-between bg-background p-4 rounded-xl border border-secondary/10 hover:border-primary/30 transition-all shadow-sm group"
          >
            <span
              class="text-sm font-medium text-text/80 order-2 sm:order-1 mt-3 sm:mt-0 group-hover:text-text transition-colors"
              >{{ hotkey.desc }}</span
            >
            <div class="flex items-center gap-2 order-1 sm:order-2 shrink-0">
              <kbd
                v-for="key in hotkey.keys"
                :key="key"
                class="px-3 py-1.5 bg-secondary/10 border border-secondary/20 rounded-lg text-xs font-mono font-bold text-text shadow-[0_2px_0_hsl(var(--color-secondary)/0.15)] group-hover:bg-primary/5 group-hover:border-primary/20 transition-colors"
              >
                {{ key }}
              </kbd>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <!-- Search Guide -->
  <section
    v-if="activeGuide === 'search'"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-success/10 text-success w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-search" />
      </span>
      <span>Pencarian Global (Slash)</span>
    </h2>

    <div class="prose prose-sm max-w-none text-text/80 leading-relaxed">
      <p class="mb-4">
        Setiap halaman modul dengan tabel yang panjang (seperti WMS Dashboard, Manajemen Produk, Paket, dsb) kini
        dilengkapi dengan integrasi Pencarian Instan.
      </p>
      <div class="bg-background border border-secondary/10 p-5 rounded-xl flex gap-4 items-start mb-6 shadow-sm">
        <kbd
          class="px-4 py-2 bg-secondary/10 border border-secondary/20 rounded-lg text-lg font-mono font-bold text-text shadow-[0_3px_0_hsl(var(--color-secondary)/0.15)]"
        >
          /
        </kbd>
        <p class="text-sm pt-1">
          Tekan tombol <strong>Garis Miring (Slash)</strong> pada <em>keyboard</em> Anda di mana saja untuk langsung
          memfokuskan kursor ke dalam kotak pencarian utama.
        </p>
      </div>
      <ul class="list-disc pl-5 space-y-2 text-sm">
        <li>
          <strong>Otomatis Blok:</strong> Saat Anda menekan slash, seluruh teks yang ada di kotak pencarian sebelumnya
          akan langsung terblokir (<em>highlighted</em>), sehingga Anda bisa langsung menimpa teks lama dengan
          pencarian baru tanpa perlu menekan <em>backspace</em>.
        </li>
        <li>
          <strong>Aman dari Modal:</strong> Pintasan ini secara pintar dinonaktifkan secara otomatis apabila Anda sedang
          membuka Modal (seperti Modal Edit atau Modal Retur), sehingga tidak akan tertik secara tidak sengaja di dalam
          <em>form</em>.
        </li>
      </ul>
    </div>
  </section>

  <!-- Movement Guide -->
  <section
    v-if="activeGuide === 'movement' && permissions.canMoveStock"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-primary/10 text-primary w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-truck-fast" />
      </span>
      <span>Panduan Perpindahan Stok (Movement)</span>
    </h2>

    <div class="prose prose-sm max-w-none text-text/80 leading-relaxed">
      <p class="mb-4">
        Sistem WMS menyediakan dua metode untuk memindahkan stok barang antar lantai atau gedung, tergantung dari skala
        pekerjaan Anda.
      </p>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
        <div class="bg-background border border-secondary/10 p-5 rounded-xl shadow-sm">
          <h3 class="font-bold text-primary mb-2 flex items-center gap-2">
            <font-awesome-icon icon="fa-solid fa-box" /> Transfer Satuan (Manual)
          </h3>
          <p class="text-sm">
            Gunakan metode ini jika Anda hanya ingin memindahkan satu jenis barang dalam jumlah kecil.
          </p>
          <ul class="list-disc pl-4 mt-2 text-sm text-text/70">
            <li>Akses dari <strong>Dashboard WMS</strong>.</li>
            <li>Klik ikon Transfer (panah ganda) pada baris produk.</li>
            <li>Pilih lokasi tujuan dan kuantitas.</li>
          </ul>
        </div>
        <div class="bg-background border border-secondary/10 p-5 rounded-xl shadow-sm">
          <h3 class="font-bold text-accent mb-2 flex items-center gap-2">
            <font-awesome-icon icon="fa-solid fa-boxes-packing" /> Batch Movement
          </h3>
          <p class="text-sm">
            Gunakan metode ini jika Anda perlu memindahkan banyak produk sekaligus antar gedung (skala besar).
          </p>
          <ul class="list-disc pl-4 mt-2 text-sm text-text/70">
            <li>Akses dari menu <strong>WMS Actions &gt; Batch Movement</strong>.</li>
            <li>Anda bisa <em>scan barcode</em> berurutan atau <em>upload</em> file CSV/Excel.</li>
            <li>Meminimalisir kesalahan input manual.</li>
          </ul>
        </div>
      </div>
    </div>
  </section>

  <!-- Stock Opname Guide -->
  <section
    v-if="activeGuide === 'opname' && permissions.canManageAdjustment"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-warning/10 text-warning w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-boxes-stacked" />
      </span>
      <span>Panduan Stock Opname (Penyesuaian Massal)</span>
    </h2>

    <div class="prose prose-sm max-w-none text-text/80 leading-relaxed">
      <p class="mb-4">
        <em>Stock Opname</em> adalah kegiatan mencocokkan stok fisik di gudang dengan catatan di sistem. Modul
        <strong>Batch Adjustment</strong> memungkinkan Anda memperbaiki selisih secara massal menggunakan file
        Excel/CSV.
      </p>
      <div class="bg-warning/5 border border-warning/20 p-4 rounded-xl mb-6">
        <h4 class="font-bold text-warning mb-2">
          <font-awesome-icon icon="fa-solid fa-circle-exclamation" /> Aturan Validasi Krusial
        </h4>
        <ul class="list-disc pl-5 text-sm">
          <li>
            Kuantitas stok <strong>TIDAK BOLEH MINUS</strong>. Sistem akan menolak seluruh file jika ada perhitungan akhir
            yang menghasilkan stok di bawah 0.
          </li>
          <li>
            Pastikan Anda menggunakan kode <strong>SKU</strong> yang valid. SKU tidak bersifat
            <em>case-sensitive</em> (huruf besar/kecil dianggap sama).
          </li>
        </ul>
      </div>
      <h3 class="font-bold text-text mb-2">Langkah Pelaksanaan:</h3>
      <ol class="list-decimal pl-5 space-y-2 text-sm">
        <li>Unduh template CSV/Excel dari halaman <strong>WMS Actions &gt; Batch Adjustment</strong>.</li>
        <li>
          Isi kolom <code>sku</code>, <code>quantity</code> (jumlah fisik aktual), dan <code>notes</code> (contoh: "Opname
          Q2 2026").
        </li>
        <li>
          Unggah kembali file tersebut. Sistem akan memverifikasi dan mendeteksi baris mana yang mengalami selisih
          (kurang/lebih).
        </li>
        <li>
          Jika ada <em>error</em> (seperti SKU tidak ditemukan), perbaiki langsung di layar sebelum memproses
          penyimpanannya.
        </li>
      </ol>
    </div>
  </section>

  <!-- Attendance Guide -->
  <section
    v-if="activeGuide === 'attendance'"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-success/10 text-success w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-clock-rotate-left" />
      </span>
      <span>Sistem Absensi & Koreksi</span>
    </h2>

    <div class="prose prose-sm max-w-none text-text/80 leading-relaxed">
      <p class="mb-4">
        Sistem Kehadiran (Absensi) terintegrasi secara <em>real-time</em> dengan Jadwal Shift pegawai. Admin HR memiliki
        wewenang penuh untuk memantau dan memperbaiki anomali kehadiran.
      </p>

      <h3 class="font-bold text-text mb-2">Status Kehadiran</h3>
      <div class="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6 text-center">
        <div class="bg-background border border-secondary/10 p-3 rounded-lg">
          <span class="text-success font-bold block mb-1">Hadir</span> Tepat waktu
        </div>
        <div class="bg-background border border-secondary/10 p-3 rounded-lg">
          <span class="text-warning font-bold block mb-1">Terlambat</span> Melewati batas toleransi
        </div>
        <div class="bg-background border border-secondary/10 p-3 rounded-lg">
          <span class="text-accent font-bold block mb-1">Izin/Sakit</span> Dengan lampiran/catatan
        </div>
        <div class="bg-background border border-secondary/10 p-3 rounded-lg">
          <span class="text-danger font-bold block mb-1">Mangkir</span> Tidak ada kabar
        </div>
      </div>

      <h3 class="font-bold text-text mb-2">Cara Melakukan Koreksi (Edit Absensi)</h3>
      <p class="text-sm mb-3">
        Jika terjadi <em>human error</em> (seperti lupa <em>clock-out</em> atau izin mendadak), HR dapat mengubahnya
        secara manual:
      </p>
      <ol class="list-decimal pl-5 space-y-2 text-sm bg-background border border-secondary/10 p-5 rounded-xl">
        <li>Masuk ke modul <strong>Absensi</strong>.</li>
        <li>Gunakan filter tanggal dan nama pegawai untuk mencari rekaman yang salah.</li>
        <li>Klik tombol <strong>Edit (Ikon Pensil)</strong> pada baris bersangkutan.</li>
        <li>
          Ubah jam Masuk/Keluar, ubah status, dan <strong>wajib mengisi alasan koreksi</strong> untuk keperluan jejak audit
          (<em>audit trail</em>).
        </li>
        <li>
          Tekan
          <kbd class="px-2 py-0.5 bg-secondary/10 border border-secondary/20 rounded font-mono text-xs shadow-sm"
            >Alt + S</kbd
          >
          untuk menyimpan perubahan.
        </li>
      </ol>
    </div>
  </section>

  <!-- Manual Return Guide -->
  <section
    v-if="activeGuide === 'return' && permissions.canManageAdjustment"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-danger/10 text-danger w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-arrow-rotate-left" />
      </span>
      <span>Pemrosesan Retur (Manual Return)</span>
    </h2>

    <div class="prose prose-sm max-w-none text-text/80 leading-relaxed">
      <p class="mb-4">
        Fitur <strong>Manual Return</strong> digunakan ketika pelanggan mengembalikan barang (baik dalam kondisi rusak,
        cacat produksi, atau salah kirim). Sistem mencatat proses ini secara terpisah untuk menjaga keakuratan audit.
      </p>
      <h3 class="font-bold text-text mt-6 mb-2">Alur Kerja Retur</h3>
      <ol class="list-decimal pl-5 space-y-2 text-sm bg-background border border-secondary/10 p-5 rounded-xl">
        <li><strong>Terima Fisik:</strong> Pastikan barang retur sudah tiba secara fisik di gudang.</li>
        <li><strong>Akses Modul:</strong> Buka menu WMS Actions &gt; Manual Return.</li>
        <li>
          <strong>Input Data:</strong> Masukkan nomor referensi pesanan asli (misalnya SO-90210), pilih SKU yang diretur,
          dan catat kondisi barang.
        </li>
        <li>
          <strong>Validasi Stok:</strong> Begitu form disubmit, barang tersebut akan
          <em>secara otomatis ditambahkan kembali</em> ke stok lantai/lokasi yang dipilih.
        </li>
      </ol>
      <div class="bg-primary/5 border border-primary/20 p-4 rounded-xl mt-6">
        <h4 class="font-bold text-primary mb-2">Tips</h4>
        <p class="text-sm">
          Biasakan membuat lokasi khusus (misalnya "Lokasi Retur/Karantina") untuk menampung barang-barang yang belum
          jelas status kelayakannya, sebelum dicampur dengan barang dagangan normal.
        </p>
      </div>
    </div>
  </section>

  <!-- Package Management Guide -->
  <section
    v-if="activeGuide === 'package' && permissions.canManageProduct"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-primary/10 text-primary w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-cubes-stacked" />
      </span>
      <span>Manajemen Paket (Bundling)</span>
    </h2>

    <div class="prose prose-sm max-w-none text-text/80 leading-relaxed">
      <p class="mb-4">
        Sistem membedakan antara <strong>Unit Tunggal (Produk)</strong> dan <strong>Paket (Bundling)</strong>. Manajemen
        Paket memungkinkan Anda membuat SKU baru yang berisi gabungan dari beberapa produk tunggal.
      </p>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
        <div class="bg-background border border-secondary/10 p-4 rounded-lg">
          <h4 class="font-bold text-text mb-1">Contoh Unit</h4>
          <ul class="list-disc pl-4 text-sm text-text/70">
            <li>Sabun Mandi (SKU: SBN-01)</li>
            <li>Shampoo (SKU: SMP-01)</li>
          </ul>
        </div>
        <div class="bg-background border border-secondary/10 p-4 rounded-lg">
          <h4 class="font-bold text-text mb-1">Contoh Paket</h4>
          <ul class="list-disc pl-4 text-sm text-text/70">
            <li>Paket Mandi Keluarga (SKU: PKT-01)</li>
            <li>Berisi: 3x Sabun, 1x Shampoo</li>
          </ul>
        </div>
      </div>
      <p class="mt-4 text-sm">
        Ketika Anda menjual "Paket", pastikan sistem logistik (di ERP) telah memotong stok komponen penyusunnya dengan
        benar. Modul Paket mempermudah Anda mendefinisikan <em>Bill of Materials</em> (BOM) sederhana.
      </p>
    </div>
  </section>

  <!-- Media Linking Guide -->
  <section
    v-if="activeGuide === 'media' && permissions.canViewProductImage"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-accent/10 text-accent w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-image" />
      </span>
      <span>Batch Linking Media</span>
    </h2>

    <div class="prose prose-sm max-w-none text-text/80 leading-relaxed">
      <p class="mb-4">
        Untuk mengaitkan gambar produk (foto/video) ke ribuan SKU sekaligus, kami merancang fitur
        <strong>Batch Linking</strong> pada Modul Media agar sistem tidak terbebani.
      </p>
      <ol class="list-decimal pl-5 space-y-2 text-sm bg-background border border-secondary/10 p-5 rounded-xl">
        <li>Pilih satu atau lebih file media di galeri.</li>
        <li>Tekan opsi <strong>Link to Products</strong>.</li>
        <li>Cari dan beri centang pada semua produk yang relevan (Multi-select).</li>
        <li>
          Sistem akan memprosesnya di latar belakang (<em>asynchronously</em>) sehingga layar Anda tidak akan membeku
          (<em>freeze</em>).
        </li>
      </ol>
    </div>
  </section>

  <!-- Sticker Generator Guide -->
  <section
    v-if="activeGuide === 'sticker' && permissions.canManageProduct"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-primary/10 text-primary w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-barcode" />
      </span>
      <span>Cetak Sticker & Barcode</span>
    </h2>

    <div class="prose prose-sm max-w-none text-text/80 leading-relaxed">
      <p class="mb-6">
        Modul <strong>Sticker Generator</strong> merupakan <em>engine</em> cetak canggih berbasis HTML Canvas
        (menggunakan <code>fabric.js</code>) yang terintegrasi langsung di dalam sistem WMS. Fitur ini dirancang khusus
        untuk memfasilitasi pencetakan label inventaris dengan kecepatan tinggi, baik secara manual maupun otomatis
        menggunakan alat pemindai fisik (<em>Barcode Scanner</em>).
      </p>

      <h3 class="font-bold text-text mt-6 mb-3 text-lg border-l-4 border-primary pl-3">
        1. Alur Akses & Penambahan Produk
      </h3>
      <p class="mb-3">
        Anda tidak perlu membuka aplikasi eksternal untuk mencetak stiker. Sistem ini disematkan di titik-titik krusial
        operasional gudang:
      </p>
      <ul class="list-disc pl-5 space-y-2 text-sm bg-background border border-secondary/10 p-5 rounded-xl mb-6">
        <li>
          <strong>Dari Manajemen Produk:</strong> Pilih (<em>checklist</em>) satu atau ratusan produk sekaligus di tabel
          utama, kemudian klik tombol <strong>Print Label</strong> pada <em>Bulk Actions Bar</em>.
        </li>
        <li>
          <strong>Dari Batch Movement:</strong> Saat memindahkan stok atau menerima barang masuk (Inbound), Anda bisa
          menekan tombol cetak untuk melabeli ulang produk sebelum dimasukkan ke lantai/lokasi penyimpanan.
        </li>
      </ul>

      <h3 class="font-bold text-text mt-6 mb-3 text-lg border-l-4 border-accent pl-3">
        2. Integrasi Pemindai Otomatis (Scanner Mode)
      </h3>
      <div class="bg-accent/5 border border-accent/20 p-5 rounded-xl mb-6 shadow-sm">
        <p class="text-sm mb-3">
          Berbeda dengan input manual, Mode Pemindai menghilangkan kebutuhan untuk menekan tombol 'Enter' secara manual.
          Sangat ideal untuk pegawai yang bekerja di lantai gudang.
        </p>
        <ol class="list-decimal pl-5 space-y-2 text-sm font-medium">
          <li>
            Aktifkan toggle <strong>Mode Scanner</strong> (warna biru) yang terletak di samping kolom pencarian.
          </li>
          <li>Sistem akan mendeteksi sinyal <em>keystroke</em> dari alat pemindai yang sangat cepat.</li>
          <li>
            Jika kode SKU yang dipindai <strong>sama persis (Exact Match)</strong> dengan database, produk akan langsung
            otomatis ditambahkan ke daftar cetak ke bawah tanpa jeda.
          </li>
        </ol>
      </div>

      <h3 class="font-bold text-text mt-6 mb-3 text-lg border-l-4 border-warning pl-3">
        3. Kustomisasi Parameter Tata Letak (Layout Engine)
      </h3>
      <p class="mb-4 text-sm">
        Sistem me-<em>render</em> pratinjau stiker secara <em>real-time</em> saat Anda mengubah konfigurasi. Berikut
        variabel yang dapat disesuaikan:
      </p>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <div class="bg-background border border-secondary/10 p-4 rounded-lg">
          <h4 class="font-bold text-text mb-2">
            <font-awesome-icon icon="fa-solid fa-ruler-combined" class="text-warning mr-2" /> Dimensi Fisik
          </h4>
          <ul class="list-disc pl-4 text-sm text-text/70 space-y-1">
            <li>
              <strong>Lebar & Tinggi (mm):</strong> Sesuaikan dengan ukuran label thermal di lapangan (contoh standar:
              80x50 mm atau 40x30 mm).
            </li>
            <li>
              <strong>Padding & Margin:</strong> Menggeser titik tengah (<em>center point</em>) dan jarak elemen dari
              batas kertas.
            </li>
          </ul>
        </div>
        <div class="bg-background border border-secondary/10 p-4 rounded-lg">
          <h4 class="font-bold text-text mb-2">
            <font-awesome-icon icon="fa-solid fa-layer-group" class="text-warning mr-2" /> Konten Visual
          </h4>
          <ul class="list-disc pl-4 text-sm text-text/70 space-y-1">
            <li>
              <strong>Tampilkan Variasi:</strong> Sangat penting untuk membedakan produk identik namun berbeda
              warna/ukuran.
            </li>
            <li>
              <strong>Format SKU:</strong> Menyertakan SKU dalam format angka agar kasir bisa mengetik manual bila sensor
              barcode rusak.
            </li>
          </ul>
        </div>
      </div>

      <h3 class="font-bold text-text mt-6 mb-3 text-lg border-l-4 border-success pl-3">
        4. Mekanisme Ekspor & Produksi
      </h3>
      <p class="mb-3 text-sm">
        Setelah rancangan label disetujui melalui layar Pratinjau, Anda memiliki dua jalur produksi dengan performa
        optimal yang tidak akan membebani RAM komputer Anda:
      </p>
      <div class="bg-background border border-secondary/10 p-5 rounded-xl space-y-4 mb-6">
        <div class="flex items-start gap-4">
          <div
            class="w-12 h-12 bg-danger/10 text-danger rounded-xl flex items-center justify-center shrink-0 border border-danger/20 text-xl"
          >
            <font-awesome-icon icon="fa-solid fa-file-pdf" />
          </div>
          <div>
            <h4 class="font-bold text-text">Unduh Dokumen Tunggal (PDF)</h4>
            <p class="text-sm text-text/70 leading-relaxed mt-1">
              Sistem memanfaatkan utilitas cetak bawaan browser. Ini menjamin resolusi <em>vector-like</em> tinggi yang
              sangat ramah terhadap jarum printer thermal. Mode PDF memecah setiap label produk menjadi halaman yang
              berbeda-beda (<em>Pagination</em>) dalam satu dokumen utuh.
            </p>
          </div>
        </div>
        <hr class="border-secondary/10" />
        <div class="flex items-start gap-4">
          <div
            class="w-12 h-12 bg-success/10 text-success rounded-xl flex items-center justify-center shrink-0 border border-success/20 text-xl"
          >
            <font-awesome-icon icon="fa-solid fa-file-zipper" />
          </div>
          <div>
            <h4 class="font-bold text-text">Ekspor Massal via Arsip (ZIP)</h4>
            <p class="text-sm text-text/70 leading-relaxed mt-1">
              Menggunakan algoritma kompresi <code>jszip</code> di sisi klien (tanpa membebani <em>server</em> backend).
              Sistem akan merender seribu label gambar PNG secara asinkron dalam satu tarikan napas, kemudian
              membungkusnya dalam satu arsip ZIP. Opsi ini esensial bila Anda ingin mencetak label melalui vendor pihak
              ketiga atau diintegrasikan ke perangkat keras khusus (contoh: Zebra Designer).
            </p>
          </div>
        </div>
      </div>

      <h3 class="font-bold text-text mt-6 mb-3 text-lg border-l-4 border-primary pl-3">
        5. Floating Toolbar (Alat Desain Template)
      </h3>
      <p class="mb-4 text-sm">
        Di bagian bawah area desain (<em>Canvas</em>), terdapat <em>floating toolbar</em> yang berisi seluruh instrumen
        utama untuk membangun <em>layout</em> label Anda secara visual. Mari kita bedah fungsinya satu per satu dari
        kiri ke kanan:
      </p>

      <div class="space-y-4">
        <!-- 1. Text & Variables -->
        <div
          class="bg-background border border-secondary/10 p-5 rounded-xl flex gap-4 items-start shadow-sm hover:border-primary/30 transition-colors"
        >
          <div
            class="w-10 h-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 text-lg border border-primary/20"
          >
            <font-awesome-icon icon="fa-solid fa-font" />
          </div>
          <div>
            <h4 class="font-bold text-text text-base mb-1">Teks & Variabel (Pilih Variabel)</h4>
            <p class="text-sm text-text/70 mb-3 leading-relaxed">
              Tombol pertama ini (Ikon 'A') adalah inti dari pembuatan label dinamis. Ketika diklik, akan muncul
              <em>dropdown</em> <strong>PILIH VARIABEL</strong> yang memuat pintasan cerdas. Sistem akan menyisipkan
              <em>placeholder</em> khusus (dalam kurung kurawal ganda) yang akan otomatis berubah menjadi data asli
              saat dicetak:
            </p>
            <ul class="list-disc pl-5 space-y-1 text-sm text-text/70">
              <li>
                <strong>Nama Produk:</strong> Menyisipkan <code v-pre>{{ produk }}</code
                >.
              </li>
              <li>
                <strong>SKU Produk:</strong> Menyisipkan <code v-pre>{{ sku }}</code
                >.
              </li>
              <li>
                <strong>Harga (Rp):</strong> Menyisipkan <code v-pre>{{ harga_rp }}</code> yang sudah diformat ke mata
                uang (misal: Rp 15.000).
              </li>
              <li>
                <strong>Tanggal Cetak:</strong> Menyisipkan <code v-pre>{{ tanggal }}</code> (waktu riil saat
                <em>user</em> mencetak).
              </li>
              <li>
                <strong>Custom Data:</strong> Menyisipkan kotak teks standar. Anda bisa mengetik teks statis (seperti nama
                toko "DPS Store") atau membuat variabel kustom sendiri.
              </li>
            </ul>
          </div>
        </div>

        <!-- 2. Image -->
        <div
          class="bg-background border border-secondary/10 p-5 rounded-xl flex gap-4 items-start shadow-sm hover:border-accent/30 transition-colors"
        >
          <div
            class="w-10 h-10 rounded-lg bg-accent/10 text-accent flex items-center justify-center shrink-0 text-lg border border-accent/20"
          >
            <font-awesome-icon icon="fa-solid fa-image" />
          </div>
          <div>
            <h4 class="font-bold text-text text-base mb-1">Sisipkan Gambar (Media)</h4>
            <p class="text-sm text-text/70 leading-relaxed">
              Digunakan untuk menempelkan aset grafis (seperti logo perusahaan, label <em>Fragile</em>, atau ikon Halal).
              Saat diklik, sistem akan langsung membuka modal <strong>Media Library</strong> internal WMS sehingga Anda
              tidak perlu mengunggah ulang gambar yang sama berulang kali.
            </p>
          </div>
        </div>

        <!-- 3. Shapes -->
        <div
          class="bg-background border border-secondary/10 p-5 rounded-xl flex gap-4 items-start shadow-sm hover:border-text/30 transition-colors"
        >
          <div
            class="w-10 h-10 rounded-lg bg-secondary/10 text-text flex items-center justify-center shrink-0 text-lg border border-secondary/20"
          >
            <font-awesome-icon icon="fa-solid fa-shapes" />
          </div>
          <div>
            <h4 class="font-bold text-text text-base mb-1">Bentuk Geometris (Shape Tools)</h4>
            <p class="text-sm text-text/70 mb-2 leading-relaxed">
              Tiga ikon di bagian tengah (<em>Kotak</em>, <em>Lingkaran</em>, dan <em>Garis</em>) berfungsi sebagai
              elemen dekoratif atau pembatas struktur desain:
            </p>
            <ul class="list-disc pl-5 space-y-1 text-sm text-text/70">
              <li>
                <strong>Persegi (Rectangle):</strong> Sangat cocok digunakan sebagai <em>background</em> untuk
                memberikan <em>highlight</em> warna pada harga diskon, atau sebagai <em>frame</em> pembatas desain.
              </li>
              <li>
                <strong>Lingkaran (Circle):</strong> Bisa digunakan sebagai elemen aksen atau tempat khusus menempelkan
                stiker QC (<em>Quality Control</em>).
              </li>
              <li>
                <strong>Garis (Line):</strong> Membantu merapikan tata letak dengan membuat pemisah (separator) antara
                Nama Produk dengan area Barcode.
              </li>
            </ul>
          </div>
        </div>

        <!-- 4. Barcode -->
        <div
          class="bg-background border border-secondary/10 p-5 rounded-xl flex gap-4 items-start shadow-sm hover:border-warning/30 transition-colors"
        >
          <div
            class="w-10 h-10 rounded-lg bg-warning/10 text-warning flex items-center justify-center shrink-0 text-lg border border-warning/20"
          >
            <font-awesome-icon icon="fa-solid fa-qrcode" />
          </div>
          <div>
            <h4 class="font-bold text-text text-base mb-1">Barcode & QR Code (Generator Otomatis)</h4>
            <p class="text-sm text-text/70 leading-relaxed">
              Secara otomatis menghasilkan gambar pindaian mesin. Secara bawaan (<em>default</em>), nilainya langsung
              diikat ke variabel <code v-pre>{{ sku }}</code
              >. Melalui panel properti (<em>sidebar</em> kanan), Anda bisa mengubah tipe pindaiannya dari Barcode garis
              konvensional (1D) menjadi matriks QR Code (2D).
            </p>
          </div>
        </div>

        <!-- 5. History -->
        <div
          class="bg-background border border-secondary/10 p-5 rounded-xl flex gap-4 items-start shadow-sm hover:border-success/30 transition-colors"
        >
          <div
            class="w-10 h-10 rounded-lg bg-success/10 text-success flex items-center justify-center shrink-0 text-lg border border-success/20"
          >
            <font-awesome-icon icon="fa-solid fa-clock-rotate-left" />
          </div>
          <div>
            <h4 class="font-bold text-text text-base mb-1">Undo & Redo (Riwayat Desain)</h4>
            <p class="text-sm text-text/70 leading-relaxed">
              Dua tombol panah melingkar di ujung kanan. Sistem Template Builder secara pintar menyimpan riwayat setiap
              kali Anda menggeser objek, mengubah warna, atau menambah teks. Jika Anda melakukan kesalahan (misalnya
              terhapus tidak sengaja), tekan tombol <strong>Undo</strong> (atau tekan <code>Ctrl+Z</code>) untuk
              mengembalikannya ke langkah sebelumnya.
            </p>
          </div>
        </div>
      </div>

      <h3 class="font-bold text-text mt-8 mb-3 text-lg border-l-4 border-accent pl-3">
        6. Panel Properti Objek (Sidebar Kiri)
      </h3>
      <p class="mb-4 text-sm text-text/80 leading-relaxed">
        Ketika Anda mengeklik (memilih) salah satu objek di dalam kanvas, panel <strong>PROPERTI OBJEK</strong> akan
        muncul di sebelah kiri layar. Panel ini memuat pengaturan detail, terbagi atas atribut umum (berlaku untuk
        semua objek) dan atribut eksklusif (khusus elemen tertentu):
      </p>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
        <!-- Transformasi -->
        <div class="bg-background border border-secondary/10 p-5 rounded-xl shadow-sm">
          <h4 class="font-bold text-text text-base mb-2 flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <font-awesome-icon icon="fa-solid fa-arrows-up-down-left-right" />
            </div>
            Posisi & Transformasi (Umum)
          </h4>
          <p class="text-sm text-text/70 leading-relaxed mb-3">
            Gunakan input manual ini jika Anda membutuhkan akurasi piksel persis di luar batas
            <em>drag & drop</em> kanvas:
          </p>
          <ul class="list-disc pl-5 space-y-1 text-sm text-text/70">
            <li><strong>X & Y (Pos):</strong> Koordinat presisi letak objek terhadap sudut kiri atas.</li>
            <li><strong>Width & Height:</strong> Ukuran dimensi fisik objek secara absolut.</li>
            <li><strong>Rotasi (°):</strong> Memutar objek (misal ketik 90 untuk orientasi tegak lurus).</li>
            <li><strong>Flip X & Flip Y:</strong> Mencerminkan elemen secara vertikal atau horizontal.</li>
          </ul>
        </div>

        <!-- Perataan Relatif -->
        <div class="bg-background border border-secondary/10 p-5 rounded-xl shadow-sm">
          <h4 class="font-bold text-text text-base mb-2 flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-accent/10 text-accent flex items-center justify-center shrink-0">
              <font-awesome-icon icon="fa-solid fa-align-center" />
            </div>
            Perataan Relatif (Umum)
          </h4>
          <p class="text-sm text-text/70 leading-relaxed mb-3">
            Enam ikon tombol perataan otomatis yang akan langsung meletakkan objek relatif terhadap batas kertas kanvas,
            tanpa pusing menebak:
          </p>
          <ul class="list-disc pl-5 space-y-1 text-sm text-text/70">
            <li>
              <strong>Perataan Horizontal:</strong> Rata Kiri Kertas, Persis di Tengah (Center H), dan Rata Kanan
              Kertas.
            </li>
            <li>
              <strong>Perataan Vertikal:</strong> Rata Atas (Top), Persis di Tengah (Center V), dan Rata Bawah (Bottom).
            </li>
          </ul>
        </div>

        <!-- Tipografi -->
        <div class="bg-background border border-secondary/10 p-5 rounded-xl shadow-sm">
          <h4 class="font-bold text-text text-base mb-2 flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-success/10 text-success flex items-center justify-center shrink-0">
              <font-awesome-icon icon="fa-solid fa-text-height" />
            </div>
            Tipografi & Styling (Eksklusif Teks)
          </h4>
          <p class="text-sm text-text/70 leading-relaxed mb-3">
            Kelompok <em>tools</em> ini <strong>hanya muncul</strong> apabila elemen yang sedang aktif adalah teks biasa
            atau variabel kurawal:
          </p>
          <ul class="list-disc pl-5 space-y-1 text-sm text-text/70">
            <li><strong>Ukuran Font:</strong> <em>Slider</em> besaran huruf dalam satuan piksel (misal 40px).</li>
            <li>
              <strong>Gaya Teks:</strong> Tombol interaktif untuk <b>Bold</b> (Tebal), <i>Italic</i> (Miring),
              <u>Underline</u> (Garis Bawah), dan <span class="line-through">Strikethrough</span> (Coretan).
            </li>
            <li>
              <strong>Perataan Paragraf:</strong> Ikon rata kiri, tengah, dan kanan untuk teks dengan beberapa baris.
            </li>
          </ul>
        </div>

        <!-- Warna & Garis -->
        <div class="bg-background border border-secondary/10 p-5 rounded-xl shadow-sm">
          <h4 class="font-bold text-text text-base mb-2 flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-warning/10 text-warning flex items-center justify-center shrink-0">
              <font-awesome-icon icon="fa-solid fa-fill-drip" />
            </div>
            Warna & Penampilan (Umum)
          </h4>
          <p class="text-sm text-text/70 leading-relaxed mb-3">
            Pengendali visual utama objek untuk mencocokkan gaya desain:
          </p>
          <ul class="list-disc pl-5 space-y-1 text-sm text-text/70">
            <li>
              <strong>Warna Utama (Fill):</strong> Warna isian. Bisa menggunakan palet (<em>color picker</em>) atau
              tempel kode HEX (misal: <code>#000000</code>).
            </li>
            <li>
              <strong>Warna & Tebal Garis:</strong> Menambah <em>outline</em> atau garis pinggiran pada bentuk.
              Ketebalannya diatur dengan <em>slider</em> piksel.
            </li>
            <li>
              <strong>Transparansi:</strong> Membuat elemen tembus pandang (<em>Opacity</em> 0-100%). Sangat ampuh
              untuk menempelkan logo perusahaan sebagai <em>watermark</em> redup.
            </li>
          </ul>
        </div>
      </div>

      <!-- Hapus Objek -->
      <div class="mt-4 bg-danger/5 border border-danger/10 p-5 rounded-xl shadow-sm">
        <h4 class="font-bold text-danger text-base mb-2 flex items-center gap-2">
          <font-awesome-icon icon="fa-solid fa-trash" /> Menghapus Objek
        </h4>
        <p class="text-sm text-danger/80 leading-relaxed">
          Tombol merah berlabel <strong>Hapus Objek</strong> yang berada di urutan paling bawah ini berfungsi untuk
          melenyapkan elemen yang sedang aktif dari permukaan kanvas (Anda masih bisa menekan tombol <em>Undo</em> untuk
          membuatnya muncul kembali).
        </p>
      </div>

      <h3 class="font-bold text-text mt-8 mb-3 text-lg border-l-4 border-warning pl-3">
        7. Manajemen Layer & Navigator (Sidebar Kanan)
      </h3>
      <p class="mb-4 text-sm text-text/80 leading-relaxed">
        Di sebelah kanan layar, terdapat panel khusus untuk mengelola susunan objek yang bertumpuk
        (<strong>Daftar Layer</strong>) dan navigasi area kerja (<strong>Navigator</strong>).
      </p>

      <div class="grid grid-cols-1 gap-4">
        <!-- Daftar Layer -->
        <div class="bg-background border border-secondary/10 p-5 rounded-xl shadow-sm">
          <h4 class="font-bold text-text text-base mb-2 flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <font-awesome-icon icon="fa-solid fa-layer-group" />
            </div>
            Daftar Layer (Susunan Tumpukan)
          </h4>
          <p class="text-sm text-text/70 leading-relaxed mb-3">
            Sama seperti Photoshop, objek yang berada di posisi atas pada daftar ini akan menutupi objek yang berada di
            bawahnya. Anda dapat mengelola elemen desain dengan:
          </p>
          <ul class="list-disc pl-5 space-y-2 text-sm text-text/70">
            <li>
              <strong>Memilih Objek Terselubung:</strong> Jika sebuah teks tertutup oleh gambar berukuran besar, Anda bisa
              mengeklik namanya di daftar layer ini untuk menyeleksinya.
            </li>
            <li>
              <strong>Drag & Drop Susunan:</strong> Tahan ikon
              <font-awesome-icon icon="fa-solid fa-grip-vertical" class="text-text/50 mx-1" /> di sebelah angka urutan,
              lalu geser ke atas atau ke bawah untuk memindahkan objek tersebut ke depan atau ke belakang tumpukan.
            </li>
            <li>
              <strong>Tombol Panah Naik/Turun:</strong> Alternatif untuk memajukan (<font-awesome-icon
                icon="fa-solid fa-chevron-up"
                class="mx-1"
              />) atau memundurkan (<font-awesome-icon icon="fa-solid fa-chevron-down" class="mx-1" />) posisi layer
              selangkah demi selangkah.
            </li>
            <li>
              <strong>Kunci Layer (Lock):</strong> Klik ikon gembok (<font-awesome-icon
                icon="fa-solid fa-unlock"
                class="mx-1"
              />) agar elemen tidak bisa digeser atau diubah secara tidak sengaja. Sangat disarankan untuk elemen
              <em>background</em> atau batas pemotong.
            </li>
            <li>
              <strong>Hapus Layer:</strong> Ikon tong sampah (<font-awesome-icon
                icon="fa-solid fa-trash"
                class="mx-1 text-danger/70"
              />) untuk langsung membuang objek.
            </li>
          </ul>
        </div>

        <!-- Navigator & Minimap -->
        <div class="bg-background border border-secondary/10 p-5 rounded-xl shadow-sm">
          <h4 class="font-bold text-text text-base mb-2 flex items-center gap-2">
            <div class="w-8 h-8 rounded-lg bg-accent/10 text-accent flex items-center justify-center shrink-0">
              <font-awesome-icon icon="fa-solid fa-map" />
            </div>
            Navigator (Peta Kanvas)
          </h4>
          <p class="text-sm text-text/70 leading-relaxed mb-3">
            Panel mini di bagian pojok kanan bawah ini sangat berguna ketika Anda membuat label berukuran besar
            (misalnya stiker pengiriman A4) yang tidak muat dalam satu layar.
          </p>
          <ul class="list-disc pl-5 space-y-2 text-sm text-text/70">
            <li>
              <strong>Indikator Viewport:</strong> Kotak berpendar biru di dalam minimap menunjukkan area kanvas yang saat
              ini sedang Anda lihat di layar komputer.
            </li>
            <li>
              <strong>Geser Kanvas Bebas:</strong> Tahan tombol <strong>Alt</strong> pada <em>keyboard</em>, kemudian
              <em>klik & geser (drag)</em> mouse Anda di area kanvas untuk memindahkan sudut pandang tanpa perlu
              menggeser <em>scrollbar</em>.
            </li>
            <li>
              <strong>Pusatkan Layar:</strong> Klik ikon
              <font-awesome-icon icon="fa-solid fa-compress" class="mx-1 text-primary" /> untuk secara otomatis mereset
              <em>zoom</em> ke 100% dan meletakkan stiker persis di tengah layar.
            </li>
          </ul>
        </div>
      </div>
    </div>
  </section>

  <!-- Shift Guide -->
  <section
    v-if="activeGuide === 'shift' && permissions.canManageUser"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-warning/10 text-warning w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-calendar-alt" />
      </span>
      <span>Manajemen Jadwal & Shift (HR)</span>
    </h2>

    <div class="prose prose-sm max-w-none text-text/80 leading-relaxed">
      <p class="mb-4">
        Setiap pegawai harus memiliki jam kerja (Shift) yang telah diatur oleh sistem agar Modul Absensi dapat
        menghitung durasi kerja dan tingkat keterlambatan secara otomatis.
      </p>
      <h3 class="font-bold text-text mt-4 mb-2">Langkah Pengaturan Shift</h3>
      <ul class="list-disc pl-5 space-y-2 text-sm bg-background border border-secondary/10 p-5 rounded-xl">
        <li>
          <strong>Buat Pola Shift:</strong> Akses menu <code>Admin Panel &gt; Shifts</code>. Buat pola shift dasar
          (contoh: Shift Pagi 08:00 - 16:00, Shift Malam 20:00 - 04:00).
        </li>
        <li>
          <strong>Jadwalkan Pegawai:</strong> Akses menu <code>Admin Panel &gt; Schedules</code>. Pasangkan ID Pegawai
          dengan Shift yang telah dibuat beserta tanggal efektifnya.
        </li>
      </ul>
    </div>
  </section>

  <!-- Theme Guide -->
  <section
    v-if="activeGuide === 'theme'"
    class="bg-secondary/5 border border-secondary/20 rounded-2xl p-6 md:p-8 animate-fade-in shadow-sm"
  >
    <h2 class="text-2xl font-bold text-text mb-4 flex items-center gap-3 border-b border-secondary/10 pb-4">
      <span class="bg-accent/10 text-accent w-10 h-10 rounded-xl flex items-center justify-center">
        <font-awesome-icon icon="fa-solid fa-palette" />
      </span>
      <span>Mengubah Tema Tampilan</span>
    </h2>

    <div class="prose prose-sm max-w-none text-text/80 leading-relaxed">
      <p class="mb-4">
        Aplikasi WMS &amp; HRIS mendukung beberapa tema visual untuk kenyamanan kerja Anda. Tema berlaku secara global
        dan tersimpan di perangkat Anda.
      </p>
      <h3 class="font-bold text-text mt-4 mb-2">Cara Ganti Tema</h3>
      <ol class="list-decimal pl-5 space-y-2 text-sm bg-background border border-secondary/10 p-5 rounded-xl">
        <li>Klik ikon <strong>profil</strong> (nama Anda) di pojok kanan atas.</li>
        <li>Pada bagian bawah dropdown, Anda akan melihat pilihan <strong>Theme Switcher</strong>.</li>
        <li>
          Klik untuk mengganti tema secara bergiliran. Atau tekan
          <kbd class="px-1.5 py-0.5 bg-secondary/20 rounded text-xs font-mono">Alt + T</kbd> dari halaman manapun.
        </li>
      </ol>
      <h3 class="font-bold text-text mt-6 mb-2">Tema yang Tersedia</h3>
      <ul class="list-disc pl-5 space-y-2 text-sm bg-background border border-secondary/10 p-5 rounded-xl">
        <li><strong>Light:</strong> Tema terang standar, cocok untuk lingkungan dengan pencahayaan normal.</li>
        <li>
          <strong>Dark:</strong> Tema gelap untuk mengurangi kelelahan mata saat bekerja malam atau di ruangan minim
          cahaya.
        </li>
        <li>
          <strong>Sepia:</strong> Tema hangat kecokelatan yang nyaman untuk membaca data dalam waktu lama.
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.animate-fade-in {
  animation: fadeIn 0.3s ease-out forwards;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(10px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
