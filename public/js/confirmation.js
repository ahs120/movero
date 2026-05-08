'use strict';

/**
 * confirmation.js
 * Reads order result from sessionStorage and populates the confirmation page.
 * If no orderCode is found, redirects to /order/track instead.
 */
document.addEventListener('DOMContentLoaded', function () {
  try {
    var result = JSON.parse(sessionStorage.getItem('vero_order_result') || '{}');

    // If we have a trackingToken, redirect directly to the live tracking page
    if (result.trackingToken) {
      sessionStorage.removeItem('vero_order_result');
      sessionStorage.removeItem('vero_session_id');
      sessionStorage.removeItem('vero_csrf_token');
      window.location.replace('/order/track/' + result.trackingToken);
      return;
    }

    // Fallback: display static data if token is absent
    if (!result.orderCode) {
      window.location.href = '/order';
      return;
    }

    var elCode = document.getElementById('order-code');
    var elTotal = document.getElementById('order-total');
    var elToken = document.getElementById('tracking-token');
    var elDeposit = document.getElementById('order-deposit');
    var elDepositRow = document.getElementById('deposit-row');

    if (elCode) elCode.textContent = result.orderCode || '—';
    if (elTotal) elTotal.textContent = (result.finalTotal || 0).toLocaleString('en-US') + ' ج.م';
    if (elToken) elToken.textContent = result.trackingToken || '—';
    if (elDeposit && elDepositRow && result.depositRequired && result.depositRequired > 0) {
      elDepositRow.style.display = 'flex';
      elDeposit.textContent = result.depositRequired.toLocaleString('en-US') + ' ج.م';
    }

    // Clean up sessionStorage after displaying
    sessionStorage.removeItem('vero_order_result');
    sessionStorage.removeItem('vero_session_id');
    sessionStorage.removeItem('vero_csrf_token');
  } catch (e) {
    window.location.href = '/order';
  }
});
