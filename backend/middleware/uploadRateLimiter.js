// backend/middleware/uploadRateLimiter.js
import rateLimit, { ipKeyGenerator } from "express-rate-limit";

/**
 * Rate limiter for R2 presign and upload confirmation endpoints.
 * Keys per authenticated user to avoid blocking shared warehouse NAT IPs.
 */
export const mediaUploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 120,
  keyGenerator: (req) => {
    if (req.user?.id !== undefined && req.user?.id !== null) {
      return `user:${req.user.id}`;
    }
    return ipKeyGenerator(req.ip);
  },
  message: {
    success: false,
    message: "Terlalu banyak permintaan upload media, silakan coba lagi beberapa saat lagi.",
    error_code: "RATE_LIMIT_EXCEEDED",
  },
  standardHeaders: true,
  legacyHeaders: false,
  validate: { trustProxy: false },
});
