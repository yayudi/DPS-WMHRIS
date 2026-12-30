// backend/services/mediaService.js

/**
 * Service layer for media asset handling.
 * Coordinates R2 presigning with pre-upload deduplication, metadata persistence, and orphan cleanup.
 */

import * as mediaRepo from "../repositories/mediaRepository.js";
import * as productRepo from "../repositories/productRepository.js";
import { linkMediaToProductService } from "./productService.js";
import { storageService } from "./storageService.js";
import { signals } from "./firebaseSignalService.js";
import cache from "../config/cache.js";
import AppError from "../utils/AppError.js";
import { formatPaginationMeta } from "../utils/paginationUtils.js";
import { withConnection, withTransaction } from "../utils/dbUtils.js";
import Logger from "../utils/logger.js";

/**
 * Menyimpan metadata media yang telah diunggah langsung ke R2.
 * @param {object} metadata - Data metadata (hash, title, mainPath, thumbnailPath, tags, sizeBytes, width, height)
 * @param {number} userId - ID Pengunggah
 * @param {object} connection - MySQL connection (transactional).
 * @returns {Promise<number>} - Inserted media ID.
 * @throws {object} - Throws an object with { isDuplicate: true, duplicateOf } on hash conflict.
 */
export const saveMediaMetadata = async (metadata, userId, connection) => {
  const { hash, title, mainPath, thumbnailPath, tags, sizeBytes, width, height } = metadata;

  // Duplicate detection
  const existing = await mediaRepo.getMediaAssetByHash(connection, hash);
  if (existing) {
    // Signal duplicate to caller
    throw { isDuplicate: true, duplicateOf: existing.id };
  }

  // Persist media record
  const mediaId = await mediaRepo.createMediaAsset(connection, {
    title,
    mainPath,
    thumbnailPath,
    status: "COMPLETED",
    uploaderId: userId,
    tags,
    hash,
    duplicateOf: null,
    sizeBytes,
    width,
    height
  });

  return mediaId;
};

/**
 * Resolve presigned R2 upload URLs for a batch while checking SHA-256 duplicates
 * against both the database and earlier entries in the same batch.
 * @param {Array<{ clientId?: string|number, name: string, type: string, sizeBytes?: number, thumbSizeBytes?: number, hash?: string }>} files
 * @param {import('mysql2/promise').Connection} [existingConnection=null]
 * @returns {Promise<Array<object>>}
 */
export const resolvePresignedBatch = async (files, existingConnection = null) => {
  return await withConnection(async (connection) => {
    const uniqueHashes = Array.from(
      new Set(files.map((f) => f.hash).filter(Boolean)),
    );

    const existingRows = await mediaRepo.getMediaAssetsByHashes(connection, uniqueHashes);
    const existingByHash = new Map(existingRows.map((row) => [row.hash, row]));
    const seenBatchHashes = new Set();
    const results = [];

    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const clientId = f.clientId !== undefined ? String(f.clientId) : String(i);

      if (f.hash && existingByHash.has(f.hash)) {
        const existing = existingByHash.get(f.hash);
        results.push({
          clientId,
          originalName: f.name,
          duplicate: true,
          existingMediaId: existing.id,
          duplicateOf: existing.id,
          hash: f.hash,
        });
        continue;
      }

      if (f.hash && seenBatchHashes.has(f.hash)) {
        results.push({
          clientId,
          originalName: f.name,
          duplicate: true,
          intraBatch: true,
          existingMediaId: null,
          duplicateOf: null,
          hash: f.hash,
        });
        continue;
      }

      if (f.hash) {
        seenBatchHashes.add(f.hash);
      }

      const main = await storageService.generatePresignedUploadUrl(f.name, f.type, "main", {
        sizeBytes: f.sizeBytes,
      });
      const thumb = await storageService.generatePresignedUploadUrl(`thumb_${f.name}`, f.type, "thumb", {
        sizeBytes: f.thumbSizeBytes,
      });

      if (!main || !thumb) {
        throw new Error(`Gagal membuat presigned URL untuk ${f.name}`);
      }

      results.push({
        clientId,
        originalName: f.name,
        duplicate: false,
        main,
        thumb,
        hash: f.hash || null,
      });
    }

    return results;
  }, existingConnection);
};

/**
 * Best-effort cleanup for R2 keys uploaded before a failed /confirm transaction.
 * Never queues keys that are currently referenced by existing rows in media_assets.
 * @param {Array<{ mainPath?: string, thumbnailPath?: string }>} assets
 * @returns {Promise<number>} Number of newly queued orphaned keys.
 */
export const enqueueOrphanedUploadKeys = async (assets) => {
  const candidateKeys = Array.from(
    new Set(
      (assets || [])
        .flatMap((asset) => [asset?.mainPath, asset?.thumbnailPath])
        .filter(Boolean),
    ),
  );
  if (candidateKeys.length === 0) return 0;

  try {
    return await withConnection(async (connection) => {
      const existingPaths = await mediaRepo.getExistingMediaPaths(connection, candidateKeys);
      const orphanedKeys = candidateKeys.filter((key) => !existingPaths.has(key));
      if (orphanedKeys.length === 0) return 0;

      await mediaRepo.insertTrashQueueBatch(connection, orphanedKeys);
      return orphanedKeys.length;
    });
  } catch (err) {
    Logger.error("Failed to enqueue orphaned R2 upload keys", err, "MEDIA_SERVICE");
    return 0;
  }
};

/**
 * List paginated media assets with optional search and link status filters.
 * @param {{ page: number, limit: number, offset: number }} pagination
 * @param {{ search?: string, linkStatus?: any }} filters
 * @returns {Promise<{ assets: Array<object>, pagination: object }>}
 */
export const listMediaService = async ({ page, limit, offset }, filters = {}) => {
  return await withConnection(async (connection) => {
    const assets = await mediaRepo.getMediaAssets(connection, limit, offset, filters);
    const total = await mediaRepo.getTotalMediaAssets(connection, filters);
    return { assets, pagination: formatPaginationMeta(total, page, limit) };
  });
};

/**
 * Retrieve a single media asset with linked products.
 * @param {number|string} mediaId
 * @returns {Promise<object>}
 */
export const getMediaByIdService = async (mediaId) => {
  return await withConnection(async (connection) => {
    const asset = await mediaRepo.getMediaDetailsWithProducts(connection, mediaId);
    if (!asset) {
      throw new AppError("Aset tidak ditemukan", 404, "NOT_FOUND");
    }
    return asset;
  });
};

/**
 * Retrieve status and paths for a list of media IDs.
 * @param {Array<number>} mediaIds
 * @returns {Promise<Array<object>>}
 */
export const getMediaStatusService = async (mediaIds) => {
  if (!mediaIds || mediaIds.length === 0) return [];
  return await withConnection(async (connection) => {
    return await mediaRepo.getMediaAssetsByIds(connection, mediaIds);
  });
};

/**
 * Atomically delete a single media asset if unreferenced, and enqueue unshared R2 keys.
 * @param {number|string} mediaId
 * @returns {Promise<void>}
 */
export const deleteMediaService = async (mediaId) => {
  await withTransaction(async (connection) => {
    const asset = await mediaRepo.getMediaAssetById(connection, mediaId);
    if (!asset) {
      throw new AppError("Aset tidak ditemukan", 404, "NOT_FOUND");
    }

    try {
      await mediaRepo.deleteMediaAsset(connection, mediaId);
    } catch (error) {
      if (error.code === "ER_ROW_IS_REFERENCED_2") {
        throw new AppError("Tidak bisa dihapus karena sedang dipakai oleh produk", 409, "MEDIA_IN_USE");
      }
      throw error;
    }

    // Only queue R2 keys that are no longer referenced by any surviving media_assets row
    const candidatePaths = Array.from(
      new Set([asset.main_path, asset.thumbnail_path].filter(Boolean)),
    );
    if (candidatePaths.length > 0) {
      const stillReferenced = await mediaRepo.getExistingMediaPaths(connection, candidatePaths);
      const keysToTrash = candidatePaths.filter((key) => !stillReferenced.has(key));
      await mediaRepo.insertTrashQueueBatch(connection, keysToTrash);
    }
  });

  signals.refreshMedia();
};

/**
 * Update tags on a single media asset.
 * @param {number|string} mediaId
 * @param {Array<string>} tags
 * @returns {Promise<void>}
 */
export const updateMediaTagsService = async (mediaId, tags) => {
  await withTransaction(async (connection) => {
    const asset = await mediaRepo.getMediaAssetById(connection, mediaId);
    if (!asset) {
      throw new AppError("Aset tidak ditemukan", 404, "NOT_FOUND");
    }
    await mediaRepo.updateMediaTags(connection, mediaId, tags);
  });

  signals.refreshMedia();
};

/**
 * Update title on a single media asset.
 * @param {number|string} mediaId
 * @param {string} title
 * @returns {Promise<void>}
 */
export const updateMediaTitleService = async (mediaId, title) => {
  await withTransaction(async (connection) => {
    const asset = await mediaRepo.getMediaAssetById(connection, mediaId);
    if (!asset) {
      throw new AppError("Aset tidak ditemukan", 404, "NOT_FOUND");
    }
    await mediaRepo.updateMediaTitle(connection, mediaId, title.trim());
  });

  signals.refreshMedia();
};

/**
 * Persist metadata for R2-uploaded assets and optionally link them to products
 * via productService inside a single transaction. Enqueues orphaned R2 keys on failure.
 * @param {Array<object>} assets
 * @param {number|Array<number>|null|undefined} products
 * @param {number|string} userId
 * @returns {Promise<Array<{ id: number, originalName: string, status: string }>>}
 */
export const confirmMediaUploadService = async (assets, products, userId) => {
  const productIds = Array.isArray(products)
    ? Array.from(new Set(products.map(Number).filter((id) => Number.isInteger(id) && id > 0)))
    : products
      ? [Number(products)].filter((id) => Number.isInteger(id) && id > 0)
      : [];

  let uploadedAssets;
  try {
    uploadedAssets = await withTransaction(async (connection) => {
      const saved = [];
      const createdMediaIds = [];

      for (const asset of assets) {
        const mediaId = await saveMediaMetadata(asset, userId, connection);
        createdMediaIds.push(mediaId);
        saved.push({ id: mediaId, originalName: asset.title, status: "COMPLETED" });
      }

      if (productIds.length > 0 && createdMediaIds.length > 0) {
        for (const pId of productIds) {
          await linkMediaToProductService(pId, createdMediaIds, userId, connection);
        }
      }

      return saved;
    });
  } catch (error) {
    // Best-effort cleanup of R2 keys uploaded before the failed confirm transaction
    await enqueueOrphanedUploadKeys(assets);
    throw error;
  }

  if (productIds.length > 0) {
    cache.flushAll();
    signals.refreshProducts();
  }
  signals.refreshMedia();

  return uploadedAssets;
};

/**
 * Link multiple media assets to multiple products inside a single transaction.
 * Emits refresh signals and clears product cache once on commit.
 * @param {Array<number>} mediaIds
 * @param {Array<number>} productIds
 * @param {number|string} userId
 * @returns {Promise<{ linkedProducts: number, insertedLinks: number, skippedLinks: number }>}
 */
export const bulkLinkMediaService = async (mediaIds, productIds, userId) => {
  const uniqueMediaIds = Array.from(new Set(mediaIds.map(Number)));
  const uniqueProductIds = Array.from(new Set(productIds.map(Number)));

  const summary = await withTransaction(async (connection) => {
    let linkedProducts = 0;
    let insertedLinks = 0;
    let skippedLinks = 0;

    for (const productId of uniqueProductIds) {
      const res = await productRepo.linkMedia(connection, productId, uniqueMediaIds);
      const inserted = res?.insertedCount ?? 0;
      const skipped = res?.skippedCount ?? 0;
      insertedLinks += inserted;
      skippedLinks += skipped;
      if (inserted > 0) {
        linkedProducts++;
        await productRepo.insertAuditLog(connection, {
          productId,
          userId,
          action: "UPDATE",
          field: "images",
          oldVal: "Bulk Link Media",
          newVal: `${inserted} Linked Media`,
        });
      }
    }

    return { linkedProducts, insertedLinks, skippedLinks };
  });

  if (summary.insertedLinks > 0) {
    cache.flushAll();
    signals.refreshProducts();
    signals.refreshMedia();
  }
  return summary;
};

/**
 * Replace tags on multiple media assets in one transaction and emit one refresh signal.
 * @param {Array<number>} mediaIds
 * @param {Array<string>} tags
 * @returns {Promise<{ updatedCount: number }>}
 */
export const bulkUpdateTagsService = async (mediaIds, tags) => {
  const uniqueMediaIds = Array.from(new Set(mediaIds.map(Number)));
  const updatedCount = await withTransaction(async (connection) => {
    return await mediaRepo.bulkUpdateMediaTags(connection, uniqueMediaIds, tags);
  });
  signals.refreshMedia();
  return { updatedCount };
};

/**
 * Delete multiple unreferenced media assets in one transaction, safely skipping
 * assets still linked to products and only queuing unshared R2 keys for deletion.
 * @param {Array<number>} mediaIds
 * @returns {Promise<{ deletedIds: number[], skippedReferencedIds: number[], notFoundIds: number[], deletedCount: number, skippedCount: number }>}
 */
export const bulkDeleteMediaService = async (mediaIds) => {
  const uniqueMediaIds = Array.from(new Set(mediaIds.map(Number)));

  const result = await withTransaction(async (connection) => {
    const assets = await mediaRepo.getMediaAssetsByIds(connection, uniqueMediaIds);
    const assetMap = new Map(assets.map((a) => [Number(a.id), a]));
    const referencedSet = await mediaRepo.getReferencedMediaIds(connection, uniqueMediaIds);

    const notFoundIds = [];
    const skippedReferencedIds = [];
    const deletableAssets = [];

    for (const id of uniqueMediaIds) {
      const asset = assetMap.get(id);
      if (!asset) {
        notFoundIds.push(id);
      } else if (referencedSet.has(id)) {
        skippedReferencedIds.push(id);
      } else {
        deletableAssets.push(asset);
      }
    }

    const deletedIds = deletableAssets.map((a) => Number(a.id));
    if (deletedIds.length > 0) {
      await mediaRepo.deleteMediaAssetsByIds(connection, deletedIds);

      // Protect surviving rows that may share an R2 key from historical filename collisions
      const candidatePaths = Array.from(
        new Set(
          deletableAssets
            .flatMap((a) => [a.main_path, a.thumbnail_path])
            .filter(Boolean),
        ),
      );
      if (candidatePaths.length > 0) {
        const stillReferenced = await mediaRepo.getExistingMediaPaths(connection, candidatePaths);
        const keysToTrash = candidatePaths.filter((key) => !stillReferenced.has(key));
        await mediaRepo.insertTrashQueueBatch(connection, keysToTrash);
      }
    }

    return {
      deletedIds,
      skippedReferencedIds,
      notFoundIds,
      deletedCount: deletedIds.length,
      skippedCount: skippedReferencedIds.length,
    };
  });

  if (result.deletedCount > 0) {
    signals.refreshMedia();
  }
  return result;
};
