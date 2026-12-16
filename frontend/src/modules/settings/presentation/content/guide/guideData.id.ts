import type { GuideStructuredContent } from './guide.types'

const guideDataId: GuideStructuredContent = {
  pwaSteps: [
    {
      step: 1,
      title: 'Buka Menu Dropdown',
      desc: 'Klik pada ikon profil (nama Anda) di sudut kanan atas layar.'
    },
    {
      step: 2,
      title: 'Klik "Install Aplikasi"',
      desc: 'Opsi "Install Aplikasi" akan muncul jika perangkat/browser Anda mendukung. Klik opsi tersebut.'
    },
    {
      step: 3,
      title: 'Konfirmasi Instalasi',
      desc: 'Tekan Install pada popup browser, dan WMS HRIS akan ditambahkan ke layar utama atau desktop Anda.'
    }
  ],
  hotkeyGroups: [
    {
      label: 'Navigasi Global',
      items: [
        { keys: ['Alt', '1 - 5'], desc: 'Pindah antar modul utama (WMS, Media, Absensi, dll).' },
        { keys: ['Alt', 'T'], desc: 'Mengubah tema secara bergiliran.' },
        { keys: ['Alt', 'L'], desc: 'Mengubah bahasa secara bergiliran (Indonesia / English).' },
        { keys: ['Alt', 'Shift', 'L'], desc: 'Keluar dari aplikasi (Logout).' },
        { keys: ['Alt', '/'], desc: 'Membuka modal contekan hotkey.' }
      ]
    },
    {
      label: 'Aksi Modal & Tabel',
      items: [
        { keys: ['/'], desc: 'Memfokuskan kursor ke kolom pencarian.' },
        { keys: ['Alt', 'S'], desc: 'Simpan / Submit data (saat form terbuka).' },
        { keys: ['Alt', 'N'], desc: 'Tambah data baru (membuka modal).' },
        { keys: ['Alt', 'R'], desc: 'Refresh tabel secara instan.' },
        { keys: ['Alt', 'A'], desc: 'Pilih semua item di tabel untuk Bulk Action.' },
        { keys: ['Esc'], desc: 'Tutup modal yang sedang terbuka.' }
      ]
    }
  ],
  faqCategories: [
    {
      label: 'Akun & Akses',
      icon: 'fa-solid fa-circle-info',
      items: [
        {
          q: 'Saya lupa password, bagaimana cara reset?',
          a: 'Sistem tidak menyediakan fitur self-reset password. Hubungi Admin IT agar melakukan reset melalui menu Admin Panel > Manajemen Pengguna.'
        },
        {
          q: 'Kenapa saya tidak bisa melihat beberapa menu (misalnya Admin Panel)?',
          a: 'Menu yang tampil disesuaikan dengan role dan permission akun Anda. Hanya user dengan izin tertentu yang bisa mengakses fitur tertentu. Hubungi Admin jika Anda merasa perlu akses tambahan.'
        },
        {
          q: 'Apakah data saya aman jika saya menutup browser tanpa logout?',
          a: 'Sesi Anda akan tetap aktif selama token belum kedaluwarsa. Namun untuk keamanan, disarankan logout (Alt+Shift+L) setelah selesai bekerja, terutama di perangkat bersama.'
        }
      ]
    },
    {
      label: 'WMS (Konsep & Aturan)',
      icon: 'fa-solid fa-warehouse',
      items: [
        {
          q: 'Bisakah stok menjadi minus (negatif)?',
          a: 'Tidak. Sistem secara ketat memblokir operasi apapun (penjualan, transfer, adjustment) yang menghasilkan kuantitas stok di bawah 0. Ini adalah aturan validasi fundamental yang tidak bisa dilewati.'
        },
        {
          q: 'Apa perbedaan Produk biasa dan Paket (Bundling)?',
          a: 'Produk adalah unit tunggal dengan SKU unik (misal: Sabun). Paket adalah bundling virtual dari beberapa produk dengan SKU baru (misal: Paket Mandi = 3x Sabun + 1x Shampoo). Stok paket dihitung berdasarkan komponen terkecilnya.'
        },
        {
          q: 'Apa bedanya Stock Opname dan Stock Adjustment?',
          a: 'Stock Opname adalah koreksi massal menggunakan file Excel untuk mencocokkan seluruh gudang sekaligus. Stock Adjustment adalah koreksi satuan pada satu produk di satu lokasi tertentu.'
        },
        {
          q: 'Kenapa barang saya tidak muncul di pencarian?',
          a: 'Pastikan produk berstatus Aktif (tidak di-soft-delete) dan SKU-nya sudah terdaftar. Pencarian bersifat case-insensitive dan mencakup kolom SKU serta Nama Produk.'
        },
        {
          q: 'Apakah perpindahan stok bisa dibatalkan setelah disubmit?',
          a: 'Tidak. Setiap perpindahan stok bersifat final dan tercatat di audit log. Jika terjadi kesalahan, lakukan perpindahan balik (reverse transfer) sebagai koreksi.'
        },
        {
          q: 'File apa saja yang bisa diimpor ke sistem?',
          a: 'Sistem mendukung impor file Excel (.xlsx) untuk dua jenis data: Stock Adjustment (koreksi stok massal), dan data Kehadiran (absensi karyawan).'
        },
        {
          q: 'Bagaimana cara mengekspor data dari sistem?',
          a: 'Fitur ekspor tersedia di halaman Reports (Admin Panel > Reports). Ekspor diproses di latar belakang (background job) dan file hasilnya bisa diunduh setelah selesai.'
        },
        {
          q: 'Apa arti kondisi GOOD dan BAD pada retur?',
          a: 'GOOD berarti barang yang dikembalikan masih layak jual dan stoknya akan dikembalikan ke inventaris. BAD berarti barang rusak atau cacat dan tidak akan menambah stok jual.'
        }
      ]
    },
    {
      label: 'HRIS (Absensi & Kepegawaian)',
      icon: 'fa-solid fa-users',
      items: [
        {
          q: 'Karyawan lupa absen pulang (clock-out), apa yang terjadi?',
          a: 'Sistem akan mencatat jam keluar sebagai kosong (NULL). Admin HR perlu melakukan koreksi manual melalui modul Absensi agar perhitungan durasi kerja dan lembur akurat.'
        },
        {
          q: 'Apa itu toleransi keterlambatan (flexible minutes) pada Shift?',
          a: 'Setiap shift memiliki buffer waktu yang disebut "flexible_minutes". Jika diset 15 menit dan shift dimulai pukul 08:00, karyawan yang datang hingga 08:15 tetap dianggap "Hadir", bukan "Terlambat".'
        },
        {
          q: 'Apakah hari libur nasional otomatis dikenali sistem?',
          a: 'Ya, jika tanggal tersebut sudah dimasukkan ke tabel Hari Libur (holidays) oleh Admin. Karyawan yang tidak masuk pada hari libur terdaftar akan diberi status "LIBUR", bukan "ALPHA".'
        }
      ]
    }
  ]
}

export default guideDataId
