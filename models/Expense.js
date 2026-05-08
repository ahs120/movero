'use strict';

const mongoose = require('mongoose');

/**
 * Expense Schema
 * Records business expenses for profit/loss calculation in analytics.
 */
const expenseSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      maxlength: [200, 'Title cannot exceed 200 characters'],
    },
    amount: {
      type: Number,
      required: [true, 'Amount is required'],
      min: [0, 'Amount cannot be negative'],
    },
    category: {
      type: String,
      required: [true, 'Category is required'],
      enum: {
        values: ['rent', 'salaries', 'ads', 'shipping', 'packaging', 'other'],
        message: 'Invalid category: {VALUE}',
      },
      default: 'other',
    },
    date: {
      type: Date,
      default: Date.now,
    },
    note: {
      type: String,
      trim: true,
      maxlength: [500, 'Note cannot exceed 500 characters'],
    },
    // Optional invoice/receipt image path
    invoiceImage: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

expenseSchema.index({ createdAt: -1 });

const Expense = mongoose.model('Expense', expenseSchema);

module.exports = Expense;
