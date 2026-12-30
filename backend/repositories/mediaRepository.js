// backend/repositories/mediaRepository.js

/**
 * Helper: Membangun klausa WHERE berdasarkan filters
 * @param {{ search?: string, linkStatus?: string }} filters
 * @returns {{ clause: string, params: Array }}
 */
const buildFilterClause = (filters = {}) => {
  const conditions = [];
  const params = [];

  // Global Search: nama file, tags (LIKE), atau produk tertaut (nama/sku)
  if (filters.search) {
    const keyword = `%${filters.search}%`;
    conditions.push(`(
      m.title LIKE ?
      OR m.tags LIKE ?
      OR EXISTS (
        SELECT 1 FROM product_images pi
        JOIN products prod ON pi.product_id = prod.id
        WHERE pi.media_id = m.id AND (prod.name LIKE ? OR prod.sku LIKE ?)
      )
    )`);
    params.push(keyword, keyword, keyword, keyword);
  }

  // Link Status Filter
  if (filters.linkStatus) {
    if (typeof filters.linkStatus === 'object') {
      const inc = filters.linkStatus.include || [];
      const exc = filters.linkStatus.exclude || [];
      if (inc.length > 0) {
        if (inc.includes('linked') && !inc.includes('orphaned')) {
          conditions.push(`EXISTS (SELECT 1 FROM product_images pi WHERE pi.media_id = m.id)`);
        } else if (inc.includes('orphaned') && !inc.includes('linked')) {
          conditions.push(`NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.media_id = m.id)`);
        }
      } else if (exc.length > 0) {
        if (exc.includes('linked') && !exc.includes('orphaned')) {
          conditions.push(`NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.media_id = m.id)`);
        } else if (exc.includes('orphaned') && !exc.includes('linked')) {
          conditions.push(`EXISTS (SELECT 1 FROM product_images pi WHERE pi.media_id = m.id)`);
        }
      }
    } else {
      if (filters.linkStatus === 'linked') {
        conditions.push(`EXISTS (SELECT 1 FROM product_images pi WHERE pi.media_id = m.id)`);
      } else if (filters.linkStatus === 'orphaned') {
        conditions.push(`NOT EXISTS (SELECT 1 FROM product_images pi WHERE pi.media_id = m.id)`);
      }
    }
  }

  const clause = conditions.length > 0 ? ' WHERE ' + conditions.join(' AND ') : '';
  return { clause, params };
};

/**
 * Mendapatkan daftar aset media dengan paginasi dan filter
 * @param {object} connection
 * @param {number} limit
 * @param {number} offset
 * @param {{ search?: string, linkStatus?: string }} filters
 * @returns {Promise<Array>}
 */
export const getMediaAssets = async (connection, limit = 50, offset = 0, filters = {}) => {
  const { clause, params } = buildFilterClause(filters);

  const query = `
    SELECT m.*,
      (SELECT COUNT(p.id) FROM product_images p WHERE p.media_id = m.id) AS usage_count,
      (SELECT GROUP_CONCAT(prod.name SEPARATOR '||') FROM product_images p JOIN products prod ON p.product_id = prod.id WHERE p.media_id = m.id) AS linked_products
    FROM media_assets m
    ${clause}
    ORDER BY m.created_at DESC
    LIMIT ? OFFSET ?
  `;
  params.push(limit, offset);

  const [rows] = await connection.query(query, params);
  return rows;
};

/**
 * Mendapatkan total aset media untuk pagination
 * @param {object} connection
 * @param {{ search?: string, linkStatus?: string }} filters
 * @returns {Promise<number>}
 */
export const getTotalMediaAssets = async (connection, filters = {}) => {
  const { clause, params } = buildFilterClause(filters);

  const query = `SELECT COUNT(id) as total FROM media_assets m ${clause}`;

  const [rows] = await connection.query(query, params);
  return rows[0].total;
};

/**
 * Mengambil detail media beserta produk yang terkait (Reverse Linking)
 * @param {object} connection
 * @param {number} mediaId
 * @returns {Promise<object>}
 */
export const getMediaDetailsWithProducts = async (connection, mediaId) => {
  const [mediaRows] = await connection.query(`SELECT * FROM media_assets WHERE id = ?`, [mediaId]);
  if (mediaRows.length === 0) return null;
  const media = mediaRows[0];

  const [productRows] = await connection.query(`
    SELECT p.id, p.sku, p.name, p.is_active, pi.id as pivot_id, pi.is_primary
    FROM product_images pi
    JOIN products p ON pi.product_id = p.id
    WHERE pi.media_id = ?
    ORDER BY pi.id DESC
  `, [mediaId]);

  media.products = productRows;
  return media;
};

/**
 * Menyimpan data media yang baru diupload
 * @param {object} connection
 * @param {object} mediaData
 * @returns {Promise<number>}
 */
export const createMediaAsset = async (connection, mediaData) => {
  const { 
    title, mainPath, thumbnailPath, status, uploaderId, tags, hash, duplicateOf,
    sizeBytes, width, height 
  } = mediaData;
  const tagsJson = tags && tags.length > 0 ? JSON.stringify(tags) : null;

  const [result] = await connection.query(`
    INSERT INTO media_assets (
      title, main_path, thumbnail_path, status, uploader_id, tags, hash, duplicate_of,
      size_bytes, width, height
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `, [
    title, mainPath, thumbnailPath, status, uploaderId, tagsJson, hash, duplicateOf,
    sizeBytes, width, height
  ]);

  return result.insertId;
};

/**
 * @param {import('mysql2/promise').Connection} connection
 * @param {string} hash
 * @returns {Promise<any>}
 */
export const getMediaAssetByHash = async (connection, hash) => {
  const [rows] = await connection.query('SELECT id FROM media_assets WHERE hash = ?', [hash]);
  return rows[0] || null;
};

/**
 * Retrieve existing media assets matching any of the given SHA-256 hashes in one query.
 * @param {import('mysql2/promise').Connection} connection
 * @param {Array<string>} hashes
 * @returns {Promise<Array<{ id: number, hash: string, title: string, main_path: string, thumbnail_path: string }>>}
 */
export const getMediaAssetsByHashes = async (connection, hashes) => {
  if (!hashes || hashes.length === 0) return [];
  const [rows] = await connection.query(
    'SELECT id, hash, title, main_path, thumbnail_path FROM media_assets WHERE hash IN (?)',
    [hashes]
  );
  return rows;
};

/**
 * Return the subset of candidate R2 keys currently referenced by media_assets.
 * @param {import('mysql2/promise').Connection} connection
 * @param {Array<string>} paths
 * @returns {Promise<Set<string>>}
 */
export const getExistingMediaPaths = async (connection, paths) => {
  if (!paths || paths.length === 0) return new Set();
  const [rows] = await connection.query(
    'SELECT main_path, thumbnail_path FROM media_assets WHERE main_path IN (?) OR thumbnail_path IN (?)',
    [paths, paths]
  );
  const existing = new Set();
  for (const row of rows) {
    if (row.main_path) existing.add(row.main_path);
    if (row.thumbnail_path) existing.add(row.thumbnail_path);
  }
  return existing;
};

/**
 * Menambahkan file ke antrean hapus R2
 * @param {object} connection
 * @param {string} r2Key
 * @returns {Promise<void>}
 */
export const insertTrashQueue = async (connection, r2Key) => {
  if (!r2Key) return;
  await connection.query('INSERT INTO r2_trash_queue (r2_key) VALUES (?)', [r2Key]);
};

/**
 * Bulk-enqueue multiple unique R2 object keys into r2_trash_queue.
 * @param {import('mysql2/promise').Connection} connection
 * @param {Array<string>} r2Keys
 * @returns {Promise<void>}
 */
export const insertTrashQueueBatch = async (connection, r2Keys) => {
  const uniqueKeys = Array.from(new Set((r2Keys || []).filter(Boolean)));
  if (uniqueKeys.length === 0) return;
  const values = uniqueKeys.map((key) => [key]);
  await connection.query('INSERT INTO r2_trash_queue (r2_key) VALUES ?', [values]);
};

/**
 * Menghapus Media Asset dari DB
 * @param {object} connection
 * @param {number} mediaId
 * @returns {Promise<void>}
 */
export const deleteMediaAsset = async (connection, mediaId) => {
  await connection.query('DELETE FROM media_assets WHERE id = ?', [mediaId]);
};

/**
 * @param {import('mysql2/promise').Connection} connection
 * @param {number|string} mediaId
 * @returns {Promise<any>}
 */
export const getMediaAssetById = async (connection, mediaId) => {
  const [rows] = await connection.query('SELECT * FROM media_assets WHERE id = ?', [mediaId]);
  return rows[0] || null;
};

/**
 * Mendapatkan beberapa Media Asset by IDs
 * @param {object} connection
 * @param {Array<number>} mediaIds
 * @returns {Promise<Array<object>>}
 */
export const getMediaAssetsByIds = async (connection, mediaIds) => {
  if (!mediaIds || mediaIds.length === 0) return [];
  const [rows] = await connection.query('SELECT id, status, main_path, thumbnail_path FROM media_assets WHERE id IN (?)', [mediaIds]);
  return rows;
};

/**
 * Update Tags dari Media Asset
 * @param {object} connection
 * @param {number} mediaId
 * @param {Array} tags
 * @returns {Promise<void>}
 */
export const updateMediaTags = async (connection, mediaId, tags) => {
  const tagsJson = tags && tags.length > 0 ? JSON.stringify(tags.map(t => t.toLowerCase())) : null;
  await connection.query('UPDATE media_assets SET tags = ? WHERE id = ?', [tagsJson, mediaId]);
};

/**
 * Update tags for multiple media assets in a single SQL statement.
 * @param {import('mysql2/promise').Connection} connection
 * @param {Array<number>} mediaIds
 * @param {Array<string>} tags
 * @returns {Promise<number>} Affected row count
 */
export const bulkUpdateMediaTags = async (connection, mediaIds, tags) => {
  if (!mediaIds || mediaIds.length === 0) return 0;
  const normalizedTags = (tags || []).map((t) => String(t).trim().toLowerCase()).filter(Boolean);
  const tagsJson = normalizedTags.length > 0 ? JSON.stringify(normalizedTags) : null;
  const [result] = await connection.query('UPDATE media_assets SET tags = ? WHERE id IN (?)', [
    tagsJson,
    mediaIds,
  ]);
  return result?.affectedRows ?? 0;
};

/**
 * Return the subset of media IDs currently linked to at least one product.
 * @param {import('mysql2/promise').Connection} connection
 * @param {Array<number>} mediaIds
 * @returns {Promise<Set<number>>}
 */
export const getReferencedMediaIds = async (connection, mediaIds) => {
  if (!mediaIds || mediaIds.length === 0) return new Set();
  const [rows] = await connection.query(
    'SELECT DISTINCT media_id FROM product_images WHERE media_id IN (?)',
    [mediaIds],
  );
  return new Set(rows.map((r) => Number(r.media_id)));
};

/**
 * Delete multiple media asset rows by ID.
 * @param {import('mysql2/promise').Connection} connection
 * @param {Array<number>} mediaIds
 * @returns {Promise<number>} Affected row count
 */
export const deleteMediaAssetsByIds = async (connection, mediaIds) => {
  if (!mediaIds || mediaIds.length === 0) return 0;
  const [result] = await connection.query('DELETE FROM media_assets WHERE id IN (?)', [mediaIds]);
  return result?.affectedRows ?? 0;
};

/**
 * Update Title dari Media Asset
 * @param {object} connection
 * @param {number} mediaId
 * @param {string} title
 * @returns {Promise<void>}
 */
export const updateMediaTitle = async (connection, mediaId, title) => {
  await connection.query('UPDATE media_assets SET title = ? WHERE id = ?', [title, mediaId]);
};

/**
 * Escape SQL LIKE wildcard characters (`\`, `%`, `_`) in a literal string.
 * @param {string} value
 * @returns {string}
 */
const escapeLikePattern = (value) => String(value).replace(/[\\%_]/g, '\\$&');

/**
 * Find media assets matching an exact R2 key or a path-delimited filename suffix.
 * Prevents partial suffix false positives (e.g. `1.webp` matching `21.webp`).
 * @param {import('mysql2/promise').Connection} connection
 * @param {string} searchPath
 * @returns {Promise<Array<{ id: number }>>}
 */
export const findMediaByPath = async (connection, searchPath) => {
  const clean = String(searchPath || '').trim();
  if (!clean) return [];
  const escapedSuffix = `%/${escapeLikePattern(clean)}`;
  const [rows] = await connection.query(
    `SELECT id FROM media_assets
     WHERE main_path = ? OR thumbnail_path = ?
        OR main_path LIKE ? ESCAPE '\\\\'
        OR thumbnail_path LIKE ? ESCAPE '\\\\'`,
    [clean, clean, escapedSuffix, escapedSuffix],
  );
  return rows;
};

