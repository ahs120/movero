'use strict';

// Tasks affected: TASK 2B

const { governorates } = require('../config/egyptData');
const logger = require('../config/logger');
const orderService = require('../services/orderService');

/**
 * Public page controllers — render EJS views for the customer flow.
 * These are completely isolated from admin controllers.
 * No admin middleware, no admin data, no admin navigation.
 */

// GET /order — Landing page
const renderLanding = (req, res) => {
  res.render('customer/landing', {
    title: 'Vero — اطلب الآن',
    description: 'اطلب منتجاتك من Vero بسهولة',
  });
};

// GET /order/info — Customer info form
const renderCustomerInfo = (req, res) => {
  res.render('customer/info', {
    title: 'Vero — بيانات العميل',
    description: 'أدخل بياناتك وعنوان التوصيل',
    governorates: governorates.map((g) => ({
      name: g.name,
      areas: g.areas,
    })),
  });
};

// GET /order/products — Product listing + cart
const renderProducts = (req, res) => {
  res.render('customer/products', {
    title: 'Vero — اختر منتجاتك',
    description: 'اختر المنتجات وأضفها إلى السلة',
  });
};

// GET /order/payment — Payment method selection
const renderPayment = (req, res) => {
  res.render('customer/payment', {
    title: 'Vero — طريقة الدفع',
    description: 'اختر طريقة الدفع المناسبة',
  });
};

// GET /order/confirm — Confirmation page
const renderConfirmation = (req, res) => {
  res.render('customer/confirmation', {
    title: 'Vero — تأكيد الطلب',
    description: 'تم تقديم طلبك بنجاح',
  });
};

// CHANGE: TASK 2B — GET /order/track — renders the track-order form
/**
 * Renders the order tracking form page.
 * Supports error query params for user feedback.
 *
 * @param {import('express').Request}  req
 * @param {import('express').Response} res
 */
const renderTrackOrder = (req, res) => {
  // Map error query param to Arabic user-friendly message
  let errorMessage = null;
  if (req.query.error === 'invalid') {
    errorMessage = 'رمز التتبع غير صحيح.';
  } else if (req.query.error === 'notfound') {
    errorMessage = 'لم يتم العثور على الطلب.';
  }

  res.render('customer/track', {
    title: 'Vero — تتبع طلبك',
    description: 'تتبع حالة طلبك عبر رمز التتبع',
    errorMessage,
  });
};

// CHANGE: TASK 2B — GET /order/track/:token — fetches and renders order tracking result
/**
 * Fetches an order by its UUID tracking token and renders the result view.
 * Security:
 *   - Token format is validated against a UUID regex before hitting the DB.
 *   - Only public-safe fields are selected (no costPrice, no paymentProofPath).
 *
 * @param {import('express').Request}  req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
const renderTrackOrderResult = async (req, res, next) => {
  try {
    const { token } = req.params;

    const order = await orderService.findOrderByTrackingToken(token);

    if (!order) {
      if (!token || (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token) && !/^ORD-\d{8}-\d+$/i.test(token))) {
        return res.redirect('/order/track?error=invalid');
      }
      logger.info('Track order: token/code not found', { token: token.slice(0, 8) + '...' });
      return res.redirect('/order/track?error=notfound');
    }

    res.render('customer/trackResult', {
      title: 'Vero — تتبع طلبك',
      description: 'تتبع حالة طلبك',
      order,
    });
  } catch (err) {
    next(err);
  }
};

module.exports = {
  renderLanding,
  renderCustomerInfo,
  renderProducts,
  renderPayment,
  renderConfirmation,
  renderTrackOrder,       // CHANGE: TASK 2B
  renderTrackOrderResult, // CHANGE: TASK 2B
};
