import { Router } from "express";
import { getPresignedUrl } from "../controllers/uploadController.js";
import { canAccess } from "../middleware/permissionMiddleware.js";
import { mediaUploadLimiter } from "../middleware/uploadRateLimiter.js";
import { validate } from "../middleware/validate.js";
import { genericPresignedUrlSchema } from "../validators/mediaValidator.js";

const uploadRouter = Router();

// Endpoint ini membutuhkan autentikasi yang di-handle di index.js
uploadRouter.post(
  "/presigned-url",
  canAccess("product.image.upload"),
  mediaUploadLimiter,
  validate(genericPresignedUrlSchema),
  getPresignedUrl,
);

export default uploadRouter;
