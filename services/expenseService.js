"use strict";

const Expense = require("../models/Expense");

/**
 * Get all expenses with pagination.
 * @param {number} [page=1]
 * @param {number} [limit=20]
 * @returns {Promise<{expenses: object[], total: number, page: number, pages: number}>}
 */
const getAllExpenses = async (page = 1, limit = 20) => {
  const skip = (page - 1) * limit;
  const [expenses, total] = await Promise.all([
    Expense.find().sort({ date: -1 }).skip(skip).limit(limit).lean(),
    Expense.countDocuments(),
  ]);
  return { expenses, total, page, pages: Math.ceil(total / limit) };
};

/**
 * Create a new expense.
 * @param {object} data - { title, amount, category, date, note, invoicePath }
 * @returns {Promise<object>} Created expense
 */
const createExpense = async (data) => {
  return await Expense.create({
    title: data.title.trim(),
    amount: parseFloat(data.amount),
    category: data.category || "other",
    date: data.date ? new Date(data.date) : new Date(),
    note: (data.note || "").trim(),
    description: data.title.trim(),
    reason: data.title.trim(),
    invoiceImage: data.invoicePath || null,
  });
};

/**
 * Get total expenses amount.
 * @returns {Promise<number>}
 */
const getTotalExpenses = async () => {
  const result = await Expense.aggregate([
    { $group: { _id: null, total: { $sum: "$amount" } } },
  ]);
  return result.length > 0 ? result[0].total : 0;
};

module.exports = { getAllExpenses, createExpense, getTotalExpenses };
