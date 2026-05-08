'use strict';

const logger = require('../config/logger');

/**
 * Global error-handling middleware.
 * Distinguishes operational errors (AppError.isOperational) from unexpected bugs.
 * Logs only non-operational errors as logger.error.
 * Returns HTML for page requests, JSON for /api/ routes.
 */
const errorHandler = (err, req, res, _next) => {
  // Only log non-operational errors as errors (bugs, not expected failures)
  if (!err.isOperational) {
    logger.error('Unhandled error', {
      message: err.message,
      stack: err.stack,
      path: req.path,
      method: req.method,
    });
  }

  const statusCode = err.statusCode || 500;
  const isApi = req.path.startsWith('/api/');

  // Never leak internal error details to production clients
  const message =
    process.env.NODE_ENV === 'production' && !err.isOperational
      ? 'حدث خطأ غير متوقع. يرجى المحاولة مرة أخرى لاحقاً.'
      : err.message || 'خطأ في الخادم الداخلي';

  if (!isApi) {
    return res.status(statusCode).render('error', {
      title: `Error ${statusCode}`,
      statusCode,
      message,
    });
  }

  return res.status(statusCode).json({
    success: false,
    message,
    ...(err.code && { code: err.code }),
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
};

module.exports = errorHandler;
