"use strict";

const promoService = require("../services/promoService");

/**
 * GET /api/admin/promo-codes
 * Returns all promo codes sorted by newest first (with pagination).
 */
const getAll = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const { codes, total, pages } = await promoService.getAllPromoCodes(page);
    res.json({ success: true, codes, total, page, pages });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /api/admin/promo-codes
 * Creates a new promo code.
 */
const create = async (req, res, next) => {
  try {
    const { code, discountType, discountValue, maxUsage, expiresAt } = req.body;

    if (!code || !discountType || discountValue === undefined || !maxUsage) {
      return res
        .status(400)
        .json({ success: false, message: "جميع الحقول مطلوبة." });
    }

    const promo = await promoService.createPromoCode({
      code, discountType, discountValue, maxUsage, expiresAt,
    });

    res.status(201).json({ success: true, promo });
  } catch (err) {
    if (err.code === 11000) {
      return res
        .status(400)
        .json({ success: false, message: "كود الخصم موجود بالفعل." });
    }
    next(err);
  }
};

/**
 * PUT /api/admin/promo-codes/:id
 * Updates an existing promo code (partial update — only provided fields).
 */
const update = async (req, res, next) => {
  try {
    const { id } = req.params;
    const promo = await promoService.updatePromoCode(id, req.body);

    if (!promo) {
      return res
        .status(404)
        .json({ success: false, message: "الكود غير موجود." });
    }

    res.json({ success: true, promo });
  } catch (err) {
    next(err);
  }
};

/**
 * DELETE /api/admin/promo-codes/:id
 * Permanently deletes a promo code.
 */
const remove = async (req, res, next) => {
  try {
    const deleted = await promoService.deletePromoCode(req.params.id);
    if (!deleted) {
      return res
        .status(404)
        .json({ success: false, message: "الكود غير موجود." });
    }
    res.json({ success: true, message: "تم الحذف." });
  } catch (err) {
    next(err);
  }
};

/**
 * PATCH /api/admin/promo-codes/:id/toggle
 * Toggles the isActive flag of a promo code.
 */
const toggle = async (req, res, next) => {
  try {
    const result = await promoService.togglePromoCode(req.params.id);
    if (!result) {
      return res
        .status(404)
        .json({ success: false, message: "الكود غير موجود." });
    }

    res.json({ success: true, isActive: result.isActive });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /promo-codes
 * Renders the dedicated promo codes management page.
 * No DB call at render time — data is fetched client-side via API.
 */
const renderPage = async (req, res, next) => {
  try {
    res.render("promoCodes/index", {
      title: "Vero Admin — أكواد الخصم",
      description: "إدارة أكواد الخصم",
      admin: req.admin,
      csrfToken: res.locals.csrfToken,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = { getAll, create, update, remove, toggle, renderPage };
