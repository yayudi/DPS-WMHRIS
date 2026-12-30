// backend/router/attendanceRouter.js
import express from "express";
import multer from "multer";
import { canAccess } from "../middleware/permissionMiddleware.js";
import * as attendanceController from "../controllers/attendanceController.js";

const router = express.Router();
import { validate } from "../middleware/validate.js";
import {
  dateRangeSchema,
  monthlyDataSchema,
  updateLogSchema,
  annualSummaryQuerySchema,
  annualExportBodySchema,
} from "../validators/hrisValidator.js";
import { createDiskStorage } from "../utils/multerUtils.js";

// --- KONFIGURASI UPLOAD (MULTER) ---
// Pastikan folder upload ada
const uploadDir = "uploads/attendance/";
const storage = createDiskStorage(uploadDir, "csvFile");
const upload = multer({ storage: storage });

// ============================================================================
// DEFINISI RUTE
// ============================================================================

/**
 * GET /indexes
 * Mengambil daftar Tahun & Bulan yang tersedia di database.
 */
router.get("/indexes", attendanceController.getIndexes);

/**
 * POST /upload
 * Mengupload file absensi (CSV/Excel) untuk diproses via Job Queue.
 * Middleware:
 * 1. Cek Permission ('manage-attendance')
 * 2. Handle File Upload (multer)
 * 3. Controller (Buat Job)
 */
router.post(
  "/upload",
  canAccess("manage-attendance"),
  upload.single("csvFile"),
  attendanceController.uploadAttendanceLogs
);

/**
 * GET /range
 * Mengambil data absensi berdasarkan rentang tanggal (Summary & Detail Log).
 */
router.get("/range", validate(dateRangeSchema, 'query'), attendanceController.getRangeData);

/**
 * GET /annual
 * Mengambil rekap absensi tahunan ("Gak Masuk & Telat") sesuai RBAC.
 * WAJIB didaftarkan sebelum /:year/:month agar tidak tertangkap oleh param :year.
 */
router.get("/annual", validate(annualSummaryQuerySchema, "query"), attendanceController.getAnnualSummary);

/**
 * POST /annual/export
 * Meminta ekspor XLSX/CSV rekap absensi tahunan via background export queue.
 */
router.post("/annual/export", validate(annualExportBodySchema, "body"), attendanceController.requestAnnualExport);

/**
 * GET /:year/:month
 * Mengambil data absensi bulanan (Summary & Detail Log).
 */
router.get("/:year/:month", validate(monthlyDataSchema, 'params'), attendanceController.getMonthlyData);

/**
 * GET /history
 * Mengambil data history absensi realtime berdasarkan range tanggal.
 */
// Route baru untuk manual update (Upsert)
router.post('/update', validate(updateLogSchema), attendanceController.updateLog);

router.get("/history", validate(dateRangeSchema, 'query'), attendanceController.getHistory);

export default router;
