"use strict";

const express = require("express");

const router = express.Router();
const { verifyToken } = require("../middleware/auth");
const dashboardController = require("../controllers/dashboardController");
const promoController     = require("../controllers/promoController");

// ─────────────────────────────────────────────────────────────────────────────
// Dashboard Route (all /inventory routes moved to routes/inventory.js)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @route   GET /dashboard
 * @desc    Main dashboard: orders, inventory categories, sales summary
 * @access  Private
 */
router.get("/dashboard", verifyToken, dashboardController.getDashboard);

// ─────────────────────────────────────────────────────────────────────────────
// Promo Codes Page
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @route   GET /promo-codes
 * @desc    Dedicated promo codes management page
 * @access  Private
 */
router.get("/promo-codes", verifyToken, promoController.renderPage);

// ─────────────────────────────────────────────────────────────────────────────
// Promo Code CRUD API
// ─────────────────────────────────────────────────────────────────────────────

router.get("/api/admin/promo-codes",          verifyToken, promoController.getAll);
router.post("/api/admin/promo-codes",         verifyToken, promoController.create);
router.put("/api/admin/promo-codes/:id",      verifyToken, promoController.update);
router.delete("/api/admin/promo-codes/:id",   verifyToken, promoController.remove);
router.patch("/api/admin/promo-codes/:id/toggle", verifyToken, promoController.toggle);

module.exports = router;

