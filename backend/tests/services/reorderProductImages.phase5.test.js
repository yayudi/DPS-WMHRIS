import { jest } from "@jest/globals";

const mockConnection = {
  query: jest.fn(),
  beginTransaction: jest.fn().mockResolvedValue(),
  commit: jest.fn().mockResolvedValue(),
  rollback: jest.fn().mockResolvedValue(),
  release: jest.fn().mockResolvedValue(),
};

await jest.unstable_mockModule("../../config/db.js", () => ({
  default: { getConnection: jest.fn().mockResolvedValue(mockConnection) },
}));

const mockSignals = { refreshProducts: jest.fn() };
await jest.unstable_mockModule("../../services/firebaseSignalService.js", () => ({
  signals: mockSignals,
}));

await jest.unstable_mockModule("../../utils/logger.js", () => ({
  default: { info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() },
}));

const { reorderImagesSchema } = await import("../../validators/productValidator.js");
const productRepo = await import("../../repositories/productRepository.js");
const productService = await import("../../services/productService.js");

describe("Phase 5 - Product Image Reordering", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockConnection.query.mockReset();
    mockConnection.beginTransaction.mockResolvedValue();
    mockConnection.commit.mockResolvedValue();
    mockConnection.rollback.mockResolvedValue();
    mockConnection.release.mockResolvedValue();
  });

  it("reorderImagesSchema rejects empty arrays and duplicate IDs", () => {
    expect(reorderImagesSchema.safeParse({ orderedImageIds: [] }).success).toBe(false);
    expect(reorderImagesSchema.safeParse({ orderedImageIds: [1, 2, 1] }).success).toBe(false);
    expect(reorderImagesSchema.parse({ orderedImageIds: ["3", 1, 2] })).toEqual({
      orderedImageIds: [3, 1, 2],
    });
  });

  it("reorderProductImages updates sort_order in a single SQL CASE query", async () => {
    mockConnection.query.mockResolvedValueOnce([{ affectedRows: 3 }]);

    const count = await productRepo.reorderProductImages(mockConnection, 7, [30, 10, 20]);

    expect(count).toBe(3);
    const [sql, params] = mockConnection.query.mock.calls[0];
    expect(sql).toContain("CASE id WHEN ? THEN ? WHEN ? THEN ? WHEN ? THEN ? END");
    expect(sql).toContain("WHERE product_id = ? AND id IN (?)");
    expect(params).toEqual([30, 0, 10, 1, 20, 2, 7, [30, 10, 20]]);
  });

  it("reorderProductImagesService rejects with 404 when an image ID does not belong to the product", async () => {
    mockConnection.query.mockResolvedValueOnce([[{ id: 10 }, { id: 20 }]]);

    await expect(
      productService.reorderProductImagesService(7, [10, 999], 1),
    ).rejects.toMatchObject({ statusCode: 404 });

    expect(mockConnection.rollback).toHaveBeenCalled();
    expect(mockSignals.refreshProducts).not.toHaveBeenCalled();
  });

  it("reorderProductImagesService commits and emits refreshProducts on valid order", async () => {
    mockConnection.query
      .mockResolvedValueOnce([[{ id: 10 }, { id: 20 }]]) // owned IDs
      .mockResolvedValueOnce([{ affectedRows: 2 }]) // CASE UPDATE
      .mockResolvedValueOnce([{}]); // audit log

    const res = await productService.reorderProductImagesService(7, [20, 10], 1);

    expect(res).toEqual({ updatedCount: 2 });
    expect(mockConnection.commit).toHaveBeenCalledTimes(1);
    expect(mockSignals.refreshProducts).toHaveBeenCalledTimes(1);
  });
});
