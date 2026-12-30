import express from "express";
import * as mediaController from "../controllers/mediaController.js";
import uploadExcel from "../middleware/uploadMiddleware.js";
import { canAccess } from "../middleware/permissionMiddleware.js";
import { mediaUploadLimiter } from "../middleware/uploadRateLimiter.js";
import { validate } from "../middleware/validate.js";
import {
  bulkDeleteMediaSchema,
  bulkLinkMediaSchema,
  bulkUpdateTagsSchema,
  confirmUploadSchema,
  mediaStatusQuerySchema,
  presignedUrlSchema,
  updateTagsSchema,
  updateTitleSchema,
} from "../validators/mediaValidator.js";

const router = express.Router();

// Media Read Routes
router.get("/", canAccess("product.image.view"), mediaController.listMedia);
router.get(
  "/status",
  canAccess("product.image.view"),
  validate(mediaStatusQuerySchema, "query"),
  mediaController.getMediaStatus,
);
router.get(
  "/bulk-link-template",
  canAccess("product.image.view"),
  mediaController.downloadBulkLinkTemplate,
);

// Batch Mutation Routes (must precede /:id)
router.post(
  "/bulk-link",
  canAccess("product.image.upload"),
  validate(bulkLinkMediaSchema),
  mediaController.bulkLinkMedia,
);
router.put(
  "/bulk-tags",
  canAccess("product.image.upload"),
  validate(bulkUpdateTagsSchema),
  mediaController.bulkUpdateMediaTags,
);
router.delete(
  "/bulk",
  canAccess("product.image.delete"),
  validate(bulkDeleteMediaSchema),
  mediaController.bulkDeleteMedia,
);

router.get("/:id", canAccess("product.image.view"), mediaController.getMediaById);

// Cloudflare R2 Direct Upload Routes
router.post(
  "/presigned-url",
  canAccess("product.image.upload"),
  mediaUploadLimiter,
  validate(presignedUrlSchema),
  mediaController.getPresignedUrls,
);
router.post(
  "/confirm",
  canAccess("product.image.upload"),
  mediaUploadLimiter,
  validate(confirmUploadSchema),
  mediaController.confirmUpload,
);

// Media Write & Bulk Link Routes
router.post(
  "/bulk-link-excel",
  canAccess("product.image.upload"),
  uploadExcel.single("file"),
  mediaController.bulkLinkMediaExcel,
);
router.delete("/:id", canAccess("product.image.delete"), mediaController.deleteMedia);
router.put(
  "/:id/tags",
  canAccess("product.image.upload"),
  validate(updateTagsSchema),
  mediaController.updateMediaTagsController,
);
router.put(
  "/:id/title",
  canAccess("product.image.upload"),
  validate(updateTitleSchema),
  mediaController.updateMediaTitleController,
);

export default router;
