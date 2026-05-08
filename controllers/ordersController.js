"use strict";

// Tasks affected: TASK 5D, TASK 6C, TASK 7B

const path = require("path");
const orderService = require("../services/orderService");
const CustomerOrder = require("../models/CustomerOrder");
const logger = require("../config/logger");

const STATUS_LABELS = {
  pending_review: "قيد المراجعة",
  pending_preparation: "قيد التحضير",
  pending_delivery: "قيد التوصيل",
  completed: "مكتملة",
  cancelled: "ملغاة",
};

// ─────────────────────────────────────────────────────────
// GET /orders?status=&date=&page=&q=
// FIX 3A: added unified search across order code, name, and phone
// ─────────────────────────────────────────────────────────
const getOrders = async (req, res, next) => {
  try {
    const { status, from, to, page, q } = req.query; // CHANGE FIX 3A: extract q param

    // Sanitize status
    const activeStatus = orderService.VALID_STATUSES.includes(status)
      ? status
      : null;

    // Sanitize dates
    let activeFrom = from && /^\d{4}-\d{2}-\d{2}$/.test(from) ? from : null;
    let activeTo = to && /^\d{4}-\d{2}-\d{2}$/.test(to) ? to : null;

    // Graceful invalid range handling
    if (activeFrom && activeTo && new Date(activeFrom) > new Date(activeTo)) {
      const temp = activeFrom;
      activeFrom = activeTo;
      activeTo = temp;
    }

    // CHANGE FIX 3A: sanitize search query — strip chars that are not alphanumeric,
    // Arabic Unicode block (\u0600-\u06FF), spaces, or hyphens; cap at 100 chars
    const activeSearch = q
      ? q
          .replace(/[^a-zA-Z0-9\u0600-\u06FF\s\-]/g, "")
          .trim()
          .slice(0, 100) || null
      : null;

    const result = await orderService.getOrdersByFilters({
      status: activeStatus,
      from: activeFrom,
      to: activeTo,
      search: activeSearch, // CHANGE FIX 3A: pass search term to service
      page: page,
      limit: 20,
    });

    res.render("orders/index", {
      title: "Vero Admin — الطلبات",
      description: "صفحة الطلبات",
      admin: req.admin,
      csrfToken: res.locals.csrfToken,
      orders: result.orders,
      total: result.total,
      currentPage: result.page,
      totalPages: result.pages,
      activeStatus,
      activeFrom,
      activeTo,
      activeSearch, // CHANGE FIX 3A: pass to view for input pre-fill
      VALID_STATUSES: orderService.VALID_STATUSES,
      STATUS_LABELS,
    });
  } catch (error) {
    next(error);
  }
};

// ─────────────────────────────────────────────────────────
// POST /orders/:id/status
// CHANGE TASK 5D: pass req.admin to service so it can check role
// CHANGE TASK 7B: handle optional shipping data for pending_delivery transition
// ─────────────────────────────────────────────────────────
const updateStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status, shippingMethod, driverNumber, shippingCost } = req.body;

    // ID basic sanity check
    if (!id || !/^[a-f\d]{24}$/i.test(id)) {
      return res
        .status(400)
        .json({ success: false, message: "معرّف الطلب غير صحيح" });
    }

    // CHANGE TASK 7B: handle shipping data when transitioning to pending_delivery
    let shippingUpdate = null;
    if (status === "pending_delivery") {
      if (!shippingMethod) {
        return res
          .status(400)
          .json({ success: false, message: "طريقة التوصيل مطلوبة." });
      }
      const ALLOWED_METHODS = ["company", "private_courier", "pickup"];
      if (!ALLOWED_METHODS.includes(shippingMethod)) {
        return res
          .status(400)
          .json({ success: false, message: "طريقة توصيل غير صحيحة." });
      }

      // Handle optional waybill file upload
      let waybillPath = null;
      if (req.file) {
        const resolvedPath = path.resolve(req.file.path);
        const allowedDir = path.resolve(
          path.join(__dirname, "..", "uploads", "waybills"),
        );
        if (resolvedPath.startsWith(allowedDir)) {
          waybillPath = req.file.path;
        }
      }

      shippingUpdate = {
        method: shippingMethod,
        driverNumber: driverNumber ? String(driverNumber).slice(0, 20) : null,
        shippingCost: shippingCost
          ? Math.max(0, parseFloat(shippingCost) || 0)
          : 0,
        waybillPath,
      };
    }

    // CHANGE TASK 5D: pass req.admin so service can check role (superadmin bypass)
    const updated = await orderService.updateOrderStatus(
      id,
      status,
      req.admin,
      shippingUpdate,
    );

    res.json({
      success: true,
      message: `تم تحديث حالة الطلب إلى "${STATUS_LABELS[status] || status}"`,
      order: {
        _id: updated._id,
        status: updated.status,
        label: STATUS_LABELS[updated.status],
      },
    });
  } catch (error) {
    if (
      error.statusCode === 400 ||
      error.statusCode === 403 ||
      error.statusCode === 404
    ) {
      return res
        .status(error.statusCode)
        .json({ success: false, message: error.message });
    }
    next(error);
  }
};

// ─────────────────────────────────────────────────────────
// GET /orders/:id
// ─────────────────────────────────────────────────────────
const getOrderDetails = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!id || !/^[a-f\d]{24}$/i.test(id)) {
      return res.status(404).render("error", {
        title: "Order Not Found",
        statusCode: 404,
        message: "معرّف الطلب غير صحيح",
      });
    }

    const order = await orderService.getOrderById(id);

    if (!order) {
      return res.status(404).render("error", {
        title: "Order Not Found",
        statusCode: 404,
        message: "الطلب غير موجود",
      });
    }

    res.render("orders/details", {
      title: "Vero Admin — تفاصيل الطلب",
      description: "Order Details",
      admin: req.admin,
      csrfToken: res.locals.csrfToken,
      order,
      STATUS_LABELS,
      STATUS_TRANSITIONS: orderService.STATUS_TRANSITIONS,
      VALID_STATUSES: orderService.VALID_STATUSES,
    });
  } catch (error) {
    next(error);
  }
};

// ─────────────────────────────────────────────────────────
// DELETE /orders/:id/payment-proof
// CHANGE TASK 6C: Permanently deletes the payment proof file from disk
//                 and clears the path reference in the database.
// ─────────────────────────────────────────────────────────

/**
 * Permanently deletes the payment proof file from disk and clears
 * the path reference in the database.
 *
 * @route   DELETE /orders/:id/payment-proof
 * @access  Private (admin)
 * @param {import('express').Request}  req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
const deletePaymentProof = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!id || !/^[a-f\d]{24}$/i.test(id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid order ID." });
    }

    await orderService.deletePaymentProof(id);

    return res.json({ success: true, message: "تم حذف إثبات الدفع بنجاح." });
  } catch (error) {
    if (error.isOperational) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    next(error);
  }
};

// ──────────────────────────────────────────────────────────
// GET /api/admin/orders/payment-proof/:token (controlled access)
// ──────────────────────────────────────────────────────────

const getPaymentProof = async (req, res, next) => {
  try {
    const { token } = req.params;

    if (!token || typeof token !== "string") {
      return res
        .status(400)
        .json({ success: false, message: "Token required." });
    }

    const order = await CustomerOrder.findOne({ trackingToken: token })
      .select("payment.paymentProofPath")
      .lean();

    if (!order || !order.payment || !order.payment.paymentProofPath) {
      return res.status(404).json({ success: false, message: "غير موجود." });
    }

    const filePath = path.resolve(order.payment.paymentProofPath);
    const uploadsDir = path.resolve(
      __dirname,
      "..",
      "uploads",
      "payment-proofs",
    );

    // Prevent path traversal
    if (!filePath.startsWith(uploadsDir)) {
      return res
        .status(403)
        .json({ success: false, message: "Access denied." });
    }

    // Use sendFile with callback — no need for existsSync pre-check
    res.sendFile(filePath, (err) => {
      if (err && !res.headersSent) {
        res.status(err.status || 404).json({ success: false, message: 'ملف غير موجود.' });
      }
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  getOrders,
  updateStatus,
  getOrderDetails,
  deletePaymentProof, // CHANGE TASK 6C: export new function
  getPaymentProof,
};
