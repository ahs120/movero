"use strict";

const path = require("path");
const fs = require("fs");
const fsp = fs.promises;
const dashboardService = require("../services/dashboardService");
const expenseService = require("../services/expenseService");
const inventoryItemService = require("../services/inventoryItemService");

const ITEM_UPLOAD_DIR = path.join(
  __dirname,
  "..",
  "public",
  "uploads",
  "items",
);

/** Delete an invoice image safely (async). */
const safeDeleteInvoiceImage = async (relativePath) => {
  if (!relativePath) return;
  const filename = path.basename(relativePath);
  const resolved = path.resolve(ITEM_UPLOAD_DIR, filename);
  if (resolved.startsWith(ITEM_UPLOAD_DIR)) {
    try {
      await fsp.unlink(resolved);
    } catch (_) {
      /* non-fatal */
    }
  }
};

/**
 * @desc  Render the analytics page (detailed sales, expenses, profit)
 * @route GET /analytics
 * @access Private
 */
const getAnalytics = async (req, res, next) => {
  try {
    const { from, to } = req.query;

    // Validate date format YYYY-MM-DD
    const validFrom = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : null;
    const validTo = to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : null;

    const data = await dashboardService.getAnalyticsData(validFrom, validTo);

    return res.render("analytics/index", {
      title: "Vero Admin — التحليلات",
      description: "نظرة عامة على أداء المتجر المالي",
      admin: req.admin,
      csrfToken: res.locals.csrfToken || "",
      stats: data.orderStats,
      financials: data.financials,
      cancelled: data.cancelled,
      activeFrom: validFrom,
      activeTo: validTo,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * @desc  Render the detailed list of expenses (with pagination)
 * @route GET /analytics/expenses
 */
const getExpensesList = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const { expenses, total, pages } = await expenseService.getAllExpenses(page);
    const totalAmount = await expenseService.getTotalExpenses();

    return res.render("analytics/expenses", {
      title: "Vero Admin — المصاريف",
      description: "قائمة بجميع المصاريف المسجلة",
      admin: req.admin,
      expenses,
      total: totalAmount,
      page,
      pages,
      count: total,
    });
  } catch (error) {
    next(error);
  }
};

const getAddExpense = (req, res) => {
  res.render("analytics/addExpense", {
    title: "Vero Admin — إضافة مصروف",
    description: "إضافة مصروف جديد",
    admin: req.admin,
    csrfToken: res.locals.csrfToken,
    error: req.flashError || null,
    formData: req.flashFormData || {},
  });
};

const postAddExpense = async (req, res, next) => {
  try {
    const { title, amount, category, date, note } = req.body;
    const invoicePath = req.file ? `/uploads/items/${req.file.filename}` : null;

    await expenseService.createExpense({
      title, amount, category, date, note, invoicePath,
    });

    if (
      req.headers["accept"] === "application/json" ||
      req.path.startsWith("/api/")
    ) {
      return res
        .status(201)
        .json({ success: true, message: "تم إضافة المصروف بنجاح" });
    }

    res.redirect("/analytics/expenses");
  } catch (error) {
    if (req.file) await safeDeleteInvoiceImage(`/uploads/items/${req.file.filename}`);
    if (error.name === "ValidationError") {
      req.flashError = Object.values(error.errors)
        .map((e) => e.message)
        .join(" — ");
      req.flashFormData = req.body;
      return getAddExpense(req, res, next);
    }
    next(error);
  }
};

/**
 * @desc API: Get all expenses (with pagination)
 */
const apiGetExpenses = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const { expenses, total, pages } = await expenseService.getAllExpenses(page);
    res.json({ success: true, expenses, total, page, pages });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAnalytics,
  getAddExpense,
  postAddExpense,
  getExpensesList,
  apiGetExpenses,
};
