'use strict';

// Tasks affected: TASK 5C, TASK 7C

const path = require('path');
const fs = require('fs');
const fsp = fs.promises; // STEP 7: non-blocking I/O
const Counter = require('../models/Counter'); // FIX Bug#1: was missing — caused ReferenceError in generateOrderCode()
const CustomerOrder = require('../models/CustomerOrder');
const logger = require('../config/logger');
const AppError = require('../utils/AppError');
const { assertSafePath } = require('../utils/pathUtils');
const statsCache = require('./statsCache');

/**
 * Valid order statuses and allowed forward transitions.
 * pending_review → pending_preparation → pending_delivery → completed
 */
const VALID_STATUSES = [
  'pending_review',
  'pending_preparation',
  'pending_delivery',
  'completed',
  'cancelled',
];

const STATUS_TRANSITIONS = {
  pending_review:      ['pending_preparation', 'cancelled'],
  pending_preparation: ['pending_delivery', 'cancelled'],
  pending_delivery:    ['completed', 'cancelled'],
  completed:           [], // terminal state
  cancelled:           ['pending_review'], // superadmin can reactivate
};

/**
 * Generates an atomic, unique daily order code in the format YYYYMMDD-N.
 * Uses MongoDB findOneAndUpdate with $inc to guarantee no race conditions.
 *
 * @returns {Promise<string>} e.g. "20260419-3"
 */
const generateOrderCode = async () => {
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');

  const counter = await Counter.findOneAndUpdate(
    { date: today },
    { $inc: { seq: 1 } },
    { new: true, upsert: true }
  );

  return `${today}-${counter.seq}`;
};

/**
 * Fetch a paginated list of orders filtered by status, date range, and an optional search term.
 * FIX 3B: added 'search' parameter for unified order code / name / phone search.
 *
 * @param {object}  opts
 * @param {string}  [opts.status]  - One of VALID_STATUSES or undefined (all)
 * @param {string}  [opts.from]    - ISO date string YYYY-MM-DD
 * @param {string}  [opts.to]      - ISO date string YYYY-MM-DD
 * @param {string}  [opts.search]  - CHANGE FIX 3B: free-text search across orderCode, customer name, phone
 * @param {number}  [opts.page=1]  - 1-based page number
 * @param {number}  [opts.limit=20]
 * @returns {Promise<{orders: object[], total: number, page: number, pages: number}>}
 */
const getOrdersByFilters = async ({ status, from, to, search, page = 1, limit = 20 } = {}) => {
  const query = {};

  // Status filter
  if (status && VALID_STATUSES.includes(status)) {
    query.status = status;
  }

  // Date Range filter
  if (from || to) {
    query.createdAt = {};
    if (from && /^\d{4}-\d{2}-\d{2}$/.test(from)) {
      const dayStart = new Date(from);
      dayStart.setUTCHours(0, 0, 0, 0);
      query.createdAt.$gte = dayStart;
    }
    if (to && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
      const dayEnd = new Date(to);
      dayEnd.setUTCHours(23, 59, 59, 999);
      query.createdAt.$lte = dayEnd;
    }

    // Cleanup if no valid dates were provided
    if (Object.keys(query.createdAt).length === 0) {
      delete query.createdAt;
    }
  }

  // CHANGE FIX 3B: unified search — uses text index for performance
  if (search && search.length > 0) {
    query.$text = { $search: search };
  }

  const safePage  = Math.max(1, parseInt(page, 10) || 1);
  const safeLimit = Math.max(1, Math.min(100, parseInt(limit, 10) || 20));
  const skip      = (safePage - 1) * safeLimit;

  // Set sort to use textScore if searching, otherwise date descending
  const sortOption = (search && search.length > 0) ? { score: { $meta: 'textScore' } } : { createdAt: -1 };

  // Execute using the CustomerOrder model
  const [customerOrders, total] = await Promise.all([
    CustomerOrder.find(query)
      .select('orderCode status customer.fullName customer.primaryPhone pricing.finalTotal createdAt items payment.paymentProofPath')
      .sort(sortOption)
      .skip(skip)
      .limit(safeLimit)
      .lean(),
    CustomerOrder.countDocuments(query),
  ]);

  // Map CustomerOrder to the schema expected by views/orders/index.ejs
  const mappedOrders = customerOrders.map(co => ({
    _id:          co._id,
    orderCode:    co.orderCode,
    orderNumber:  co.orderCode, // fallback
    status:       co.status,
    customerName: co.customer?.fullName ?? undefined,
    totalAmount:  co.pricing?.finalTotal ?? 0,
    items: (co.items ?? []).map(item => ({
      name:      `${item.productName} (${item.selectedSize})`,
      quantity:  item.quantity,
      unitPrice: item.priceAfterDiscount,
    })),
    transferImage: co.payment?.paymentProofPath ?? null,
    createdAt:    co.createdAt,
  }));

  return {
    orders: mappedOrders,
    total,
    page:   safePage,
    pages:  Math.ceil(total / safeLimit),
    limit:  safeLimit,
  };
};

/**
 * Updates an order's status.
 * CHANGE TASK 5C: SuperAdmins can transition to any valid status.
 * Regular admins are restricted to STATUS_TRANSITIONS map.
 * CHANGE TASK 7C: Accepts optional shippingData for pending_delivery transition;
 *                 wipes shipping data (and waybill file from disk) when order completes.
 *
 * @param {string} id - Order _id (MongoDB ObjectId string)
 * @param {string} newStatus - Target status
 * @param {{ role: string, username: string }} adminPayload - Decoded JWT payload
 * @param {object|null} shippingData - Only provided when transitioning to pending_delivery
 * @returns {Promise<object>} Updated order document (lean)
 */
const updateOrderStatus = async (id, newStatus, adminPayload, shippingData = null) => {
  if (!VALID_STATUSES.includes(newStatus)) {
    throw new AppError(`Invalid status: ${newStatus}`, 400);
  }

  const order = await CustomerOrder.findById(id).lean();
  if (!order) {
    throw new AppError('Order not found', 404, 'ORDER_NOT_FOUND');
  }

  // CHANGE TASK 5C: SuperAdmin bypass — any valid status transition is allowed
  const isSuperAdmin = adminPayload && adminPayload.role === 'superadmin';

  if (!isSuperAdmin) {
    // Regular admin: only allowed transitions per STATUS_TRANSITIONS map
    const allowed = STATUS_TRANSITIONS[order.status] || [];
    if (!allowed.includes(newStatus)) {
      throw new AppError(
        `Cannot transition from "${order.status}" to "${newStatus}". Not authorized.`,
        403
      );
    }
  }
  // SuperAdmin: any transition between VALID_STATUSES is allowed

  const updatePayload = {}; // CHANGE FIX 4: use explicit $set fields to avoid accidental overwrites

  // CHANGE FIX 4: auto-delete payment proof when transitioning to pending_preparation.
  // At that point the payment has been verified — the file is no longer needed.
  if (newStatus === 'pending_preparation' && order.payment?.paymentProofPath) {
    const PAYMENT_PROOFS_DIR = path.join(__dirname, '..', 'uploads', 'payment-proofs');

    try {
      const safePath = assertSafePath(order.payment.paymentProofPath, PAYMENT_PROOFS_DIR);
      await fsp.unlink(safePath); // STEP 7: non-blocking
      logger.info('Payment proof auto-deleted on pending_preparation', { orderId: id });
    } catch (err) {
      if (err.code !== 'ENOENT' && err.code !== 'PATH_TRAVERSAL') {
        logger.warn('Failed to delete payment proof file', {
          orderId: id, path: order.payment.paymentProofPath, error: err.message,
        });
      }
    }

    // Always clear the DB reference, even if file deletion failed
    updatePayload['payment.paymentProofPath'] = null; // CHANGE FIX 4
  }

  // CHANGE TASK 7C: attach shipping data when transitioning to pending_delivery
  if (newStatus === 'pending_delivery' && shippingData) {
    updatePayload.shipping = shippingData;
  }

  // CHANGE TASK 7C: when order completes — wipe shipping data and delete waybill file from disk
  if (newStatus === 'completed') {
    const existingOrder = await CustomerOrder.findById(id).select('shipping').lean();
    if (existingOrder && existingOrder.shipping && existingOrder.shipping.waybillPath) {
      const WAYBILLS_DIR = path.join(__dirname, '..', 'uploads', 'waybills');
      
      try {
        const safePath = assertSafePath(existingOrder.shipping.waybillPath, WAYBILLS_DIR);
        await fsp.unlink(safePath); // STEP 7: non-blocking
        logger.info('Waybill file deleted on order completion', { orderId: id });
      } catch (err) {
        if (err.code !== 'ENOENT' && err.code !== 'PATH_TRAVERSAL') {
          logger.warn('Failed to delete waybill file', { orderId: id, error: err.message });
        }
      }
    }
  }

  // Build the Mongoose update operation
  // CHANGE FIX 4: always use $set so only specified fields change; use $unset for shipping cleanup
  const mongoUpdate = { $set: { status: newStatus, ...updatePayload } };
  if (newStatus === 'completed') {
    mongoUpdate.$unset = { shipping: '' }; // CHANGE TASK 7C: wipe shipping sub-doc on completion
  }

  const updated = await CustomerOrder.findByIdAndUpdate(
    id,
    mongoUpdate,
    { new: true, runValidators: true }
  ).lean();

  await statsCache.invalidateDashboard();

  return updated;
};

/**
 * Find an order by its UUID tracking token or order code.
 * Only returns public-safe fields (no costPrice, no paymentProofPath).
 * @param {string} token - UUID tracking token or order code (e.g. ORD-20260419-3)
 * @returns {Promise<object|null>} Order document or null if not found/invalid
 */
const findOrderByTrackingToken = async (token) => {
  const isUUID      = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token);
  const isOrderCode = /^ORD-\d{8}-\d+$/i.test(token);
  if (!isUUID && !isOrderCode) return null;

  const query = isUUID ? { trackingToken: token } : { orderCode: token.toUpperCase() };
  return await CustomerOrder.findOne(query)
    .select('orderCode status items pricing shipping createdAt trackingToken')
    .populate('items.productId', 'name images')
    .lean();
};

/**
 * Get a single order by its ID.
 * @param {string} id - MongoDB ObjectId string
 * @returns {Promise<object|null>} Order document (lean) or null
 */
const getOrderById = async (id) => {
  return await CustomerOrder.findById(id).lean();
};

/**
 * Delete a payment proof file from disk and clear the path in the database.
 * @param {string} id - Order ID
 * @returns {Promise<void>}
 * @throws {AppError} 404 if order or proof not found, 403 on path traversal
 */
const deletePaymentProof = async (id) => {
  const order = await CustomerOrder.findById(id)
    .select('payment.paymentProofPath')
    .lean();

  if (!order) {
    throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');
  }

  if (!order.payment || !order.payment.paymentProofPath) {
    throw new AppError('No payment proof found.', 404, 'PROOF_NOT_FOUND');
  }

  const proofPath = path.resolve(order.payment.paymentProofPath);
  const allowedDir = path.join(__dirname, '..', 'uploads', 'payment-proofs');

  // Security: path traversal check
  assertSafePath(proofPath, allowedDir);

  // Delete file from disk (non-blocking)
  try {
    await fsp.unlink(proofPath);
  } catch (unlinkErr) {
    if (unlinkErr.code !== 'ENOENT') {
      logger.warn('deletePaymentProof: failed to delete file', { proofPath, error: unlinkErr.message });
    }
  }

  // Clear path in DB
  await CustomerOrder.findByIdAndUpdate(id, {
    $set: { 'payment.paymentProofPath': null },
  });

  logger.info('Payment proof deleted', { orderId: id });
};

/**
 * Resolve the safe filesystem path for a waybill by tracking token.
 * @param {string} token - Order tracking token (UUID)
 * @returns {Promise<string>} Absolute filesystem path to the waybill file
 * @throws {AppError} 400 if token invalid, 404 if order/waybill not found
 */
const getWaybillPath = async (token) => {
  if (!token || typeof token !== 'string') {
    throw new AppError('Token required.', 400);
  }

  const order = await CustomerOrder.findOne({ trackingToken: token })
    .select('shipping.waybillPath')
    .lean();

  if (!order || !order.shipping || !order.shipping.waybillPath) {
    throw new AppError('غير موجود.', 404);
  }

  const allowedDir = path.resolve(path.join(__dirname, '..', 'uploads', 'waybills'));
  return assertSafePath(order.shipping.waybillPath, allowedDir);
};

module.exports = {
  VALID_STATUSES,
  STATUS_TRANSITIONS,
  generateOrderCode,
  getOrdersByFilters,
  updateOrderStatus,
  findOrderByTrackingToken,
  getOrderById,
  deletePaymentProof,
  getWaybillPath,
};
