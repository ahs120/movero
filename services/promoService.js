"use strict";

const AppError = require("../utils/AppError");
const PromoCode = require("../models/PromoCode");

/**
 * Get all promo codes with pagination.
 * @param {number} [page=1]
 * @param {number} [limit=50]
 * @returns {Promise<{codes: object[], total: number, page: number, pages: number}>}
 */
const getAllPromoCodes = async (page = 1, limit = 50) => {
  const skip = (page - 1) * limit;
  const [codes, total] = await Promise.all([
    PromoCode.find().sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    PromoCode.countDocuments(),
  ]);
  return { codes, total, page, pages: Math.ceil(total / limit) };
};

/**
 * Create a new promo code.
 * @param {object} data - { code, discountType, discountValue, maxUsage, expiresAt }
 * @returns {Promise<object>} Created promo code
 */
const createPromoCode = async (data) => {
  const promo = await PromoCode.create({
    code: String(data.code).toUpperCase().trim(),
    discountType: data.discountType,
    discountValue: Number(data.discountValue),
    maxUsage: Number(data.maxUsage),
    expiresAt: data.expiresAt
      ? new Date(data.expiresAt)
      : new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
  });
  return promo;
};

/**
 * Update an existing promo code (partial update).
 * @param {string} id - Promo code ID
 * @param {object} data - Fields to update
 * @returns {Promise<object|null>} Updated promo code or null if not found
 */
const updatePromoCode = async (id, data) => {
  const updateData = {};
  if (data.code !== undefined) updateData.code = String(data.code).toUpperCase().trim();
  if (data.discountType !== undefined) updateData.discountType = data.discountType;
  if (data.discountValue !== undefined) updateData.discountValue = Number(data.discountValue);
  if (data.maxUsage !== undefined) updateData.maxUsage = Number(data.maxUsage);
  if (data.expiresAt !== undefined) updateData.expiresAt = new Date(data.expiresAt);

  const promo = await PromoCode.findByIdAndUpdate(
    id,
    { $set: updateData },
    { new: true, runValidators: true },
  );
  return promo;
};

/**
 * Delete a promo code.
 * @param {string} id - Promo code ID
 * @returns {Promise<object|null>} Deleted promo code or null if not found
 */
const deletePromoCode = async (id) => {
  const deleted = await PromoCode.findByIdAndDelete(id);
  return deleted;
};

/**
 * Toggle the isActive flag of a promo code.
 * @param {string} id - Promo code id
 * @returns {Promise<{promo: object, isActive: boolean}|null>}
 */
const togglePromoCode = async (id) => {
  const promo = await PromoCode.findById(id);
  if (!promo) return null;

  promo.isActive = !promo.isActive;
  await promo.save();
  return { promo, isActive: promo.isActive };
};

module.exports = {
  getAllPromoCodes,
  createPromoCode,
  updatePromoCode,
  deletePromoCode,
  togglePromoCode,
};
