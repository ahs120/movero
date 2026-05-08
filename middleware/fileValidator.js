'use strict';

const fs = require('fs');
const fsp = fs.promises; // TASK-13: non-blocking I/O
const path = require('path');
const logger = require('../config/logger');

// file-type is ESM-only from v17+. We use dynamic import.
let fileTypeFromFile;

/**
 * Initialise the ESM file-type module.
 * Must be called once at startup (see server.js).
 */
const init = async () => {
  const mod = await import('file-type');
  fileTypeFromFile = mod.fileTypeFromFile;
};

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

/**
 * Post-upload middleware:
 *   1. Validates magic bytes (not trusting MIME or extension)
 *   2. Strips EXIF / metadata via sharp (re-encodes the file in-place)
 *   3. Rejects and deletes suspicious files
 *
 * Supports both req.file (single upload) and req.files (array upload).
 * STEP 5: Extended to validate product and item images, not only payment proofs.
 */
const validateAndSanitizeUpload = async (req, res, next) => {
  // Collect all uploaded files from either multer mode
  const files = req.files?.length
    ? req.files
    : req.file
    ? [req.file]
    : [];

  // If no file was uploaded, let the controller decide whether that is an error
  if (!files.length) return next();

  try {
    for (const file of files) {
      const filePath = file.path;

      // 1. Magic byte check
      const type = fileTypeFromFile ? await fileTypeFromFile(filePath) : null;

      if (!type || !ALLOWED_TYPES.has(type.mime)) {
        await fsp.unlink(filePath).catch(() => {}); // TASK-13: non-blocking
        logger.warn('File upload rejected: invalid magic bytes', {
          ip: req.ip,
          claimed: file.mimetype,
          actual: type ? type.mime : 'unknown',
        });
        return res.status(400).json({
          success: false,
          message: 'نوع الملف غير مسموح. يُسمح فقط بصور JPEG و PNG و WebP.',
        });
      }

      // 2. Strip metadata + re-encode via sharp (non-blocking)
      try {
        const sharp = require('sharp');
        const sanitizedBuffer = await sharp(filePath)
          .rotate()
          .resize(1200, 1200, { fit: 'inside', withoutEnlargement: true })
          .toBuffer();
        await fsp.writeFile(filePath, sanitizedBuffer); // TASK-13: non-blocking write
      } catch (sharpErr) {
        logger.warn('sharp processing failed, keeping original', {
          error: sharpErr.message,
        });
      }
    }

    next();
  } catch (err) {
    // On any processing failure, delete ALL uploaded files in this request
    for (const file of files) {
      await fsp.unlink(file.path).catch(() => {}); // TASK-13: non-blocking cleanup
    }
    logger.error('File processing error', { error: err.message });
    return res.status(500).json({
      success: false,
      message: 'فشل في معالجة الملف.',
    });
  }
};

module.exports = { init, validateAndSanitizeUpload };
