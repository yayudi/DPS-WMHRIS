// backend/validators/mediaValidator.js
import { z } from "zod";
import { isAllowedMimeType } from "../utils/mediaUtils.js";
import { emptyToUndefined, requiredTrimmedString } from "./zodHelpers.js";

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5MB
const MAX_BATCH_FILES = 20;
const SHA256_HEX_REGEX = /^[a-f0-9]{64}$/;
const SAFE_FOLDER_REGEX = /^[a-zA-Z0-9_-]{1,50}$/;
const MEDIA_IDS_QUERY_REGEX = /^\d+(\s*,\s*\d+)*$/;

/**
 * Validate that an R2 object key stays strictly inside the allowed prefix
 * without path traversal, backslashes, null bytes, or query/fragment delimiters.
 * @param {string} key
 * @param {string} prefix - Expected directory prefix (e.g. "main" or "thumb").
 * @returns {boolean}
 */
export const isSafeR2Key = (key, prefix) => {
  if (typeof key !== "string" || !key.startsWith(`${prefix}/`)) return false;
  if (key.length <= prefix.length + 1 || key.length > 512) return false;
  if (
    key.includes("..") ||
    key.includes("\\") ||
    key.includes("\0") ||
    key.includes("?") ||
    key.includes("#") ||
    /\s/.test(key)
  ) {
    return false;
  }
  return true;
};

const mimeTypeSchema = z
  .string({ error: "MIME type wajib diisi" })
  .trim()
  .toLowerCase()
  .refine(isAllowedMimeType, "Tipe file gambar tidak didukung");

const sha256HashSchema = z
  .string({ error: "Hash file wajib diisi" })
  .trim()
  .toLowerCase()
  .regex(SHA256_HEX_REGEX, "Format hash SHA-256 tidak valid");

const tagsSchema = z.union([
  z.string().transform((s) => [s]),
  z.array(z.string()),
]);

export const updateTagsSchema = z.object({
  tags: tagsSchema,
});

export const updateTitleSchema = z.object({
  title: requiredTrimmedString("Title wajib diisi").max(255, "Title maksimal 255 karakter"),
});

export const presignedUrlSchema = z.object({
  files: z
    .array(
      z.object({
        clientId: z.union([z.string().trim().min(1).max(128), z.number().int().nonnegative()]).optional(),
        name: requiredTrimmedString("Nama file wajib diisi").max(255, "Nama file maksimal 255 karakter"),
        type: mimeTypeSchema,
        sizeBytes: z.coerce
          .number({ error: "sizeBytes tidak valid" })
          .int("sizeBytes harus bilangan bulat")
          .positive("sizeBytes harus lebih dari 0")
          .max(MAX_UPLOAD_BYTES, "Ukuran file maksimal 5MB")
          .optional(),
        thumbSizeBytes: z.coerce
          .number({ error: "thumbSizeBytes tidak valid" })
          .int("thumbSizeBytes harus bilangan bulat")
          .positive("thumbSizeBytes harus lebih dari 0")
          .max(MAX_UPLOAD_BYTES, "Ukuran thumbnail maksimal 5MB")
          .optional(),
        hash: sha256HashSchema.optional(),
      }),
    )
    .min(1, "List file tidak boleh kosong")
    .max(MAX_BATCH_FILES, `Maksimal ${MAX_BATCH_FILES} file per permintaan`),
});

export const confirmUploadSchema = z.object({
  assets: z
    .array(
      z.object({
        title: requiredTrimmedString("Title wajib diisi").max(255, "Title maksimal 255 karakter"),
        mainPath: z
          .string({ error: "mainPath wajib diisi" })
          .trim()
          .refine((val) => isSafeR2Key(val, "main"), "mainPath tidak valid atau tidak aman"),
        thumbnailPath: z
          .string({ error: "thumbnailPath wajib diisi" })
          .trim()
          .refine((val) => isSafeR2Key(val, "thumb"), "thumbnailPath tidak valid atau tidak aman"),
        hash: sha256HashSchema,
        sizeBytes: z.coerce
          .number({ error: "sizeBytes wajib diisi" })
          .int("sizeBytes harus bilangan bulat")
          .positive("sizeBytes harus lebih dari 0")
          .max(MAX_UPLOAD_BYTES, "Ukuran file maksimal 5MB"),
        width: z.coerce
          .number({ error: "width wajib diisi" })
          .int("width harus bilangan bulat")
          .positive("width harus lebih dari 0")
          .max(20000, "width tidak valid"),
        height: z.coerce
          .number({ error: "height wajib diisi" })
          .int("height harus bilangan bulat")
          .positive("height harus lebih dari 0")
          .max(20000, "height tidak valid"),
        tags: z
          .union([
            z.string().trim().transform((s) => (s ? [s] : [])),
            z.array(z.string().trim().min(1).max(64)),
          ])
          .optional()
          .default([]),
      }),
    )
    .min(1, "Metadata aset tidak boleh kosong")
    .max(MAX_BATCH_FILES, `Maksimal ${MAX_BATCH_FILES} aset per permintaan`)
    .refine(
      (assets) => {
        const seenMain = new Set();
        const seenThumb = new Set();
        for (const asset of assets) {
          if (seenMain.has(asset.mainPath) || seenThumb.has(asset.thumbnailPath)) {
            return false;
          }
          seenMain.add(asset.mainPath);
          seenThumb.add(asset.thumbnailPath);
        }
        return true;
      },
      { message: "Ditemukan duplikasi mainPath atau thumbnailPath dalam satu batch upload" },
    ),
  products: z
    .union([
      z.coerce.number().int().positive("Product ID harus bilangan bulat positif"),
      z.array(z.coerce.number().int().positive("Product ID harus bilangan bulat positif")),
    ])
    .nullable()
    .optional(),
});

export const mediaStatusQuerySchema = z.object({
  ids: z.preprocess(
    emptyToUndefined,
    z.string().trim().regex(MEDIA_IDS_QUERY_REGEX, "Format ids tidak valid (gunakan angka dipisah koma)").optional(),
  ),
});

export const genericPresignedUrlSchema = z.object({
  fileName: requiredTrimmedString("fileName wajib diisi").max(255, "fileName maksimal 255 karakter"),
  mimeType: mimeTypeSchema,
  folder: z
    .string()
    .trim()
    .regex(SAFE_FOLDER_REGEX, "Nama folder tidak valid")
    .optional()
    .default("uploads"),
});

const mediaIdArraySchema = z
  .array(z.coerce.number().int().positive("Media ID harus bilangan bulat positif"))
  .min(1, "Minimal 1 media ID wajib dipilih")
  .max(200, "Maksimal 200 media ID per permintaan");

export const bulkLinkMediaSchema = z.object({
  mediaIds: mediaIdArraySchema,
  productIds: z
    .array(z.coerce.number().int().positive("Product ID harus bilangan bulat positif"))
    .min(1, "Minimal 1 product ID wajib dipilih")
    .max(200, "Maksimal 200 product ID per permintaan"),
});

export const bulkUpdateTagsSchema = z.object({
  mediaIds: mediaIdArraySchema,
  tags: z
    .array(z.string().trim().min(1).max(64))
    .min(1, "Minimal 1 tag wajib diisi")
    .max(50, "Maksimal 50 tag per permintaan"),
});

export const bulkDeleteMediaSchema = z.object({
  mediaIds: mediaIdArraySchema,
});
