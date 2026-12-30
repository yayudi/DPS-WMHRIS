import path from "path";
import ExcelJS from "exceljs";
import * as productRepo from "../repositories/productRepository.js";
import * as mediaRepo from "../repositories/mediaRepository.js";
import Logger from "../utils/logger.js";
import { logChange } from "./productService.js";

/**
 * Safely extract an R2 key (preserving `main/...` or `thumb/...`) or bare filename
 * from a URL/path reference, stripping query/hash segments.
 * @param {string} imageRef
 * @returns {string}
 */
const extractSearchFilename = (imageRef) => {
  let clean = String(imageRef || "").trim().split("?")[0].split("#")[0];
  try {
    clean = decodeURIComponent(clean).trim();
  } catch {
    clean = clean.trim();
  }
  const r2KeyMatch = clean.match(/(?:^|\/)((?:main|thumb)\/[^/]+)$/);
  if (r2KeyMatch) {
    return r2KeyMatch[1];
  }
  if (clean.includes("/")) {
    const parts = clean.split("/");
    clean = parts[parts.length - 1];
  }
  return clean.trim();
};

/**
 * Process a bulk SKU-to-media linking file (.xlsx or .csv).
 * Reports row progress and rejects ambiguous filename suffix matches.
 * @param {import('mysql2/promise').Connection} connection
 * @param {string} filePath
 * @param {number|string} userId
 * @param {((processed: number, total: number) => Promise<void>)|null} [updateJobProgress=null]
 */
export const processMediaLinkImport = async (
  connection,
  filePath,
  userId,
  updateJobProgress = null,
) => {
  const result = { success: false, successCount: 0, failCount: 0, errors: [] };

  try {
    const ext = path.extname(filePath || "").toLowerCase();
    if (ext === ".xls") {
      throw new Error("Format .xls lama tidak didukung. Silakan gunakan file .xlsx atau .csv.");
    }

    const workbook = new ExcelJS.Workbook();
    if (ext === ".csv") {
      await workbook.csv.readFile(filePath);
    } else {
      await workbook.xlsx.readFile(filePath);
    }

    const worksheet = workbook.worksheets[0];
    if (!worksheet) throw new Error("File Excel tidak memiliki sheet.");

    let headerRowIndex = -1;
    let skuCol = -1;
    let titleCol = -1;

    worksheet.eachRow((row, rowNumber) => {
      if (headerRowIndex !== -1) return; // already found
      row.eachCell((cell, colNumber) => {
        const val = String(cell.value || "")
          .trim()
          .toLowerCase();
        if (val === "sku") skuCol = colNumber;
        if (
          val === "image_title" ||
          val === "image_filename" ||
          val === "image" ||
          val === "media_title" ||
          val === "image_url" ||
          val === "image_link" ||
          val === "url"
        )
          titleCol = colNumber;
      });
      if (skuCol !== -1 && titleCol !== -1) {
        headerRowIndex = rowNumber;
      }
    });

    if (headerRowIndex === -1) {
      throw new Error("Format kolom tidak sesuai. Pastikan ada kolom 'SKU' dan 'Image_URL' (atau link).");
    }

    const rowsToProcess = [];
    worksheet.eachRow((row, rowNumber) => {
      if (rowNumber <= headerRowIndex) return;

      const skuVal = row.getCell(skuCol).value;
      const sku = String((skuVal && typeof skuVal === 'object' ? skuVal.text : skuVal) || "").trim();
      
      const imgVal = row.getCell(titleCol).value;
      const imageRef = String((imgVal && typeof imgVal === 'object' ? (imgVal.hyperlink || imgVal.text) : imgVal) || "").trim();

      if (sku && imageRef) {
        rowsToProcess.push({ sku, imageRef, row: rowNumber });
      } else {
        result.errors.push({
          row: rowNumber,
          message: "Baris dilewati karena SKU atau Link URL kosong",
        });
      }
    });

    const totalRows = rowsToProcess.length;
    if (typeof updateJobProgress === "function" && totalRows > 0) {
      await updateJobProgress(0, totalRows);
    }

    for (let i = 0; i < totalRows; i++) {
      const item = rowsToProcess[i];
      try {
        const productId = await productRepo.getIdBySku(connection, item.sku);
        if (!productId) {
          result.errors.push({
            row: item.row,
            message: `Produk dengan SKU ${item.sku} tidak ditemukan`,
          });
          result.failCount++;
          continue;
        }

        const searchPath = extractSearchFilename(item.imageRef);
        if (!searchPath) {
          result.errors.push({
            row: item.row,
            message: "Nama file/URL gambar tidak valid",
          });
          result.failCount++;
          continue;
        }

        const images = await mediaRepo.findMediaByPath(connection, searchPath);

        if (images.length === 0) {
          result.errors.push({
            row: item.row,
            message: `Media dengan nama file '${searchPath}' tidak ditemukan`,
          });
          result.failCount++;
          continue;
        }

        if (images.length > 1) {
          result.errors.push({
            row: item.row,
            message: `Ambigu: ditemukan ${images.length} media yang cocok dengan '${searchPath}'. Gunakan path/key R2 lengkap.`,
          });
          result.failCount++;
          continue;
        }

        const mediaId = images[0].id;
        const linkResult = await productRepo.linkMedia(connection, productId, [mediaId]);

        if ((linkResult?.insertedCount ?? 0) > 0) {
          await logChange(
            connection,
            productId,
            userId,
            "UPDATE",
            "images",
            "Bulk Link Media via Excel",
            `Media ID ${mediaId} linked`,
          );
        }

        result.successCount++;
      } catch (e) {
        result.errors.push({ row: item.row, message: e.message });
        result.failCount++;
      } finally {
        const processed = i + 1;
        if (typeof updateJobProgress === "function" && (processed % 10 === 0 || processed === totalRows)) {
          await updateJobProgress(processed, totalRows);
        }
      }
    }

    result.success = true;
    result.headerRowIndex = headerRowIndex;
  } catch (error) {
    Logger.error("Failed processMediaLinkImport", error, "MEDIA_IMPORT");
    result.errors.push({ row: 0, message: error.message });
  }

  return result;
};
