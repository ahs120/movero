"use strict";

const InventoryItem = require("../models/InventoryItem");
const Product = require("../models/Product");
const AppError = require("../utils/AppError");
const dashboardService = require("./dashboardService");

const { VALID_CATEGORIES, INVENTORY_CATEGORIES } = dashboardService;

// Section label map (slug → Arabic)
const SECTION_LABELS = {};
INVENTORY_CATEGORIES.forEach((c) => {
  SECTION_LABELS[c.slug] = c.label;
});

/**
 * Get all sections with item and product counts.
 * @returns {Promise<object[]>} Array of section objects with counts
 */
const getSectionsWithCounts = async () => {
  const [counts, productCounts] = await Promise.all([
    InventoryItem.aggregate([{ $group: { _id: "$gender", count: { $sum: 1 } } }]),
    Product.aggregate([
      {
        $lookup: {
          from: "inventoryitems",
          localField: "itemId",
          foreignField: "_id",
          as: "item",
        },
      },
      { $unwind: { path: "$item", preserveNullAndEmptyArrays: false } },
      { $group: { _id: "$item.gender", count: { $sum: 1 } } },
    ]),
  ]);

  const countMap = {};
  counts.forEach((r) => { countMap[r._id] = r.count; });

  const productCountMap = {};
  productCounts.forEach((r) => { productCountMap[r._id] = r.count; });

  return INVENTORY_CATEGORIES.map((c) => ({
    slug: c.slug,
    label: c.label,
    itemCount: countMap[c.slug] || 0,
    productCount: productCountMap[c.slug] || 0,
  }));
};

/**
 * Get categories (InventoryItems) within a section with product counts and pagination.
 * @param {string} sectionSlug
 * @param {number} [page=1]
 * @param {number} [limit=20]
 * @returns {Promise<{sectionLabel: string, items: object[], total: number, page: number, pages: number}>}
 * @throws {AppError} 404 if section not found
 */
const getCategoriesWithProductCounts = async (sectionSlug, page = 1, limit = 20) => {
  if (!VALID_CATEGORIES.has(sectionSlug)) {
    throw new AppError("القسم المطلوب غير موجود.", 404, "SECTION_NOT_FOUND");
  }

  const sectionLabel = SECTION_LABELS[sectionSlug] || sectionSlug;
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    InventoryItem.find({ gender: sectionSlug })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    InventoryItem.countDocuments({ gender: sectionSlug }),
  ]);

  // Attach product count per item
  const itemIds = items.map((i) => i._id);
  const prodCounts = await Product.aggregate([
    { $match: { itemId: { $in: itemIds } } },
    { $group: { _id: "$itemId", count: { $sum: 1 } } },
  ]);
  const prodCountMap = {};
  prodCounts.forEach((r) => { prodCountMap[r._id.toString()] = r.count; });

  items.forEach((item) => {
    item.productCount = prodCountMap[item._id.toString()] || 0;
  });

  return {
    sectionLabel,
    items,
    total,
    page,
    pages: Math.ceil(total / limit),
  };
};

/**
 * Get products for a specific category (InventoryItem) with pagination.
 * @param {string} sectionSlug
 * @param {string} categorySlug
 * @param {number} [page=1]
 * @param {number} [limit=20]
 * @returns {Promise<{sectionLabel: string, item: object, products: object[], total: number, page: number, pages: number}>}
 * @throws {AppError} 404 if section or category not found
 */
const getCategoryProducts = async (sectionSlug, categorySlug, page = 1, limit = 20) => {
  if (!VALID_CATEGORIES.has(sectionSlug)) {
    throw new AppError("القسم المطلوب غير موجود.", 404, "SECTION_NOT_FOUND");
  }

  const sectionLabel = SECTION_LABELS[sectionSlug] || sectionSlug;

  const item = await InventoryItem.findOne({
    slug: categorySlug,
    gender: sectionSlug,
  }).lean();
  if (!item) {
    throw new AppError("الصنف المطلوب غير موجود أو لا ينتمي لهذا القسم.", 404, "CATEGORY_NOT_FOUND");
  }

  const skip = (page - 1) * limit;
  const [products, total] = await Promise.all([
    Product.find({ itemId: item._id })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Product.countDocuments({ itemId: item._id }),
  ]);

  return {
    sectionLabel,
    item,
    products,
    total,
    page,
    pages: Math.ceil(total / limit),
  };
};

module.exports = {
  getSectionsWithCounts,
  getCategoriesWithProductCounts,
  getCategoryProducts,
  SECTION_LABELS,
};
