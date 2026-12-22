-- Migration: Optimize Media Gallery Product Search Indexes
-- Description: Adds composite index (media_id, product_id) on product_images
--              to avoid full table scans during usage counts, linked product lookups,
--              linkStatus filters, and media detail queries.

ALTER TABLE `product_images` ADD INDEX `idx_product_images_media` (`media_id`, `product_id`);
