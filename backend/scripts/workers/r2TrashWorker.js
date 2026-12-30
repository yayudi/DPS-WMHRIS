// backend/scripts/workers/r2TrashWorker.js
import path from "path";
import { fileURLToPath } from "url";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { s3Client } from "../../config/r2.js";
import db from "../../config/db.js";
import Logger from "../../utils/logger.js";

const BATCH_SIZE = 50;

/**
 * Delete queued R2 objects in bounded batches without terminating the caller process.
 * Safe for reuse inside devCron.js or standalone CRON execution.
 * @returns {Promise<{ successCount: number, failedCount: number }>}
 */
export const runR2TrashCleanup = async () => {
  Logger.info("Memulai proses pembersihan R2 Trash Queue...", "R2_TRASH_WORKER");

  if (!s3Client) {
    throw new Error("Kredensial R2 belum diatur.");
  }

  const bucketName = process.env.R2_BUCKET_NAME;
  if (!bucketName) {
    throw new Error("R2_BUCKET_NAME belum diatur di environment.");
  }

  let connection;
  try {
    connection = await db.getConnection();
    const [rows] = await connection.query("SELECT id, r2_key FROM r2_trash_queue LIMIT ?", [
      BATCH_SIZE,
    ]);

    if (rows.length === 0) {
      Logger.info("Tidak ada file di antrean. Worker selesai.", "R2_TRASH_WORKER");
      return { successCount: 0, failedCount: 0 };
    }

    Logger.info(`Ditemukan ${rows.length} file untuk dihapus.`, "R2_TRASH_WORKER");

    let successCount = 0;
    let failedCount = 0;

    for (const row of rows) {
      try {
        const command = new DeleteObjectCommand({
          Bucket: bucketName,
          Key: row.r2_key,
        });

        await s3Client.send(command);

        // Remove from queue only after R2 deletion succeeds
        await connection.query("DELETE FROM r2_trash_queue WHERE id = ?", [row.id]);
        successCount++;
        Logger.info(`Berhasil menghapus file: ${row.r2_key}`, "R2_TRASH_WORKER");
      } catch (err) {
        failedCount++;
        Logger.error(`Gagal menghapus file: ${row.r2_key}`, err, "R2_TRASH_WORKER");
      }
    }

    Logger.info(
      `Pembersihan selesai. Berhasil: ${successCount}, Gagal: ${failedCount}`,
      "R2_TRASH_WORKER",
    );
    return { successCount, failedCount };
  } finally {
    if (connection) connection.release();
  }
};

// Standalone CLI execution guard (Windows & POSIX safe)
const isDirectExecution =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  runR2TrashCleanup()
    .then(() => process.exit(0))
    .catch((error) => {
      Logger.error("R2 Trash Worker Error", error, "R2_TRASH_WORKER");
      process.exit(1);
    });
}
