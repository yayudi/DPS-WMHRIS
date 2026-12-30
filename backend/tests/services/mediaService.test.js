import { jest } from "@jest/globals";

const mockMediaRepo = {
  getMediaAssetByHash: jest.fn(),
  getMediaAssetsByHashes: jest.fn(),
  getMediaAssetById: jest.fn(),
  getExistingMediaPaths: jest.fn(),
  insertTrashQueueBatch: jest.fn(),
  createMediaAsset: jest.fn(),
  deleteMediaAsset: jest.fn(),
};

const mockLinkMediaToProductService = jest.fn();
const mockCache = { flushAll: jest.fn(), del: jest.fn() };
const mockSignals = {
  refreshMedia: jest.fn(),
  refreshProducts: jest.fn(),
};

const mockConnection = { id: "conn-1" };
const mockWithTransaction = jest.fn(async (cb, existing) => cb(existing || mockConnection));
const mockWithConnection = jest.fn(async (cb, existing) => cb(existing || mockConnection));

await jest.unstable_mockModule("../../repositories/mediaRepository.js", () => mockMediaRepo);
await jest.unstable_mockModule("../../repositories/productRepository.js", () => ({
  linkMedia: jest.fn(),
  insertAuditLog: jest.fn(),
}));
await jest.unstable_mockModule("../../services/productService.js", () => ({
  linkMediaToProductService: mockLinkMediaToProductService,
}));
await jest.unstable_mockModule("../../services/storageService.js", () => ({
  storageService: { generatePresignedUploadUrl: jest.fn() },
}));
await jest.unstable_mockModule("../../services/firebaseSignalService.js", () => ({
  signals: mockSignals,
}));
await jest.unstable_mockModule("../../config/cache.js", () => ({
  default: mockCache,
}));
await jest.unstable_mockModule("../../utils/dbUtils.js", () => ({
  withTransaction: mockWithTransaction,
  withConnection: mockWithConnection,
}));
await jest.unstable_mockModule("../../utils/logger.js", () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

const { saveMediaMetadata, confirmMediaUploadService, deleteMediaService } = await import(
  "../../services/mediaService.js"
);

describe("Media Service", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("saveMediaMetadata", () => {
    it("should throw a duplicate error if the hash already exists in the database", async () => {
      mockMediaRepo.getMediaAssetByHash.mockResolvedValue({ id: 999 });

      await expect(saveMediaMetadata({ hash: "duplicate_hash_123" }, 1, mockConnection))
        .rejects
        .toEqual({ isDuplicate: true, duplicateOf: 999 });

      expect(mockMediaRepo.getMediaAssetByHash).toHaveBeenCalledWith(mockConnection, "duplicate_hash_123");
      expect(mockMediaRepo.createMediaAsset).not.toHaveBeenCalled();
    });

    it("should save metadata with status COMPLETED and return the new media ID if hash is unique", async () => {
      mockMediaRepo.getMediaAssetByHash.mockResolvedValue(null);
      mockMediaRepo.createMediaAsset.mockResolvedValue(42);

      const metadata = {
        hash: "unique_hash_456",
        title: "New Product Image",
        mainPath: "main/img.webp",
        thumbnailPath: "thumb/img.webp",
        tags: ["promo", "2026"],
        sizeBytes: 2048,
        width: 1024,
        height: 768,
      };

      const result = await saveMediaMetadata(metadata, 2, mockConnection);

      expect(result).toBe(42);
      expect(mockMediaRepo.createMediaAsset).toHaveBeenCalledWith(mockConnection, {
        title: "New Product Image",
        mainPath: "main/img.webp",
        thumbnailPath: "thumb/img.webp",
        status: "COMPLETED",
        uploaderId: 2,
        tags: ["promo", "2026"],
        hash: "unique_hash_456",
        duplicateOf: null,
        sizeBytes: 2048,
        width: 1024,
        height: 768,
      });
    });
  });

  describe("confirmMediaUploadService", () => {
    it("persists assets, links via productService with shared connection, clears cache, and emits both signals", async () => {
      mockMediaRepo.getMediaAssetByHash.mockResolvedValue(null);
      mockMediaRepo.createMediaAsset.mockResolvedValueOnce(10).mockResolvedValueOnce(11);
      mockLinkMediaToProductService.mockResolvedValue({ insertedCount: 2, skippedCount: 0 });

      const assets = [
        { title: "Img A", mainPath: "main/a.webp", thumbnailPath: "thumb/a.webp", hash: "a".repeat(64) },
        { title: "Img B", mainPath: "main/b.webp", thumbnailPath: "thumb/b.webp", hash: "b".repeat(64) },
      ];

      const result = await confirmMediaUploadService(assets, [5, 6], 9);

      expect(result).toEqual([
        { id: 10, originalName: "Img A", status: "COMPLETED" },
        { id: 11, originalName: "Img B", status: "COMPLETED" },
      ]);
      expect(mockLinkMediaToProductService).toHaveBeenNthCalledWith(1, 5, [10, 11], 9, mockConnection);
      expect(mockLinkMediaToProductService).toHaveBeenNthCalledWith(2, 6, [10, 11], 9, mockConnection);
      expect(mockCache.flushAll).toHaveBeenCalledTimes(1);
      expect(mockSignals.refreshProducts).toHaveBeenCalledTimes(1);
      expect(mockSignals.refreshMedia).toHaveBeenCalledTimes(1);
    });

    it("enqueues orphaned R2 keys when confirm transaction fails on duplicate hash", async () => {
      mockMediaRepo.getMediaAssetByHash.mockResolvedValue({ id: 99 });
      mockMediaRepo.getExistingMediaPaths.mockResolvedValue(new Set());
      mockMediaRepo.insertTrashQueueBatch.mockResolvedValue();

      const assets = [
        { title: "Dup", mainPath: "main/dup.webp", thumbnailPath: "thumb/dup.webp", hash: "d".repeat(64) },
      ];

      await expect(confirmMediaUploadService(assets, [], 9)).rejects.toEqual({
        isDuplicate: true,
        duplicateOf: 99,
      });
      expect(mockMediaRepo.insertTrashQueueBatch).toHaveBeenCalledWith(mockConnection, [
        "main/dup.webp",
        "thumb/dup.webp",
      ]);
      expect(mockSignals.refreshMedia).not.toHaveBeenCalled();
    });
  });

  describe("deleteMediaService", () => {
    it("throws 404 when media asset does not exist", async () => {
      mockMediaRepo.getMediaAssetById.mockResolvedValue(null);

      await expect(deleteMediaService(123)).rejects.toMatchObject({ statusCode: 404 });
      expect(mockMediaRepo.deleteMediaAsset).not.toHaveBeenCalled();
    });

    it("maps ER_ROW_IS_REFERENCED_2 to HTTP 409 MEDIA_IN_USE", async () => {
      mockMediaRepo.getMediaAssetById.mockResolvedValue({ id: 5, main_path: "main/x.webp" });
      mockMediaRepo.deleteMediaAsset.mockRejectedValue({ code: "ER_ROW_IS_REFERENCED_2" });

      await expect(deleteMediaService(5)).rejects.toMatchObject({
        statusCode: 409,
        errorCode: "MEDIA_IN_USE",
      });
      expect(mockSignals.refreshMedia).not.toHaveBeenCalled();
    });

    it("queues only unshared R2 keys after deleting the DB record", async () => {
      mockMediaRepo.getMediaAssetById.mockResolvedValue({
        id: 5,
        main_path: "main/shared.webp",
        thumbnail_path: "thumb/only-5.webp",
      });
      mockMediaRepo.deleteMediaAsset.mockResolvedValue();
      mockMediaRepo.getExistingMediaPaths.mockResolvedValue(new Set(["main/shared.webp"]));
      mockMediaRepo.insertTrashQueueBatch.mockResolvedValue();

      await deleteMediaService(5);

      expect(mockMediaRepo.insertTrashQueueBatch).toHaveBeenCalledWith(mockConnection, [
        "thumb/only-5.webp",
      ]);
      expect(mockSignals.refreshMedia).toHaveBeenCalledTimes(1);
    });
  });
});
