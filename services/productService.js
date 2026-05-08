"use strict";

const fs = require("fs");
const fsp = fs.promises;
const path = require("path");
const logger = require("../config/logger");
const AppError = require("../utils/AppError");
const Product = require("../models/Product");
const InventoryItem = require("../models/InventoryItem");
const dashboardService = require("./dashboardService");

const UPLOAD_DIR = path.join(__dirname, "..", "public", "uploads", "products");

// ─── Helpers ───────────────────────────────────────────────

/**
 * Safely resolve and validate a file path under the uploads directory.
 * Prevents path-traversal attacks by ensuring the resolved path
 * stays within UPLOAD_DIR.
 * @param {string} relativePath - The relative image path stored in DB
 * @returns {string|null} Absolute path if safe, null otherwise
 */
const safeImagePath = (relativePath) => {
  const resolved = path.resolve(UPLOAD_DIR, path.basename(relativePath));
  if (resolved.startsWith(UPLOAD_DIR)) return resolved;
  return null;
};

/**
 * Validate uploaded file MIME types (not just extension).
 * @param {object[]} files - multer file objects
 * @returns {string|null} Error message in Arabic if invalid, null if OK
 */
const validateImageMimes = (files) => {
  const allowed = [
    "image/jpeg",
    "image/png",
    "image/gif",
    "image/webp",
  ];
  for (const file of files) {
    if (!allowed.includes(file.mimetype)) {
      return `نوع ملف غير مسموح: ${file.originalname} (${file.mimetype})`;
    }
  }
  return null;
};

/**
 * Parse sizes from the request body.
 * Accepts JSON string or already-parsed array of {size, quantity} objects.
 * Throws an Error if a size is invalid or quantity < 1.
 * @param {*} raw - req.body.sizes value
 * @returns {Array<{size: string, quantity: number}>}
 */
const parseSizes = (raw) => {
  let sizes = raw || [];
  if (typeof sizes === "string") {
    try {
      sizes = JSON.parse(sizes);
    } catch (e) {
      sizes = [];
    }
  }
  if (!Array.isArray(sizes)) sizes = [sizes];

  const parsed = [];
  for (const entry of sizes) {
    if (
      entry &&
      typeof entry === "object" &&
      entry.size &&
      entry.size.trim() !== ""
    ) {
      const quantity = parseInt(entry.quantity, 10);
      if (isNaN(quantity) || quantity < 1) {
        throw new AppError("Quantity must be greater than 0", 400, "INVALID_QUANTITY");
      }
      parsed.push({ size: entry.size.trim(), quantity });
    }
  }
  return parsed;
};

/**
 * Validate uploaded files: total size <= 5MB and MIME types allowed.
 * Cleans up (deletes) uploaded files on validation failure.
 * @param {object[]} files - multer file objects
 * @throws {AppError} On validation failure (files already cleaned up)
 */
const validateUploadedImages = async (files) => {
  if (!files || files.length === 0) return;

  const totalSize = files.reduce((acc, file) => acc + file.size, 0);
  if (totalSize > 5 * 1024 * 1024) {
    await Promise.allSettled(files.map((f) => fsp.unlink(f.path)));
    throw new AppError("مجموع كل الصور يجب ألا يتجاوز 5 ميجابايت", 400, "IMAGE_SIZE_EXCEEDED");
  }

  const mimeError = validateImageMimes(files);
  if (mimeError) {
    await Promise.allSettled(files.map((f) => fsp.unlink(f.path)));
    throw new AppError(mimeError, 400, "INVALID_MIME_TYPE");
  }
};

/**
 * Delete image files from disk with path-traversal protection.
 * @param {string[]} imageNames - Basenames of images to delete
 */
const deleteImageFiles = async (imageNames) => {
  for (const imgName of imageNames) {
    const safePath = safeImagePath(imgName);
    if (safePath) {
      try {
        await fsp.unlink(safePath);
      } catch (unlinkErr) {
        if (unlinkErr.code !== "ENOENT") {
          logger.warn("Failed to delete image file", { safePath, error: unlinkErr.message });
        }
      }
    }
  }
};

// ─── Section / Category Validation ─────────────────────────

/**
 * Validate that a section slug is valid and fetch the corresponding
 * InventoryItem (category) by slug + gender.
 * @param {string} sectionSlug
 * @param {string} categorySlug
 * @returns {Promise<object>} The InventoryItem document (lean)
 * @throws {AppError} 404 if section or category not found
 */
const validateSectionAndCategory = async (sectionSlug, categorySlug) => {
  if (!dashboardService.VALID_CATEGORIES.has(sectionSlug)) {
    throw new AppError("القسم المطلوب غير موجود.", 404, "SECTION_NOT_FOUND");
  }

  const item = await InventoryItem.findOne({
    slug: categorySlug,
    gender: sectionSlug,
  }).lean();
  if (!item) {
    throw new AppError("الصنف المطلوب غير موجود أو لا ينتمي لهذا القسم.", 404, "CATEGORY_NOT_FOUND");
  }

  return item;
};

// ─── Public Service Methods ────────────────────────────────

/**
 * Get data needed to render the Add Product form.
 * @param {string} sectionSlug
 * @param {string} categorySlug
 * @returns {Promise<object|null>} Form data object or null if not found
 */
const getProductFormData = async (sectionSlug, categorySlug) => {
  try {
    const item = await validateSectionAndCategory(sectionSlug, categorySlug);
    const categories = dashboardService.getInventoryCategories();
    const currentSection = categories.find((c) => c.slug === sectionSlug);

    return {
      sectionSlug,
      sectionLabel: currentSection ? currentSection.label : sectionSlug,
      categorySlug,
      item,
    };
  } catch (err) {
    if (err.isOperational && err.statusCode === 404) return null;
    throw err;
  }
};

/**
 * Get data needed to render the Edit Product form.
 * @param {string} sectionSlug
 * @param {string} categorySlug
 * @param {string} productId
 * @returns {Promise<object|null>} Form data object or null if not found
 */
const getEditProductFormData = async (sectionSlug, categorySlug, productId) => {
  try {
    const item = await validateSectionAndCategory(sectionSlug, categorySlug);

    const product = await Product.findOne({
      _id: productId,
      category: sectionSlug,
    }).lean();
    if (!product) return null;

    const categories = dashboardService.getInventoryCategories();
    const currentSection = categories.find((c) => c.slug === sectionSlug);

    return {
      sectionSlug,
      sectionLabel: currentSection ? currentSection.label : sectionSlug,
      categorySlug,
      item,
      product,
    };
  } catch (err) {
    if (err.isOperational && err.statusCode === 404) return null;
    throw err;
  }
};

/**
 * Create a new product.
 * @param {object} params
 * @param {string} params.sectionSlug
 * @param {string} params.categorySlug
 * @param {object[]} [params.files] - multer file objects
 * @param {object} params.body - Request body (name, description, sizes, price, discount, costPrice)
 * @returns {Promise<object>} The created product
 */
const createProduct = async ({ sectionSlug, categorySlug, files, body }) => {
  const item = await validateSectionAndCategory(sectionSlug, categorySlug);

  // Validate uploaded images (size + MIME) — throws AppError on failure
  await validateUploadedImages(files);

  // Process image paths
  const images = files
    ? files.map((f) => `/uploads/products/${f.filename}`)
    : [];
  logger.debug("Product image paths normalized", { count: images.length });

  // Parse sizes
  const sizes = parseSizes(body.sizes);

  // Create product
  const newProduct = await Product.create({
    name: body.name,
    description: body.description,
    category: sectionSlug,
    sizes,
    price: parseFloat(body.price),
    discount: body.discount ? parseFloat(body.discount) : 0,
    costPrice: body.costPrice ? parseFloat(body.costPrice) : 0,
    images,
    itemId: item._id,
  });

  logger.info("Product created", { productId: newProduct._id, itemId: item._id });

  return newProduct;
};

/**
 * Update an existing product.
 * @param {object} params
 * @param {string} params.sectionSlug
 * @param {string} params.categorySlug
 * @param {string} params.id - Product ID
 * @param {object[]} [params.files] - multer file objects
 * @param {object} params.body - Request body
 * @returns {Promise<object>} The updated product
 */
const updateProduct = async ({ sectionSlug, categorySlug, id, files, body }) => {
  const item = await validateSectionAndCategory(sectionSlug, categorySlug);

  // Validate uploaded images (size + MIME) — throws AppError on failure
  await validateUploadedImages(files);

  // Process new images
  const newImages = files
    ? files.map((f) => `/uploads/products/${f.filename}`)
    : [];
  logger.debug("Product new image paths normalized", { count: newImages.length });

  // Process images to remove (comma-separated filenames from hidden field)
  const imagesToRemoveRaw = body.imagesToRemove || "";
  const imagesToRemove = imagesToRemoveRaw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");

  // Parse sizes
  const sizes = parseSizes(body.sizes);

  // Build update object
  const updateData = {
    name: body.name,
    description: body.description,
    sizes,
    price: parseFloat(body.price),
    discount: body.discount ? parseFloat(body.discount) : 0,
    costPrice: body.costPrice ? parseFloat(body.costPrice) : 0,
    itemId: item._id,
  };

  // Fetch current product to merge images (verify it belongs to section)
  const currentProduct = await Product.findOne({
    _id: id,
    category: sectionSlug,
  }).lean();
  if (!currentProduct) {
    throw new AppError("المنتج المطلوب غير موجود أو لا ينتمي لهذا التصنيف.", 404, "PRODUCT_NOT_FOUND");
  }

  // Filter out removed images and delete from disk
  const existingImages = currentProduct.images || [];
  const keptImages = existingImages.filter(
    (img) => !imagesToRemove.includes(path.basename(img)),
  );

  // Delete removed image files (non-blocking, path-traversal safe)
  await deleteImageFiles(imagesToRemove);

  updateData.images = [...keptImages, ...newImages];

  // Perform the update
  const updatedProduct = await Product.findOneAndUpdate(
    { _id: id, category: sectionSlug },
    updateData,
    { new: true, runValidators: true },
  );

  if (!updatedProduct) {
    throw new AppError("المنتج المطلوب غير موجود أو لا ينتمي لهذا القسم/الصنف.", 404, "PRODUCT_NOT_FOUND");
  }

  logger.info("Product updated", { productId: updatedProduct._id, itemId: item._id });

  return updatedProduct;
};

/**
 * Delete a product and its associated image files.
 * @param {string} sectionSlug
 * @param {string} categorySlug
 * @param {string} id - Product ID
 * @returns {Promise<object>} Deleted product
 */
const deleteProduct = async (sectionSlug, categorySlug, id) => {
  const item = await validateSectionAndCategory(sectionSlug, categorySlug);

  const product = await Product.findOneAndDelete({
    _id: id,
    category: sectionSlug,
  });

  if (!product) {
    throw new AppError("المنتج غير موجود أو لا ينتمي لهذا القسم.", 404, "PRODUCT_NOT_FOUND");
  }

  // Remove associated image files from disk (path-traversal safe)
  if (product.images && product.images.length > 0) {
    const allowedDir = path.resolve(UPLOAD_DIR);
    await Promise.allSettled(
      product.images.map(async (imagePath) => {
        const fullPath = path.resolve(path.join(__dirname, "..", "public", imagePath));
        if (fullPath.startsWith(allowedDir)) {
          try {
            await fsp.unlink(fullPath);
          } catch {
            /* already gone */
          }
        }
      }),
    );
  }

  logger.info("Product deleted", { productId: product._id, itemId: item._id });

  return product;
};

// ─── Public Product API ────────────────────────────────────

const PUBLIC_PRODUCTS_LIMIT = 100; // enough for a small shop; raise if needed

/**
 * Fetch available products for the public storefront.
 * Includes Redis caching and stock filtering.
 * @param {string} [category] - Optional category filter slug
 * @returns {Promise<object>} { success, products, total }
 */
const getPublicProducts = async (category) => {
  const cacheKey = category ? `products:${category}` : 'products:all';

  // Try Redis cache first
  try {
    const redisCache = require('./redisCache');
    const cached = await redisCache.get(cacheKey);
    if (cached) return cached;
  } catch { /* Redis unavailable — fall through to DB */ }

  const query = {};
  const { VALID_CATEGORIES_ARRAY } = dashboardService;
  if (category && VALID_CATEGORIES_ARRAY.includes(category)) {
    query.category = category;
  }

  const products = await Product.find(query)
    .select('name description category sizes price discount images')
    .limit(PUBLIC_PRODUCTS_LIMIT)
    .lean();

  // Filter out sizes with zero stock
  const available = products
    .map((p) => ({
      ...p,
      sizes: p.sizes.filter((s) => s.quantity > 0),
    }))
    .filter((p) => p.sizes.length > 0);

  const response = { success: true, products: available, total: available.length };

  // Cache result for 60 seconds
  try {
    const redisCache = require('./redisCache');
    await redisCache.set(cacheKey, response, 60);
  } catch { /* Redis unavailable — non-critical */ }

  return response;
};

module.exports = {
  getProductFormData,
  getEditProductFormData,
  createProduct,
  updateProduct,
  deleteProduct,
  getPublicProducts,
  // Expose helpers for reuse / testing
  parseSizes,
  validateImageMimes,
  safeImagePath,
};
