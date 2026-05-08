'use strict';

const path = require('path');
const AppError = require('./AppError');

/**
 * Resolves `filePath` and asserts it is inside `allowedDir`.
 * Throws AppError(403) if path traversal is detected.
 *
 * @param {string} filePath   - Relative or absolute path to check
 * @param {string} allowedDir - Absolute path of the allowed directory
 * @returns {string} - Resolved absolute path (safe to use)
 *
 * @example
 * const safePath = assertSafePath(order.payment.paymentProofPath, PAYMENT_PROOFS_DIR);
 */
const assertSafePath = (filePath, allowedDir) => {
  const resolved = path.resolve(filePath);
  const allowed = path.resolve(allowedDir);

  if (!resolved.startsWith(allowed + path.sep) && resolved !== allowed) {
    throw new AppError('Access denied: path traversal detected', 403, 'PATH_TRAVERSAL');
  }

  return resolved;
};

module.exports = { assertSafePath };
