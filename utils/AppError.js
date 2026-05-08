'use strict';

/**
 * Standard application error.
 * Use this everywhere instead of plain `new Error()`.
 *
 * @example
 * throw new AppError('Order not found', 404);
 * throw new AppError('الكمية غير متاحة', 409);
 */
class AppError extends Error {
  /**
   * @param {string} message   - User-facing message
   * @param {number} statusCode - HTTP status code
   * @param {string|null} code  - Optional machine-readable code (e.g. 'STOCK_INSUFFICIENT')
   */
  constructor(message, statusCode = 500, code = null) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true; // operational errors are safe to expose to clients
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = AppError;
