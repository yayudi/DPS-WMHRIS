// backend/controllers/mediaController.js
import ExcelJS from "exceljs";
import catchAsync from "../utils/catchAsync.js";
import * as mediaService from "../services/mediaService.js";
import { createJobService } from "../services/jobService.js";
import { normalizePagination } from "../utils/paginationUtils.js";
import { parseJsonSafe } from "../utils/jsonUtils.js";
import { IMPORT_JOB_TYPE } from "../config/jobConstants.js";
import AppError from "../utils/AppError.js";

/**
 * GET /api/media
 * List paginated media assets with search and linkStatus filters.
 */
export const listMedia = catchAsync(async (req, res) => {
  const paginationParams = normalizePagination(req.query, 20);
  const filters = {};

  if (req.query.search && req.query.search.trim()) {
    filters.search = req.query.search.trim();
  }

  if (req.query.linkStatus) {
    const parsedStatus = parseJsonSafe(req.query.linkStatus, null);
    if (parsedStatus && typeof parsedStatus === "object") {
      filters.linkStatus = parsedStatus;
    } else if (["linked", "orphaned"].includes(req.query.linkStatus)) {
      filters.linkStatus = req.query.linkStatus;
    }
  }

  const { assets, pagination } = await mediaService.listMediaService(paginationParams, filters);

  res.json({
    success: true,
    data: assets,
    pagination,
  });
});

/**
 * GET /api/media/:id
 * Retrieve full media details along with linked products.
 */
export const getMediaById = catchAsync(async (req, res) => {
  const asset = await mediaService.getMediaByIdService(req.params.id);
  res.json({ success: true, data: asset });
});

/**
 * GET /api/media/status
 * Retrieve status and paths for multiple asset IDs via `?ids=1,2,3`.
 */
export const getMediaStatus = catchAsync(async (req, res) => {
  const idsStr = req.query.ids;
  if (!idsStr) {
    return res.json({ success: true, data: [] });
  }

  const mediaIds = idsStr
    .split(",")
    .map((id) => parseInt(id.trim(), 10))
    .filter((id) => !isNaN(id));

  const assets = await mediaService.getMediaStatusService(mediaIds);
  res.json({ success: true, data: assets });
});

/**
 * DELETE /api/media/:id
 * Atomically delete a media asset and queue unshared R2 keys for async deletion.
 */
export const deleteMedia = catchAsync(async (req, res) => {
  await mediaService.deleteMediaService(req.params.id);
  res.json({ success: true, message: "Media berhasil dihapus" });
});

/**
 * PUT /api/media/:id/tags
 * Update tags for a single media asset.
 */
export const updateMediaTagsController = catchAsync(async (req, res) => {
  await mediaService.updateMediaTagsService(req.params.id, req.body.tags);
  res.json({ success: true, message: "Tags berhasil diperbarui" });
});

/**
 * PUT /api/media/:id/title
 * Update title for a single media asset.
 */
export const updateMediaTitleController = catchAsync(async (req, res) => {
  await mediaService.updateMediaTitleService(req.params.id, req.body.title);
  res.json({ success: true, message: "Judul berhasil diperbarui" });
});

/**
 * POST /api/media/bulk-link-excel
 * Upload Excel/CSV file for background bulk SKU-to-media linking.
 */
export const bulkLinkMediaExcel = catchAsync(async (req, res, next) => {
  if (!req.file) {
    return next(new AppError("File tidak ditemukan.", 400));
  }
  const jobId = await createJobService({
    userId: req.user.id,
    type: IMPORT_JOB_TYPE.LINK_MEDIA_EXCEL,
    originalname: req.file.originalname,
    serverFilePath: req.file.path,
    notes: "Bulk Link Media via Excel",
  });

  res.status(201).json({
    success: true,
    message: "File berhasil diunggah. Proses tautan massal berjalan di latar belakang.",
    jobId,
  });
});

/**
 * GET /api/media/bulk-link-template
 * Download Excel template for bulk media linking.
 */
export const downloadBulkLinkTemplate = catchAsync(async (req, res) => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Template Tautkan Media");

  sheet.columns = [
    { header: "SKU", key: "sku", width: 20 },
    { header: "Image_URL", key: "image_url", width: 60 },
  ];

  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFDDDDDD" },
  };

  const r2Base = (process.env.R2_PUBLIC_URL || "").replace(/\/+$/, "");
  const samplePrefix = r2Base ? `${r2Base}/main` : "main";

  sheet.addRow({
    sku: "PP000R081",
    image_url: `${samplePrefix}/1700000000000-00000000-0000-0000-0000-000000000001.webp`,
  });
  sheet.addRow({
    sku: "PP000453P",
    image_url: `${samplePrefix}/1700000000000-00000000-0000-0000-0000-000000000002.webp`,
  });

  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  res.setHeader("Content-Disposition", "attachment; filename=Template_Tautkan_Media.xlsx");

  await workbook.xlsx.write(res);
  res.end();
});

/**
 * POST /api/media/presigned-url
 * Generate presigned URLs for direct R2 upload with pre-upload SHA-256 deduplication.
 */
export const getPresignedUrls = catchAsync(async (req, res) => {
  const { files } = req.body;
  const urls = await mediaService.resolvePresignedBatch(files);
  res.json({ success: true, data: urls });
});

/**
 * POST /api/media/confirm
 * Confirm R2-uploaded files, persist metadata, and optionally link to products.
 */
export const confirmUpload = catchAsync(async (req, res) => {
  const { assets, products } = req.body;
  try {
    const uploadedAssets = await mediaService.confirmMediaUploadService(
      assets,
      products,
      req.user.id,
    );

    res.json({
      success: true,
      message: `${uploadedAssets.length} media berhasil disimpan`,
      data: uploadedAssets,
    });
  } catch (error) {
    if (error.isDuplicate) {
      return res.status(409).json({
        success: false,
        message: "File sudah pernah diunggah sebelumnya.",
        error_code: "DUPLICATE_MEDIA",
        duplicateOf: error.duplicateOf ?? null,
      });
    }
    throw error;
  }
});

/**
 * POST /api/media/bulk-link
 * Link multiple media assets to multiple products in a single transaction.
 */
export const bulkLinkMedia = catchAsync(async (req, res) => {
  const { mediaIds, productIds } = req.body;
  const summary = await mediaService.bulkLinkMediaService(mediaIds, productIds, req.user.id);
  res.json({
    success: true,
    message: `Berhasil menautkan media ke ${summary.linkedProducts} produk (${summary.insertedLinks} tautan baru, ${summary.skippedLinks} sudah ada).`,
    data: summary,
  });
});

/**
 * PUT /api/media/bulk-tags
 * Replace tags across multiple media assets in a single transaction.
 */
export const bulkUpdateMediaTags = catchAsync(async (req, res) => {
  const { mediaIds, tags } = req.body;
  const summary = await mediaService.bulkUpdateTagsService(mediaIds, tags);
  res.json({
    success: true,
    message: `Berhasil memperbarui tag untuk ${summary.updatedCount} gambar.`,
    data: summary,
  });
});

/**
 * DELETE /api/media/bulk
 * Delete multiple unreferenced media assets in a single transaction.
 */
export const bulkDeleteMedia = catchAsync(async (req, res) => {
  const { mediaIds } = req.body;
  const summary = await mediaService.bulkDeleteMediaService(mediaIds);
  res.json({
    success: true,
    message: `Berhasil menghapus ${summary.deletedCount} gambar (${summary.skippedCount} dilewati karena masih tertaut ke produk).`,
    data: summary,
  });
});
