import {
  confirmUploadSchema,
  genericPresignedUrlSchema,
  isSafeR2Key,
  mediaStatusQuerySchema,
  presignedUrlSchema,
  updateTitleSchema,
} from "../../validators/mediaValidator.js";

const VALID_HASH_1 = "a".repeat(64);
const VALID_HASH_2 = "b".repeat(64);

describe("mediaValidator", () => {
  describe("isSafeR2Key", () => {
    it("accepts valid keys under the expected prefix", () => {
      expect(isSafeR2Key("main/1700000000000-uuid.webp", "main")).toBe(true);
      expect(isSafeR2Key("thumb/1700000000000-uuid.webp", "thumb")).toBe(true);
    });

    it("rejects wrong prefix, traversal, backslashes, whitespace, and query chars", () => {
      expect(isSafeR2Key("thumb/file.webp", "main")).toBe(false);
      expect(isSafeR2Key("main/../secret.webp", "main")).toBe(false);
      expect(isSafeR2Key("main/sub\\file.webp", "main")).toBe(false);
      expect(isSafeR2Key("main/file.webp?token=1", "main")).toBe(false);
      expect(isSafeR2Key("main/file name.webp", "main")).toBe(false);
      expect(isSafeR2Key("main/", "main")).toBe(false);
    });
  });

  describe("presignedUrlSchema", () => {
    it("accepts backward-compatible minimal payload and optional clientId/sizeBytes/hash", () => {
      const minimal = presignedUrlSchema.parse({
        files: [{ name: "photo.jpg", type: "image/webp" }],
      });
      expect(minimal.files[0]).toEqual({ name: "photo.jpg", type: "image/webp" });

      const extended = presignedUrlSchema.parse({
        files: [
          {
            clientId: "file-1",
            name: "photo.png",
            type: "IMAGE/WEBP",
            sizeBytes: 1024,
            hash: VALID_HASH_1.toUpperCase(),
          },
        ],
      });
      expect(extended.files[0].type).toBe("image/webp");
      expect(extended.files[0].hash).toBe(VALID_HASH_1);
    });

    it("rejects disallowed MIME types, oversized files, empty list, and >20 files", () => {
      expect(
        presignedUrlSchema.safeParse({
          files: [{ name: "evil.svg", type: "image/svg+xml" }],
        }).success,
      ).toBe(false);

      expect(
        presignedUrlSchema.safeParse({
          files: [{ name: "big.webp", type: "image/webp", sizeBytes: 5 * 1024 * 1024 + 1 }],
        }).success,
      ).toBe(false);

      expect(presignedUrlSchema.safeParse({ files: [] }).success).toBe(false);

      expect(
        presignedUrlSchema.safeParse({
          files: Array.from({ length: 21 }, (_, i) => ({ name: `f${i}.webp`, type: "image/webp" })),
        }).success,
      ).toBe(false);
    });
  });

  describe("confirmUploadSchema", () => {
    const validAsset = (overrides = {}) => ({
      title: "Product Photo A",
      mainPath: "main/1-a.webp",
      thumbnailPath: "thumb/1-a.webp",
      hash: VALID_HASH_1,
      sizeBytes: 2048,
      width: 1200,
      height: 1200,
      tags: ["promo"],
      ...overrides,
    });

    it("accepts valid batch with distinct R2 paths and product IDs", () => {
      const parsed = confirmUploadSchema.parse({
        assets: [
          validAsset(),
          validAsset({
            title: "Product Photo B",
            mainPath: "main/2-b.webp",
            thumbnailPath: "thumb/2-b.webp",
            hash: VALID_HASH_2,
          }),
        ],
        products: [10, 20],
      });
      expect(parsed.assets).toHaveLength(2);
      expect(parsed.products).toEqual([10, 20]);
    });

    it("rejects duplicate mainPath or thumbnailPath within the same batch", () => {
      expect(
        confirmUploadSchema.safeParse({
          assets: [
            validAsset(),
            validAsset({
              title: "Product Photo B",
              thumbnailPath: "thumb/2-b.webp",
              hash: VALID_HASH_2,
            }),
          ],
        }).success,
      ).toBe(false);

      expect(
        confirmUploadSchema.safeParse({
          assets: [
            validAsset(),
            validAsset({
              title: "Product Photo B",
              mainPath: "main/2-b.webp",
              hash: VALID_HASH_2,
            }),
          ],
        }).success,
      ).toBe(false);
    });

    it("rejects traversal paths, bad hashes, and invalid dimensions", () => {
      expect(
        confirmUploadSchema.safeParse({
          assets: [validAsset({ mainPath: "main/../secret.webp" })],
        }).success,
      ).toBe(false);

      expect(
        confirmUploadSchema.safeParse({
          assets: [validAsset({ hash: "not-a-sha256" })],
        }).success,
      ).toBe(false);

      expect(
        confirmUploadSchema.safeParse({
          assets: [validAsset({ width: 0 })],
        }).success,
      ).toBe(false);
    });
  });

  describe("mediaStatusQuerySchema", () => {
    it("accepts valid comma-separated IDs or empty/undefined", () => {
      expect(mediaStatusQuerySchema.parse({ ids: "1, 2,3" })).toEqual({ ids: "1, 2,3" });
      expect(mediaStatusQuerySchema.parse({ ids: "" })).toEqual({ ids: undefined });
      expect(mediaStatusQuerySchema.parse({})).toEqual({ ids: undefined });
    });

    it("rejects non-numeric IDs", () => {
      expect(mediaStatusQuerySchema.safeParse({ ids: "1,abc" }).success).toBe(false);
    });
  });

  describe("genericPresignedUrlSchema", () => {
    it("accepts valid image presign payload and rejects unsafe folder or MIME", () => {
      expect(
        genericPresignedUrlSchema.parse({
          fileName: "banner.png",
          mimeType: "image/png",
          folder: "products",
        }),
      ).toEqual({
        fileName: "banner.png",
        mimeType: "image/png",
        folder: "products",
      });

      expect(
        genericPresignedUrlSchema.safeParse({
          fileName: "banner.png",
          mimeType: "image/png",
          folder: "../secrets",
        }).success,
      ).toBe(false);
    });
  });

  describe("updateTitleSchema", () => {
    it("enforces trimmed non-empty max 255 title", () => {
      expect(updateTitleSchema.parse({ title: "  Hero  " })).toEqual({ title: "Hero" });
      expect(updateTitleSchema.safeParse({ title: "a".repeat(256) }).success).toBe(false);
    });
  });
});
