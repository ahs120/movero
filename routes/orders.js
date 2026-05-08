"use strict";

const express = require("express");

const router = express.Router();
const { verifyToken } = require("../middleware/auth");
const { orderStatusSchema } = require("../validators/schemas");
const validate = require("../validators/validate");
const { uploadWaybill } = require("../middleware/upload");
const ordersController = require("../controllers/ordersController");
const { getWaybill } = require("../controllers/publicApiController");

/**
 * @route   GET /orders
 * @desc    Orders page — list by status tab + date filter
 * @access  Private
 */
router.get("/orders", verifyToken, ordersController.getOrders);

/**
 * @route   GET /orders/:id
 * @desc    Order details page
 * @access  Private
 */
router.get("/orders/:id", verifyToken, ordersController.getOrderDetails);

/**
 * @route   POST /orders/:id/status
 * @desc    Update order status (AJAX JSON endpoint)
 * @access  Private
 */
router.post(
  "/orders/:id/status",
  verifyToken,
  uploadWaybill.single("waybill"),
  validate(orderStatusSchema),
  ordersController.updateStatus,
);

/**
 * @route   DELETE /orders/:id/payment-proof
 * @desc    Permanently delete payment proof file from disk + clear DB reference
 * @access  Private (admin)
 */
router.delete(
  "/orders/:id/payment-proof",
  verifyToken,
  ordersController.deletePaymentProof,
);

/**
 * @route   GET /api/admin/orders/payment-proof/:token
 * @desc    Get payment proof
 * @access  Private (admin)
 */
router.get(
  "/api/admin/orders/payment-proof/:token",
  verifyToken,
  ordersController.getPaymentProof,
);

/**
 * @route   GET /api/admin/orders/waybill/:token
 * @desc    Get waybill image
 * @access  Private (admin)
 */
router.get("/api/admin/orders/waybill/:token", verifyToken, getWaybill);

module.exports = router;
