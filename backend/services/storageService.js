import { PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { s3Client } from "../config/r2.js";
import crypto from "crypto";
import Logger from "../utils/logger.js";

export const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";

const MIME_EXTENSION_MAP = Object.freeze({
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/avif": "avif",
});

/**
 * Derive a safe file extension from the validated MIME type,
 * falling back to the sanitized original extension when unmapped.
 * @param {string} originalName
 * @param {string} mimeType
 * @returns {string}
 */
const resolveExtension = (originalName, mimeType) => {
  const normalizedMime = (mimeType || "").trim().toLowerCase();
  if (MIME_EXTENSION_MAP[normalizedMime]) {
    return MIME_EXTENSION_MAP[normalizedMime];
  }
  const parts = String(originalName || "").split(".");
  if (parts.length > 1) {
    const rawExt = parts.pop().toLowerCase().replace(/[^a-z0-9]/g, "");
    if (rawExt) return rawExt;
  }
  return "bin";
};

/**
 * Service untuk mengelola interaksi dengan Cloudflare R2
 */
export const storageService = {
  /**
   * Men-generate Presigned URL agar Frontend bisa upload langsung ke R2
   * @param {string} originalName - Nama file asli
   * @param {string} mimeType - Content-Type file (e.g. image/webp)
   * @param {string} [folder="uploads"] - Folder tujuan (e.g. 'main', 'thumb', 'products')
   * @param {{ sizeBytes?: number }} [options={}] - Opsi tambahan (e.g. exact ContentLength binding)
   * @returns {Promise<{url: string, key: string, publicUrl: string, contentType: string, cacheControl: string}|null>}
   */
  generatePresignedUploadUrl: async (originalName, mimeType, folder = "uploads", options = {}) => {
    if (!s3Client) {
      throw new Error("S3 Client belum diinisialisasi. Periksa kredensial R2.");
    }

    try {
      const normalizedMime = (mimeType || "application/octet-stream").trim().toLowerCase();
      const ext = resolveExtension(originalName, normalizedMime);
      const randomString = crypto.randomUUID();
      const timestamp = Date.now();
      const safeFolder = String(folder || "uploads").replace(/^\/+|\/+$/g, "");
      const uniqueFileName = `${safeFolder}/${timestamp}-${randomString}.${ext}`;

      const commandInput = {
        Bucket: process.env.R2_BUCKET_NAME,
        Key: uniqueFileName,
        ContentType: normalizedMime,
        CacheControl: IMMUTABLE_CACHE_CONTROL,
      };

      if (Number.isInteger(options?.sizeBytes) && options.sizeBytes > 0) {
        commandInput.ContentLength = options.sizeBytes;
      }

      const command = new PutObjectCommand(commandInput);

      // URL valid selama 5 menit
      const signedUrl = await getSignedUrl(s3Client, command, { expiresIn: 300 });

      // Hitung URL publik berdasarkan custom domain
      const publicUrl = `${process.env.R2_PUBLIC_URL}/${uniqueFileName}`;

      return {
        url: signedUrl,
        key: uniqueFileName,
        publicUrl: publicUrl,
        contentType: normalizedMime,
        cacheControl: IMMUTABLE_CACHE_CONTROL,
      };
    } catch (error) {
      Logger.error("Gagal membuat presigned URL", error, "STORAGE_SERVICE");
      return null;
    }
  },

  /**
   * Menghapus object dari Cloudflare R2
   * @param {string} key - R2 Object Key (e.g. 'main/filename.webp')
   * @returns {Promise<boolean>}
   */
  deleteFromR2: async (key) => {
    if (!s3Client) {
      Logger.warn("S3 Client belum diinisialisasi. Lewati penghapusan dari R2.", "STORAGE_SERVICE");
      return false;
    }
    if (!key) return false;

    try {
      const command = new DeleteObjectCommand({
        Bucket: process.env.R2_BUCKET_NAME,
        Key: key,
      });
      await s3Client.send(command);
      return true;
    } catch (error) {
      Logger.error(`Gagal menghapus file dari R2: ${key}`, error, "STORAGE_SERVICE");
      return false;
    }
  }
};
