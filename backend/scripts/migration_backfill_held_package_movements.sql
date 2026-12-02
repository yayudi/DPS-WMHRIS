-- =============================================================================
-- Migration: Backfill Held Package (is_package = 1) Movements to Component SKUs
-- =============================================================================
-- Description:
--   Expands legacy held inv_movements (HOLD_REPLENISHMENT / OUT_OF_STOCK) that
--   reference virtual package products (products.is_package = 1 with defined
--   package_components) into physical component inv_movements rows.
--
-- Safety & Idempotency:
--   - Operates strictly inside a single transaction.
--   - Skips any movement that already has scanned inv_movement_lines.
--   - Skips any package product with zero package_components rows.
--   - Merges expanded component qty into existing standalone component lines on
--     the same transaction_id to prevent duplicate SKU rows.
--   - Safe to re-run: subsequent runs affect 0 rows.
-- =============================================================================

START TRANSACTION;

-- 1. Snapshot eligible parent package movements on held, unscanned transactions
CREATE TEMPORARY TABLE tmp_held_pkg_parents (
    movement_id INT UNSIGNED PRIMARY KEY,
    transaction_id INT UNSIGNED NOT NULL,
    package_product_id INT UNSIGNED NOT NULL,
    target_quantity INT NOT NULL
) ENGINE=Memory;

INSERT INTO tmp_held_pkg_parents (movement_id, transaction_id, package_product_id, target_quantity)
SELECT m.id, m.transaction_id, m.product_id, m.target_quantity
FROM inv_movements m
JOIN inv_transactions t ON t.id = m.transaction_id
JOIN products p ON p.id = m.product_id
WHERE t.status IN ('HOLD_REPLENISHMENT', 'OUT_OF_STOCK')
  AND p.is_package = 1
  AND m.target_quantity > 0
  AND EXISTS (
      SELECT 1
      FROM package_components pc
      WHERE pc.package_product_id = p.id
        AND pc.quantity_per_package > 0
  )
  AND NOT EXISTS (
      SELECT 1
      FROM inv_movement_lines ml
      WHERE ml.movement_id = m.id
  );

-- 2. Aggregate expanded component demand per (transaction_id, component_product_id)
CREATE TEMPORARY TABLE tmp_held_pkg_components (
    transaction_id INT UNSIGNED NOT NULL,
    component_product_id INT UNSIGNED NOT NULL,
    added_quantity INT NOT NULL,
    PRIMARY KEY (transaction_id, component_product_id)
) ENGINE=Memory;

INSERT INTO tmp_held_pkg_components (transaction_id, component_product_id, added_quantity)
SELECT
    hp.transaction_id,
    pc.component_product_id,
    SUM(hp.target_quantity * pc.quantity_per_package) AS added_quantity
FROM tmp_held_pkg_parents hp
JOIN package_components pc ON pc.package_product_id = hp.package_product_id
WHERE pc.quantity_per_package > 0
GROUP BY hp.transaction_id, pc.component_product_id;

-- 3. Merge into existing component movements when the invoice already has that component SKU
UPDATE inv_movements m
JOIN tmp_held_pkg_components c
  ON m.transaction_id = c.transaction_id
 AND m.product_id = c.component_product_id
SET m.target_quantity = m.target_quantity + c.added_quantity;

-- 4. Insert new component movements for component SKUs not yet present on the invoice
INSERT INTO inv_movements (transaction_id, product_id, target_quantity, status, created_at)
SELECT
    c.transaction_id,
    c.component_product_id,
    c.added_quantity,
    'PENDING',
    NOW()
FROM tmp_held_pkg_components c
LEFT JOIN inv_movements existing
  ON existing.transaction_id = c.transaction_id
 AND existing.product_id = c.component_product_id
WHERE existing.id IS NULL;

-- 5. Remove replaced parent package movements
DELETE m
FROM inv_movements m
JOIN tmp_held_pkg_parents hp ON hp.movement_id = m.id;

DROP TEMPORARY TABLE IF EXISTS tmp_held_pkg_components;
DROP TEMPORARY TABLE IF EXISTS tmp_held_pkg_parents;

COMMIT;
