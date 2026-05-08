"use strict";


const inventoryItemService = require("../services/inventoryItemService");
const dashboardService = require("../services/dashboardService");

// ─────────────────────────────────────────────────────────
// GET /inventory/add-item
// ─────────────────────────────────────────────────────────
const { VALID_CATEGORIES } = dashboardService;

const getAddItem = (req, res) => {
  const defaultGender = VALID_CATEGORIES.has(req.query.gender)
    ? req.query.gender
    : "";
  res.render("inventory/addItem", {
    title: "Vero Admin — إضافة صنف",
    description: "إضافة صنف جديد إلى المخزون",
    admin: req.admin,
    csrfToken: res.locals.csrfToken,
    error: req.flashError || null,
    formData: req.flashFormData || {},
    defaultGender,
  });
};

// ─────────────────────────────────────────────────────────
// POST /inventory/add-item
// ─────────────────────────────────────────────────────────
const postAddItem = async (req, res, next) => {
  try {

    const imagePath = req.file ? `/uploads/items/${req.file.filename}` : null;
    
    await inventoryItemService.createInventoryItem({
      name: req.body.name,
      season: req.body.season,
      gender: req.body.gender,
      imagePath,
    });

    res.redirect(`/inventory/${req.body.gender}`);
  } catch (error) {
    if (req.file) await inventoryItemService.safeDeleteItemImage(`/uploads/items/${req.file.filename}`);
    if (error.name === "ValidationError") {
      req.flashError = Object.values(error.errors)
        .map((e) => e.message)
        .join(" — ");
      req.flashFormData = req.body;
      return getAddItem(req, res, next);
    }
    next(error);
  }
};

// ─────────────────────────────────────────────────────────
// GET /inventory/items/:gender
// ─────────────────────────────────────────────────────────
const getItemsByGender = async (req, res, next) => {
  try {
    const { gender } = req.params;
    if (!VALID_CATEGORIES.has(gender)) {
      return res.status(404).render("error", {
        title: "الصفحة غير موجودة",
        statusCode: 404,
        message: "التصنيف المطلوب غير موجود.",
      });
    }

    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const { items, total, limit } = await inventoryItemService.getInventoryItemsByGender(gender, page);

    const genderLabels = {
      men: "رجالي",
      women: "حريمي",
      kids: "أطفال",
      perfumes: "عطور",
      sports: "رياضي",
    };

    res.render("inventory/itemList", {
      title: `Vero Admin — ${genderLabels[gender] || gender}`,
      description: `صفحة أصناف ${genderLabels[gender] || gender}`,
      admin: req.admin,
      csrfToken: res.locals.csrfToken,
      gender,
      genderLabel: genderLabels[gender] || gender,
      items,
      page,
      pages: Math.ceil(total / limit),
      total,
    });
  } catch (error) {
    next(error);
  }
};

// ─────────────────────────────────────────────────────────
// GET /inventory/item/:id/edit
// ─────────────────────────────────────────────────────────
const getEditItem = async (req, res, next) => {
  try {
    const item = await inventoryItemService.getInventoryItemById(req.params.id);
    if (!item) {
      return res.status(404).render("error", {
        title: "الصنف غير موجود",
        statusCode: 404,
        message: "الصنف المطلوب غير موجود.",
      });
    }

    res.render("inventory/editItem", {
      title: `Vero Admin — تعديل: ${item.name}`,
      description: "تعديل بيانات الصنف",
      admin: req.admin,
      csrfToken: res.locals.csrfToken,
      item,
      error: req.flashError || null,
    });
  } catch (error) {
    next(error);
  }
};

// ─────────────────────────────────────────────────────────
// POST /inventory/item/:id/edit
// ─────────────────────────────────────────────────────────
const postEditItem = async (req, res, next) => {
  try {

    const existingItem = await inventoryItemService.getInventoryItemById(req.params.id);
    if (!existingItem) {
      if (req.file) await inventoryItemService.safeDeleteItemImage(`/uploads/items/${req.file.filename}`);
      return res.status(404).render("error", {
        title: "الصنف غير موجود",
        statusCode: 404,
        message: "الصنف المطلوب غير موجود.",
      });
    }

    let imagePath = null;
    if (req.file) {
      imagePath = `/uploads/items/${req.file.filename}`;
    }

    const updatedItem = await inventoryItemService.updateInventoryItem(req.params.id, {
      name: req.body.name,
      season: req.body.season,
      imagePath,
    });

    res.redirect(`/inventory/${updatedItem.gender}`);
  } catch (error) {
    if (req.file) await inventoryItemService.safeDeleteItemImage(`/uploads/items/${req.file.filename}`);
    if (error.name === "ValidationError") {
      req.flashError = Object.values(error.errors)
        .map((e) => e.message)
        .join(" — ");
      return getEditItem(req, res, next);
    }
    next(error);
  }
};

// ─────────────────────────────────────────────────────────
// GET /inventory/item/:id/products
// ─────────────────────────────────────────────────────────
const getItemProducts = async (req, res, next) => {
  try {
    const item = await inventoryItemService.getInventoryItemById(req.params.id);
    if (!item) {
      return res.status(404).render("error", {
        title: "الصنف غير موجود",
        statusCode: 404,
        message: "الصنف المطلوب غير موجود.",
      });
    }

    const products = await inventoryItemService.getProductsByItemId(req.params.id);

    res.render("inventory/itemProducts", {
      title: `Vero Admin — منتجات: ${item.name}`,
      description: `المنتجات المرتبطة بصنف ${item.name}`,
      admin: req.admin,
      csrfToken: res.locals.csrfToken,
      item,
      products,
    });
  } catch (error) {
    next(error);
  }
};

// ─────────────────────────────────────────────────────────
// POST /inventory/item/:id/products — link product and/or update sizes
// ─────────────────────────────────────────────────────────
const updateItemProducts = async (req, res, next) => {
  try {

    const item = await inventoryItemService.getInventoryItemById(req.params.id);
    if (!item) {
      if (
        req.method === "POST" &&
        req.headers["content-type"] !== "application/json"
      ) {
        req.flashError = "الصنف غير موجود";
        return res.redirect("back");
      }
      return res
        .status(404)
        .json({ success: false, message: "الصنف غير موجود" });
    }

    // Identify product to update
    const productId = req.body.productId || req.params.productId;
    if (!productId) {
      if (req.headers["content-type"] !== "application/json") {
        req.flashError = "productId مطلوب";
        return res.redirect("back");
      }
      return res
        .status(400)
        .json({ success: false, message: "productId مطلوب" });
    }

    const product = await inventoryItemService.updateProductSizesAndLink(
      productId,
      req.params.id,
      req.body.sizes
    );

    if (!product) {
      if (req.headers["content-type"] !== "application/json") {
        req.flashError = "المنتج غير موجود";
        return res.redirect("back");
      }
      return res
        .status(404)
        .json({ success: false, message: "المنتج غير موجود" });
    }

    if (req.headers["content-type"] === "application/json") {
      return res.json({
        success: true,
        message: "تم ربط المنتج بالصنف وتحديث المقاسات بنجاح.",
      });
    }

    // Redirect if it was a standard form post
    res.redirect(`/inventory/item/${req.params.id}/products`);
  } catch (error) {
    if (
      error.message === "Invalid sizes" ||
      error.message === "Quantity must be greater than 0" ||
      error.message === "Invalid size or quantity" ||
      error.message === "المنتج غير موجود أو لا ينتمي لهذا الصنف."
    ) {
      if (req.headers["content-type"] !== "application/json") {
        req.flashError = error.message;
        return res.redirect("back");
      }
      return res.status(error.statusCode || 400).json({ success: false, message: error.message });
    }
    next(error);
  }
};

// ─────────────────────────────────────────────────────────
// DELETE /inventory/item/:id
// ─────────────────────────────────────────────────────────
const deleteItem = async (req, res, next) => {
  try {
    const deleted = await inventoryItemService.deleteInventoryItem(req.params.id);
    if (!deleted) {
      return res
        .status(404)
        .json({ success: false, message: "الصنف غير موجود" });
    }

    return res.json({
      success: true,
      message: "تم حذف الصنف وجميع منتجاته بنجاح",
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAddItem,
  postAddItem,
  getItemsByGender,
  getEditItem,
  postEditItem,
  getItemProducts,
  updateItemProducts,
  deleteItem,
};
