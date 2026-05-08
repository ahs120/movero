'use strict';

const express = require('express');
const multer  = require('multer');

const router = express.Router();
const { verifyToken } = require('../middleware/auth');
const { uploadItem } = require('../middleware/upload');
const { expenseSchema } = require('../validators/schemas');
const validate = require('../validators/validate');
const analyticsController = require('../controllers/analyticsController');

// Multer error handler for invoice upload
const handleInvoiceUploadError = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    req.flashError = err.code === 'LIMIT_FILE_SIZE'
      ? 'حجم الصورة يجب أن يكون أقل من 1 ميجابايت'
      : 'خطأ في رفع الملف';
    return next();
  }
  if (err && err.message === 'Only image files are allowed!') {
    req.flashError = 'يجب أن يكون الملف المرفوع صورة';
    return next();
  }
  next(err);
};

/**
 * @route   GET /analytics
 * @desc    Analytics page — detailed sales, expenses, and profit breakdown
 * @access  Private
 */
router.get('/analytics', verifyToken, analyticsController.getAnalytics);

/**
 * @route   GET /analytics/expenses
 * @desc    Detailed list of all expenses
 */
router.get('/analytics/expenses', verifyToken, analyticsController.getExpensesList);

/**
 * @route   GET /analytics/add-expense
 * @desc    Show add expense form
 */
router.get('/analytics/add-expense', verifyToken, analyticsController.getAddExpense);

/**
 * @route   POST /analytics/add-expense
 * @desc    Save new expense
 */
router.post(
  '/analytics/add-expense',
  verifyToken,
  (req, res, next) => uploadItem.single('invoice')(req, res, (err) => handleInvoiceUploadError(err, req, res, next)),
  validate(expenseSchema),
  analyticsController.postAddExpense
);

// ── API Routes (as requested) ───────────────────────────────────

/**
 * @route   GET /api/admin/expenses
 * @desc    Get all expenses as JSON
 */
router.get('/api/admin/expenses', verifyToken, analyticsController.apiGetExpenses);

/**
 * @route   POST /api/admin/expenses
 * @desc    Add expense via API
 */
router.post('/api/admin/expenses', verifyToken, validate(expenseSchema), analyticsController.postAddExpense);

module.exports = router;
