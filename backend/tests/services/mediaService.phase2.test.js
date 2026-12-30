import { jest } from "@jest/globals";

const mockMediaRepo = {
  getMediaAssetByHash: jest.fn(),
  getMediaAssetsByHashes: jest.fn(),
  getExistingMediaPaths: jest.fn(),
  insertTrashQueueBatch: jest.fn(),
  createMediaAsset: jest.fn(),
};

const mockStorageService = {
  generatePresignedUploadUrl: jest.fn(),
};

await jest.unstable_mockModule("../../repositories/mediaRepository.js", () => mockMediaRepo);
await jest.unstable_mockModule("../../repositories/productRepository.js", () => ({
  linkMedia: jest.fn(),
  insertAuditLog: jest.fn(),
}));
await jest.unstable_mockModule("../../services/productService.js", () => ({
  linkMediaToProductService: jest.fn(),
}));
await jest.unstable_mockModule("../../services/storageService.js", () => ({
  storageService: mockStorageService,
}));
await jest.unstable_mockModule("../../services/firebaseSignalService.js", () => ({
  signals: { refreshMedia: jest.fn(), refreshProducts: jest.fn() },
}));
await jest.unstable_mockModule("../../config/cache.js", () => ({
  default: { flushAll: jest.fn(), del: jest.fn() },
}));
await jest.unstable_mockModule("../../utils/dbUtils.js", () => ({
  withConnection: jest.fn(async (cb, existing) => cb(existing || { mock: true })),
  withTransaction: jest.fn(async (cb, existing) => cb(existing || { mock: true })),
}));
await jest.unstable_mockModule("../../utils/logger.js", () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

const { resolvePresignedBatch, enqueueOrphanedUploadKeys } = await import(
  "../../services/mediaService.js"
);

describe("mediaService - Phase 2 helpers", () => {
  const HASH_A = "a".repeat(64);
  const HASH_B = "b".repeat(64);
  const HASH_C = "c".repeat(64);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("resolvePresignedBatch", () => {
    it("skips presigning for DB duplicates and intra-batch duplicates, preserves clientId", async () => {
      mockMediaRepo.getMediaAssetsByHashes.mockResolvedValue([{ id: 77, hash: HASH_A }]);
      mockStorageService.generatePresignedUploadUrl
        .mockResolvedValueOnce({ url: "https://put/main-b", key: "main/b.webp", cacheControl: "imm" })
        .mockResolvedValueOnce({ url: "https://put/thumb-b", key: "thumb/b.webp", cacheControl: "imm" });

      const result = await resolvePresignedBatch([
        { clientId: "c-1", name: "image.png", type: "image/webp", sizeBytes: 1000, thumbSizeBytes: 200, hash: HASH_A },
        { clientId: "c-2", name: "image.png", type: "image/webp", sizeBytes: 2000, thumbSizeBytes: 300, hash: HASH_B },
        { clientId: "c-3", name: "image.png", type: "image/webp", sizeBytes: 2000, thumbSizeBytes: 300, hash: HASH_B },
      ]);

      expect(result).toHaveLength(3);
      expect(result[0]).toMatchObject({ clientId: "c-1", duplicate: true, existingMediaId: 77, duplicateOf: 77 });
      expect(result[1]).toMatchObject({ clientId: "c-2", duplicate: false, main: { key: "main/b.webp" }, thumb: { key: "thumb/b.webp" } });
      expect(result[2]).toMatchObject({ clientId: "c-3", duplicate: true, intraBatch: true, existingMediaId: null });

      expect(mockStorageService.generatePresignedUploadUrl).toHaveBeenCalledTimes(2);
      expect(mockStorageService.generatePresignedUploadUrl).toHaveBeenNthCalledWith(
        1,
        "image.png",
        "image/webp",
        "main",
        { sizeBytes: 2000 },
      );
      expect(mockStorageService.generatePresignedUploadUrl).toHaveBeenNthCalledWith(
        2,
        "thumb_image.png",
        "image/webp",
        "thumb",
        { sizeBytes: 300 },
      );
    });

    it("generates distinct presigned pairs for two unique files sharing the same filename", async () => {
      mockMediaRepo.getMediaAssetsByHashes.mockResolvedValue([]);
      mockStorageService.generatePresignedUploadUrl
        .mockResolvedValueOnce({ url: "https://put/main-1", key: "main/1.webp" })
        .mockResolvedValueOnce({ url: "https://put/thumb-1", key: "thumb/1.webp" })
        .mockResolvedValueOnce({ url: "https://put/main-2", key: "main/2.webp" })
        .mockResolvedValueOnce({ url: "https://put/thumb-2", key: "thumb/2.webp" });

      const result = await resolvePresignedBatch([
        { clientId: "id-1", name: "image.png", type: "image/webp", hash: HASH_B },
        { clientId: "id-2", name: "image.png", type: "image/webp", hash: HASH_C },
      ]);

      expect(result[0].clientId).toBe("id-1");
      expect(result[0].main.key).toBe("main/1.webp");
      expect(result[1].clientId).toBe("id-2");
      expect(result[1].main.key).toBe("main/2.webp");
    });
  });

  describe("enqueueOrphanedUploadKeys", () => {
    it("enqueues only keys not referenced in media_assets", async () => {
      mockMediaRepo.getExistingMediaPaths.mockResolvedValue(new Set(["main/live.webp"]));
      mockMediaRepo.insertTrashQueueBatch.mockResolvedValue();

      const count = await enqueueOrphanedUploadKeys([
        { mainPath: "main/live.webp", thumbnailPath: "thumb/orphan.webp" },
        { mainPath: "main/orphan.webp", thumbnailPath: "thumb/orphan.webp" },
      ]);

      expect(count).toBe(2);
      expect(mockMediaRepo.insertTrashQueueBatch).toHaveBeenCalledWith(
        expect.anything(),
        ["thumb/orphan.webp", "main/orphan.webp"],
      );
    });
  });
});
