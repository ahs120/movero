'use strict';

/**
 * expenses.js
 * Handles click-to-view modal for expense detail rows.
 * Uses event delegation — no inline onclick handlers (CSP-safe).
 */

(function () {
  function showExpenseDetail(el) {
    var title  = el.getAttribute('data-title');
    var amount = el.getAttribute('data-amount');
    var note   = el.getAttribute('data-note');
    var image  = el.getAttribute('data-image');
    var date   = el.getAttribute('data-date');

    document.getElementById('exp-modal-title').textContent = title || '';

    var body = '<p style="color:var(--gray-400); font-size:0.85rem; margin:0 0 12px;">' + (date || '') + '</p>';
    body += '<div style="display:flex; justify-content:space-between; margin-bottom:16px;">';
    body += '<span style="color:var(--gray-300);">المبلغ</span>';
    body += '<span style="color:var(--error); font-weight:800;">' + Number(amount).toLocaleString('en-US') + ' ج.م</span>';
    body += '</div>';

    if (note) {
      body += '<div style="background:rgba(255,255,255,0.04); border-radius:8px; padding:12px; margin-bottom:16px;">';
      body += '<p style="color:var(--gray-400); font-size:0.85rem; margin:0 0 4px;">ملاحظة</p>';
      body += '<p style="color:var(--gray-200); margin:0;">' + note + '</p>';
      body += '</div>';
    }

    if (image) {
      body += '<div style="margin-top:12px;">';
      body += '<p style="color:var(--gray-400); font-size:0.85rem; margin:0 0 8px;">الفاتورة / المستند</p>';
      body += '<a href="' + image + '" target="_blank" rel="noopener noreferrer">';
      body += '<img src="' + image + '" style="max-width:100%; border-radius:8px; border:1px solid var(--surface-glass-border);" alt="فاتورة"/>';
      body += '</a></div>';
    }

    document.getElementById('exp-modal-body').innerHTML = body;
    var overlay = document.getElementById('exp-modal-overlay');
    overlay.style.display = 'flex';
  }

  function closeExpenseModal() {
    var overlay = document.getElementById('exp-modal-overlay');
    if (overlay) overlay.style.display = 'none';
  }

  document.addEventListener('DOMContentLoaded', function () {
    // Bind click events via event delegation (no inline onclick)
    document.querySelectorAll('.exp-row[data-id]').forEach(function (row) {
      row.addEventListener('click', function () {
        showExpenseDetail(row);
      });
    });

    // Close modal on overlay background click
    var overlay = document.getElementById('exp-modal-overlay');
    if (overlay) {
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) closeExpenseModal();
      });
    }

    // Close button
    var closeBtn = document.getElementById('exp-modal-close-btn');
    if (closeBtn) {
      closeBtn.addEventListener('click', closeExpenseModal);
    }
  });
})();
