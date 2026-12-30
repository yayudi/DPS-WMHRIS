// backend/config/wmsConstants.js

// Konfigurasi Jam Kerja (Dalam Menit)
// 08:00 = 8 * 60 = 480
export const JAM_KERJA_MULAI = 480;
export const JAM_KERJA_SELESAI = 960; // 16:00
export const JAM_KERJA_SELESAI_SABTU = 840; // 14:00
export const TOLERANSI_MENIT = 5;

export const LATE_FINE_RULES = Object.freeze([
  { maxMinutes: 5, fine: 0 },
  { maxMinutes: 15, fine: 10000 },
  { maxMinutes: 30, fine: 25000 },
  { maxMinutes: 60, fine: 50000 },
  { maxMinutes: Infinity, fine: 100000 },
]);

// Konfigurasi Parser (Heuristik Penentuan Tipe Log)
// Digunakan untuk menebak apakah log ini 'Masuk' atau 'Pulang'
export const PARSER_CONSTANTS = {
  RANGE_MASUK_MULAI: 420, // 07:00
  RANGE_MASUK_SELESAI: 660, // 11:00

  RANGE_ISTIRAHAT_MULAI: 690, // 11:30
  RANGE_ISTIRAHAT_SELESAI: 780, // 13:00

  BATAS_PULANG_SABTU: 800, // ~13:20
  BATAS_PULANG_BIASA: 900, // ~15:00
};

export const WMS_STATUS = {
  PENDING: "PENDING", // Menunggu Picking
  VALIDATED: "VALIDATED", // Selesai Picking / Terkirim
  VOID: "VOID", // Batal total (Order void)
  RETURNED: "RETURNED", // Barang kembali, menunggu cek fisik gudang
};

export const MP_STATUS = {
  NEW: "NEW",
  SHIPPED: "SHIPPED",
  COMPLETED: "COMPLETED",
  VOID: "VOID",
  RETURNED: "RETURNED", // Shopee/Tokped: "Dikembalikan", "Refund", dll
  UNKNOWN: "UNKNOWN",
};

export const STOCK_REQUEST_STATUS = Object.freeze({
  PENDING: "PENDING",
  APPROVED: "APPROVED",
  SHIPPED: "SHIPPED",
  COMPLETED: "COMPLETED",
  REJECTED: "REJECTED",
});

export const STOCK_REQUEST_TYPE = Object.freeze({
  TRANSFER: "TRANSFER",
  STOCK_OPNAME: "STOCK_OPNAME",
});

export const STOCK_MOVEMENT_TYPE = Object.freeze({
  TRANSFER: "TRANSFER",
  TRANSFER_MULTI: "TRANSFER_MULTI",
  TRANSFER_IN: "TRANSFER_IN",
  TRANSFER_OUT: "TRANSFER_OUT",
  INBOUND: "INBOUND",
  OUTBOUND: "OUTBOUND",
  RETURN: "RETURN",
  ADJUSTMENT: "ADJUSTMENT",
  OPNAME: "OPNAME",
});

