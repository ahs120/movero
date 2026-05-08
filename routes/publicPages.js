'use strict';

const express = require('express');
const router = express.Router();
const ctrl = require('../controllers/publicController');
const orderFlowGuard = require('../middleware/orderFlowGuard');

/**
 * Customer-facing page routes.
 * Mounted at /order in server.js
 *
 * These are GET-only — they serve EJS views.
 * NO admin middleware. NO verifyToken. Completely public.
 */

// Landing page
router.get('/', ctrl.renderLanding);

// Customer info form
router.get('/info', ctrl.renderCustomerInfo);

// Product listing + cart
router.get('/products', orderFlowGuard('products'), ctrl.renderProducts);

// Payment method selection
router.get('/payment', orderFlowGuard('payment'), ctrl.renderPayment);

// Order confirmation — no flow guard (sessionStorage is cleared after submission)
router.get('/confirm', ctrl.renderConfirmation);

// CHANGE: order tracking — no auth, no flow guard (public)
router.get('/track',        ctrl.renderTrackOrder);
router.get('/track/:token', ctrl.renderTrackOrderResult);

module.exports = router;
