"use strict";

const logger = require("../config/logger");
const inventoryService = require("../services/inventoryService");
const dashboardService = require("../services/dashboardService");

const { INVENTORY_CATEGORIES } = dashboardService;

// Season label map
const SEASON_LABELS = {
  summer: "صيف",
  winter: "شتاء",
  autumn: "خريف",
  spring: "ربيع",
};

/**
 * GET /inventory
 * Inventory landing page — shows all sections (رجالي، حريمي، أطفال، عطور، رياضي)
 */
const getSections = async (req, res, next) => {
  try {
    const sections = await inventoryService.getSectionsWithCounts();

    res.render("inventory/index", {
      title: "Vero Admin — المخزون",
      description: "إدارة المخزون",
      admin: req.admin,
      sections,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /inventory/:sectionSlug
 * Shows categories (InventoryItems) within a section.
 */
const getCategories = async (req, res, next) => {
  try {
    const { sectionSlug } = req.params;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);

    const { sectionLabel, items, total, pages } =
      await inventoryService.getCategoriesWithProductCounts(sectionSlug, page);

    res.render("inventory/categories", {
      title: `Vero Admin — ${sectionLabel}`,
      description: `أصناف قسم ${sectionLabel}`,
      admin: req.admin,
      csrfToken: res.locals.csrfToken,
      sectionSlug,
      sectionLabel,
      items,
      total,
      page,
      pages,
      sections: INVENTORY_CATEGORIES,
    });
  } catch (error) {
    if (error.isOperational && error.statusCode === 404) {
      return res.status(404).render("error", {
        title: "الصفحة غير موجودة",
        statusCode: 404,
        message: error.message,
      });
    }
    next(error);
  }
};

/**
 * GET /inventory/:sectionSlug/:categorySlug
 * Shows products for a specific category (InventoryItem).
 */
const getProducts = async (req, res, next) => {
  try {
    const { sectionSlug, categorySlug } = req.params;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);

    const { sectionLabel, item, products, total, pages } =
      await inventoryService.getCategoryProducts(sectionSlug, categorySlug, page);

    res.render("inventory/products", {
      title: `Vero Admin — ${item.name}`,
      description: `منتجات صنف ${item.name}`,
      admin: req.admin,
      csrfToken: res.locals.csrfToken,
      sectionSlug,
      sectionLabel,
      item,
      products,
      total,
      page,
      pages,
    });
  } catch (error) {
    if (error.isOperational && error.statusCode === 404) {
      return res.status(404).render("error", {
        title: "الصفحة غير موجودة",
        statusCode: 404,
        message: error.message,
      });
    }
    next(error);
  }
};

module.exports = {
  getSections,
  getCategories,
  getProducts,
  SECTION_LABELS: inventoryService.SECTION_LABELS,
  SEASON_LABELS,
};
