import { jest } from "@jest/globals";

const mockConnection = {
  query: jest.fn(),
  beginTransaction: jest.fn().mockResolvedValue(),
  commit: jest.fn().mockResolvedValue(),
  rollback: jest.fn().mockResolvedValue(),
  release: jest.fn().mockResolvedValue(),
};

await jest.unstable_mockModule("../../config/db.js", () => ({
  default: {
    getConnection: jest.fn().mockResolvedValue(mockConnection),
  },
}));

const mockCache = { flushAll: jest.fn(), del: jest.fn() };
await jest.unstable_mockModule("../../config/cache.js", () => ({
  default: mockCache,
}));

const mockSignals = {
  refreshProducts: jest.fn(),
  refreshMedia: jest.fn(),
};
await jest.unstable_mockModule("../../services/firebaseSignalService.js", () => ({
  signals: mockSignals,
}));

await jest.unstable_mockModule("../../utils/logger.js", () => ({
  default: {
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  },
}));

await jest.unstable_mockModule("../../config/r2.js", () => ({
  s3Client: null,
}));

const productRepo = await import("../../repositories/productRepository.js");
const mediaRepo = await import("../../repositories/mediaRepository.js");
const productService = await import("../../services/productService.js");
const mediaService = await import("../../services/mediaService.js");

describe("Phase 3 - Product Attach, Primary Safety & Bulk Operations", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockConnection.query.mockReset();
    mockConnection.beginTransaction.mockResolvedValue();
    mockConnection.commit.mockResolvedValue();
    mockConnection.rollback.mockResolvedValue();
    mockConnection.release.mockResolvedValue();
  });

  describe("productRepository.linkMedia", () => {
    it("skips already-linked IDs and inserts only new ones with INSERT IGNORE", async () => {
      mockConnection.query
        .mockResolvedValueOnce([[{ media_id: 10 }]]) // existing links
        .mockResolvedValueOnce([[{ id: 1 }]]) // existing primary
        .mockResolvedValueOnce([{ affectedRows: 1 }]); // INSERT IGNORE

      const result = await productRepo.linkMedia(mockConnection, 5, [10, 10, 20]);

      expect(result).toEqual({ insertedCount: 1, skippedCount: 1 });
      const [insertSql, insertParams] = mockConnection.query.mock.calls[2];
      expect(insertSql).toContain("INSERT IGNORE INTO product_images");
      expect(insertParams).toEqual([[[5, 20, 0]]]);
    });

    it("returns insertedCount=0 without inserting when all media IDs are already linked", async () => {
      mockConnection.query.mockResolvedValueOnce([[{ media_id: 10 }, { media_id: 20 }]]);

      const result = await productRepo.linkMedia(mockConnection, 5, [10, 20]);

      expect(result).toEqual({ insertedCount: 0, skippedCount: 2 });
      expect(mockConnection.query).toHaveBeenCalledTimes(1);
    });
  });

  describe("mediaRepository.findMediaByPath", () => {
    it("uses exact match and escaped path-delimited suffix to prevent 1.webp matching 21.webp", async () => {
      mockConnection.query.mockResolvedValueOnce([[{ id: 1 }]]);

      await mediaRepo.findMediaByPath(mockConnection, "100%_item.webp");

      const [sql, params] = mockConnection.query.mock.calls[0];
      expect(sql).toContain("main_path = ?");
      expect(sql).toContain("ESCAPE");
      expect(params).toEqual([
        "100%_item.webp",
        "100%_item.webp",
        "%/100\\%\\_item.webp",
        "%/100\\%\\_item.webp",
      ]);
    });
  });

  describe("productService.deleteProductImageService", () => {
    it("throws 404 when image belongs to a different product", async () => {
      mockConnection.query.mockResolvedValueOnce([
        [{ id: 9, product_id: 999, media_id: 3, is_primary: 1, image_path: "main/a.webp" }],
      ]);

      await expect(productService.deleteProductImageService(5, 9, 1)).rejects.toMatchObject({
        statusCode: 404,
      });
      expect(mockConnection.rollback).toHaveBeenCalled();
    });

    it("auto-promotes next remaining image when deleting the primary image", async () => {
      mockConnection.query
        .mockResolvedValueOnce([
          [{ id: 9, product_id: 5, media_id: 3, is_primary: 1, image_path: "main/a.webp" }],
        ]) // getImageById
        .mockResolvedValueOnce([{ affectedRows: 1 }]) // deleteImage
        .mockResolvedValueOnce([{}]) // insertAuditLog (DELETE)
        .mockResolvedValueOnce([[{ id: 12 }]]) // getNextImageForProduct
        .mockResolvedValueOnce([{ affectedRows: 1 }]) // setPrimaryImage
        .mockResolvedValueOnce([{}]); // insertAuditLog (auto-promote)

      const result = await productService.deleteProductImageService(5, 9, 1);

      expect(result).toEqual({ promotedImageId: 12 });
      expect(mockConnection.query.mock.calls[1][0]).toContain("AND product_id = ?");
      expect(mockConnection.query.mock.calls[4][0]).toContain("AND product_id = ?");
      expect(mockConnection.commit).toHaveBeenCalled();
      expect(mockSignals.refreshProducts).toHaveBeenCalled();
    });
  });

  describe("productService.setPrimaryImageService", () => {
    it("throws 404 BEFORE resetting primary when image does not belong to product", async () => {
      mockConnection.query.mockResolvedValueOnce([[{ id: 9, product_id: 999 }]]);

      await expect(productService.setPrimaryImageService(5, 9, 1)).rejects.toMatchObject({
        statusCode: 404,
      });
      expect(mockConnection.query).toHaveBeenCalledTimes(1);
      expect(mockConnection.rollback).toHaveBeenCalled();
    });
  });

  describe("mediaService bulk transactional endpoints", () => {
    it("bulkLinkMediaService links across products in one transaction and emits signals once", async () => {
      mockConnection.query
        // product 1
        .mockResolvedValueOnce([[{ media_id: 10 }]]) // existing links
        .mockResolvedValueOnce([[{ id: 1 }]]) // existing primary
        .mockResolvedValueOnce([{ affectedRows: 1 }]) // insert media 20
        .mockResolvedValueOnce([{}]) // audit log
        // product 2
        .mockResolvedValueOnce([[{ media_id: 10 }, { media_id: 20 }]]); // all linked

      const summary = await mediaService.bulkLinkMediaService([10, 20], [1, 2], 7);

      expect(summary).toEqual({ linkedProducts: 1, insertedLinks: 1, skippedLinks: 3 });
      expect(mockConnection.commit).toHaveBeenCalledTimes(1);
      expect(mockCache.flushAll).toHaveBeenCalledTimes(1);
      expect(mockSignals.refreshProducts).toHaveBeenCalledTimes(1);
      expect(mockSignals.refreshMedia).toHaveBeenCalledTimes(1);
    });

    it("bulkDeleteMediaService skips referenced assets and protects shared R2 paths", async () => {
      mockConnection.query
        .mockResolvedValueOnce([
          [
            { id: 1, main_path: "main/shared.webp", thumbnail_path: "thumb/unique.webp" },
            { id: 2, main_path: "main/shared.webp", thumbnail_path: "thumb/live.webp" },
          ],
        ]) // getMediaAssetsByIds
        .mockResolvedValueOnce([[{ media_id: 2 }]]) // getReferencedMediaIds
        .mockResolvedValueOnce([{ affectedRows: 1 }]) // deleteMediaAssetsByIds([1])
        .mockResolvedValueOnce([[{ main_path: "main/shared.webp", thumbnail_path: "thumb/live.webp" }]]) // getExistingMediaPaths
        .mockResolvedValueOnce([{}]); // insertTrashQueueBatch(["thumb/unique.webp"])

      const result = await mediaService.bulkDeleteMediaService([1, 2, 999]);

      expect(result).toEqual({
        deletedIds: [1],
        skippedReferencedIds: [2],
        notFoundIds: [999],
        deletedCount: 1,
        skippedCount: 1,
      });
      expect(mockConnection.query.mock.calls[4][1]).toEqual([[["thumb/unique.webp"]]]);
      expect(mockSignals.refreshMedia).toHaveBeenCalledTimes(1);
    });
  });
});
