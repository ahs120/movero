'use strict';

/**
 * track.js
 * Handles the tracking form submit — validates input then redirects.
 * Supports both UUID tracking tokens and orderCode (VR-XXXX format).
 */
document.addEventListener('DOMContentLoaded', function () {
  var form = document.getElementById('track-form');
  if (!form) return;

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    var token = document.getElementById('tracking-token-input').value.trim();
    if (!token) return;

    var uuidRe      = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    var orderCodeRe = /^ORD-\d{8}-\d+$/i;

    if (!uuidRe.test(token) && !orderCodeRe.test(token)) {
      window.location.href = '/order/track?error=invalid';
      return;
    }

    window.location.href = '/order/track/' + encodeURIComponent(token);
  });
});
