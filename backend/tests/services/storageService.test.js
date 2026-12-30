import { jest } from "@jest/globals";

const mockGetSignedUrl = jest.fn().mockResolvedValue("https://signed.example.com/put");
const mockPutObjectCommand = jest.fn(function (input) {
  this.input = input;
});
const mockDeleteObjectCommand = jest.fn(function (input) {
  this.input = input;
});

await jest.unstable_mockModule("@aws-sdk/client-s3", () => ({
  PutObjectCommand: mockPutObjectCommand,
  DeleteObjectCommand: mockDeleteObjectCommand,
}));

await jest.unstable_mockModule("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: mockGetSignedUrl,
}));

await jest.unstable_mockModule("../../config/r2.js", () => ({
  s3Client: { send: jest.fn() },
}));

process.env.R2_BUCKET_NAME = "test-bucket";
process.env.R2_PUBLIC_URL = "https://cdn.example.com";

const { storageService, IMMUTABLE_CACHE_CONTROL } = await import("../../services/storageService.js");

describe("storageService.generatePresignedUploadUrl", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("derives .webp key extension from mimeType even when original filename ends in .png/.jpg", async () => {
    const res = await storageService.generatePresignedUploadUrl("image.png", "image/webp", "main", {
      sizeBytes: 4096,
    });

    expect(res.key).toMatch(/^main\/\d+-[0-9a-f-]+\.webp$/);
    expect(res.publicUrl).toBe(`https://cdn.example.com/${res.key}`);
    expect(res.cacheControl).toBe(IMMUTABLE_CACHE_CONTROL);

    const cmdInput = mockPutObjectCommand.mock.calls[0][0];
    expect(cmdInput.ContentType).toBe("image/webp");
    expect(cmdInput.CacheControl).toBe(IMMUTABLE_CACHE_CONTROL);
    expect(cmdInput.ContentLength).toBe(4096);
  });

  it("omits ContentLength when sizeBytes is not provided (backward compatibility)", async () => {
    await storageService.generatePresignedUploadUrl("banner.jpg", "image/jpeg", "/products/");

    const cmdInput = mockPutObjectCommand.mock.calls[0][0];
    expect(cmdInput.Key).toMatch(/^products\/\d+-[0-9a-f-]+\.jpg$/);
    expect(cmdInput).not.toHaveProperty("ContentLength");
  });
});
