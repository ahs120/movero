'use strict';

const OrderSession = require('../models/OrderSession');

const orderFlowGuard = (requiredStep) => {
  return async (req, res, next) => {
    try {
      const STEP_ORDER = ['info', 'products', 'payment', 'confirm'];
      const sessionId = req.cookies.vero_sid;

      if (!sessionId) {
        return res.redirect('/order/info');
      }

      const session = await OrderSession.findOne({
        sessionId,
        expiresAt: { $gt: new Date() }
      }).lean();

      if (!session) {
        res.clearCookie('vero_sid', { path: '/', sameSite: 'Strict' });
        return res.redirect('/order/info');
      }

      const currentIdx = STEP_ORDER.indexOf(session.currentStep || 'info');
      const requiredIdx = STEP_ORDER.indexOf(requiredStep);

      if (currentIdx < requiredIdx) {
        const fallbackStep = STEP_ORDER[currentIdx];
        const redirectPath = fallbackStep === 'info' ? '/order/info' : `/order/${fallbackStep}`;
        return res.redirect(redirectPath);
      }

      req.orderSession = session;
      next();
    } catch (error) {
      console.error('[orderFlowGuard] Error:', error);
      return res.redirect('/order/info');
    }
  };
};

module.exports = orderFlowGuard;
