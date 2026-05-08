'use strict';

const mongoose = require('mongoose');
const crypto = require('crypto');
const uuidv4 = () => crypto.randomUUID();
const Counter = require('../models/Counter');
const Product = require('../models/Product');
const PromoCode = require('../models/PromoCode');
const CustomerOrder = require('../models/CustomerOrder');
const logger = require('../config/logger');
const AppError = require('../utils/AppError');
const statsCache = require('./statsCache');

// ──────────────────────────────────────────────────────────
// Atomic daily order code generator
// ──────────────────────────────────────────────────────────

/**
 * Generates "ORD-YYYYMMDD-N" atomically via Counter collection.
 * @param {import('mongoose').ClientSession} [session] - Optional MongoDB session for transactions
 */
const generateOrderCode = async (session) => {
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const opts = session ? { session } : {};
  const counter = await Counter.findOneAndUpdate(
    { date: `cust-${today}` },
    { $inc: { seq: 1 } },
    { new: true, upsert: true, ...opts },
  );
  return `ORD-${today}-${counter.seq}`;
};

// ──────────────────────────────────────────────────────────
// Recalculate all prices from DB (never trust client)
// ──────────────────────────────────────────────────────────

const recalculatePricing = async (items) => {
  const productIds = items.map((i) => i.productId);
  const products = await Product.find({ _id: { $in: productIds } }).lean();
  const productMap = {};
  for (const p of products) productMap[p._id.toString()] = p;

  const pricedItems = [];
  let totalBeforeDiscount = 0;
  let totalAfterDiscount = 0;

  for (const item of items) {
    const product = productMap[item.productId.toString()];
    if (!product) {
      throw new AppError(`المنتج غير موجود: ${item.productId}`, 400);
    }

    const before = product.price * item.quantity;
    const after = (product.price - (product.discount || 0)) * item.quantity;

    pricedItems.push({
      productId:           product._id,
      productName:         product.name,
      selectedSize:        item.selectedSize,
      quantity:            item.quantity,
      priceBeforeDiscount: before,
      priceAfterDiscount:  after,
      costPrice:           product.costPrice || 0, // Capture historical cost
    });

    totalBeforeDiscount += before;
    totalAfterDiscount += after;
  }

  return { items: pricedItems, totalBeforeDiscount, totalAfterDiscount };
};

// ──────────────────────────────────────────────────────────
// Atomic stock decrement with guard
// ──────────────────────────────────────────────────────────

/**
 * Decrements stock atomically. Returns false if insufficient stock.
 *
 * The findOneAndUpdate condition `'sizes.quantity': { $gte: quantity }`
 * is evaluated atomically — no race condition possible.
 *
 * @param {string} productId
 * @param {string} size
 * @param {number} quantity
 * @param {import('mongoose').ClientSession} [session] - Optional MongoDB session for transactions
 */
const decrementStock = async (productId, size, quantity, session) => {
  const opts = session ? { new: true, session } : { new: true };
  const result = await Product.findOneAndUpdate(
    {
      _id: productId,
      'sizes.size': size,
      'sizes.quantity': { $gte: quantity },
    },
    {
      $inc: { 'sizes.$.quantity': -quantity },
    },
    opts,
  );
  return result !== null;
};

// ──────────────────────────────────────────────────────────
// Rollback stock (on transaction failure — legacy, kept for non-transaction callers)
// ──────────────────────────────────────────────────────────

/**
 * @param {string} productId
 * @param {string} size
 * @param {number} quantity
 * @param {import('mongoose').ClientSession} [session] - Optional MongoDB session for transactions
 */
const incrementStock = async (productId, size, quantity, session) => {
  const opts = session ? { session } : {};
  await Product.findOneAndUpdate(
    {
      _id: productId,
      'sizes.size': size,
    },
    {
      $inc: { 'sizes.$.quantity': quantity },
    },
    opts,
  );
};

// ──────────────────────────────────────────────────────────
// Validate promo code (read-only check)
// ──────────────────────────────────────────────────────────

const validatePromoCode = async (code, orderTotal) => {
  const now = new Date();
  const promo = await PromoCode.findOne({
    code: code.toUpperCase().trim(),
    isActive: true,
    expiresAt: { $gt: now },
    $expr: { $lt: ['$usedCount', '$maxUsage'] },
  }).lean();

  if (!promo) return null;

  if (orderTotal < promo.minOrderAmount) return null;

  // Calculate discount
  let discount = 0;
  if (promo.discountType === 'percentage') {
    discount = Math.round((orderTotal * promo.discountValue) / 100);
  } else {
    discount = promo.discountValue;
  }

  // Cap at order total
  discount = Math.min(discount, orderTotal);

  return {
    code: promo.code,
    discountType: promo.discountType,
    discountValue: promo.discountValue,
    calculatedDiscount: discount,
    finalTotal: orderTotal - discount,
  };
};

// ──────────────────────────────────────────────────────────
// Atomic promo code consumption
// ──────────────────────────────────────────────────────────

/**
 * Validates AND consumes a promo code in a single atomic operation.
 * The $expr condition guarantees no race-condition exploitation.
 *
 * @param {string} code
 * @param {number} orderTotal
 * @param {import('mongoose').ClientSession} [session] - Optional MongoDB session for transactions
 */
const consumePromoCode = async (code, orderTotal, session) => {
  const now = new Date();
  const opts = session ? { new: true, session } : { new: true };
  const promo = await PromoCode.findOneAndUpdate(
    {
      code: code.toUpperCase().trim(),
      isActive: true,
      expiresAt: { $gt: now },
      $expr: { $lt: ['$usedCount', '$maxUsage'] },
      minOrderAmount: { $lte: orderTotal },
    },
    {
      $inc: { usedCount: 1 },
    },
    opts,
  );
  return promo;
};

// ──────────────────────────────────────────────────────────
// Calculate discount amount from promo
// ──────────────────────────────────────────────────────────

const calculatePromoDiscount = (promo, orderTotal) => {
  let discount = 0;
  if (promo.discountType === 'percentage') {
    discount = Math.round((orderTotal * promo.discountValue) / 100);
  } else {
    discount = promo.discountValue;
  }
  return Math.min(discount, orderTotal);
};

// ──────────────────────────────────────────────────────────
// Full order creation (the critical path) — MongoDB Transaction
// ──────────────────────────────────────────────────────────

/**
 * Creates a customer order using a MongoDB multi-document transaction.
 * All operations (stock decrement, promo consumption, order creation)
 * are committed atomically — if any step fails, everything rolls back.
 *
 * Note: Requires MongoDB replica set (Atlas M0+ supports this).
 *
 * @param {object} sessionData - Session data (customer, address, items, pricing, payment)
 * @param {string} idempotencyKey - Idempotency key for deduplication
 * @returns {Promise<object>} The created order document
 */
const createCustomerOrder = async (sessionData, idempotencyKey) => {
  const dbSession = await mongoose.startSession();
  dbSession.startTransaction();

  try {
    // 1. Recalculate all prices from DB (read-only, session not strictly needed)
    const pricingResult = await recalculatePricing(sessionData.items);

    // 2. Decrement stock atomically for each item WITH transaction session
    const decremented = [];
    for (const item of sessionData.items) {
      const success = await decrementStock(
        item.productId,
        item.selectedSize,
        item.quantity,
        dbSession,
      );
      if (!success) {
        await dbSession.abortTransaction();
        dbSession.endSession();
        throw new AppError(
          `الكمية غير متاحة لـ "${item.productName}" (${item.selectedSize}).`,
          409,
        );
      }
      decremented.push(item);
    }

    // 3. Handle promo code WITH transaction session
    let promoDiscount = 0;
    if (sessionData.pricing && sessionData.pricing.promoCode) {
      const promo = await consumePromoCode(
        sessionData.pricing.promoCode,
        pricingResult.totalAfterDiscount,
        dbSession,
      );
      if (!promo) {
        await dbSession.abortTransaction();
        dbSession.endSession();
        throw new AppError('كود الخصم لم يعد صالحًا.', 400);
      }
      promoDiscount = calculatePromoDiscount(
        promo,
        pricingResult.totalAfterDiscount,
      );
    }

    // 4. Generate order code + tracking token WITH transaction session
    const orderCode = await generateOrderCode(dbSession);
    const trackingToken = uuidv4();

    const finalTotal = pricingResult.totalAfterDiscount - promoDiscount;

    // 5. Calculate deposit for COD
    let depositRequired = 0;
    if (sessionData.payment.method === 'cash_on_delivery') {
      depositRequired = Math.ceil(finalTotal * 0.5);
    }

    // 6. Create order document WITH transaction session
    const [order] = await CustomerOrder.create([{
      orderCode,
      idempotencyKey,
      trackingToken,
      customer: sessionData.customer,
      address: sessionData.address,
      items: pricingResult.items,
      pricing: {
        totalBeforeDiscount: pricingResult.totalBeforeDiscount,
        totalAfterDiscount: pricingResult.totalAfterDiscount,
        promoCode: sessionData.pricing ? sessionData.pricing.promoCode : null,
        promoDiscount,
        finalTotal,
      },
      payment: {
        method: sessionData.payment.method,
        depositRequired,
        paymentProofPath: sessionData.payment.paymentProofPath || null,
      },
      status: 'pending_review',
    }], { session: dbSession });

    // 7. Commit the transaction — all-or-nothing
    await dbSession.commitTransaction();
    dbSession.endSession();

    logger.info('Customer order created (transaction committed)', {
      orderCode,
      trackingToken,
      total: finalTotal,
      items: sessionData.items.length,
      paymentMethod: sessionData.payment.method,
    });

    await statsCache.invalidateDashboard();

    return order;

  } catch (err) {
    // Ensure cleanup: abort if still in transaction
    try { await dbSession.abortTransaction(); } catch { /* already aborted */ }
    dbSession.endSession();
    throw err;
  }
};

module.exports = {
  generateOrderCode,
  recalculatePricing,
  decrementStock,
  incrementStock,
  validatePromoCode,
  consumePromoCode,
  calculatePromoDiscount,
  createCustomerOrder,
};

